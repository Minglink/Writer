import { readdir, readFile } from "node:fs/promises";
import {
  ANTIGRAVITY_HUB_USER_AGENT,
  GOOGLE_ANTIGRAVITY_DEFAULT_BASE_URL as ANTIGRAVITY_DEFAULT_ENDPOINT,
  GOOGLE_ANTIGRAVITY_FALLBACK_BASE_URLS
} from "@writer/agent-runtime";
import {
  ModelContextWindowSchema,
  ModelMaxTokensSchema,
  SUBSCRIPTION_MAX_QUOTA_BUCKETS,
  type SubscriptionQuotaBucket
} from "@writer/contracts";
import { generateOAuthState, generatePkcePair } from "../oauth-loopback";
import {
  decryptAes256GcmReadOnly,
  exchangeGoogleLoginCode,
  googleOAuthClient,
  parseManualGoogleAuthInput,
  readOsGenericCredentialReadOnly,
  resolveGoogleOAuthClient,
  shouldProbeRealSystemKeychain,
  type GoogleOAuthClientConfig,
  type OsCredentialTarget
} from "./google-oauth";
import { DEFAULT_SUBSCRIPTION_PROVIDER_METADATA } from "../registry";
import {
  SubscriptionError,
  type AuthFlowContext,
  type AuthFlowHandle,
  type ImportedAccountResult,
  type LocalCredentialCandidate,
  type ManualTokenImportInput,
  type QuotaFetchResult,
  type StoredAccountRecord,
  type StoredAccountSecret,
  type SubscriptionModelDefinition,
  type SubscriptionProviderAdapter
} from "../types";
import {
  decodeJwtPayload,
  isRecord,
  maskPathHint,
  nonEmptyString,
  readJsonFileReadOnly,
  readSqliteRawItemsReadOnly,
  resolveAdapterContext,
  resolveHomeSubpath,
  sleepWithAbort,
  throwHttpSubscriptionError,
  toIsoExpiry,
  type ProviderEnvironmentOptions,
  type SubscriptionFetcher
} from "./shared";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const ANTIGRAVITY_OAUTH_USER_AGENT = "vscode/1.X.X (Antigravity/4.3.0)";
const ANTIGRAVITY_SCOPES = [
  "https://www.googleapis.com/auth/cloud-platform",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/cclog",
  "https://www.googleapis.com/auth/experimentsandconfigs",
  "https://www.googleapis.com/auth/aicode"
].join(" ");

const ANTIGRAVITY_OS_CREDENTIAL_TARGETS: readonly OsCredentialTarget[] = [
  {
    winTarget: "gemini:antigravity",
    macService: "gemini",
    macAccount: "antigravity",
    linuxAttrs: ["service", "gemini", "username", "antigravity"]
  },
  {
    winTarget: "gemini/antigravity",
    macService: "gemini",
    macAccount: "antigravity",
    linuxAttrs: ["service", "gemini", "account", "antigravity"]
  }
];

// Cockpit Tools 内置的 Antigravity 桌面 OAuth 客户端，Google 已按它发放登录权限。
export const ANTIGRAVITY_OAUTH_CLIENT: GoogleOAuthClientConfig = {
  clientId:
    "1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com",
  clientSecret: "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"
};

export interface GoogleAntigravityAdapterOptions extends ProviderEnvironmentOptions {
  oauthClient?: GoogleOAuthClientConfig;
  authBaseUrl?: string;
  tokenUrl?: string;
  userInfoUrl?: string;
  endpointUrl?: string;
  readSystemCredential?: () => Promise<string | undefined>;
}

export const ANTIGRAVITY_BASELINE_MODELS: readonly SubscriptionModelDefinition[] =
  [
    {
      id: "sub:google-antigravity:gemini-4-neon-high",
      provider: "google-antigravity",
      modelId: "gemini-4-neon-high",
      label: "Gemini 4 Neon (High)",
      description: "Antigravity 订阅主力 Gemini 4 平衡旗舰模型",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "high",
      thinkingLevelOptions: ["high"],
      contextWindow: 1_048_576,
      maxTokens: 262_144,
      recommended: true
    },
    {
      id: "sub:google-antigravity:gemini-4-hydrogen-high",
      provider: "google-antigravity",
      modelId: "gemini-4-hydrogen-high",
      label: "Gemini 4 Hydrogen (High)",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "high",
      thinkingLevelOptions: ["high"],
      contextWindow: 1_048_576,
      maxTokens: 262_144,
      recommended: false
    },
    {
      id: "sub:google-antigravity:gemini-4-carbon-high",
      provider: "google-antigravity",
      modelId: "gemini-4-carbon-high",
      label: "Gemini 4 Carbon (High)",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "high",
      thinkingLevelOptions: ["high"],
      contextWindow: 1_048_576,
      maxTokens: 262_144,
      recommended: false
    },
    {
      id: "sub:google-antigravity:claude-opus-5-5-high",
      provider: "google-antigravity",
      modelId: "claude-opus-5-5-high",
      label: "Claude Opus 5.5 (High)",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "high",
      thinkingLevelOptions: ["high"],
      contextWindow: 1_000_000,
      maxTokens: 128_000,
      recommended: false
    },
    {
      id: "sub:google-antigravity:claude-sonnet-5-5-high",
      provider: "google-antigravity",
      modelId: "claude-sonnet-5-5-high",
      label: "Claude Sonnet 5.5 (High)",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "high",
      thinkingLevelOptions: ["high"],
      contextWindow: 1_000_000,
      maxTokens: 128_000,
      recommended: false
    },
    {
      id: "sub:google-antigravity:gemini-3-flash",
      provider: "google-antigravity",
      modelId: "gemini-3-flash",
      label: "Gemini 3 Flash",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "medium",
      thinkingLevelOptions: ["minimal", "low", "medium", "high"],
      contextWindow: 1_048_576,
      maxTokens: 65_536,
      recommended: false
    },
    {
      id: "sub:google-antigravity:gemini-3.5-flash-lite",
      provider: "google-antigravity",
      modelId: "gemini-3.5-flash-lite",
      label: "Gemini 3.5 Flash Lite",
      api: "google-antigravity",
      baseUrl: ANTIGRAVITY_DEFAULT_ENDPOINT,
      reasoning: true,
      defaultThinkingLevel: "low",
      thinkingLevelOptions: ["minimal", "low", "medium", "high"],
      contextWindow: 1_048_576,
      maxTokens: 65_535,
      recommended: false
    }
  ];

interface DiscoveredAntigravityAccount {
  candidateId: string;
  displayName: string;
  email?: string;
  planTier?: string;
  sourceLabel: string;
  sourcePathHint: string;
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresAt?: string;
  projectId?: string;
  clientId?: string;
  clientSecret?: string;
}

function resolveAntigravityOAuthClient(
  options: GoogleAntigravityAdapterOptions,
  env: NodeJS.ProcessEnv,
  extra?: Record<string, string>
): GoogleOAuthClientConfig | undefined {
  return resolveGoogleOAuthClient(
    extra,
    options.oauthClient,
    googleOAuthClient(
      env.WRITER_GOOGLE_ANTIGRAVITY_CLIENT_ID,
      env.WRITER_GOOGLE_ANTIGRAVITY_CLIENT_SECRET
    ),
    googleOAuthClient(
      env.ANTIGRAVITY_OAUTH_CLIENT_ID,
      env.ANTIGRAVITY_OAUTH_CLIENT_SECRET
    ),
    ANTIGRAVITY_OAUTH_CLIENT
  );
}

function formatAntigravityTier(rawTier: unknown): string | undefined {
  const id = isRecord(rawTier)
    ? (nonEmptyString(rawTier.id) ?? nonEmptyString(rawTier.name))
    : nonEmptyString(rawTier);
  if (!id) return undefined;
  const lower = id.toLowerCase();
  if (lower.includes("ultra")) return "Ultra";
  if (lower.includes("pro") || lower.includes("standard")) return "Pro";
  if (lower.includes("free") || lower.includes("legacy")) return "Free";
  return id;
}

const ANTIGRAVITY_FAILOVER_STATUSES = new Set([429, 500, 502, 503, 504]);

function resolveAntigravityEndpoints(endpointUrl: string): string[] {
  const normalized = endpointUrl.replace(/\/+$/u, "");
  const defaults = GOOGLE_ANTIGRAVITY_FALLBACK_BASE_URLS.map((u) =>
    u.replace(/\/+$/u, "")
  );
  if (!defaults.includes(normalized)) return [normalized];
  return [normalized, ...defaults.filter((u) => u !== normalized)];
}

async function fetchAntigravityWithFallback(
  fetcher: SubscriptionFetcher,
  endpointUrl: string,
  pathSuffix: string,
  init: RequestInit
): Promise<Response> {
  const endpoints = resolveAntigravityEndpoints(endpointUrl);
  let lastError: unknown;
  for (let i = 0; i < endpoints.length; i += 1) {
    const root = endpoints[i]!;
    const hasNext = i + 1 < endpoints.length;
    try {
      const response = await fetcher(`${root}${pathSuffix}`, init);
      if (
        !response.ok &&
        hasNext &&
        ANTIGRAVITY_FAILOVER_STATUSES.has(response.status)
      ) {
        continue;
      }
      return response;
    } catch (error: unknown) {
      lastError = error;
      if (!hasNext) throw error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Google Antigravity 节点连接失败。");
}

function extractProjectFromOnboardResponse(raw: unknown): string | undefined {
  if (!isRecord(raw)) return undefined;
  const nested = isRecord(raw.response) ? raw.response : raw;
  return (
    nonEmptyString(nested.cloudaicompanionProject) ??
    (isRecord(nested.cloudaicompanionProject)
      ? nonEmptyString(nested.cloudaicompanionProject.id)
      : undefined)
  );
}

async function loadAntigravityCodeAssist(
  fetcher: SubscriptionFetcher,
  endpointUrl: string,
  accessToken: string,
  signal?: AbortSignal
): Promise<{ projectId?: string; planTier?: string }> {
  try {
    const metadata = {
      ideType: "ANTIGRAVITY",
      platform: "PLATFORM_UNSPECIFIED",
      pluginType: "GEMINI",
      ideName: "antigravity"
    };
    const response = await fetchAntigravityWithFallback(
      fetcher,
      endpointUrl,
      "/v1internal:loadCodeAssist",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
          "User-Agent": ANTIGRAVITY_HUB_USER_AGENT
        },
        body: JSON.stringify({
          metadata,
          mode: "FULL_ELIGIBILITY_CHECK"
        }),
        ...(signal ? { signal } : {})
      }
    );
    if (!response.ok) return {};
    const data = (await response.json()) as unknown;
    if (!isRecord(data)) return {};
    let projectId =
      nonEmptyString(data.cloudaicompanionProject) ??
      (isRecord(data.cloudaicompanionProject)
        ? nonEmptyString(data.cloudaicompanionProject.id)
        : undefined);
    const planTier =
      formatAntigravityTier(data.paidTier) ??
      formatAntigravityTier(data.currentTier);
    if (!projectId && Array.isArray(data.allowedTiers)) {
      const preferred =
        data.allowedTiers.find(
          (item) =>
            isRecord(item) && item.isDefault === true && nonEmptyString(item.id)
        ) ??
        data.allowedTiers.find(
          (item) => isRecord(item) && nonEmptyString(item.id)
        );
      const tierId = isRecord(preferred)
        ? nonEmptyString(preferred.id)
        : undefined;
      if (tierId) {
        try {
          const onboardRes = await fetchAntigravityWithFallback(
            fetcher,
            endpointUrl,
            "/v1internal:onboardUser",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
                Authorization: `Bearer ${accessToken}`,
                "User-Agent": ANTIGRAVITY_HUB_USER_AGENT
              },
              body: JSON.stringify({
                tierId,
                metadata
              }),
              ...(signal ? { signal } : {})
            }
          );
          if (onboardRes.ok) {
            let onboardData = (await onboardRes.json()) as unknown;
            projectId = extractProjectFromOnboardResponse(onboardData);
            let attempts = 0;
            while (
              !projectId &&
              isRecord(onboardData) &&
              onboardData.done === false &&
              nonEmptyString(onboardData.name) &&
              attempts < 5
            ) {
              attempts += 1;
              await sleepWithAbort(300, signal);
              const opName = String(onboardData.name).replace(/^\/+/u, "");
              const pollRes = await fetchAntigravityWithFallback(
                fetcher,
                endpointUrl,
                `/v1internal/${opName}`,
                {
                  method: "GET",
                  headers: {
                    Accept: "application/json",
                    Authorization: `Bearer ${accessToken}`,
                    "User-Agent": ANTIGRAVITY_HUB_USER_AGENT
                  },
                  ...(signal ? { signal } : {})
                }
              );
              if (!pollRes.ok) break;
              onboardData = (await pollRes.json()) as unknown;
              projectId = extractProjectFromOnboardResponse(onboardData);
            }
          }
        } catch {
          // Best-effort onboarding.
        }
      }
    }
    return {
      ...(projectId ? { projectId } : {}),
      ...(planTier ? { planTier } : {})
    };
  } catch {
    return {};
  }
}

async function readBase64KeyFile(
  filePath: string
): Promise<Buffer | undefined> {
  try {
    const raw = (await readFile(filePath, "utf8")).trim();
    if (!raw) return undefined;
    const buf = Buffer.from(raw, "base64");
    return buf.length === 32 ? buf : undefined;
  } catch {
    return undefined;
  }
}

async function unwrapCockpitAccountRecord(
  raw: Record<string, unknown>,
  envelopeKey: Buffer | undefined,
  legacyTokenKey: Buffer | undefined
): Promise<Record<string, unknown> | undefined> {
  // 1. Cockpit-Tools v1 full-file AES-256-GCM envelope (secure-account-storage.key)
  if (
    typeof raw.nonce === "string" &&
    typeof raw.ciphertext === "string" &&
    (raw.version === 1 || raw.algorithm === "AES-256-GCM")
  ) {
    const kind = nonEmptyString(raw.kind);
    if (kind && kind !== "antigravity") return undefined;
    if (!envelopeKey) return undefined;
    const decryptedText = await decryptAes256GcmReadOnly(
      envelopeKey,
      Buffer.from(raw.nonce, "base64"),
      Buffer.from(raw.ciphertext, "base64")
    );
    if (!decryptedText) return undefined;
    try {
      const parsed = JSON.parse(decryptedText) as unknown;
      return isRecord(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  // 2. Cockpit-Tools legacy token_encrypted field (account-token.key, format v1:<nonce>:<cipher>)
  if (
    !isRecord(raw.token) &&
    typeof raw.token_encrypted === "string" &&
    legacyTokenKey
  ) {
    const parts = raw.token_encrypted.trim().split(":");
    if (parts.length === 3 && parts[0] === "v1" && parts[1] && parts[2]) {
      const decryptedToken = await decryptAes256GcmReadOnly(
        legacyTokenKey,
        Buffer.from(parts[1], "base64"),
        Buffer.from(parts[2], "base64")
      );
      if (decryptedToken) {
        try {
          const parsedToken = JSON.parse(decryptedToken) as unknown;
          if (isRecord(parsedToken)) {
            return { ...raw, token: parsedToken };
          }
        } catch {
          return raw;
        }
      }
    }
  }

  return raw;
}

function extractAntigravityStateDbCandidate(
  items: Record<string, string | Uint8Array>,
  candidateId: string,
  dbPath: string,
  homeDir: string,
  nowMs: number
): DiscoveredAntigravityAccount | undefined {
  const authStatusRaw = items.antigravityAuthStatus;
  if (typeof authStatusRaw === "string" && authStatusRaw.trim()) {
    try {
      const parsed = JSON.parse(authStatusRaw) as unknown;
      if (isRecord(parsed)) {
        const candidate = parseAntigravityEntry(
          parsed,
          candidateId,
          "Antigravity IDE 本地登录态",
          dbPath,
          homeDir,
          nowMs
        );
        if (candidate) return candidate;
      }
    } catch {
      // Fall through to binary protobuf inspection.
    }
  }
  const syncRaw = items["jetskiStateSync.agentManagerInitState"];
  if (!syncRaw) return undefined;
  const rawBuffer =
    typeof syncRaw === "string"
      ? Buffer.from(syncRaw, "base64")
      : Buffer.from(syncRaw);
  const text = rawBuffer.toString("latin1");
  const refreshMatch = /1\/\/[0-9A-Za-z_-]{20,}/u.exec(text);
  const accessMatch = /ya29\.[0-9A-Za-z._-]{20,}/u.exec(text);
  const emailMatch = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/u.exec(
    text
  );
  const refreshToken = refreshMatch?.[0];
  const accessToken = accessMatch?.[0];
  if (!refreshToken && !accessToken) return undefined;
  const email = emailMatch?.[0];
  return {
    candidateId,
    displayName: email ?? "Antigravity IDE 账号",
    ...(email ? { email } : {}),
    sourceLabel: "Antigravity IDE 本地数据库",
    sourcePathHint: maskPathHint(dbPath, homeDir),
    accessToken: accessToken ?? "",
    ...(refreshToken ? { refreshToken } : {})
  };
}

function parseAntigravityEntry(
  raw: Record<string, unknown>,
  candidateId: string,
  sourceLabel: string,
  filePath: string,
  homeDir: string,
  nowMs: number
): DiscoveredAntigravityAccount | undefined {
  const tokenObj = isRecord(raw.token) ? raw.token : raw;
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
    nonEmptyString(raw.id_token) ??
    nonEmptyString(raw.idToken);
  const jwt = decodeJwtPayload(idToken);
  const email =
    nonEmptyString(raw.email) ??
    nonEmptyString(raw.id_token_email) ??
    nonEmptyString(tokenObj.email) ??
    nonEmptyString(jwt?.email);
  const displayName =
    nonEmptyString(raw.name) ??
    nonEmptyString(raw.displayName) ??
    nonEmptyString(jwt?.name) ??
    email ??
    "Antigravity 账号";
  const expiresAt =
    toIsoExpiry(tokenObj.expiry, nowMs) ??
    toIsoExpiry(tokenObj.expiry_timestamp, nowMs) ??
    toIsoExpiry(tokenObj.expiry_date, nowMs) ??
    toIsoExpiry(tokenObj.expires_at, nowMs) ??
    toIsoExpiry(tokenObj.expiresAt, nowMs);
  const projectId =
    nonEmptyString(tokenObj.project_id) ??
    nonEmptyString(tokenObj.projectId) ??
    nonEmptyString(raw.project_id) ??
    nonEmptyString(raw.projectId);
  const planTier =
    formatAntigravityTier(raw.subscription_tier) ??
    formatAntigravityTier(raw.plan_tier) ??
    formatAntigravityTier(raw.tier);
  const clientId =
    nonEmptyString(tokenObj.client_id) ?? nonEmptyString(raw.client_id);
  const clientSecret =
    nonEmptyString(tokenObj.client_secret) ?? nonEmptyString(raw.client_secret);

  return {
    candidateId,
    displayName,
    ...(email ? { email } : {}),
    ...(planTier ? { planTier } : {}),
    sourceLabel,
    sourcePathHint: maskPathHint(filePath, homeDir),
    accessToken: accessToken ?? "",
    ...(refreshToken ? { refreshToken } : {}),
    ...(idToken ? { idToken } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(projectId ? { projectId } : {}),
    ...(clientId ? { clientId } : {}),
    ...(clientSecret ? { clientSecret } : {})
  };
}

async function listJsonFilesSafely(dirPath: string): Promise<string[]> {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => resolveHomeSubpath(dirPath, entry.name));
  } catch {
    return [];
  }
}

async function fetchAntigravityQuotaSummaryBuckets(
  fetcher: SubscriptionFetcher,
  endpointUrl: string,
  accessToken: string,
  projectId?: string,
  signal?: AbortSignal
): Promise<SubscriptionQuotaBucket[]> {
  try {
    const response = await fetchAntigravityWithFallback(
      fetcher,
      endpointUrl,
      "/v1internal:retrieveUserQuotaSummary",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
          "User-Agent": ANTIGRAVITY_HUB_USER_AGENT
        },
        body: JSON.stringify(projectId ? { project: projectId } : {}),
        ...(signal ? { signal } : {})
      }
    );
    if (!response.ok) return [];
    const data = (await response.json()) as unknown;
    if (!isRecord(data)) return [];
    const rawBuckets: Array<{ groupLabel?: string; item: unknown }> = [];
    if (Array.isArray(data.groups)) {
      for (const group of data.groups) {
        if (isRecord(group) && Array.isArray(group.buckets)) {
          const groupLabel =
            nonEmptyString(group.displayName) ??
            nonEmptyString(group.groupName) ??
            nonEmptyString(group.title);
          for (const item of group.buckets) {
            rawBuckets.push({
              ...(groupLabel ? { groupLabel } : {}),
              item
            });
          }
        }
      }
    } else if (Array.isArray(data.buckets)) {
      for (const item of data.buckets) {
        rawBuckets.push({ item });
      }
    }
    const buckets: SubscriptionQuotaBucket[] = [];
    const seen = new Set<string>();
    for (const { groupLabel, item } of rawBuckets) {
      if (!isRecord(item)) continue;
      const bucketId =
        nonEmptyString(item.bucketId) ?? nonEmptyString(item.modelId);
      if (!bucketId || seen.has(bucketId)) continue;
      seen.add(bucketId);
      const baseLabel = nonEmptyString(item.displayName) ?? bucketId;
      const inferredFamily =
        groupLabel ??
        (/^gemini[-:]/iu.test(bucketId)
          ? "Gemini"
          : /^(?:claude|3p)[-:]/iu.test(bucketId)
            ? "Claude"
            : undefined);
      const label =
        inferredFamily &&
        !baseLabel.toLowerCase().includes(inferredFamily.toLowerCase())
          ? `${inferredFamily} · ${baseLabel}`
          : baseLabel;
      const fraction =
        typeof item.remainingFraction === "number" &&
        Number.isFinite(item.remainingFraction)
          ? Math.min(1, Math.max(0, item.remainingFraction))
          : undefined;
      const resetsAt = toIsoExpiry(item.resetTime);
      buckets.push({
        id: bucketId.slice(0, 80),
        label,
        ...(fraction !== undefined ? { remainingPercent: fraction * 100 } : {}),
        ...(resetsAt ? { resetsAt } : {})
      });
    }
    return buckets;
  } catch {
    return [];
  }
}

async function fetchAntigravityModelsAndQuota(
  fetcher: SubscriptionFetcher,
  endpointUrl: string,
  accessToken: string,
  projectId?: string,
  signal?: AbortSignal
): Promise<{
  buckets: SubscriptionQuotaBucket[];
  models: SubscriptionModelDefinition[];
}> {
  const response = await fetchAntigravityWithFallback(
    fetcher,
    endpointUrl,
    "/v1internal:fetchAvailableModels",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": ANTIGRAVITY_HUB_USER_AGENT
      },
      body: JSON.stringify(projectId ? { project: projectId } : {}),
      ...(signal ? { signal } : {})
    }
  );
  if (!response.ok) {
    throwHttpSubscriptionError(response.status, "Google Antigravity");
  }
  const data = (await response.json()) as unknown;
  if (!isRecord(data) || !isRecord(data.models)) {
    throw new SubscriptionError(
      "subscriptions.models_unavailable",
      "上游未返回模型目录，请稍后重试。"
    );
  }
  const buckets: SubscriptionQuotaBucket[] = [];
  const models: SubscriptionModelDefinition[] = [];
  const menuIds = new Set<string>();
  for (const sort of Array.isArray(data.agentModelSorts)
    ? data.agentModelSorts
    : []) {
    if (!isRecord(sort) || !Array.isArray(sort.groups)) continue;
    for (const group of sort.groups) {
      if (!isRecord(group) || !Array.isArray(group.modelIds)) continue;
      for (const id of group.modelIds) {
        if (
          typeof id === "string" &&
          Object.hasOwn(data.models, id) &&
          isRecord(data.models[id])
        ) {
          menuIds.add(id);
        }
      }
    }
  }
  const defaultId = nonEmptyString(data.defaultAgentModelId);
  if (
    menuIds.size &&
    defaultId &&
    Object.hasOwn(data.models, defaultId) &&
    isRecord(data.models[defaultId])
  ) {
    menuIds.add(defaultId);
  }
  const otherUses = new Set([
    ...(Array.isArray(data.imageGenerationModelIds)
      ? data.imageGenerationModelIds
      : []),
    ...(Array.isArray(data.audioTranscriptionModelIds)
      ? data.audioTranscriptionModelIds
      : [])
  ]);

  // Standalone Gemini 3 Flash / Flash-Lite models are recommended chat models
  // in data.models even when omitted from agentModelSorts flagship groups.
  if (menuIds.size > 0) {
    for (const [id, rawInfo] of Object.entries(data.models)) {
      if (
        !menuIds.has(id) &&
        !otherUses.has(id) &&
        /^gemini-3(?:\.\d+)?-flash(?:-lite)?$/iu.test(id) &&
        isRecord(rawInfo) &&
        rawInfo.recommended === true &&
        Boolean(nonEmptyString(rawInfo.displayName))
      ) {
        menuIds.add(id);
      }
    }
  }

  const candidateIds = menuIds.size
    ? [...menuIds]
    : Object.keys(data.models).filter(
        (id) =>
          !otherUses.has(id) &&
          !/^tab[_-]|[-_](?:image|embedding)(?:[-_]|$)|-tiered(?:-|$)/iu.test(
            id
          )
      );

  const canonicalLabels = new Set<string>();
  for (const id of candidateIds) {
    if (/^gemini-2\.5-flash/iu.test(id)) continue;
    const info = data.models[id];
    const displayName = isRecord(info)
      ? nonEmptyString(info.displayName)
      : undefined;
    if (displayName) canonicalLabels.add(displayName);
  }

  for (const modelId of candidateIds) {
    if (otherUses.has(modelId) || /^tab[_-]|-tiered(?:-|$)/iu.test(modelId)) {
      continue;
    }
    const rawInfo = data.models[modelId];
    if (
      !isRecord(rawInfo) ||
      rawInfo.disabled === true ||
      modelId.endsWith("-disabled")
    ) {
      continue;
    }
    const displayName = nonEmptyString(rawInfo.displayName);
    if (
      /^gemini-2\.5-flash/iu.test(modelId) &&
      displayName &&
      canonicalLabels.has(displayName)
    ) {
      continue;
    }
    const quota = isRecord(rawInfo.quotaInfo) ? rawInfo.quotaInfo : undefined;
    if (quota) {
      const fraction =
        typeof quota.remainingFraction === "number" &&
        Number.isFinite(quota.remainingFraction)
          ? Math.min(1, Math.max(0, quota.remainingFraction))
          : undefined;
      const resetsAt = toIsoExpiry(quota.resetTime);
      buckets.push({
        id: modelId.slice(0, 80),
        label: displayName ?? modelId,
        ...(fraction !== undefined ? { remainingPercent: fraction * 100 } : {}),
        ...(resetsAt ? { resetsAt } : {})
      });
    }
    const id = `sub:google-antigravity:${modelId.toLowerCase()}`;
    if (id.length <= 120) {
      const baseline = ANTIGRAVITY_BASELINE_MODELS.find(
        (model) => model.modelId === modelId
      );
      const contextWindow = ModelContextWindowSchema.safeParse(
        rawInfo.maxInputTokens ?? rawInfo.contextWindow ?? rawInfo.maxTokens
      );
      const maxTokens = ModelMaxTokensSchema.safeParse(rawInfo.maxOutputTokens);
      const reasoning =
        typeof rawInfo.supportsThinking === "boolean"
          ? rawInfo.supportsThinking
          : (baseline?.reasoning ?? false);
      const tier = reasoning
        ? /-(low|medium|high|xhigh)$/u.exec(modelId)?.[1]
        : undefined;
      models.push({
        ...baseline,
        id,
        provider: "google-antigravity",
        modelId,
        label: displayName ?? baseline?.label ?? modelId,
        api: "google-antigravity",
        baseUrl: endpointUrl,
        reasoning,
        defaultThinkingLevel: reasoning
          ? (tier ?? baseline?.defaultThinkingLevel ?? "medium")
          : "off",
        ...(tier ? { thinkingLevelOptions: [tier] } : {}),
        ...(contextWindow.success ? { contextWindow: contextWindow.data } : {}),
        ...(maxTokens.success ? { maxTokens: maxTokens.data } : {}),
        recommended: defaultId
          ? modelId === defaultId
          : (baseline?.recommended ?? false)
      });
    }
  }
  if (models.length && !models.some((model) => model.recommended)) {
    const preferred = models[0]!;
    preferred.recommended = true;
  }
  if (!models.length) {
    throw new SubscriptionError(
      "subscriptions.models_unavailable",
      "上游没有返回可用的对话模型。"
    );
  }
  return { buckets, models };
}

function isTokenMissingOrExpired(
  accessToken: string | undefined,
  expiresAt: string | undefined,
  nowMs: number
): boolean {
  if (!accessToken || accessToken === "pending-refresh") return true;
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  return Number.isFinite(parsed) && parsed <= nowMs + 60_000;
}

export function createGoogleAntigravityAdapter(
  options: GoogleAntigravityAdapterOptions = {}
): SubscriptionProviderAdapter {
  const ctx = resolveAdapterContext(options);
  const authBaseUrl = options.authBaseUrl ?? GOOGLE_AUTH_URL;
  const tokenUrl = options.tokenUrl ?? GOOGLE_TOKEN_URL;
  const userInfoUrl = options.userInfoUrl ?? GOOGLE_USERINFO_URL;
  const endpointUrl = options.endpointUrl ?? ANTIGRAVITY_DEFAULT_ENDPOINT;
  const meta = DEFAULT_SUBSCRIPTION_PROVIDER_METADATA["google-antigravity"];

  const scanDiscovered = async (): Promise<DiscoveredAntigravityAccount[]> => {
    const discovered: DiscoveredAntigravityAccount[] = [];
    const seen = new Set<string>();
    const addCandidate = (
      candidate: DiscoveredAntigravityAccount | undefined
    ) => {
      if (!candidate) return;
      const dedupeKey =
        candidate.email?.toLowerCase() ??
        candidate.refreshToken ??
        candidate.candidateId;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      discovered.push(candidate);
    };

    // 1. OS System Credential Manager (Antigravity 2.0 primary store: gemini:antigravity)
    const osCredReader =
      options.readSystemCredential ??
      (shouldProbeRealSystemKeychain(options.homeDir)
        ? () =>
            readOsGenericCredentialReadOnly(ANTIGRAVITY_OS_CREDENTIAL_TARGETS)
        : undefined);
    if (osCredReader) {
      const rawOsCred = await osCredReader();
      if (rawOsCred) {
        try {
          const parsed = JSON.parse(rawOsCred) as unknown;
          if (isRecord(parsed)) {
            addCandidate(
              parseAntigravityEntry(
                parsed,
                "antigravity:os:keychain",
                "Antigravity 系统凭据管理器",
                "system-keychain://gemini:antigravity",
                ctx.homeDir,
                ctx.now()
              )
            );
          }
        } catch {
          // Ignore malformed keychain payload.
        }
      }
    }

    // 2. Antigravity 2.0 Desktop fallback & Antigravity CLI (agy) token files
    const standaloneTokenPaths = [
      {
        path: resolveHomeSubpath(
          ctx.homeDir,
          ".gemini",
          "jetski-standalone-oauth-token"
        ),
        id: "antigravity:jetski:standalone",
        label: "Antigravity 本地登录凭证"
      },
      {
        path: resolveHomeSubpath(
          ctx.homeDir,
          ".gemini",
          "antigravity-cli",
          "antigravity-oauth-token"
        ),
        id: "antigravity:cli:oauth-token",
        label: "Antigravity CLI (agy) 本地凭证"
      }
    ];
    for (const item of standaloneTokenPaths) {
      const raw = await readJsonFileReadOnly(item.path);
      if (!isRecord(raw)) continue;
      addCandidate(
        parseAntigravityEntry(
          raw,
          item.id,
          item.label,
          item.path,
          ctx.homeDir,
          ctx.now()
        )
      );
    }

    // 3. Cockpit-Tools directories (plaintext + AES-256-GCM encrypted account vault)
    const cockpitDirs = [
      {
        dir: resolveHomeSubpath(ctx.homeDir, ".cockpit_tools"),
        label: "Cockpit-Tools 本地账号"
      },
      {
        dir: resolveHomeSubpath(ctx.homeDir, ".antigravity_cockpit"),
        label: "Antigravity Cockpit 本地账号"
      },
      {
        dir: resolveHomeSubpath(ctx.homeDir, ".antigravity_tools"),
        label: "Antigravity / Cockpit-Tools"
      }
    ];
    for (const { dir: cockpitDir, label: sourceLabel } of cockpitDirs) {
      const [envelopeKey, legacyTokenKey, cockpitIndex, perAccountFiles] =
        await Promise.all([
          readBase64KeyFile(
            resolveHomeSubpath(cockpitDir, "secure-account-storage.key")
          ),
          readBase64KeyFile(
            resolveHomeSubpath(cockpitDir, "account-token.key")
          ),
          readJsonFileReadOnly(resolveHomeSubpath(cockpitDir, "accounts.json")),
          listJsonFilesSafely(resolveHomeSubpath(cockpitDir, "accounts"))
        ]);

      const cockpitIndexPath = resolveHomeSubpath(cockpitDir, "accounts.json");
      const indexList = Array.isArray(cockpitIndex)
        ? cockpitIndex
        : isRecord(cockpitIndex) && Array.isArray(cockpitIndex.accounts)
          ? cockpitIndex.accounts
          : [];
      for (let index = 0; index < indexList.length; index += 1) {
        const entry = indexList[index];
        if (!isRecord(entry)) continue;
        const unwrapped = await unwrapCockpitAccountRecord(
          entry,
          envelopeKey,
          legacyTokenKey
        );
        if (!unwrapped) continue;
        const id = nonEmptyString(unwrapped.id) ?? String(index);
        addCandidate(
          parseAntigravityEntry(
            unwrapped,
            `antigravity:cockpit:${id}`,
            sourceLabel,
            cockpitIndexPath,
            ctx.homeDir,
            ctx.now()
          )
        );
      }

      for (const filePath of perAccountFiles) {
        const raw = await readJsonFileReadOnly(filePath);
        if (!isRecord(raw)) continue;
        const unwrapped = await unwrapCockpitAccountRecord(
          raw,
          envelopeKey,
          legacyTokenKey
        );
        if (!unwrapped) continue;
        const id =
          nonEmptyString(unwrapped.id) ??
          nonEmptyString(unwrapped.email) ??
          filePath.split(/[/\\]/u).pop()!;
        addCandidate(
          parseAntigravityEntry(
            unwrapped,
            `antigravity:file:${id}`,
            sourceLabel,
            filePath,
            ctx.homeDir,
            ctx.now()
          )
        );
      }
    }

    // 4. Antigravity IDE / Antigravity state.vscdb databases
    const ideAppNames = ["Antigravity IDE", "Antigravity"] as const;
    const ideDbEntries: Array<{ path: string; id: string }> = [];
    for (const appName of ideAppNames) {
      const slug = appName === "Antigravity IDE" ? "ide-v2" : "ide";
      if (ctx.env.APPDATA) {
        ideDbEntries.push({
          path: resolveHomeSubpath(
            ctx.env.APPDATA,
            appName,
            "User",
            "globalStorage",
            "state.vscdb"
          ),
          id: `antigravity:${slug}:state-db`
        });
      }
      ideDbEntries.push(
        {
          path: resolveHomeSubpath(
            ctx.homeDir,
            "Library",
            "Application Support",
            appName,
            "User",
            "globalStorage",
            "state.vscdb"
          ),
          id: `antigravity:${slug}:state-db`
        },
        {
          path: resolveHomeSubpath(
            ctx.homeDir,
            ".config",
            appName,
            "User",
            "globalStorage",
            "state.vscdb"
          ),
          id: `antigravity:${slug}:state-db`
        }
      );
    }
    for (const dbEntry of ideDbEntries) {
      const rows = await readSqliteRawItemsReadOnly(dbEntry.path, [
        "antigravityAuthStatus",
        "jetskiStateSync.agentManagerInitState"
      ]);
      if (!rows) continue;
      addCandidate(
        extractAntigravityStateDbCandidate(
          rows,
          dbEntry.id,
          dbEntry.path,
          ctx.homeDir,
          ctx.now()
        )
      );
    }

    // 5. Legacy Antigravity JSON files
    const legacyPaths = [
      resolveHomeSubpath(
        ctx.homeDir,
        ".gemini",
        "antigravity",
        "oauth_creds.json"
      ),
      resolveHomeSubpath(
        ctx.homeDir,
        ".config",
        "antigravity",
        "oauth_creds.json"
      )
    ];
    for (const filePath of legacyPaths) {
      const raw = await readJsonFileReadOnly(filePath);
      if (!isRecord(raw)) continue;
      addCandidate(
        parseAntigravityEntry(
          raw,
          "antigravity:local:default",
          "Antigravity 本地凭证",
          filePath,
          ctx.homeDir,
          ctx.now()
        )
      );
    }

    return discovered;
  };

  const hydrateImportedAntigravityCredential = async (
    target: {
      displayName: string;
      email?: string;
      planTier?: string;
      accessToken: string;
      refreshToken?: string;
      idToken?: string;
      expiresAt?: string;
      projectId?: string;
      clientId?: string;
      clientSecret?: string;
    },
    source: "local_import" | "manual_token",
    requireLiveRefreshWhenExpired: boolean
  ): Promise<ImportedAccountResult> => {
    let accessToken = target.accessToken;
    let refreshToken = target.refreshToken;
    let expiresAt = target.expiresAt;
    let projectId = target.projectId;
    let planTier = target.planTier;
    let email =
      target.email ?? nonEmptyString(decodeJwtPayload(target.idToken)?.email);
    let displayName = target.displayName;

    const needsRefresh = isTokenMissingOrExpired(
      accessToken,
      expiresAt,
      ctx.now()
    );
    if (needsRefresh && refreshToken) {
      try {
        const refreshed = await adapter.refreshSecret(
          {
            id: "import_probe",
            provider: "google-antigravity",
            displayName,
            source,
            isPrimary: true,
            enabled: true,
            status: "active",
            consecutiveRateLimits: 0,
            quotaBuckets: [],
            createdAt: new Date(ctx.now()).toISOString()
          },
          {
            accessToken: "pending-refresh",
            refreshToken,
            extra: {
              endpoint: endpointUrl,
              ...(projectId ? { projectId } : {}),
              ...(target.clientId ? { oauthClientId: target.clientId } : {}),
              ...(target.clientSecret
                ? { oauthClientSecret: target.clientSecret }
                : {})
            }
          }
        );
        accessToken = refreshed.accessToken;
        refreshToken = refreshed.refreshToken ?? refreshToken;
        expiresAt = refreshed.expiresAt ?? expiresAt;
        projectId = refreshed.extra?.projectId ?? projectId;
      } catch (error) {
        if (requireLiveRefreshWhenExpired) throw error;
      }
    }

    const hasUsableToken = !isTokenMissingOrExpired(
      accessToken,
      expiresAt,
      ctx.now()
    );
    if (hasUsableToken) {
      const profileSignal = AbortSignal.timeout(15_000);
      if (!email) {
        try {
          const userResp = await ctx.fetcher(userInfoUrl, {
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`
            },
            signal: profileSignal
          });
          if (userResp.ok) {
            const info = (await userResp.json()) as unknown;
            if (isRecord(info)) {
              email = nonEmptyString(info.email) ?? email;
              displayName = nonEmptyString(info.name) ?? email ?? displayName;
            }
          }
        } catch {
          // Best-effort profile lookup.
        }
      }
      if (!projectId || !planTier) {
        const codeAssist = await loadAntigravityCodeAssist(
          ctx.fetcher,
          endpointUrl,
          accessToken,
          profileSignal
        );
        projectId = projectId ?? codeAssist.projectId;
        planTier = planTier ?? codeAssist.planTier;
      }
    }

    const extra: Record<string, string> = {
      endpoint: endpointUrl,
      ...(projectId ? { projectId } : {}),
      ...(target.clientId ? { oauthClientId: target.clientId } : {}),
      ...(target.clientSecret ? { oauthClientSecret: target.clientSecret } : {})
    };

    return {
      displayName: displayName || email || "Antigravity 账号",
      ...(email ? { email } : {}),
      ...(planTier ? { planTier } : {}),
      source,
      secret: {
        accessToken: accessToken || "pending-refresh",
        ...(refreshToken ? { refreshToken } : {}),
        ...(target.idToken ? { idToken: target.idToken } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        extra
      }
    };
  };

  const adapter: SubscriptionProviderAdapter = {
    id: "google-antigravity",
    quotaIncludesModels: true,
    meta,

    async startAuth(authCtx: AuthFlowContext): Promise<AuthFlowHandle> {
      const client = resolveAntigravityOAuthClient(options, ctx.env);
      if (!client) {
        throw new SubscriptionError(
          "subscriptions.oauth_client_not_configured",
          "此版本暂未启用 Google Antigravity 浏览器登录，可通过「导入本机」接入已有账号。"
        );
      }
      const pkce = generatePkcePair();
      const state = generateOAuthState();
      const loopback = await ctx.startLoopback({
        state,
        callbackPath: "/oauth-callback",
        signal: authCtx.signal
      });

      const authUrl = new URL(authBaseUrl);
      authUrl.searchParams.set("client_id", client.clientId);
      authUrl.searchParams.set("redirect_uri", loopback.redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", ANTIGRAVITY_SCOPES);
      authUrl.searchParams.set("code_challenge", pkce.codeChallenge);
      authUrl.searchParams.set(
        "code_challenge_method",
        pkce.codeChallengeMethod
      );
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("access_type", "offline");
      authUrl.searchParams.set("prompt", "select_account consent");
      authUrl.searchParams.set("include_granted_scopes", "true");

      const verificationUri = authUrl.toString();
      await authCtx.openExternalUrl(verificationUri);

      const completion = (async (): Promise<ImportedAccountResult> => {
        const callback = await loopback.waitForCallback;
        const body = new URLSearchParams({
          client_id: client.clientId,
          code: callback.code,
          code_verifier: pkce.codeVerifier,
          grant_type: "authorization_code",
          redirect_uri: loopback.redirectUri
        });
        if (client.clientSecret) {
          body.set("client_secret", client.clientSecret);
        }
        const tokenData = await exchangeGoogleLoginCode(
          authCtx,
          ctx.fetcher,
          tokenUrl,
          body,
          { "User-Agent": ANTIGRAVITY_OAUTH_USER_AGENT }
        );
        const profileSignal = AbortSignal.any([
          authCtx.signal,
          AbortSignal.timeout(15_000)
        ]);
        const accessToken = tokenData.access_token as string;
        const refreshToken = nonEmptyString(tokenData.refresh_token);
        const expiresAt = toIsoExpiry(tokenData.expires_in, ctx.now());

        let email = nonEmptyString(
          decodeJwtPayload(nonEmptyString(tokenData.id_token))?.email
        );
        let displayName = email ?? "Antigravity 账号";
        try {
          const userResp = await ctx.fetcher(userInfoUrl, {
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${accessToken}`
            },
            signal: profileSignal
          });
          if (userResp.ok) {
            const info = (await userResp.json()) as unknown;
            if (isRecord(info)) {
              email = nonEmptyString(info.email) ?? email;
              displayName = nonEmptyString(info.name) ?? email ?? displayName;
            }
          }
        } catch {
          // Best-effort profile lookup.
        }

        const codeAssist = await loadAntigravityCodeAssist(
          ctx.fetcher,
          endpointUrl,
          accessToken,
          profileSignal
        );

        return {
          displayName,
          ...(email ? { email } : {}),
          ...(codeAssist.planTier ? { planTier: codeAssist.planTier } : {}),
          source: "oauth",
          secret: {
            accessToken,
            ...(refreshToken ? { refreshToken } : {}),
            ...(expiresAt ? { expiresAt } : {}),
            extra: {
              endpoint: endpointUrl,
              ...(codeAssist.projectId
                ? { projectId: codeAssist.projectId }
                : {}),
              oauthClientId: client.clientId,
              ...(client.clientSecret
                ? { oauthClientSecret: client.clientSecret }
                : {})
            }
          }
        };
      })();

      return {
        method: "oauth",
        verificationUri,
        completion,
        cancel: () => loopback.close(),
        ...(loopback.submitManualCallback
          ? {
              submitManualCallback: (rawInput: string) =>
                loopback.submitManualCallback?.(rawInput)
            }
          : {})
      };
    },

    async scanLocalCandidates(): Promise<LocalCredentialCandidate[]> {
      const items = await scanDiscovered();
      return items.map((item) => ({
        candidateId: item.candidateId,
        provider: "google-antigravity",
        displayName: item.displayName,
        ...(item.email ? { email: item.email } : {}),
        sourceLabel: item.sourceLabel,
        sourcePathHint: item.sourcePathHint
      }));
    },

    async importLocalCandidate(
      candidateId: string
    ): Promise<ImportedAccountResult> {
      const items = await scanDiscovered();
      const target = items.find((item) => item.candidateId === candidateId);
      if (!target) {
        throw new SubscriptionError(
          "subscriptions.candidate_not_found",
          "未在本机找到指定的 Antigravity / Cockpit-Tools 凭证。"
        );
      }
      return hydrateImportedAntigravityCredential(
        target,
        "local_import",
        false
      );
    },

    async importManualToken(
      input: ManualTokenImportInput
    ): Promise<ImportedAccountResult> {
      const parsed = parseManualGoogleAuthInput(input.token, ctx.now());
      const refreshToken =
        nonEmptyString(input.refreshToken) ?? parsed?.refreshToken;
      const accessToken = parsed?.accessToken ?? "";
      if (!accessToken && !refreshToken) {
        throw new SubscriptionError(
          "subscriptions.invalid_manual_token",
          "请输入有效的 Google Refresh Token（1//...）、Access Token（ya29...）或 Antigravity / Cockpit-Tools 凭证 JSON。"
        );
      }
      const email = nonEmptyString(input.email) ?? parsed?.email;
      const displayName =
        nonEmptyString(input.displayName) ??
        parsed?.displayName ??
        email ??
        "Antigravity 账号";
      const formattedTier = formatAntigravityTier(parsed?.planTier);
      return hydrateImportedAntigravityCredential(
        {
          displayName,
          ...(email ? { email } : {}),
          ...(formattedTier ? { planTier: formattedTier } : {}),
          accessToken,
          ...(refreshToken ? { refreshToken } : {}),
          ...(parsed?.idToken ? { idToken: parsed.idToken } : {}),
          ...(parsed?.expiresAt ? { expiresAt: parsed.expiresAt } : {}),
          ...(parsed?.projectId ? { projectId: parsed.projectId } : {}),
          ...(parsed?.clientId ? { clientId: parsed.clientId } : {}),
          ...(parsed?.clientSecret ? { clientSecret: parsed.clientSecret } : {})
        },
        "manual_token",
        true
      );
    },

    async refreshSecret(
      _account: StoredAccountRecord,
      secret: StoredAccountSecret,
      signal?: AbortSignal
    ): Promise<StoredAccountSecret> {
      if (!secret.refreshToken) {
        throw new SubscriptionError(
          "subscriptions.secret_refresh_failed",
          "当前 Antigravity 账号缺少刷新令牌，请重新导入或登录。"
        );
      }
      const client = resolveAntigravityOAuthClient(
        options,
        ctx.env,
        secret.extra
      );
      if (!client) {
        throw new SubscriptionError(
          "subscriptions.secret_refresh_failed",
          "未配置 Google Antigravity OAuth 客户端参数，无法刷新令牌。"
        );
      }
      const body = new URLSearchParams({
        client_id: client.clientId,
        refresh_token: secret.refreshToken,
        grant_type: "refresh_token"
      });
      if (client.clientSecret) {
        body.set("client_secret", client.clientSecret);
      }
      const response = await ctx.fetcher(tokenUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": ANTIGRAVITY_OAUTH_USER_AGENT
        },
        body,
        ...(signal ? { signal } : {})
      });
      if (!response.ok) {
        throwHttpSubscriptionError(response.status, "Google Antigravity");
      }
      const data = (await response.json()) as unknown;
      if (!isRecord(data) || !nonEmptyString(data.access_token)) {
        throw new SubscriptionError(
          "subscriptions.secret_refresh_failed",
          "Antigravity 刷新令牌响应缺少访问令牌。"
        );
      }
      const nextAccessToken = data.access_token as string;
      const nextExpiresAt =
        toIsoExpiry(data.expires_in, ctx.now()) ?? secret.expiresAt;
      let nextExtra = secret.extra;
      if (!secret.extra?.projectId) {
        const targetEndpoint = secret.extra?.endpoint ?? endpointUrl;
        const metaResult = await loadAntigravityCodeAssist(
          ctx.fetcher,
          targetEndpoint,
          nextAccessToken,
          signal
        );
        if (metaResult.projectId) {
          nextExtra = {
            ...(secret.extra ?? {}),
            projectId: metaResult.projectId
          };
        }
      }
      return {
        ...secret,
        accessToken: nextAccessToken,
        refreshToken: nonEmptyString(data.refresh_token) ?? secret.refreshToken,
        ...(nextExpiresAt ? { expiresAt: nextExpiresAt } : {}),
        ...(nextExtra ? { extra: nextExtra } : {})
      };
    },

    async fetchQuota(
      account: StoredAccountRecord,
      secret: StoredAccountSecret,
      signal?: AbortSignal
    ): Promise<QuotaFetchResult> {
      const targetEndpoint = secret.extra?.endpoint ?? endpointUrl;
      const loadMeta =
        !secret.extra?.projectId || !account.planTier
          ? await loadAntigravityCodeAssist(
              ctx.fetcher,
              targetEndpoint,
              secret.accessToken,
              signal
            )
          : {};
      const projectId = secret.extra?.projectId ?? loadMeta.projectId;
      const [{ buckets: modelBuckets, models }, summaryBuckets] =
        await Promise.all([
          fetchAntigravityModelsAndQuota(
            ctx.fetcher,
            targetEndpoint,
            secret.accessToken,
            projectId,
            signal
          ),
          fetchAntigravityQuotaSummaryBuckets(
            ctx.fetcher,
            targetEndpoint,
            secret.accessToken,
            projectId,
            signal
          )
        ]);
      const combinedBuckets: SubscriptionQuotaBucket[] = [];
      const seenIds = new Set<string>();
      for (const bucket of [...summaryBuckets, ...modelBuckets]) {
        if (seenIds.has(bucket.id)) continue;
        seenIds.add(bucket.id);
        combinedBuckets.push(bucket);
      }
      const allExhausted =
        models.length > 0 &&
        modelBuckets.length === models.length &&
        modelBuckets.every(
          (bucket) =>
            bucket.remainingPercent !== undefined &&
            bucket.remainingPercent <= 0
        );
      const earliestReset = combinedBuckets
        .map((bucket) => bucket.resetsAt)
        .filter((value): value is string => Boolean(value))
        .sort()[0];
      return {
        ...(loadMeta.planTier ? { planTier: loadMeta.planTier } : {}),
        models,
        quotaBuckets: combinedBuckets.slice(0, SUBSCRIPTION_MAX_QUOTA_BUCKETS),
        status: allExhausted ? "quota_exhausted" : "active",
        ...(allExhausted && earliestReset
          ? { cooldownUntil: earliestReset }
          : {})
      };
    },

    async listModels(
      _account,
      secret,
      signal
    ): Promise<SubscriptionModelDefinition[]> {
      const token = secret?.accessToken?.trim();
      if (!token || token === "pending-refresh") {
        return [...ANTIGRAVITY_BASELINE_MODELS];
      }
      const targetEndpoint = secret?.extra?.endpoint ?? endpointUrl;
      let projectId = secret?.extra?.projectId;
      if (!projectId) {
        const metaResult = await loadAntigravityCodeAssist(
          ctx.fetcher,
          targetEndpoint,
          token,
          signal
        );
        projectId = metaResult.projectId;
      }
      const { models } = await fetchAntigravityModelsAndQuota(
        ctx.fetcher,
        targetEndpoint,
        token,
        projectId,
        signal
      );
      return models;
    },

    toRuntimeCredential(account, secret) {
      const metadata: Record<string, string> = {};
      if (secret.extra?.projectId) {
        metadata.projectId = secret.extra.projectId;
      }
      metadata.endpoint = secret.extra?.endpoint ?? endpointUrl;
      return {
        provider: "google-antigravity",
        accountId: account.id,
        apiKey: secret.accessToken,
        baseUrl: metadata.endpoint,
        ...(secret.expiresAt ? { expiresAt: secret.expiresAt } : {}),
        metadata
      };
    }
  };

  return adapter;
}
