import type {
  ExpertStageTag,
  ExpertWorkspaceType,
  ThinkingLevelOption
} from "../../shared/catalog-meta";

export type CuratedDomain =
  | "novel-drafting"
  | "worldbuilding"
  | "outlining"
  | "hooks"
  | "polishing-deai"
  | "scriptwriting"
  | "copywriting"
  | "general-writing";

export interface CuratedManifestEntry {
  readonly slug: string;
  readonly domain: CuratedDomain;
  readonly title: string;
  readonly tagline: string;
  readonly overview: string;
  readonly usageGuide: string;
  readonly workspaceType: ExpertWorkspaceType;
  readonly stageTag: ExpertStageTag;
  readonly tags: readonly string[];
  readonly recommendedTemperature: number;
  readonly recommendedThinking: ThinkingLevelOption;
  readonly sourceRepoUrl: string;
  readonly sourceLicense: "MIT" | "Apache-2.0";
  readonly sourceAuthor: string;
  readonly branch: string;
  readonly filePath: string;
  readonly referencePaths?: readonly string[];
  readonly referenceNotes?: string;
}

export interface CuratedSkillRecord {
  readonly slug: string;
  readonly domain: CuratedDomain;
  readonly title: string;
  readonly tagline: string;
  readonly overview: string;
  readonly workspaceType: ExpertWorkspaceType;
  readonly stageTag: ExpertStageTag;
  readonly tags: readonly string[];
  readonly usageGuide: string;
  readonly sampleBefore: string;
  readonly sampleAfter: string;
  readonly contactInfo: string;
  readonly skillPrompt: string;
  readonly recommendedTemperature: number;
  readonly recommendedThinking: ThinkingLevelOption;
  readonly antiExtractEnabled: boolean;
  readonly visibility: "public";
  readonly isFree: true;
  readonly sourceRepoUrl: string;
  readonly sourceLicense: "MIT" | "Apache-2.0";
  readonly sourceAuthor: string;
  readonly sourceFileUrl: string;
}

export interface CuratedImportOptions {
  readonly dryRun?: boolean;
  readonly skills?: readonly CuratedSkillRecord[];
  readonly now?: string;
}

export interface CuratedImportSummary {
  readonly total: number;
  readonly inserted: number;
  readonly updated: number;
  readonly unchanged: number;
  readonly dryRun: boolean;
  readonly curatorUserId: string;
}
