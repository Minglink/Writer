export const STARTER_SHORT_AI_WRITING_TEAM_ID =
  "team_starter_ai_writing_short" as const;
export const STARTER_SCRIPT_AI_WRITING_TEAM_ID =
  "team_starter_ai_writing_script" as const;
export const STARTER_LONG_AI_WRITING_TEAM_ID =
  "team_starter_ai_writing_long" as const;

export const STARTER_WRITING_TEAM_IDS = [
  STARTER_SHORT_AI_WRITING_TEAM_ID,
  STARTER_SCRIPT_AI_WRITING_TEAM_ID,
  STARTER_LONG_AI_WRITING_TEAM_ID
] as const;

const STARTER_WRITING_TEAM_ID_SET: ReadonlySet<string> = new Set(
  STARTER_WRITING_TEAM_IDS
);

export function isStarterWritingTeamId(teamId: string): boolean {
  return STARTER_WRITING_TEAM_ID_SET.has(teamId);
}
