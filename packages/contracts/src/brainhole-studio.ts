import { z } from "zod";

export const BRAINHOLE_MODES = [
  "lead-clone",
  "anti-trope",
  "twist-escalate"
] as const;
export const BrainholeModeSchema = z.enum(BRAINHOLE_MODES);
export type BrainholeMode = z.infer<typeof BrainholeModeSchema>;

export const BRAINHOLE_METHOD_LIMIT = 6_000;

export const BrainholeStudioInputSchema = z.object({
  mode: BrainholeModeSchema,
  seedText: z.string().trim().min(1).max(8_000),
  genreHint: z.string().trim().max(200).optional(),
  avoidCliches: z.string().trim().max(1_000).optional(),
  count: z.number().int().min(1).max(6).optional()
});
export type BrainholeStudioInput = z.infer<typeof BrainholeStudioInputSchema>;

export const BrainholeStudioRuntimeContextSchema =
  BrainholeStudioInputSchema.extend({
    jobId: z.string().trim().min(1).max(120)
  });
export type BrainholeStudioRuntimeContext = z.infer<
  typeof BrainholeStudioRuntimeContextSchema
>;

export function assertBrainholeStudioBudget(
  input: BrainholeStudioInput,
  profile: { systemPrompt: string },
  model: { contextWindow?: number | undefined; maxTokens?: number | undefined }
): void {
  const est =
    Math.ceil(
      (JSON.stringify(input).length +
        (profile.systemPrompt.length || BRAINHOLE_METHOD_LIMIT)) *
        1.4
    ) + 2000;
  if (
    model.contextWindow &&
    est + (model.maxTokens ?? 4096) > model.contextWindow
  ) {
    throw new Error("输入内容超出当前模型上下文容量，请缩短导语或更换模型。");
  }
}

export const BrainholeIdeaSchema = z.object({
  title: z.string().trim().min(1).max(120),
  hookLead: z.string().trim().min(1).max(1_600),
  coreContrast: z.string().trim().min(1).max(500),
  payoffTwist: z.string().trim().min(1).max(600),
  whyFresh: z.string().trim().min(1).max(400),
  tags: z.array(z.string().trim().min(1).max(30)).max(6).default([])
});
export type BrainholeIdea = z.infer<typeof BrainholeIdeaSchema>;

export const BrainholeStudioResultSchema = z.object({
  mode: BrainholeModeSchema,
  ideas: z.array(BrainholeIdeaSchema).min(1).max(6)
});
export type BrainholeStudioResult = z.infer<typeof BrainholeStudioResultSchema>;
