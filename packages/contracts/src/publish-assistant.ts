import { z } from "zod";
import { EnvelopeBaseSchema } from "./envelope";
import { ErrorPayloadSchema } from "./error-payload";

export const PUBLISH_ASSISTANT_IPC_CHANNEL = "writer:publish-assistant";

export const PublishModeSchema = z.enum(["draft", "scheduled"]);
export type PublishMode = z.infer<typeof PublishModeSchema>;

export const PublishPlatformSelectorsSchema = z.object({
  createChapterButton: z.string().max(400).default(""),
  titleInput: z.string().min(1).max(400),
  bodyEditor: z.string().min(1).max(400),
  saveDraftButton: z.string().max(400).default(""),
  scheduleToggle: z.string().max(400).default(""),
  scheduleTimeInput: z.string().max(400).default(""),
  publishButton: z.string().max(400).default(""),
  confirmModalButton: z.string().max(400).default(""),
  pauseIndicators: z.array(z.string().min(1).max(200)).max(24).default([])
});
export type PublishPlatformSelectors = z.infer<
  typeof PublishPlatformSelectorsSchema
>;

export const PublishCleanOptionsSchema = z.object({
  stripMarkdown: z.boolean().default(true),
  indentParagraphs: z.boolean().default(true),
  collapseBlankLines: z.boolean().default(true),
  trimLines: z.boolean().default(true)
});
export type PublishCleanOptions = z.infer<typeof PublishCleanOptionsSchema>;

export const PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS: PublishCleanOptions = {
  stripMarkdown: true,
  indentParagraphs: true,
  collapseBlankLines: true,
  trimLines: true
};

export const PublishPlatformAdapterSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-_]*$/),
  name: z.string().min(1).max(80),
  builtin: z.boolean().default(false),
  portalUrl: z.string().url().max(500),
  mobilePortalUrl: z.string().url().max(500).optional(),
  loginUrlHints: z.array(z.string().min(1).max(200)).max(12).default([]),
  minWordCount: z.number().int().min(0).max(50000).default(1000),
  maxWordCount: z.number().int().min(100).max(200000).default(20000),
  defaultCleanOptions: PublishCleanOptionsSchema.default(
    PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS
  ),
  selectors: PublishPlatformSelectorsSchema,
  notes: z.string().max(500).default("")
});
export type PublishPlatformAdapter = z.infer<
  typeof PublishPlatformAdapterSchema
>;

export const PublishBookKindSchema = z.enum(["long", "short", "script"]);
export type PublishBookKind = z.infer<typeof PublishBookKindSchema>;

export const PublishBookSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  kind: PublishBookKindSchema,
  chapterCount: z.number().int().min(0)
});
export type PublishBookSummary = z.infer<typeof PublishBookSummarySchema>;

export const PublishChapterSourceSchema = z.object({
  chapterId: z.string().min(1),
  title: z.string().min(1),
  volumeTitle: z.string().optional(),
  orderIndex: z.number().int().min(0),
  rawContent: z.string(),
  wordCount: z.number().int().min(0),
  contentSha256: z.string().min(1),
  ledgerStatus: z.enum(["unpublished", "published", "modified"]),
  lastPublishedAt: z.string().optional(),
  lastMode: PublishModeSchema.optional()
});
export type PublishChapterSource = z.infer<typeof PublishChapterSourceSchema>;

export const PublishScheduleConfigSchema = z.object({
  mode: PublishModeSchema.default("draft"),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .default("2026-01-01"),
  dailySlots: z
    .array(z.string().regex(/^\d{2}:\d{2}$/))
    .min(1)
    .max(12)
    .default(["08:00", "20:00"]),
  minDelayMs: z.number().int().min(1000).max(60000).default(3000),
  maxDelayMs: z.number().int().min(1000).max(120000).default(6000)
});
export type PublishScheduleConfig = z.infer<typeof PublishScheduleConfigSchema>;

export const PUBLISH_ASSISTANT_DEFAULT_SCHEDULE: PublishScheduleConfig = {
  mode: "draft",
  startDate: "2026-01-01",
  dailySlots: ["08:00", "20:00"],
  minDelayMs: 3000,
  maxDelayMs: 6000
};

export const PublishWarningCodeSchema = z.enum([
  "empty_title",
  "empty_body",
  "below_min_words",
  "above_max_words",
  "unclosed_quotes",
  "already_published"
]);
export type PublishWarningCode = z.infer<typeof PublishWarningCodeSchema>;

export const PublishPreflightItemSchema = z.object({
  chapterId: z.string().min(1),
  title: z.string(),
  cleanedBody: z.string(),
  wordCount: z.number().int().min(0),
  contentSha256: z.string().min(1),
  scheduledAt: z.string().optional(),
  ledgerStatus: z.enum(["unpublished", "published", "modified"]),
  warnings: z.array(PublishWarningCodeSchema)
});
export type PublishPreflightItem = z.infer<typeof PublishPreflightItemSchema>;

export const PublishLedgerEntrySchema = z.object({
  id: z.string().min(1),
  platformId: z.string().min(1),
  bookId: z.string().min(1),
  bookTitle: z.string().min(1),
  chapterId: z.string().min(1),
  chapterTitle: z.string().min(1),
  contentSha256: z.string().min(1),
  wordCount: z.number().int().min(0),
  mode: PublishModeSchema,
  scheduledAt: z.string().optional(),
  publishedAt: z.string().min(1),
  status: z.enum(["drafted", "scheduled", "manual_marked"])
});
export type PublishLedgerEntry = z.infer<typeof PublishLedgerEntrySchema>;

export const PublishRunItemStateSchema = z.object({
  chapterId: z.string().min(1),
  title: z.string(),
  wordCount: z.number().int().min(0),
  scheduledAt: z.string().optional(),
  status: z.enum([
    "pending",
    "running",
    "paused_for_user",
    "done",
    "skipped",
    "failed"
  ]),
  message: z.string().optional()
});
export type PublishRunItemState = z.infer<typeof PublishRunItemStateSchema>;

export const PublishRunStateSchema = z.object({
  runId: z.string().nullable(),
  platformId: z.string().nullable(),
  bookId: z.string().nullable(),
  mode: PublishModeSchema,
  status: z.enum([
    "idle",
    "running",
    "paused_for_user",
    "completed",
    "stopped",
    "failed"
  ]),
  portalOpen: z.boolean(),
  portalUrl: z.string().nullable(),
  currentIndex: z.number().int().min(0),
  pauseReason: z.string().nullable(),
  items: z.array(PublishRunItemStateSchema),
  updatedAt: z.string()
});
export type PublishRunState = z.infer<typeof PublishRunStateSchema>;

export const PublishPortalInspectResultSchema = z.object({
  url: z.string(),
  pageTitle: z.string(),
  matched: z.object({
    createChapterButton: z.number().int().min(0),
    titleInput: z.number().int().min(0),
    bodyEditor: z.number().int().min(0),
    saveDraftButton: z.number().int().min(0),
    scheduleToggle: z.number().int().min(0),
    scheduleTimeInput: z.number().int().min(0),
    publishButton: z.number().int().min(0),
    confirmModalButton: z.number().int().min(0),
    pauseIndicators: z.array(z.string())
  }),
  suggestedTitleSelectors: z.array(z.string()).max(8),
  suggestedBodySelectors: z.array(z.string()).max(8)
});
export type PublishPortalInspectResult = z.infer<
  typeof PublishPortalInspectResultSchema
>;

export const PublishRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list-platforms") }),
  z.object({
    action: z.literal("save-custom-platform"),
    adapter: PublishPlatformAdapterSchema
  }),
  z.object({
    action: z.literal("delete-custom-platform"),
    platformId: z.string().min(1)
  }),
  z.object({ action: z.literal("list-books") }),
  z.object({
    action: z.literal("load-book-chapters"),
    bookId: z.string().min(1),
    bookKind: PublishBookKindSchema,
    platformId: z.string().min(1)
  }),
  z.object({
    action: z.literal("preview-plan"),
    platformId: z.string().min(1),
    bookId: z.string().min(1),
    bookKind: PublishBookKindSchema,
    chapterIds: z.array(z.string().min(1)).min(1).max(200),
    cleanOptions: PublishCleanOptionsSchema,
    schedule: PublishScheduleConfigSchema
  }),
  z.object({
    action: z.literal("open-portal"),
    platformId: z.string().min(1)
  }),
  z.object({
    action: z.literal("inspect-portal"),
    platformId: z.string().min(1)
  }),
  z.object({
    action: z.literal("start-run"),
    platformId: z.string().min(1),
    bookId: z.string().min(1),
    bookKind: PublishBookKindSchema,
    bookTitle: z.string().min(1),
    chapterIds: z.array(z.string().min(1)).min(1).max(200),
    cleanOptions: PublishCleanOptionsSchema,
    schedule: PublishScheduleConfigSchema
  }),
  z.object({ action: z.literal("resume-run") }),
  z.object({ action: z.literal("skip-current") }),
  z.object({ action: z.literal("stop-run") }),
  z.object({ action: z.literal("get-run-state") }),
  z.object({
    action: z.literal("get-ledger"),
    platformId: z.string().optional(),
    bookId: z.string().optional()
  }),
  z.object({
    action: z.literal("mark-ledger-entry"),
    platformId: z.string().min(1),
    bookId: z.string().min(1),
    bookTitle: z.string().min(1),
    chapterId: z.string().min(1),
    chapterTitle: z.string().min(1),
    contentSha256: z.string().min(1),
    wordCount: z.number().int().min(0),
    mode: PublishModeSchema,
    scheduledAt: z.string().optional()
  }),
  z.object({
    action: z.literal("clear-ledger-entry"),
    entryId: z.string().min(1)
  })
]);
export type PublishRequest = z.infer<typeof PublishRequestSchema>;

export const PublishResponseSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("list-platforms"),
    platforms: z.array(PublishPlatformAdapterSchema)
  }),
  z.object({
    action: z.literal("save-custom-platform"),
    platforms: z.array(PublishPlatformAdapterSchema)
  }),
  z.object({
    action: z.literal("delete-custom-platform"),
    platforms: z.array(PublishPlatformAdapterSchema)
  }),
  z.object({
    action: z.literal("list-books"),
    books: z.array(PublishBookSummarySchema)
  }),
  z.object({
    action: z.literal("load-book-chapters"),
    chapters: z.array(PublishChapterSourceSchema)
  }),
  z.object({
    action: z.literal("preview-plan"),
    items: z.array(PublishPreflightItemSchema)
  }),
  z.object({
    action: z.literal("open-portal"),
    state: PublishRunStateSchema
  }),
  z.object({
    action: z.literal("inspect-portal"),
    result: PublishPortalInspectResultSchema
  }),
  z.object({
    action: z.literal("start-run"),
    state: PublishRunStateSchema
  }),
  z.object({
    action: z.literal("resume-run"),
    state: PublishRunStateSchema
  }),
  z.object({
    action: z.literal("skip-current"),
    state: PublishRunStateSchema
  }),
  z.object({
    action: z.literal("stop-run"),
    state: PublishRunStateSchema
  }),
  z.object({
    action: z.literal("get-run-state"),
    state: PublishRunStateSchema
  }),
  z.object({
    action: z.literal("get-ledger"),
    entries: z.array(PublishLedgerEntrySchema)
  }),
  z.object({
    action: z.literal("mark-ledger-entry"),
    entries: z.array(PublishLedgerEntrySchema)
  }),
  z.object({
    action: z.literal("clear-ledger-entry"),
    entries: z.array(PublishLedgerEntrySchema)
  })
]);
export type PublishResponse = z.infer<typeof PublishResponseSchema>;

export const PublishAssistantRequestEnvelopeSchema = EnvelopeBaseSchema.extend({
  type: z.literal("publishAssistant.request"),
  payload: PublishRequestSchema
});

export const PublishAssistantIpcResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), data: PublishResponseSchema }),
  z.object({ ok: z.literal(false), error: ErrorPayloadSchema })
]);

export const PublishLedgerFileSchema = z.object({
  version: z.literal(1),
  entries: z.array(PublishLedgerEntrySchema)
});

export const PublishCustomAdaptersFileSchema = z.object({
  version: z.literal(1),
  adapters: z.array(PublishPlatformAdapterSchema)
});

export interface PublishAssistantPreloadApi {
  request(input: PublishRequest): Promise<PublishResponse>;
}
