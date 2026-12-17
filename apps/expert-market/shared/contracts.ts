import { z } from "zod";
import {
  EXPERT_STAGE_TAGS,
  EXPERT_WORKSPACE_TYPES,
  THINKING_LEVELS,
  UPSTREAM_API_PROTOCOLS
} from "./catalog-meta";
export * from "./catalog-meta";

export const UsernameSchema = z
  .string()
  .trim()
  .min(3, "用户名至少 3 个字符")
  .max(36, "用户名不超过 36 个字符")
  .regex(/^[a-zA-Z0-9_-]+$/u, "用户名仅限字母、数字、下划线或连字符");

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("请输入有效的邮箱地址")
  .max(160);

export const RegisterInputSchema = z
  .object({
    username: UsernameSchema,
    email: EmailSchema,
    password: z.string().min(8, "密码至少 8 位").max(128, "密码不超过 128 位"),
    confirmPassword: z.string().max(128).optional(),
    displayName: z.string().trim().min(1, "请填写署名昵称").max(48),
    agreedTerms: z.boolean().optional(),
    captchaToken: z.string().trim().max(400).optional(),
    captchaAnswer: z.string().trim().max(32).optional()
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      val.confirmPassword !== undefined &&
      val.confirmPassword !== val.password
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "两次输入的密码不一致"
      });
    }
    if (val.agreedTerms === false) {
      ctx.addIssue({
        code: "custom",
        path: ["agreedTerms"],
        message: "请先阅读并勾选同意服务协议与知识产权保护公约"
      });
    }
  });
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const LoginInputSchema = z
  .object({
    identifier: z.string().trim().min(1, "请输入用户名或邮箱").max(160),
    password: z.string().min(1, "请输入密码").max(128),
    rememberMe: z.boolean().optional(),
    captchaToken: z.string().trim().max(400).optional(),
    captchaAnswer: z.string().trim().max(32).optional()
  })
  .strict();
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const ResetPasswordByRecoveryInputSchema = z
  .object({
    identifier: z.string().trim().min(1, "请输入用户名或注册邮箱").max(160),
    recoveryCode: z.string().trim().min(8, "请输入账号安全恢复密钥").max(64),
    newPassword: z
      .string()
      .min(8, "新密码至少 8 位")
      .max(128, "新密码不超过 128 位"),
    captchaToken: z.string().trim().max(400).optional(),
    captchaAnswer: z.string().trim().max(32).optional()
  })
  .strict();
export type ResetPasswordByRecoveryInput = z.infer<
  typeof ResetPasswordByRecoveryInputSchema
>;

export const RegenerateRecoveryInputSchema = z
  .object({
    currentPassword: z.string().min(1, "请输入当前登录密码").max(128)
  })
  .strict();
export type RegenerateRecoveryInput = z.infer<
  typeof RegenerateRecoveryInputSchema
>;

export const AdminLoginInputSchema = z
  .object({
    identifier: z.string().trim().min(1, "请输入站长账号").max(160),
    password: z.string().min(1, "请输入站长密码").max(128),
    captchaToken: z.string().trim().max(400).optional(),
    captchaAnswer: z.string().trim().max(32).optional()
  })
  .strict();
export type AdminLoginInput = z.infer<typeof AdminLoginInputSchema>;

export const AdminUpdateCredentialsInputSchema = z
  .object({
    username: UsernameSchema,
    displayName: z.string().trim().min(1, "请填写站长显示名").max(48),
    currentPassword: z.string().min(1, "请输入当前站长密码").max(128),
    newPassword: z.string().max(128).optional()
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.newPassword && val.newPassword.length < 8) {
      ctx.addIssue({
        code: "custom",
        path: ["newPassword"],
        message: "新站长密码至少 8 位字符"
      });
    }
  });
export type AdminUpdateCredentialsInput = z.infer<
  typeof AdminUpdateCredentialsInputSchema
>;

export const UpdateProfileInputSchema = z
  .object({
    displayName: z.string().trim().min(1).max(48),
    bio: z.string().trim().max(400),
    contactCard: z.string().trim().max(300)
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

export const ChangePasswordInputSchema = z
  .object({
    currentPassword: z.string().min(1, "请输入当前密码").max(128),
    newPassword: z
      .string()
      .min(8, "新密码至少 8 位")
      .max(128, "新密码不超过 128 位")
  })
  .strict();
export type ChangePasswordInput = z.infer<typeof ChangePasswordInputSchema>;

export const UserPublicSchema = z
  .object({
    id: z.string(),
    username: z.string(),
    email: z.string(),
    displayName: z.string(),
    bio: z.string(),
    contactCard: z.string(),
    role: z.enum(["user", "admin"]),
    lastLoginAt: z.string().nullable(),
    createdAt: z.string()
  })
  .strict();
export type UserPublic = z.infer<typeof UserPublicSchema>;

export const UserSessionItemSchema = z
  .object({
    id: z.string(),
    userAgent: z.string(),
    ipMasked: z.string(),
    lastSeenAt: z.string(),
    expiresAt: z.string(),
    createdAt: z.string(),
    isCurrent: z.boolean()
  })
  .strict();
export type UserSessionItem = z.infer<typeof UserSessionItemSchema>;

export const SiteSettingsSchema = z
  .object({
    siteTitle: z.string().trim().min(2).max(60),
    siteSubtitle: z.string().trim().min(4).max(160),
    announcementEnabled: z.boolean(),
    announcementText: z.string().trim().max(240),
    announcementLink: z.string().trim().max(300),
    githubUrl: z.string().trim().max(300),
    communityUrl: z.string().trim().max(300),
    qqGroup: z.string().trim().max(40),
    allowRegistration: z.boolean(),
    maxKeysPerBatch: z.number().int().min(1).max(500)
  })
  .strict();
export type SiteSettings = z.infer<typeof SiteSettingsSchema>;

export const SoftwareReleaseSchema = z
  .object({
    id: z.string(),
    version: z.string(),
    title: z.string(),
    channel: z.enum(["stable", "beta"]),
    winX64Url: z.string(),
    winArm64Url: z.string(),
    macosUrl: z.string(),
    androidUrl: z.string(),
    fileSizeText: z.string(),
    sha256Text: z.string(),
    releaseNotesMd: z.string(),
    isLatest: z.boolean(),
    publishedAt: z.string(),
    downloadCount: z.number().int().nonnegative(),
    createdAt: z.string()
  })
  .strict();
export type SoftwareRelease = z.infer<typeof SoftwareReleaseSchema>;

export const SoftwareReleaseUpsertInputSchema = z
  .object({
    version: z.string().trim().min(1, "请填写版本号").max(40),
    title: z.string().trim().min(2, "请填写版本标题").max(120),
    channel: z.enum(["stable", "beta"]),
    winX64Url: z.string().trim().min(4, "请填写 Windows x64 下载链接").max(600),
    winArm64Url: z.string().trim().max(600),
    macosUrl: z.string().trim().max(600),
    androidUrl: z.string().trim().max(600).default(""),
    fileSizeText: z.string().trim().max(40),
    sha256Text: z.string().trim().max(128),
    releaseNotesMd: z.string().trim().min(4, "请填写更新说明").max(12_000),
    isLatest: z.boolean(),
    publishedAt: z.string().trim().max(60).optional()
  })
  .strict();
export type SoftwareReleaseUpsertInput = z.infer<
  typeof SoftwareReleaseUpsertInputSchema
>;

export const EXPERT_PRICING_FILTERS = ["all", "free", "paid"] as const;
export const ExpertPricingFilterSchema = z.enum(EXPERT_PRICING_FILTERS);
export type ExpertPricingFilter = z.infer<typeof ExpertPricingFilterSchema>;

export const ExpertVisibilitySchema = z.enum(["public", "unlisted", "draft"]);
export type ExpertVisibility = z.infer<typeof ExpertVisibilitySchema>;

function isSafeHttpOrEmpty(value: string): boolean {
  if (value === "") return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isValidSpdxOrEmpty(value: string): boolean {
  if (value === "") return true;
  return /^[A-Za-z0-9.+_-]+(?:\s+(?:OR|AND|WITH)\s+[A-Za-z0-9.+_-]+)*$/u.test(
    value
  );
}

export const ExpertUpsertInputSchema = z
  .object({
    title: z.string().trim().min(2, "请填写专家名称").max(80),
    tagline: z.string().trim().min(4, "请填写一句话定位").max(140),
    overview: z.string().trim().min(10, "请填写专家详细介绍").max(6_000),
    workspaceType: z.enum(EXPERT_WORKSPACE_TYPES),
    stageTag: z.enum(EXPERT_STAGE_TAGS),
    tags: z
      .array(z.string().trim().min(1).max(20))
      .max(6, "最多添加 6 个特征标签"),
    usageGuide: z.string().trim().max(12_000),
    sampleBefore: z.string().trim().max(12_000),
    sampleAfter: z.string().trim().max(12_000),
    contactInfo: z.string().trim().max(500),
    skillPrompt: z
      .string()
      .trim()
      .min(16, "核心提示词至少 16 个字符")
      .max(120_000, "核心提示词不超过 120,000 个字符"),
    recommendedTemperature: z.number().min(0).max(2),
    recommendedThinking: z.enum(THINKING_LEVELS),
    antiExtractEnabled: z.boolean(),
    visibility: ExpertVisibilitySchema,
    isFree: z.boolean().optional(),
    sourceRepoUrl: z
      .string()
      .trim()
      .max(500)
      .refine(isSafeHttpOrEmpty, "请填写有效的 HTTP(S) 开源仓库地址")
      .optional(),
    sourceLicense: z
      .string()
      .trim()
      .max(120)
      .refine(
        isValidSpdxOrEmpty,
        "请填写有效的 SPDX 开源协议标识（如 MIT、Apache-2.0）"
      )
      .optional(),
    sourceAuthor: z.string().trim().max(160).optional(),
    sourceFileUrl: z
      .string()
      .trim()
      .max(600)
      .refine(isSafeHttpOrEmpty, "请填写有效的 HTTP(S) 源文件地址")
      .optional()
  })
  .strict();
export type ExpertUpsertInput = z.infer<typeof ExpertUpsertInputSchema>;

export const ExpertPublicSummarySchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    title: z.string(),
    tagline: z.string(),
    overview: z.string(),
    workspaceType: z.enum(EXPERT_WORKSPACE_TYPES),
    stageTag: z.enum(EXPERT_STAGE_TAGS),
    tags: z.array(z.string()),
    authorId: z.string(),
    authorName: z.string(),
    authorUsername: z.string(),
    recommendedTemperature: z.number(),
    recommendedThinking: z.enum(THINKING_LEVELS),
    antiExtractEnabled: z.boolean(),
    visibility: ExpertVisibilitySchema,
    isFree: z.boolean(),
    sourceRepoUrl: z.string(),
    sourceLicense: z.string(),
    sourceAuthor: z.string(),
    sourceFileUrl: z.string(),
    isFeatured: z.boolean(),
    featuredRank: z.number().int(),
    version: z.number().int().positive(),
    activationCount: z.number().int().nonnegative(),
    runCount: z.number().int().nonnegative(),
    hasSampleComparison: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string()
  })
  .strict();
export type ExpertPublicSummary = z.infer<typeof ExpertPublicSummarySchema>;

export const ExpertPublicDetailSchema = ExpertPublicSummarySchema.extend({
  usageGuide: z.string(),
  sampleBefore: z.string(),
  sampleAfter: z.string(),
  contactInfo: z.string(),
  authorBio: z.string()
}).strict();
export type ExpertPublicDetail = z.infer<typeof ExpertPublicDetailSchema>;

export const ExpertStudioDetailSchema = ExpertPublicDetailSchema.extend({
  skillPrompt: z.string(),
  promptCharCount: z.number().int().nonnegative()
}).strict();
export type ExpertStudioDetail = z.infer<typeof ExpertStudioDetailSchema>;

export const LicensePlanTypeSchema = z.enum(["lifetime", "days"]);
export type LicensePlanType = z.infer<typeof LicensePlanTypeSchema>;

export const LicenseStatusSchema = z.enum([
  "unused",
  "active",
  "expired",
  "revoked"
]);
export type LicenseStatus = z.infer<typeof LicenseStatusSchema>;

export const BatchGenerateKeysInputSchema = z
  .object({
    expertId: z.string().trim().min(1),
    planType: LicensePlanTypeSchema,
    durationDays: z.number().int().min(1).max(3650).nullable(),
    count: z.number().int().min(1).max(500),
    maxDevices: z.number().int().min(1).max(10),
    batchNote: z.string().trim().max(120)
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.planType === "days" && !value.durationDays) {
      ctx.addIssue({
        code: "custom",
        path: ["durationDays"],
        message: "周期卡必须指定有效天数"
      });
    }
  });
export type BatchGenerateKeysInput = z.infer<
  typeof BatchGenerateKeysInputSchema
>;

export const LicenseKeyRecordSchema = z
  .object({
    id: z.string(),
    keyCode: z.string(),
    expertId: z.string(),
    expertTitle: z.string(),
    expertSlug: z.string(),
    workspaceType: z.enum(EXPERT_WORKSPACE_TYPES),
    stageTag: z.enum(EXPERT_STAGE_TAGS),
    authorName: z.string(),
    creatorUsername: z.string().optional(),
    planType: LicensePlanTypeSchema,
    durationDays: z.number().int().positive().nullable(),
    maxDevices: z.number().int().positive(),
    boundDeviceCount: z.number().int().nonnegative(),
    batchNote: z.string(),
    status: LicenseStatusSchema,
    activatedAt: z.string().nullable(),
    expiresAt: z.string().nullable(),
    remainingDays: z.number().nullable(),
    usageCount: z.number().int().nonnegative(),
    lastUsedAt: z.string().nullable(),
    createdAt: z.string()
  })
  .strict();
export type LicenseKeyRecord = z.infer<typeof LicenseKeyRecordSchema>;

export const VerifyOrBindKeyInputSchema = z
  .object({
    keyCode: z.string().trim().min(8).max(64),
    deviceId: z.string().trim().min(4).max(160).optional(),
    deviceLabel: z.string().trim().max(120).optional(),
    activateNow: z.boolean().optional()
  })
  .strict();
export type VerifyOrBindKeyInput = z.infer<typeof VerifyOrBindKeyInputSchema>;

export const UpstreamModelConfigSchema = z
  .object({
    api: z.enum(UPSTREAM_API_PROTOCOLS),
    baseUrl: z.string().trim().url("请填写完整的模型接口地址").max(512),
    apiKey: z.string().trim().min(1, "请填写您的模型 API Key").max(16_000),
    modelId: z.string().trim().min(1, "请填写模型名称").max(240),
    temperature: z.number().min(0).max(2).optional(),
    thinkingLevel: z.enum(THINKING_LEVELS).optional(),
    maxTokens: z.number().int().min(64).max(128_000).optional(),
    extraHeaders: z.record(z.string(), z.string()).optional()
  })
  .strict();
export type UpstreamModelConfig = z.infer<typeof UpstreamModelConfigSchema>;

export const ChatMessageWireSchema = z
  .object({
    role: z.enum(["system", "developer", "user", "assistant", "tool"]),
    content: z.union([z.string(), z.array(z.unknown()), z.null()]).optional(),
    name: z.string().max(120).optional(),
    tool_call_id: z.string().max(200).optional(),
    tool_calls: z.array(z.unknown()).optional()
  })
  .strict();
export type ChatMessageWire = z.infer<typeof ChatMessageWireSchema>;

export const ExpertStreamRunInputSchema = z
  .object({
    keyCode: z.string().trim().max(64).optional(),
    deviceId: z.string().trim().min(4).max(160).optional(),
    deviceLabel: z.string().trim().max(120).optional(),
    upstream: UpstreamModelConfigSchema,
    messages: z
      .array(ChatMessageWireSchema)
      .min(1, "至少包含一条输入消息")
      .max(200),
    tools: z.array(z.record(z.string(), z.unknown())).max(64).optional(),
    toolChoice: z.unknown().optional()
  })
  .strict();
export type ExpertStreamRunInput = z.infer<typeof ExpertStreamRunInputSchema>;

export const ClientBatchKeysQuerySchema = z
  .object({
    keyCodes: z.array(z.string().trim().min(8).max(64)).min(1).max(100),
    deviceId: z.string().trim().min(4).max(160).optional()
  })
  .strict();
export type ClientBatchKeysQuery = z.infer<typeof ClientBatchKeysQuerySchema>;

export const TrustedDomainInputSchema = z
  .object({
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(200)
      .regex(
        /^[a-z0-9.-]+\.[a-z]{2,}$/u,
        "请输入纯域名，例如 api.deepseek.com"
      ),
    providerLabel: z.string().trim().min(1).max(80)
  })
  .strict();
export type TrustedDomainInput = z.infer<typeof TrustedDomainInputSchema>;

export const ClientSyncKeysInputSchema = z
  .object({
    keyCodes: z.array(z.string().trim().min(4).max(64)).max(200).default([]),
    deviceId: z.string().trim().min(4).max(160).optional(),
    deviceLabel: z.string().trim().max(120).optional()
  })
  .strict();
export type ClientSyncKeysInput = z.infer<typeof ClientSyncKeysInputSchema>;

export interface DailyMetricPoint {
  readonly date: string;
  readonly runs: number;
  readonly blocked: number;
}

export interface SecurityAuditLogItem {
  readonly id: string;
  readonly actorName: string;
  readonly eventType: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly summary: string;
  readonly ipMasked: string;
  readonly createdAt: string;
}

export interface DatabaseHealthReport {
  readonly journalMode: string;
  readonly pageSize: number;
  readonly pageCount: number;
  readonly dbSizeBytes: number;
  readonly freelistCount: number;
  readonly tableCounts: Record<string, number>;
  readonly indexes: ReadonlyArray<{
    readonly name: string;
    readonly tableName: string;
    readonly isPartial: boolean;
  }>;
}
