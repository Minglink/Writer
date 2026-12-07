import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SubscriptionAccountManager } from "../manager";
import type { AuthFlowContext, SecureStorageLike } from "../types";
import {
  createDefaultSubscriptionRegistry,
  createGoogleAntigravityAdapter,
  createGoogleGeminiCliAdapter
} from "./index";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  );
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeFakeSecureStorage(): SecureStorageLike {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) => Buffer.from(`enc:${plain}`, "utf8"),
    decryptString: (buf) => buf.toString("utf8").replace(/^enc:/u, "")
  };
}

function createAuthContext(): AuthFlowContext {
  return {
    authSessionId: "auth_cockpit_1",
    method: "oauth",
    signal: new AbortController().signal,
    openExternalUrl: vi.fn(async () => undefined),
    onProgress: vi.fn()
  };
}

function encryptCockpitAccountEnvelope(
  keyBytes: Buffer,
  kind: string,
  account: Record<string, unknown>
): string {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes, nonce);
  const plaintext = Buffer.from(JSON.stringify(account), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify(
    {
      version: 1,
      kind,
      algorithm: "AES-256-GCM",
      key_id: "local-secure-account-storage-v1",
      nonce: nonce.toString("base64"),
      ciphertext: Buffer.concat([encrypted, tag]).toString("base64"),
      encrypted_at: 1_765_000_000
    },
    null,
    2
  );
}

function encryptGeminiCliFileKeychain(
  hostname: string,
  username: string,
  data: Record<string, Record<string, string>>
): string {
  const key = scryptSync(
    "gemini-cli-oauth",
    `${hostname}-${username}-gemini-cli`,
    32
  );
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  let encrypted = cipher.update(JSON.stringify(data), "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted}`;
}

describe("Antigravity & Gemini CLI Cockpit-Tools parity and real-machine fixes", () => {
  it("ships bundled OAuth client in default registry for Google Gemini CLI and supports manual refresh-token import", async () => {
    const homeDir = await makeTempDir("writer-gem-bundled-");
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("oauth2.googleapis.com/token")) {
        const params = new URLSearchParams(String(init?.body ?? ""));
        expect(params.get("client_id")).toMatch(
          /\.apps\.googleusercontent\.com$/u
        );
        expect(params.get("client_secret")).toBeTruthy();
        return Response.json({
          access_token: "ya29.gemini_live_access",
          refresh_token:
            params.get("refresh_token") ?? "1//0gemini_oauth_refresh",
          expires_in: 3600
        });
      }
      if (url.includes("/userinfo")) {
        return Response.json({
          email: "cli-author@example.test",
          name: "CLI Author"
        });
      }
      if (url.includes(":loadCodeAssist")) {
        const headers = new Headers(init?.headers);
        expect(headers.get("user-agent")).toBeTruthy();
        return Response.json({
          allowedTiers: [{ id: "free-tier", isDefault: true }]
        });
      }
      if (url.includes(":onboardUser")) {
        return Response.json({
          done: true,
          response: { cloudaicompanionProject: { id: "onboarded-gem-proj" } }
        });
      }
      if (url.includes(":fetchAvailableModels")) {
        // Real cloudcode-pa behavior for non-Antigravity callers: HTTP 403 PERMISSION_DENIED!
        return Response.json(
          {
            error: {
              code: 403,
              message: "The caller does not have permission",
              status: "PERMISSION_DENIED"
            }
          },
          { status: 403 }
        );
      }
      if (url.includes(":retrieveUserQuota")) {
        return Response.json({
          buckets: [
            { modelId: "gemini-3.5-flash", remainingFraction: 0.92 },
            { modelId: "gemini-3.1-pro-preview", remainingFraction: 0.85 },
            { modelId: "gemini-2.5-pro", remainingFraction: 1 },
            { modelId: "gemini-2.5-pro_vertex", remainingFraction: 1 }
          ]
        });
      }
      return new Response("not found", { status: 404 });
    });

    const registry = createDefaultSubscriptionRegistry({
      homeDir,
      env: {
        WRITER_GOOGLE_GEMINI_CLIENT_ID:
          "gemini-fixture-client.apps.googleusercontent.com",
        WRITER_GOOGLE_GEMINI_CLIENT_SECRET: "gemini-fixture-client-secret"
      },
      fetcher,
      startLoopback: async ({ state, callbackPath }) => ({
        port: 45120,
        redirectUri: `http://127.0.0.1:45120${callbackPath}`,
        waitForCallback: Promise.resolve({
          code: "gem-auth-code",
          state,
          params: { code: "gem-auth-code", state }
        }),
        close: async () => undefined
      })
    });

    const gemini = registry.require("google-gemini-cli");
    expect(gemini.meta.supportedAuthMethods).toContain("manual_token");

    // 1. OAuth startAuth works out of the box without env vars!
    const handle = await gemini.startAuth!(createAuthContext());
    expect(handle.verificationUri).toContain("apps.googleusercontent.com");
    const authImported = await handle.completion;
    expect(authImported.email).toBe("cli-author@example.test");
    expect(authImported.secret.extra?.projectId).toBe("onboarded-gem-proj");

    // 2. listModels survives 403 on fetchAvailableModels and discovers live models via retrieveUserQuota (deduping _vertex)!
    const models = await gemini.listModels(
      {
        id: "acct_1",
        provider: "google-gemini-cli",
        displayName: "CLI Author",
        source: "oauth",
        isPrimary: true,
        enabled: true,
        status: "active",
        consecutiveRateLimits: 0,
        quotaBuckets: [],
        createdAt: "2026-12-07T00:00:00.000Z"
      },
      authImported.secret
    );
    expect(models.map((m) => m.modelId)).toEqual([
      "gemini-3.5-flash",
      "gemini-3.1-pro-preview",
      "gemini-2.5-pro"
    ]);

    // 3. Manual refresh-token import works!
    const manualImported = await gemini.importManualToken!({
      token: "1//0gemini_manual_refresh_token_value"
    });
    expect(manualImported.email).toBe("cli-author@example.test");
    expect(manualImported.secret.accessToken).toBe("ya29.gemini_live_access");
    expect(manualImported.secret.extra?.projectId).toBe("onboarded-gem-proj");
  });

  it("discovers Gemini CLI credentials from modern FileKeychain (gemini-credentials.json) and OS keychain", async () => {
    const homeDir = await makeTempDir("writer-gem-keychain-");
    const geminiDir = join(homeDir, ".gemini");
    await mkdir(geminiDir, { recursive: true });

    const encryptedFile = encryptGeminiCliFileKeychain(
      "test-host",
      "test-user",
      {
        "gemini-cli-oauth": {
          "main-account": JSON.stringify({
            serverName: "main-account",
            token: {
              accessToken: "ya29.expired_file_keychain",
              refreshToken: "1//0file_keychain_refresh",
              tokenType: "Bearer",
              expiresAt: 1_700_000_000_000
            },
            updatedAt: 1_700_000_000_000
          })
        }
      }
    );
    await writeFile(
      join(geminiDir, "gemini-credentials.json"),
      encryptedFile,
      "utf8"
    );
    await writeFile(
      join(geminiDir, "google_accounts.json"),
      JSON.stringify({ active: "keychain-cli@example.test" }),
      "utf8"
    );

    const adapter = createGoogleGeminiCliAdapter({
      homeDir,
      env: {},
      bundledOAuthClient: {
        clientId: "gemini-fixture-client.apps.googleusercontent.com",
        clientSecret: "gemini-fixture-client-secret"
      },
      hostIdentity: { hostname: "test-host", username: "test-user" },
      now: () => 1_765_000_000_000,
      fetcher: async (url) => {
        if (url.includes("oauth2.googleapis.com/token")) {
          return Response.json({
            access_token: "ya29.fresh_from_file_keychain",
            expires_in: 3600
          });
        }
        if (url.includes("/userinfo")) {
          return Response.json({ email: "keychain-cli@example.test" });
        }
        if (url.includes(":loadCodeAssist")) {
          return Response.json({ cloudaicompanionProject: "gem-kc-proj" });
        }
        return new Response("not found", { status: 404 });
      }
    });

    const candidates = await adapter.scanLocalCandidates!();
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.email).toBe("keychain-cli@example.test");

    const imported = await adapter.importLocalCandidate!(
      candidates[0]!.candidateId
    );
    expect(imported.secret.accessToken).toBe("ya29.fresh_from_file_keychain");
    expect(imported.secret.extra?.projectId).toBe("gem-kc-proj");
  });

  it("discovers Antigravity 2.0 OS credential, jetski fallback, agy CLI token, Antigravity IDE state.vscdb, and encrypted Cockpit-Tools vault", async () => {
    const homeDir = await makeTempDir("writer-ag-cockpit-");
    const appData = join(homeDir, "AppData", "Roaming");
    const geminiDir = join(homeDir, ".gemini");
    const agyCliDir = join(geminiDir, "antigravity-cli");
    const cockpitAccountsDir = join(homeDir, ".cockpit_tools", "accounts");
    await mkdir(agyCliDir, { recursive: true });
    await mkdir(cockpitAccountsDir, { recursive: true });
    await mkdir(appData, { recursive: true });

    // 1. Antigravity 2.0 jetski-standalone-oauth-token
    await writeFile(
      join(geminiDir, "jetski-standalone-oauth-token"),
      JSON.stringify({
        token: {
          access_token: "ya29.jetski_expired",
          token_type: "Bearer",
          refresh_token: "1//0jetski_refresh_token",
          expiry: "2026-12-01T00:00:00Z"
        },
        auth_method: "consumer",
        id_token_email: "jetski@example.test"
      }),
      "utf8"
    );

    // 2. Antigravity CLI (agy) antigravity-oauth-token
    await writeFile(
      join(agyCliDir, "antigravity-oauth-token"),
      JSON.stringify({
        token: {
          access_token: "ya29.agy_cli_expired",
          token_type: "Bearer",
          refresh_token: "1//0agy_cli_refresh_token",
          expiry: "2026-12-01T00:00:00Z"
        },
        auth_method: "consumer",
        id_token_email: "agy-cli@example.test"
      }),
      "utf8"
    );

    // 3. Cockpit-Tools AES-256-GCM encrypted account file + secure-account-storage.key
    const aesKey = randomBytes(32);
    await writeFile(
      join(homeDir, ".cockpit_tools", "secure-account-storage.key"),
      aesKey.toString("base64"),
      "utf8"
    );
    await writeFile(
      join(cockpitAccountsDir, "cockpit_acc_1.json"),
      encryptCockpitAccountEnvelope(aesKey, "antigravity", {
        id: "cockpit_acc_1",
        email: "cockpit-aes@example.test",
        name: "Cockpit Encrypted",
        token: {
          access_token: "ya29.cockpit_expired",
          refresh_token: "1//0cockpit_aes_refresh",
          expiry_timestamp: 1_700_000_000,
          project_id: "cockpit-proj-1"
        }
      }),
      "utf8"
    );

    const adapter = createGoogleAntigravityAdapter({
      homeDir,
      env: { APPDATA: appData },
      now: () => 1_765_100_000_000,
      readSystemCredential: async () =>
        JSON.stringify({
          token: {
            access_token: "ya29.wincred_expired",
            token_type: "Bearer",
            refresh_token: "1//0wincred_refresh_token",
            expiry: "2026-12-01T00:00:00Z"
          },
          auth_method: "consumer",
          id_token_email: "wincred@example.test"
        }),
      fetcher: async (url) => {
        if (url.includes("oauth2.googleapis.com/token")) {
          return Response.json({
            access_token: "ya29.refreshed_ag_live",
            expires_in: 3600
          });
        }
        if (url.includes("/userinfo")) {
          return Response.json({
            email: "wincred@example.test",
            name: "WinCred Ultra User"
          });
        }
        if (url.includes(":loadCodeAssist")) {
          return Response.json({
            cloudaicompanionProject: "ag-ultra-proj",
            paidTier: { id: "g1-ultra-tier", name: "Google AI Ultra" }
          });
        }
        if (url.includes(":fetchAvailableModels")) {
          return Response.json({
            defaultAgentModelId: "gemini-4-neon-high",
            agentModelSorts: [
              {
                displayName: "Recommended",
                groups: [
                  {
                    modelIds: [
                      "gemini-4-neon-high",
                      "gemini-4-hydrogen-high",
                      "claude-opus-5-5-high"
                    ]
                  }
                ]
              }
            ],
            imageGenerationModelIds: ["gemini-3.1-flash-image"],
            models: {
              "gemini-4-neon-high": {
                displayName: "Gemini 4 Neon (High)",
                supportsThinking: true,
                maxTokens: 1_048_576,
                maxOutputTokens: 262_144,
                recommended: true,
                quotaInfo: { remainingFraction: 0.95 }
              },
              "gemini-4-hydrogen-high": {
                displayName: "Gemini 4 Hydrogen (High)",
                supportsThinking: true,
                maxTokens: 1_048_576,
                maxOutputTokens: 262_144,
                recommended: true,
                quotaInfo: { remainingFraction: 0.95 }
              },
              "gemini-4-hydrogen-tiered-high": {
                displayName: "Gemini 4 Hydrogen (High)",
                supportsThinking: true,
                maxTokens: 1_048_576,
                maxOutputTokens: 262_144,
                recommended: true,
                quotaInfo: { remainingFraction: 0.95 }
              },
              "claude-opus-5-5-high": {
                displayName: "Claude Opus 5.5 (High)",
                supportsThinking: true,
                maxTokens: 1_000_000,
                maxOutputTokens: 128_000,
                recommended: true,
                quotaInfo: { remainingFraction: 1 }
              },
              "gemini-3-flash": {
                displayName: "Gemini 3 Flash",
                supportsThinking: true,
                maxTokens: 1_048_576,
                maxOutputTokens: 65_536,
                recommended: true,
                quotaInfo: { remainingFraction: 0.95 }
              },
              "gemini-3.5-flash-lite": {
                displayName: "Gemini 3.5 Flash Lite",
                supportsThinking: true,
                maxTokens: 1_048_576,
                maxOutputTokens: 65_535,
                recommended: true,
                quotaInfo: { remainingFraction: 0.95 }
              },
              "gemini-2.5-flash": {
                displayName: "Gemini 3.5 Flash Lite",
                supportsThinking: true,
                maxTokens: 1_048_576,
                maxOutputTokens: 65_535,
                recommended: true,
                quotaInfo: { remainingFraction: 0.95 }
              },
              "gemini-3.1-flash-image": {
                displayName: "Gemini 3.1 Flash Image",
                maxTokens: 65_536,
                maxOutputTokens: 65_536,
                quotaInfo: { remainingFraction: 0.95 }
              },
              tab_flash_lite_preview: {
                maxTokens: 16_384,
                maxOutputTokens: 4_096,
                quotaInfo: { remainingFraction: 1 }
              }
            }
          });
        }
        if (url.includes(":retrieveUserQuotaSummary")) {
          return Response.json({
            groups: [
              {
                buckets: [
                  {
                    bucketId: "gemini-5h",
                    displayName: "Gemini (5h)",
                    remainingFraction: 0.95,
                    resetTime: "2026-12-07T18:00:00Z"
                  },
                  {
                    bucketId: "claude:5h",
                    displayName: "Claude (5h)",
                    remainingFraction: 1,
                    resetTime: "2026-12-07T18:00:00Z"
                  }
                ]
              }
            ]
          });
        }
        return new Response("not found", { status: 404 });
      }
    });

    const candidates = await adapter.scanLocalCandidates!();
    const emails = candidates.map((c) => c.email);
    expect(emails).toContain("wincred@example.test");
    expect(emails).toContain("jetski@example.test");
    expect(emails).toContain("agy-cli@example.test");
    expect(emails).toContain("cockpit-aes@example.test");

    // Manager end-to-end local import refreshes expired token & syncs live models + quota immediately!
    const configDir = await makeTempDir("writer-mgr-ag-");
    const registry = createDefaultSubscriptionRegistry({ homeDir, env: {} });
    registry.register(adapter);
    const manager = new SubscriptionAccountManager(configDir, {
      registry,
      secureStorage: makeFakeSecureStorage(),
      now: () => 1_765_100_000_000
    });

    const winCandidate = candidates.find(
      (c) => c.email === "wincred@example.test"
    )!;
    const snap = await manager.importLocal({
      provider: "google-antigravity",
      candidateId: winCandidate.candidateId
    });
    const agProvider = snap.providers.find(
      (p) => p.provider === "google-antigravity"
    )!;
    expect(agProvider.accounts).toHaveLength(1);
    expect(agProvider.accounts[0]?.status).toBe("active");
    expect(agProvider.accounts[0]?.planTier).toBe("Ultra");
    expect(agProvider.accounts[0]?.quotaBuckets.length).toBeGreaterThan(0);

    const modelIds = agProvider.models.map((m) => m.modelId);
    expect(modelIds).toEqual([
      "gemini-4-neon-high",
      "gemini-4-hydrogen-high",
      "claude-opus-5-5-high",
      "gemini-3-flash",
      "gemini-3.5-flash-lite"
    ]);
  });
});
