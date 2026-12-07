import { execFile } from "node:child_process";
import { webcrypto } from "node:crypto";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { SubscriptionError, type AuthFlowContext } from "../types";
import {
  decodeJwtPayload,
  isRecord,
  nonEmptyString,
  toIsoExpiry,
  type SubscriptionFetcher
} from "./shared";

const execFileAsync = promisify(execFile);

export interface GoogleOAuthClientConfig {
  clientId: string;
  clientSecret?: string;
}

export interface OsCredentialTarget {
  winTarget: string;
  macService: string;
  macAccount: string;
  linuxAttrs: readonly string[];
}

export function googleOAuthClient(
  rawId?: string,
  rawSecret?: string
): GoogleOAuthClientConfig | undefined {
  const clientId = nonEmptyString(rawId);
  const clientSecret = nonEmptyString(rawSecret);
  return clientId
    ? { clientId, ...(clientSecret ? { clientSecret } : {}) }
    : undefined;
}

export function resolveGoogleOAuthClient(
  stored: Record<string, string> | undefined,
  ...clients: (GoogleOAuthClientConfig | undefined)[]
): GoogleOAuthClientConfig | undefined {
  const storedId = nonEmptyString(stored?.oauthClientId);
  if (!storedId) return clients.find((client) => client !== undefined);

  const matchingSecret = clients.find(
    (client) => client?.clientId === storedId && client.clientSecret
  )?.clientSecret;
  return googleOAuthClient(
    storedId,
    nonEmptyString(stored?.oauthClientSecret) ?? matchingSecret
  );
}

export async function exchangeGoogleLoginCode(
  ctx: AuthFlowContext,
  fetcher: SubscriptionFetcher,
  url: string,
  body: URLSearchParams,
  extraHeaders?: Record<string, string>
): Promise<Record<string, unknown>> {
  ctx.onProgress({
    status: "pending",
    code: "subscriptions.oauth_callback_received"
  });
  const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(30_000)]);
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...extraHeaders
      },
      body,
      signal
    });
    const data: unknown = await response.json().catch(() => undefined);
    signal.throwIfAborted();
    if (!response.ok) {
      if (isRecord(data) && data.error === "invalid_grant") {
        throw new SubscriptionError(
          "subscriptions.oauth_code_rejected",
          "Google 拒绝了这次授权码，请重新获取登录链接并完成一次授权。"
        );
      }
      if (isRecord(data) && data.error === "invalid_client") {
        throw new SubscriptionError(
          "subscriptions.oauth_client_rejected",
          "Google 拒绝了 Writer 的 OAuth 客户端配置，请检查客户端设置，或使用「导入本机」。"
        );
      }
      throw new SubscriptionError(
        "subscriptions.oauth_exchange_failed",
        `Google 换取登录凭证失败（HTTP ${response.status}），请重新获取登录链接。`
      );
    }
    if (
      !isRecord(data) ||
      typeof data.access_token !== "string" ||
      !data.access_token.trim()
    ) {
      throw new SubscriptionError(
        "subscriptions.oauth_exchange_failed",
        "Google 未返回有效的登录凭证，请重新获取登录链接。"
      );
    }
    return data;
  } catch (error) {
    if (ctx.signal.aborted || error instanceof SubscriptionError) throw error;
    throw new SubscriptionError(
      "subscriptions.oauth_exchange_unreachable",
      "Writer 未能从 Google 取得登录凭证。请检查 Writer 的网络或代理设置，再重新获取登录链接。"
    );
  }
}

export async function decryptAes256GcmReadOnly(
  keyBytes: Uint8Array,
  ivBytes: Uint8Array,
  cipherAndTag: Uint8Array
): Promise<string | undefined> {
  if (
    keyBytes.byteLength !== 32 ||
    ivBytes.byteLength !== 12 ||
    cipherAndTag.byteLength < 16
  ) {
    return undefined;
  }
  try {
    const cryptoKey = await webcrypto.subtle.importKey(
      "raw",
      new Uint8Array(keyBytes),
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );
    const plainBuf = await webcrypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(ivBytes), tagLength: 128 },
      cryptoKey,
      new Uint8Array(cipherAndTag)
    );
    return Buffer.from(plainBuf).toString("utf8");
  } catch {
    return undefined;
  }
}

export function shouldProbeRealSystemKeychain(
  configuredHomeDir?: string
): boolean {
  if (!configuredHomeDir) return true;
  try {
    return resolve(configuredHomeDir) === resolve(homedir());
  } catch {
    return false;
  }
}

function decodeCredentialBlob(buf: Buffer): string {
  if (buf.length >= 2 && buf[1] === 0 && buf[0] !== 0) {
    const utf16 = buf.toString("utf16le").replace(/\0+$/u, "").trim();
    if (utf16) return utf16;
  }
  return buf.toString("utf8").replace(/\0+$/u, "").trim();
}

function normalizeKeyringSecretText(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const goPrefix = "go-keyring-base64:";
  if (trimmed.startsWith(goPrefix)) {
    try {
      const decoded = Buffer.from(
        trimmed.slice(goPrefix.length),
        "base64"
      ).toString("utf8");
      return nonEmptyString(decoded);
    } catch {
      return undefined;
    }
  }
  if (/^[0-9a-fA-F]+$/u.test(trimmed) && trimmed.length % 2 === 0) {
    try {
      const candidate = Buffer.from(trimmed, "hex").toString("utf8").trim();
      if (candidate.startsWith("{")) return candidate;
    } catch {
      // Keep original string if not hex-encoded JSON.
    }
  }
  return trimmed;
}

const WINDOWS_CRED_READ_PS = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -TypeDefinition @'",
  "using System;",
  "using System.Runtime.InteropServices;",
  "public static class WriterWinCred {",
  "  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]",
  "  public struct CREDENTIAL {",
  "    public uint Flags; public uint Type; public string TargetName; public string Comment;",
  "    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;",
  "    public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;",
  "    public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;",
  "  }",
  '  [DllImport("Advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]',
  "  public static extern bool CredRead(string target, uint type, int reservedFlag, out IntPtr credentialPtr);",
  '  [DllImport("Advapi32.dll", EntryPoint="CredFree", SetLastError=true)]',
  "  public static extern void CredFree([In] IntPtr cred);",
  "  public static string ReadBase64(string target) {",
  "    IntPtr ptr;",
  "    if (!CredRead(target, 1, 0, out ptr)) return null;",
  "    try {",
  "      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));",
  '      if (c.CredentialBlobSize == 0 || c.CredentialBlob == IntPtr.Zero) return "";',
  "      byte[] b = new byte[c.CredentialBlobSize];",
  "      Marshal.Copy(c.CredentialBlob, b, 0, (int)c.CredentialBlobSize);",
  "      return Convert.ToBase64String(b);",
  "    } finally { CredFree(ptr); }",
  "  }",
  "}",
  "'@",
  "$targets = $env:WRITER_CRED_TARGETS | ConvertFrom-Json",
  "foreach ($t in $targets) {",
  "  $b64 = [WriterWinCred]::ReadBase64([string]$t)",
  "  if ($b64) { Write-Output $b64; break }",
  "}"
].join("\n");

export async function readOsGenericCredentialReadOnly(
  targets: readonly OsCredentialTarget[]
): Promise<string | undefined> {
  if (targets.length === 0) return undefined;
  try {
    if (process.platform === "win32") {
      const { stdout } = await execFileAsync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_CRED_READ_PS],
        {
          env: {
            ...process.env,
            WRITER_CRED_TARGETS: JSON.stringify(
              targets.map((item) => item.winTarget)
            )
          },
          timeout: 4_000,
          windowsHide: true,
          maxBuffer: 512 * 1024
        }
      );
      const b64 = stdout.trim().split(/\r?\n/u)[0]?.trim();
      if (!b64) return undefined;
      const decoded = decodeCredentialBlob(Buffer.from(b64, "base64"));
      return normalizeKeyringSecretText(decoded);
    }
    if (process.platform === "darwin") {
      for (const item of targets) {
        try {
          const { stdout } = await execFileAsync(
            "security",
            [
              "find-generic-password",
              "-s",
              item.macService,
              "-a",
              item.macAccount,
              "-w"
            ],
            { timeout: 3_000, maxBuffer: 256 * 1024 }
          );
          const normalized = normalizeKeyringSecretText(stdout);
          if (normalized) return normalized;
        } catch {
          continue;
        }
      }
      return undefined;
    }
    if (process.platform === "linux") {
      for (const item of targets) {
        try {
          const { stdout } = await execFileAsync(
            "secret-tool",
            ["lookup", ...item.linuxAttrs],
            { timeout: 3_000, maxBuffer: 256 * 1024 }
          );
          const normalized = normalizeKeyringSecretText(stdout);
          if (normalized) return normalized;
        } catch {
          continue;
        }
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export interface ParsedGoogleManualCredential {
  accessToken?: string;
  refreshToken?: string;
  idToken?: string;
  expiresAt?: string;
  email?: string;
  displayName?: string;
  projectId?: string;
  planTier?: string;
  clientId?: string;
  clientSecret?: string;
}

function extractFromGoogleCredentialRecord(
  record: Record<string, unknown>,
  nowMs: number
): ParsedGoogleManualCredential | undefined {
  const oauthMap = isRecord(record["gemini-cli-oauth"])
    ? record["gemini-cli-oauth"]
    : undefined;
  if (oauthMap) {
    for (const val of Object.values(oauthMap)) {
      if (typeof val === "string") {
        try {
          const inner = JSON.parse(val) as unknown;
          if (isRecord(inner)) {
            const found = extractFromGoogleCredentialRecord(inner, nowMs);
            if (found) return found;
          }
        } catch {
          continue;
        }
      } else if (isRecord(val)) {
        const found = extractFromGoogleCredentialRecord(val, nowMs);
        if (found) return found;
      }
    }
  }

  const tokenObj = isRecord(record.token) ? record.token : record;
  const accessToken =
    nonEmptyString(tokenObj.access_token) ??
    nonEmptyString(tokenObj.accessToken);
  const refreshToken =
    nonEmptyString(tokenObj.refresh_token) ??
    nonEmptyString(tokenObj.refreshToken);
  if (!accessToken && !refreshToken) return undefined;

  const idToken =
    nonEmptyString(tokenObj.id_token) ??
    nonEmptyString(tokenObj.idToken) ??
    nonEmptyString(record.id_token) ??
    nonEmptyString(record.idToken);
  const jwt = decodeJwtPayload(idToken);
  const email =
    nonEmptyString(record.email) ??
    nonEmptyString(record.id_token_email) ??
    nonEmptyString(tokenObj.email) ??
    nonEmptyString(jwt?.email);
  const displayName =
    nonEmptyString(record.name) ??
    nonEmptyString(record.displayName) ??
    nonEmptyString(jwt?.name) ??
    email;
  const expiresAt =
    toIsoExpiry(tokenObj.expiry, nowMs) ??
    toIsoExpiry(tokenObj.expiry_timestamp, nowMs) ??
    toIsoExpiry(tokenObj.expiry_date, nowMs) ??
    toIsoExpiry(tokenObj.expires_at, nowMs) ??
    toIsoExpiry(tokenObj.expiresAt, nowMs);
  const projectId =
    nonEmptyString(tokenObj.project_id) ??
    nonEmptyString(tokenObj.projectId) ??
    nonEmptyString(record.project_id) ??
    nonEmptyString(record.projectId);
  const planTier =
    nonEmptyString(record.subscription_tier) ??
    nonEmptyString(record.plan_tier) ??
    nonEmptyString(record.tier);
  const clientId =
    nonEmptyString(tokenObj.client_id) ?? nonEmptyString(record.client_id);
  const clientSecret =
    nonEmptyString(tokenObj.client_secret) ??
    nonEmptyString(record.client_secret);

  return {
    ...(accessToken ? { accessToken } : {}),
    ...(refreshToken ? { refreshToken } : {}),
    ...(idToken ? { idToken } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(email ? { email } : {}),
    ...(displayName ? { displayName } : {}),
    ...(projectId ? { projectId } : {}),
    ...(planTier ? { planTier } : {}),
    ...(clientId ? { clientId } : {}),
    ...(clientSecret ? { clientSecret } : {})
  };
}

export function parseManualGoogleAuthInput(
  rawInput: string,
  nowMs: number
): ParsedGoogleManualCredential | undefined {
  const trimmed = rawInput.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (isRecord(item)) {
            const extracted = extractFromGoogleCredentialRecord(item, nowMs);
            if (extracted) return extracted;
          }
        }
      } else if (isRecord(parsed)) {
        if (Array.isArray(parsed.accounts)) {
          for (const item of parsed.accounts) {
            if (isRecord(item)) {
              const extracted = extractFromGoogleCredentialRecord(item, nowMs);
              if (extracted) return extracted;
            }
          }
        }
        return extractFromGoogleCredentialRecord(parsed, nowMs);
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  if (trimmed.startsWith("1//") && trimmed.length >= 16) {
    return { refreshToken: trimmed };
  }
  if (trimmed.startsWith("ya29.") && trimmed.length >= 20) {
    return { accessToken: trimmed };
  }
  const refreshMatch = /1\/\/[0-9A-Za-z_-]{16,}/u.exec(trimmed);
  const accessMatch = /ya29\.[0-9A-Za-z._-]{20,}/u.exec(trimmed);
  if (refreshMatch || accessMatch) {
    return {
      ...(accessMatch ? { accessToken: accessMatch[0] } : {}),
      ...(refreshMatch ? { refreshToken: refreshMatch[0] } : {})
    };
  }
  return undefined;
}
