import { z } from "zod";
import type { ChatAssistantProjectRuntimeSnapshot } from "./chat-assistant";
import { ChatAssistantProjectRefSchema } from "./chat-assistant-base";

function isRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const CHARACTER_THEATER_MODES = [
  "monologue",
  "roleplay",
  "mini-theater",
  "tavern"
] as const;
export const CharacterTheaterModeSchema = z.enum(CHARACTER_THEATER_MODES);
export type CharacterTheaterMode = z.infer<typeof CharacterTheaterModeSchema>;

export const TheaterCharacterSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(80),
  role: z.string().trim().max(80).optional(),
  persona: z.string().trim().min(1).max(8_000),
  voice: z.string().trim().max(800).optional()
});
export type TheaterCharacter = z.infer<typeof TheaterCharacterSchema>;

export const TheaterTranscriptEntrySchema = z.object({
  speaker: z.string().trim().min(1).max(80),
  isDirector: z.boolean().optional(),
  action: z.string().trim().max(400).optional(),
  innerThought: z.string().trim().max(800).optional(),
  dialogue: z.string().trim().min(1).max(4_000)
});
export type TheaterTranscriptEntry = z.infer<
  typeof TheaterTranscriptEntrySchema
>;

export const CHARACTER_THEATER_METHOD_LIMIT = 8_000;

export const CharacterTheaterInputSchema = z.object({
  mode: CharacterTheaterModeSchema,
  /** Optional linked book so Main mounts read-only original setting tools. */
  project: ChatAssistantProjectRefSchema.optional(),
  bookTitle: z.string().trim().max(120).optional(),
  worldContext: z.string().trim().max(6_000).optional(),
  /** Active unresolved foreshadowing threads loaded from the book ledger. */
  foreshadowingContext: z.string().trim().max(4_000).optional(),
  /** Latest written chapter situation / cliffhanger context. */
  latestChapterContext: z.string().trim().max(4_000).optional(),
  characters: z.array(TheaterCharacterSchema).min(1).max(6),
  /** Scene setting / conflict (primarily for roleplay & mini-theater). */
  scenePrompt: z.string().trim().max(2_000).optional(),
  /** Director's question, interjection, or stage direction for this turn. */
  directorMessage: z.string().trim().min(1).max(4_000),
  /** Optional character name forced to speak next. */
  nextSpeaker: z.string().trim().max(80).optional(),
  /** Number of dialogue turns to generate in roleplay / mini-theater. */
  turnCount: z.number().int().min(1).max(12).optional(),
  /** Include inner monologue / subtext alongside spoken dialogue. */
  includeInnerThought: z.boolean().optional(),
  history: z.array(TheaterTranscriptEntrySchema).max(40).optional()
});
export type CharacterTheaterInput = z.infer<typeof CharacterTheaterInputSchema>;

export const CharacterTheaterRuntimeContextSchema =
  CharacterTheaterInputSchema.extend({
    jobId: z.string().trim().min(1).max(120)
  });
export type CharacterTheaterRuntimeContext = z.infer<
  typeof CharacterTheaterRuntimeContextSchema
>;

export const CharacterTheaterResolvedInputSchema =
  CharacterTheaterRuntimeContextSchema.extend({
    projectRuntime: z
      .custom<ChatAssistantProjectRuntimeSnapshot>(isRecord)
      .optional()
  });
export type CharacterTheaterResolvedInput = z.infer<
  typeof CharacterTheaterResolvedInputSchema
>;

export function assertCharacterTheaterBudget(
  input: CharacterTheaterInput & { projectRuntime?: unknown },
  profile: { systemPrompt: string },
  model: { contextWindow?: number | undefined; maxTokens?: number | undefined }
): void {
  const { projectRuntime: _ignoredRuntime, ...promptInput } = input;
  const methodLength =
    profile.systemPrompt.length || CHARACTER_THEATER_METHOD_LIMIT;
  const estimatedTokens =
    Math.ceil((JSON.stringify(promptInput).length + methodLength) * 0.9) +
    1_500;
  const outputReserve = Math.min(model.maxTokens ?? 4096, 8192);
  if (
    model.contextWindow &&
    estimatedTokens + outputReserve > model.contextWindow
  ) {
    throw new Error(
      "角色设定与对话历史累计长度可能超出当前模型上下文容量，请清空部分历史或换用更大窗口的模型。"
    );
  }
}

export const CharacterTheaterResultSchema = z.object({
  mode: CharacterTheaterModeSchema,
  sceneTitle: z.string().trim().max(120).optional(),
  turns: z.array(TheaterTranscriptEntrySchema).min(1).max(16),
  insight: z.string().trim().max(1_200).optional()
});
export type CharacterTheaterResult = z.infer<
  typeof CharacterTheaterResultSchema
>;
