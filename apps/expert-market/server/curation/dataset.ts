import curatedSkillsJson from "./sources/curated-skills.json" with { type: "json" };
import type { CuratedSkillRecord } from "./types";

export const CURATED_GITHUB_SKILLS: readonly CuratedSkillRecord[] =
  curatedSkillsJson as readonly CuratedSkillRecord[];
