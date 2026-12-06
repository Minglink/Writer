import { describe, expect, it } from "vitest";
import {
  AgentTeamProfileSchema,
  SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH,
  STARTER_LONG_AI_WRITING_TEAM_ID,
  STARTER_LONG_AI_WRITING_TEAM_PROFILE,
  STARTER_SCRIPT_AI_WRITING_TEAM_ID,
  STARTER_SCRIPT_AI_WRITING_TEAM_PROFILE,
  STARTER_SHORT_AI_WRITING_TEAM_ID,
  STARTER_SHORT_AI_WRITING_TEAM_PROFILE,
  STARTER_WRITING_AGENT_TEAM_PROFILES,
  isStarterWritingTeamId
} from "./index";

describe("starter writing agent teams", () => {
  it("validates all three embedded beginner writing teams against strict contracts", () => {
    expect(STARTER_WRITING_AGENT_TEAM_PROFILES).toHaveLength(3);
    for (const profile of STARTER_WRITING_AGENT_TEAM_PROFILES) {
      const parsed = AgentTeamProfileSchema.parse(profile);
      expect(isStarterWritingTeamId(parsed.id)).toBe(true);
      expect(parsed.settings.parallelSubagents).toBe(false);
      const members = parsed.settings.teams[0]!.subagents;
      expect(members.length).toBeGreaterThanOrEqual(4);
      for (const member of members) {
        expect(member.enabled).toBe(true);
        expect(member.modelMode).toBe("inherit");
        expect(member.agentMode).toBe("standard");
        expect(member.webSearchMode).toBe("off");
        expect(member.description.length).toBeLessThanOrEqual(
          SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH
        );
        expect(member.systemPrompt.length).toBeLessThanOrEqual(
          SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH
        );
      }
    }
    expect(isStarterWritingTeamId("team_custom_other")).toBe(false);
  });

  it("encodes full pipeline stages from outline, character, 4-part drafting, de-AI polish, to continuity", () => {
    expect(STARTER_LONG_AI_WRITING_TEAM_PROFILE.id).toBe(
      STARTER_LONG_AI_WRITING_TEAM_ID
    );
    const longMembers =
      STARTER_LONG_AI_WRITING_TEAM_PROFILE.settings.teams[0]!.subagents;
    expect(longMembers.map((m) => m.id)).toEqual([
      "outline_architect",
      "character_sculptor",
      "chapter_craftsman",
      "deai_voice_polisher",
      "continuity_guardian"
    ]);
    expect(longMembers[0]!.systemPrompt).toContain("英雄之旅");
    expect(longMembers[1]!.systemPrompt).toContain("五维声线区分");
    expect(longMembers[2]!.systemPrompt).toContain("0%-20%");
    expect(longMembers[2]!.systemPrompt).toContain("15 类高阶钩子");
    expect(longMembers[3]!.systemPrompt).toContain("七分写、三分藏");
    expect(longMembers[4]!.systemPrompt).toContain("一答一新");

    expect(STARTER_SHORT_AI_WRITING_TEAM_PROFILE.id).toBe(
      STARTER_SHORT_AI_WRITING_TEAM_ID
    );
    expect(
      STARTER_SHORT_AI_WRITING_TEAM_PROFILE.settings.teams[0]!.subagents.map(
        (m) => m.id
      )
    ).toEqual([
      "short_structure_planner",
      "short_character_designer",
      "short_scene_writer",
      "short_deai_editor"
    ]);

    expect(STARTER_SCRIPT_AI_WRITING_TEAM_PROFILE.id).toBe(
      STARTER_SCRIPT_AI_WRITING_TEAM_ID
    );
    expect(
      STARTER_SCRIPT_AI_WRITING_TEAM_PROFILE.settings.teams[0]!.subagents.map(
        (m) => m.id
      )
    ).toEqual([
      "drama_hook_planner",
      "drama_character_builder",
      "drama_episode_writer",
      "drama_script_polisher"
    ]);
  });
});
