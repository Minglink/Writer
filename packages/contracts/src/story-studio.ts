import { z } from "zod";
import { AgentTeamWorkspaceTypeSchema } from "./agent-team-catalog";
import type { ChatAssistantProjectRuntimeSnapshot } from "./chat-assistant";
import { ChatAssistantProjectRefSchema } from "./chat-assistant-base";
import { SubagentAgentModeSchema } from "./subagent-settings";

function isRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const STORY_GRAPH_METHOD_LIMIT = 8_000;
export const TEAM_PROMPT_ADAPTER_METHOD_LIMIT = 8_000;

export const StoryGraphNodeKindSchema = z.enum([
  "character",
  "foreshadowing",
  "event",
  "faction",
  "volume"
]);
export type StoryGraphNodeKind = z.infer<typeof StoryGraphNodeKindSchema>;

export const StoryGraphGeneratedNodeSchema = z.object({
  id: z.string().trim().min(1).max(160),
  label: z.string().trim().min(1).max(120),
  kind: StoryGraphNodeKindSchema,
  subtitle: z.string().trim().max(160).default(""),
  detail: z.string().trim().max(1_600).default("")
});
export type StoryGraphGeneratedNode = z.infer<
  typeof StoryGraphGeneratedNodeSchema
>;

export const StoryGraphGeneratedEdgeSchema = z.object({
  id: z.string().trim().min(1).max(160),
  from: z.string().trim().min(1).max(160),
  to: z.string().trim().min(1).max(160),
  label: z.string().trim().min(1).max(120),
  detail: z.string().trim().max(800).optional()
});
export type StoryGraphGeneratedEdge = z.infer<
  typeof StoryGraphGeneratedEdgeSchema
>;

export const StoryGraphBuilderTaskInputSchema = z.object({
  jobId: z.string().trim().min(1).max(120),
  project: ChatAssistantProjectRefSchema,
  focusHint: z.string().trim().max(1_000).optional()
});
export type StoryGraphBuilderTaskInput = z.infer<
  typeof StoryGraphBuilderTaskInputSchema
>;

export const StoryGraphBuilderResolvedInputSchema =
  StoryGraphBuilderTaskInputSchema.extend({
    projectRuntime: z.custom<ChatAssistantProjectRuntimeSnapshot>(isRecord)
  });
export type StoryGraphBuilderResolvedInput = z.infer<
  typeof StoryGraphBuilderResolvedInputSchema
>;

export const StoryGraphBuilderResultSchema = z.object({
  nodes: z.array(StoryGraphGeneratedNodeSchema).min(1).max(80),
  edges: z.array(StoryGraphGeneratedEdgeSchema).max(160),
  summary: z.string().trim().max(1_500).optional()
});
export type StoryGraphBuilderResult = z.infer<
  typeof StoryGraphBuilderResultSchema
>;

export const TEAM_PROMPT_ADAPTER_MODES = [
  "merge-role",
  "new-specialist",
  "split-team"
] as const;
export const TeamPromptAdapterModeSchema = z.enum(TEAM_PROMPT_ADAPTER_MODES);
export type TeamPromptAdapterMode = z.infer<typeof TeamPromptAdapterModeSchema>;

export const TeamPromptTargetRoleSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(1_000),
  systemPrompt: z.string().trim().min(1).max(20_000),
  agentMode: SubagentAgentModeSchema.default("standard")
});
export type TeamPromptTargetRole = z.infer<typeof TeamPromptTargetRoleSchema>;

export const TeamPromptAdapterInputSchema = z.object({
  jobId: z.string().trim().min(1).max(120),
  mode: TeamPromptAdapterModeSchema,
  workspaceType: AgentTeamWorkspaceTypeSchema,
  rawPrompt: z.string().trim().min(1).max(24_000),
  targetRole: TeamPromptTargetRoleSchema.optional(),
  preferredAgentMode: SubagentAgentModeSchema.optional()
});
export type TeamPromptAdapterInput = z.infer<
  typeof TeamPromptAdapterInputSchema
>;

export const AdaptedTeamMemberDraftSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(1_000),
  systemPrompt: z.string().trim().min(1).max(20_000),
  agentMode: SubagentAgentModeSchema.default("standard")
});
export type AdaptedTeamMemberDraft = z.infer<
  typeof AdaptedTeamMemberDraftSchema
>;

export const TeamPromptAdapterResultSchema = z.object({
  mode: TeamPromptAdapterModeSchema,
  teamNameSuggestion: z.string().trim().max(80).optional(),
  strippedConflicts: z.array(z.string().trim().min(1).max(400)).max(20),
  preservedBoundaries: z.array(z.string().trim().min(1).max(400)).max(20),
  adaptedMembers: z.array(AdaptedTeamMemberDraftSchema).min(1).max(8)
});
export type TeamPromptAdapterResult = z.infer<
  typeof TeamPromptAdapterResultSchema
>;

export function assertTeamPromptAdapterBudget(
  input: TeamPromptAdapterInput,
  profile: { systemPrompt: string },
  model: { contextWindow?: number | undefined; maxTokens?: number | undefined }
): void {
  const est =
    Math.ceil(
      (JSON.stringify(input).length +
        (profile.systemPrompt.length || TEAM_PROMPT_ADAPTER_METHOD_LIMIT)) *
        1.1
    ) + 2500;
  if (
    model.contextWindow &&
    est + (model.maxTokens ?? 4096) > model.contextWindow
  ) {
    throw new Error(
      "提交的提示词长度超出当前模型上下文容量，请精简无关示例或更换更大窗口的模型。"
    );
  }
}
