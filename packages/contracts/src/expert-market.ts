import { z } from "zod";

const ClientAgentTeamWorkspaceTypeSchema = z.enum([
  "short",
  "script",
  "long",
  "academic",
  "mystery"
]);

export const EXPERT_MARKET_IPC_CHANNEL = "writer:expert-market" as const;

export const EXPERT_MARKET_WORKSPACE_TYPES = [
  "long-male",
  "long-female",
  "short-viral",
  "script",
  "general"
] as const;
export const ExpertMarketWorkspaceTypeSchema = z.enum(
  EXPERT_MARKET_WORKSPACE_TYPES
);
export type ExpertMarketWorkspaceType = z.infer<
  typeof ExpertMarketWorkspaceTypeSchema
>;

export const EXPERT_MARKET_STAGE_TAGS = [
  "opening-hook",
  "worldbuilding",
  "chapter-outline",
  "draft-writing",
  "polish-deai",
  "continuity-audit"
] as const;
export const ExpertMarketStageTagSchema = z.enum(EXPERT_MARKET_STAGE_TAGS);
export type ExpertMarketStageTag = z.infer<typeof ExpertMarketStageTagSchema>;

export const EXPERT_MARKET_SORT_MODES = [
  "featured",
  "popular",
  "latest"
] as const;
export const ExpertMarketSortModeSchema = z.enum(EXPERT_MARKET_SORT_MODES);
export type ExpertMarketSortMode = z.infer<typeof ExpertMarketSortModeSchema>;

export const EXPERT_MARKET_PRICING_FILTERS = ["all", "free", "paid"] as const;
export const ExpertMarketPricingFilterSchema = z.enum(
  EXPERT_MARKET_PRICING_FILTERS
);
export type ExpertMarketPricingFilter = z.infer<
  typeof ExpertMarketPricingFilterSchema
>;

export const CloudExpertRefSchema = z.object({
  expertId: z.string().trim().min(1).max(160),
  expertTitle: z.string().trim().min(1).max(120),
  workspaceType: z.string().trim().max(64).optional(),
  stageTag: z.string().trim().max(64).optional(),
  isFree: z.boolean().optional(),
  isOwnerOwned: z.boolean().optional()
});
export type CloudExpertRef = z.infer<typeof CloudExpertRefSchema>;

/** Internal Main -> Agent gateway descriptor; never exposed to Renderer. */
export const CloudExpertGatewayRuntimeConfigSchema = z.object({
  baseUrl: z.string().url().max(2_000),
  expertId: z.string().trim().min(1).max(160),
  expertTitle: z.string().trim().min(1).max(120),
  keyCode: z.string().trim().min(8).max(64).optional(),
  sessionToken: z.string().trim().min(8).max(512).optional(),
  isFree: z.boolean().optional(),
  isOwnerDebug: z.boolean().optional(),
  allowLocalUpstream: z.boolean().optional(),
  deviceId: z.string().trim().min(4).max(160),
  deviceLabel: z.string().trim().max(120).optional()
});
export type CloudExpertGatewayRuntimeConfig = z.infer<
  typeof CloudExpertGatewayRuntimeConfigSchema
>;

export const ExpertMarketSummarySchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  tagline: z.string().default(""),
  overview: z.string().default(""),
  workspaceType: z.string().default("general"),
  stageTag: z.string().default("draft-writing"),
  tags: z.array(z.string()).default([]),
  authorId: z.string().default(""),
  authorName: z.string().default(""),
  authorUsername: z.string().default(""),
  visibility: z.enum(["public", "unlisted", "draft"]).default("public"),
  recommendedTemperature: z.number().default(0.7),
  recommendedThinking: z.string().default("medium"),
  antiExtractEnabled: z.boolean().default(true),
  isFree: z.boolean().default(false),
  sourceRepoUrl: z.string().default(""),
  sourceLicense: z.string().default(""),
  sourceAuthor: z.string().default(""),
  sourceFileUrl: z.string().default(""),
  isFeatured: z.boolean().default(false),
  version: z.number().default(1),
  activationCount: z.number().default(0),
  runCount: z.number().default(0),
  hasSampleComparison: z.boolean().default(false),
  updatedAt: z.string().default("")
});
export type ExpertMarketSummary = z.infer<typeof ExpertMarketSummarySchema>;

export const ExpertMarketDetailSchema = ExpertMarketSummarySchema.extend({
  usageGuide: z.string().default(""),
  sampleBefore: z.string().default(""),
  sampleAfter: z.string().default(""),
  contactInfo: z.string().default(""),
  authorBio: z.string().default("")
});
export type ExpertMarketDetail = z.infer<typeof ExpertMarketDetailSchema>;

export const ExpertMarketLicenseStatusSchema = z.enum([
  "unused",
  "active",
  "expired",
  "revoked"
]);
export type ExpertMarketLicenseStatus = z.infer<
  typeof ExpertMarketLicenseStatusSchema
>;

export const ExpertMarketLicenseInspectionSchema = z.object({
  id: z.string().min(1),
  keyCodeMasked: z.string().min(4),
  expertId: z.string().min(1),
  expertTitle: z.string().min(1),
  expertSlug: z.string().default(""),
  workspaceType: z.string().default("general"),
  stageTag: z.string().default("draft-writing"),
  authorName: z.string().default(""),
  planType: z.enum(["lifetime", "days"]),
  durationDays: z.number().nullable().default(null),
  maxDevices: z.number().int().positive().default(2),
  boundDeviceCount: z.number().int().nonnegative().default(0),
  status: ExpertMarketLicenseStatusSchema,
  activatedAt: z.string().nullable().default(null),
  expiresAt: z.string().nullable().default(null),
  remainingDays: z.number().nullable().default(null),
  usageCount: z.number().int().nonnegative().default(0)
});
export type ExpertMarketLicenseInspection = z.infer<
  typeof ExpertMarketLicenseInspectionSchema
>;

export const ExpertMarketInspectResultSchema = z.object({
  license: ExpertMarketLicenseInspectionSchema,
  expert: ExpertMarketDetailSchema
});
export type ExpertMarketInspectResult = z.infer<
  typeof ExpertMarketInspectResultSchema
>;

export const ExpertMarketVaultItemSchema =
  ExpertMarketLicenseInspectionSchema.extend({
    addedAt: z.string().min(1)
  });
export type ExpertMarketVaultItem = z.infer<typeof ExpertMarketVaultItemSchema>;

export const ExpertMarketListFilterSchema = z.object({
  query: z.string().trim().max(120).optional(),
  workspaceType: z.string().trim().max(64).optional(),
  stageTag: z.string().trim().max(64).optional(),
  sort: ExpertMarketSortModeSchema.optional(),
  pricing: ExpertMarketPricingFilterSchema.optional()
});
export type ExpertMarketListFilter = z.infer<
  typeof ExpertMarketListFilterSchema
>;

export const ExpertMarketAccountUserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
  email: z.string().default(""),
  displayName: z.string().min(1),
  bio: z.string().default(""),
  contactCard: z.string().default(""),
  role: z.enum(["user", "admin"]).default("user"),
  createdAt: z.string().default("")
});
export type ExpertMarketAccountUser = z.infer<
  typeof ExpertMarketAccountUserSchema
>;

export const ExpertMarketAccountSessionSchema = z.object({
  authenticated: z.boolean().default(false),
  user: ExpertMarketAccountUserSchema.nullable().default(null),
  expiresAt: z.string().nullable().default(null)
});
export type ExpertMarketAccountSession = z.infer<
  typeof ExpertMarketAccountSessionSchema
>;

export const ExpertMarketCaptchaSchema = z.object({
  captchaToken: z.string().min(8),
  svgDataUrl: z.string().min(16),
  expiresInSeconds: z.number().int().positive().default(300)
});
export type ExpertMarketCaptcha = z.infer<typeof ExpertMarketCaptchaSchema>;

export const ExpertMarketLoginInputSchema = z.object({
  identifier: z.string().trim().min(1).max(120),
  password: z.string().min(6).max(128),
  rememberMe: z.boolean().optional(),
  captchaToken: z.string().trim().max(512).optional(),
  captchaAnswer: z.string().trim().max(32).optional()
});
export type ExpertMarketLoginInput = z.infer<
  typeof ExpertMarketLoginInputSchema
>;

export const ExpertMarketRegisterInputSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(36)
    .regex(/^[a-zA-Z0-9_-]+$/u, "用户名仅限字母、数字、下划线或短横线"),
  email: z.string().trim().email("请输入有效的邮箱地址").max(120),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(48),
  agreedTerms: z.boolean().default(true),
  captchaToken: z.string().trim().max(512).optional(),
  captchaAnswer: z.string().trim().max(32).optional()
});
export type ExpertMarketRegisterInput = z.infer<
  typeof ExpertMarketRegisterInputSchema
>;

export const ExpertMarketToggleFavoriteInputSchema = z.object({
  expertId: z.string().trim().min(1).max(160),
  favorited: z.boolean().optional()
});
export type ExpertMarketToggleFavoriteInput = z.infer<
  typeof ExpertMarketToggleFavoriteInputSchema
>;

export const ExpertMarketSnapshotSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  portalUrl: z.string().default(""),
  allowLocalUpstream: z.boolean().default(false),
  latencyMs: z.number().int().nonnegative().nullable(),
  siteTitle: z.string().default("作家 · 专家市场"),
  announcementText: z.string().default(""),
  errorMessage: z.string().optional(),
  account: ExpertMarketAccountSessionSchema.default({
    authenticated: false,
    user: null,
    expiresAt: null
  }),
  favoriteExpertIds: z.array(z.string()).default([]),
  myExperts: z.array(ExpertMarketSummarySchema).default([]),
  activeExpert: CloudExpertRefSchema.nullable(),
  vaultItems: z.array(ExpertMarketVaultItemSchema),
  items: z.array(ExpertMarketSummarySchema)
});
export type ExpertMarketSnapshot = z.infer<typeof ExpertMarketSnapshotSchema>;

export const ExpertMarketAuthResultSchema = z.object({
  snapshot: ExpertMarketSnapshotSchema,
  recoveryCode: z.string().optional()
});
export type ExpertMarketAuthResult = z.infer<
  typeof ExpertMarketAuthResultSchema
>;

export const ExpertMarketAddKeyInputSchema = z.object({
  keyCode: z.string().trim().min(8).max(64),
  activateNow: z.boolean().optional()
});
export type ExpertMarketAddKeyInput = z.infer<
  typeof ExpertMarketAddKeyInputSchema
>;

export const ExpertMarketMountToTeamInputSchema = z.object({
  expertId: z.string().trim().min(1).max(160),
  workspaceType: ClientAgentTeamWorkspaceTypeSchema.optional(),
  teamId: z.string().trim().min(1).max(120).optional()
});
export type ExpertMarketMountToTeamInput = z.infer<
  typeof ExpertMarketMountToTeamInputSchema
>;

export const ExpertMarketMountToTeamResultSchema = z.object({
  teamId: z.string().min(1),
  teamName: z.string().min(1),
  subagentId: z.string().min(1),
  subagentName: z.string().min(1)
});
export type ExpertMarketMountToTeamResult = z.infer<
  typeof ExpertMarketMountToTeamResultSchema
>;

export const ExpertMarketIpcRequestSchema = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("snapshot"),
    filter: ExpertMarketListFilterSchema.optional()
  }),
  z.object({
    operation: z.literal("list"),
    filter: ExpertMarketListFilterSchema.optional()
  }),
  z.object({
    operation: z.literal("detail"),
    idOrSlug: z.string().trim().min(1).max(160)
  }),
  z.object({
    operation: z.literal("inspectKey"),
    keyCode: z.string().trim().min(8).max(64)
  }),
  z.object({
    operation: z.literal("addKey"),
    input: ExpertMarketAddKeyInputSchema
  }),
  z.object({
    operation: z.literal("removeKey"),
    licenseId: z.string().trim().min(1).max(160)
  }),
  z.object({
    operation: z.literal("setActiveExpert"),
    expertId: z.string().trim().min(1).max(160).nullable()
  }),
  z.object({
    operation: z.literal("mountToTeam"),
    input: ExpertMarketMountToTeamInputSchema
  }),
  z.object({
    operation: z.literal("captcha")
  }),
  z.object({
    operation: z.literal("login"),
    input: ExpertMarketLoginInputSchema
  }),
  z.object({
    operation: z.literal("register"),
    input: ExpertMarketRegisterInputSchema
  }),
  z.object({
    operation: z.literal("logout")
  }),
  z.object({
    operation: z.literal("syncAccount")
  }),
  z.object({
    operation: z.literal("toggleFavorite"),
    input: ExpertMarketToggleFavoriteInputSchema
  })
]);
export type ExpertMarketIpcRequest = z.infer<
  typeof ExpertMarketIpcRequestSchema
>;

export const ExpertMarketListResultSchema = z.array(ExpertMarketSummarySchema);

const LOCAL_ONLY_EXPERT_PROVIDERS = new Set([
  "ollama",
  "lmstudio",
  "lm-studio",
  "llamacpp",
  "llama.cpp",
  "vllm",
  "sglang",
  "local",
  "localai",
  "jan",
  "koboldcpp",
  "mlx"
]);

function isPrivateOrRawIpHost(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/gu, "").toLowerCase();
  if (
    !clean ||
    clean === "localhost" ||
    clean.endsWith(".localhost") ||
    clean.endsWith(".local") ||
    clean.endsWith(".internal") ||
    clean.endsWith(".invalid")
  ) {
    return true;
  }
  if (clean.includes(":")) {
    return true;
  }
  return /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(clean);
}

/**
 * Checks whether an upstream LLM runtime config satisfies the Cloud Expert
 * gateway's security requirements (non-empty API key, non-local provider, and
 * public HTTPS upstream URL). Local/loopback inference endpoints return false
 * so the desktop client runs them locally instead of failing with 401/403.
 */
export function canRouteRuntimeThroughCloudExpert(
  config:
    | {
        provider: string;
        baseUrl: string;
        apiKey: string;
      }
    | undefined,
  options?: { allowLocalUpstream?: boolean | undefined }
): boolean {
  if (!config) return false;
  if (options?.allowLocalUpstream) {
    const rawUrl = config.baseUrl.trim();
    if (!rawUrl) return true;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return false;
      }
      if (parsed.username || parsed.password) return false;
      return true;
    } catch {
      return false;
    }
  }
  if (!config.apiKey.trim()) return false;
  if (LOCAL_ONLY_EXPERT_PROVIDERS.has(config.provider.trim().toLowerCase())) {
    return false;
  }
  const rawUrl = config.baseUrl.trim();
  if (!rawUrl) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    return !isPrivateOrRawIpHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Checks whether a pinned Cloud Expert matches the active client workspace
 * domain so novel-prose prompts never leak into screenplay/academic/mystery
 * runs (and vice versa).
 */
export function isCloudExpertCompatibleWithWorkspace(
  expertWorkspaceType: string | undefined,
  clientWorkspaceType:
    | "short"
    | "script"
    | "long"
    | "academic"
    | "mystery"
    | "library"
    | "subagent-authoring"
    | undefined
): boolean {
  if (
    clientWorkspaceType !== "short" &&
    clientWorkspaceType !== "script" &&
    clientWorkspaceType !== "long"
  ) {
    return false;
  }
  const normalized = expertWorkspaceType?.trim().toLowerCase() || "general";
  if (normalized === "general") return true;
  if (normalized === "script") return clientWorkspaceType === "script";
  if (
    normalized === "long-male" ||
    normalized === "long-female" ||
    normalized === "short-viral"
  ) {
    return clientWorkspaceType === "long" || clientWorkspaceType === "short";
  }
  return true;
}
