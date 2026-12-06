import { z } from "zod";

export const IMITATION_REFERENCE_LIMIT = 40_000;
export const IMITATION_STYLE_LIMIT = 15_000;
export const IMITATION_METHOD_LIMIT = 12_000;
export const IMITATION_DIRECTION_LIMIT = 4_000;
export const IMITATION_CONTENT_LIMIT = 60_000;

export const IMITATION_WRITING_MODES = [
  "short-lead",
  "short-rewrite",
  "long-opening",
  "long-pivot-outline",
  "dedupe-polish"
] as const;
export const ImitationWritingModeSchema = z.enum(IMITATION_WRITING_MODES);
export type ImitationWritingMode = z.infer<typeof ImitationWritingModeSchema>;

export const ImitationPriorChapterSchema = z.object({
  chapterNumber: z.number().int().min(1).max(10_000),
  title: z.string().trim().min(1).max(120),
  content: z.string().trim().min(1).max(15_000)
});
export type ImitationPriorChapter = z.infer<typeof ImitationPriorChapterSchema>;

const OVERLAP_EXCERPT_LIMIT = 400;
export const ImitationOverlapSnippetSchema = z.object({
  generatedExcerpt: z.string().trim().min(1).max(OVERLAP_EXCERPT_LIMIT),
  referenceExcerpt: z.string().trim().min(1).max(OVERLAP_EXCERPT_LIMIT)
});
export type ImitationOverlapSnippet = z.infer<
  typeof ImitationOverlapSnippetSchema
>;

export function toImitationOverlapSnippet(
  match: ImitationOverlapSnippet
): ImitationOverlapSnippet {
  return {
    generatedExcerpt: match.generatedExcerpt.slice(0, OVERLAP_EXCERPT_LIMIT),
    referenceExcerpt: match.referenceExcerpt.slice(0, OVERLAP_EXCERPT_LIMIT)
  };
}

export const ImitationWritingInputSchema = z.object({
  mode: ImitationWritingModeSchema,
  referenceText: z.string().trim().min(1).max(IMITATION_REFERENCE_LIMIT),
  styleGuideText: z.string().trim().max(IMITATION_STYLE_LIMIT).optional(),
  styleGuideName: z.string().trim().max(120).optional(),
  direction: z.string().trim().max(IMITATION_DIRECTION_LIMIT).optional(),
  constraints: z.string().trim().max(IMITATION_DIRECTION_LIMIT).optional(),
  targetWordCount: z.number().int().min(100).max(20_000).optional(),
  chapterNumber: z.number().int().min(1).max(10_000).optional(),
  priorChapters: z.array(ImitationPriorChapterSchema).max(6).optional(),
  pivotIdea: z.string().trim().max(IMITATION_DIRECTION_LIMIT).optional(),
  outlineChapterCount: z.number().int().min(3).max(30).optional(),
  /** Used in dedupe-polish mode to rewrite only overlapping excerpts. */
  draftTitle: z.string().trim().max(120).optional(),
  draftContent: z.string().trim().max(IMITATION_CONTENT_LIMIT).optional(),
  overlapSnippets: z.array(ImitationOverlapSnippetSchema).max(60).optional()
});
export type ImitationWritingInput = z.infer<typeof ImitationWritingInputSchema>;

export const ImitationWritingRuntimeContextSchema =
  ImitationWritingInputSchema.extend({
    jobId: z.string().trim().min(1).max(120)
  });
export type ImitationWritingRuntimeContext = z.infer<
  typeof ImitationWritingRuntimeContextSchema
>;

export function assertImitationWritingBudget(
  input: ImitationWritingInput,
  profile: { systemPrompt: string },
  model: { contextWindow?: number | undefined; maxTokens?: number | undefined }
): void {
  const methodLength = profile.systemPrompt.length || IMITATION_METHOD_LIMIT;
  const estimatedTokens =
    Math.ceil((JSON.stringify(input).length + methodLength) * 0.85) + 1800;
  if (
    model.contextWindow &&
    estimatedTokens + (model.maxTokens ?? 4096) > model.contextWindow
  ) {
    throw new Error(
      "参考范文、文风材料与前文累计长度可能超出当前模型上下文容量，请缩短输入或更换更大窗口的模型。"
    );
  }
}

export const ImitationPivotCharacterSchema = z.object({
  name: z.string().trim().min(1).max(80),
  role: z.string().trim().min(1).max(80),
  identity: z.string().trim().min(1).max(300),
  desire: z.string().trim().max(300).optional(),
  traits: z.string().trim().max(500).optional()
});
export type ImitationPivotCharacter = z.infer<
  typeof ImitationPivotCharacterSchema
>;

export const ImitationPivotOutlineChapterSchema = z.object({
  chapterNumber: z.number().int().min(1).max(10_000),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(1200),
  hook: z.string().trim().max(400).optional()
});
export type ImitationPivotOutlineChapter = z.infer<
  typeof ImitationPivotOutlineChapterSchema
>;

export const ImitationPivotPlanSchema = z.object({
  bookTitle: z.string().trim().min(1).max(120),
  synopsis: z.string().trim().min(1).max(2000),
  worldbuilding: z.string().trim().min(1).max(8000),
  characters: z.array(ImitationPivotCharacterSchema).min(1).max(12),
  outlineChapters: z.array(ImitationPivotOutlineChapterSchema).min(1).max(30),
  styleSummary: z.string().trim().max(3000).optional()
});
export type ImitationPivotPlan = z.infer<typeof ImitationPivotPlanSchema>;

export const ImitationWritingResultSchema = z.object({
  mode: ImitationWritingModeSchema,
  analysisJson: z.record(z.string(), z.unknown()).optional(),
  adaptationDesign: z.array(z.string().trim().min(1).max(800)).max(12),
  title: z.string().trim().max(120).optional(),
  content: z.string().max(IMITATION_CONTENT_LIMIT),
  chapterNumber: z.number().int().min(1).max(10_000).optional(),
  pivotPlan: ImitationPivotPlanSchema.optional(),
  leadExpansionOutline: z.string().trim().max(4000).optional(),
  styleSummary: z.string().trim().max(3000).optional()
});
export type ImitationWritingResult = z.infer<
  typeof ImitationWritingResultSchema
>;
