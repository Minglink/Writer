import {
  AGENT_TEAM_PACKAGE_FORMAT,
  AGENT_TEAM_PACKAGE_VERSION,
  AGENT_TEAM_PROFILE_NAME_MAX_LENGTH,
  AgentTeamImportProfileSchema,
  AgentTeamImportSettingsSchema,
  AgentTeamPackageManifestSchema,
  AgentTeamProfileSchema,
  SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH,
  type AgentTeamProfile,
  type AgentTeamWorkspaceType,
  type ShortAgentSubagentDefinition
} from "@writer/contracts";
import { createAgentTeamProfile } from "./agent-team-profile-factory";
import { nativeMessages, nativeText } from "./native-i18n";

export const AGENT_TEAM_CONFIG_MAX_BYTES = 4 * 1024 * 1024;

const THIRD_PARTY_TEAM_FORMATS = new Set([
  "deepwrite-agent-team",
  "dw-agent-team"
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapThirdPartyWorkspaceType(raw: unknown): AgentTeamWorkspaceType {
  if (typeof raw !== "string") return "long";
  const key = raw.trim().toLowerCase();
  if (
    key === "short" ||
    key.includes("short") ||
    key.includes("media") ||
    key.includes("article")
  ) {
    return "short";
  }
  if (key === "script" || key.includes("drama") || key.includes("screenplay")) {
    return "script";
  }
  if (key === "mystery" || key.includes("jubensha") || key.includes("larp")) {
    return "mystery";
  }
  if (key === "academic" || key.includes("paper") || key.includes("thesis")) {
    return "academic";
  }
  return "long";
}

function mapThirdPartyAgentMode(
  raw: unknown
): "standard" | "pure-read" | "pure-bare" {
  if (raw === "pure-read" || raw === "readonly" || raw === "read-only") {
    return "pure-read";
  }
  if (raw === "pure-bare" || raw === "blind" || raw === "isolated") {
    return "pure-bare";
  }
  return "standard";
}

function sanitizeSubagentId(raw: unknown, index: number): string {
  const base =
    typeof raw === "string"
      ? raw
          .trim()
          .replace(/[^A-Za-z0-9_-]+/gu, "_")
          .replace(/^[^A-Za-z0-9]+/u, "")
          .slice(0, 80)
      : "";
  return base || `member_${index + 1}`;
}

function tryNormalizeThirdPartyTeamJson(
  record: Record<string, unknown>,
  fallbackName?: string
): AgentTeamProfile | null {
  const format =
    typeof record.format === "string" ? record.format.trim().toLowerCase() : "";
  const isKnownThirdPartyFormat = THIRD_PARTY_TEAM_FORMATS.has(format);
  if (format && !isKnownThirdPartyFormat) return null;
  if (!isKnownThirdPartyFormat && "settings" in record) return null;

  const teamRoot = isRecord(record.team) ? record.team : record;
  const settingsRoot = isRecord(teamRoot.settings)
    ? teamRoot.settings
    : teamRoot;

  let rawSubagents: unknown[] | null = null;
  if (Array.isArray(settingsRoot.teams)) {
    const collected: unknown[] = [];
    for (const lane of settingsRoot.teams) {
      if (isRecord(lane) && Array.isArray(lane.subagents)) {
        collected.push(...lane.subagents);
      } else if (isRecord(lane) && Array.isArray(lane.members)) {
        collected.push(...lane.members);
      }
    }
    if (collected.length > 0) rawSubagents = collected;
  }
  if (!rawSubagents) {
    for (const key of ["members", "subagents", "agents"] as const) {
      if (Array.isArray(settingsRoot[key]) && settingsRoot[key].length > 0) {
        rawSubagents = settingsRoot[key];
        break;
      }
    }
  }

  if (!isKnownThirdPartyFormat && !rawSubagents) return null;
  if (!rawSubagents || rawSubagents.length === 0) return null;

  const workspaceType = mapThirdPartyWorkspaceType(
    teamRoot.workspaceType ??
      teamRoot.workspace_type ??
      settingsRoot.workspaceType ??
      settingsRoot.workspace_type ??
      teamRoot.category ??
      teamRoot.type
  );

  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  const subagents: ShortAgentSubagentDefinition[] = [];

  for (const [idx, entry] of rawSubagents.entries()) {
    if (!isRecord(entry)) continue;
    const rawPrompt =
      entry.systemPrompt ??
      entry.system_prompt ??
      entry.prompt ??
      entry.instructions;
    const prompt =
      typeof rawPrompt === "string"
        ? rawPrompt
            .trim()
            .slice(0, SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH)
        : "";
    if (!prompt) continue;

    const rawName = entry.name ?? entry.title ?? entry.role;
    let name =
      typeof rawName === "string" && rawName.trim()
        ? rawName.trim().slice(0, SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH)
        : `成员 ${idx + 1}`;
    let suffix = 2;
    while (usedNames.has(name.toLocaleLowerCase())) {
      name = `${name.slice(0, SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH - 5)} (${suffix++})`;
    }
    usedNames.add(name.toLocaleLowerCase());

    let id = sanitizeSubagentId(entry.id ?? entry.slug, idx);
    let idSuffix = 2;
    while (usedIds.has(id.toLocaleLowerCase())) {
      id = `${id.slice(0, 72)}_${idSuffix++}`;
    }
    usedIds.add(id.toLocaleLowerCase());

    const rawDesc = entry.description ?? entry.summary ?? entry.tagline;
    const description =
      typeof rawDesc === "string" && rawDesc.trim()
        ? rawDesc.trim().slice(0, SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH)
        : prompt.slice(0, 120);

    subagents.push({
      id,
      name,
      description,
      systemPrompt: prompt,
      enabled: typeof entry.enabled === "boolean" ? entry.enabled : true,
      agentMode: mapThirdPartyAgentMode(
        entry.agentMode ?? entry.agent_mode ?? entry.mode
      ),
      modelMode: "inherit"
    });
  }

  if (subagents.length === 0) return null;

  const rawTeamName =
    teamRoot.name ?? teamRoot.title ?? record.name ?? record.title;
  const teamName = (
    typeof rawTeamName === "string" && rawTeamName.trim()
      ? rawTeamName.trim()
      : fallbackName?.trim() || "导入智能体团队"
  ).slice(0, AGENT_TEAM_PROFILE_NAME_MAX_LENGTH);

  const parallelSubagents = Boolean(
    settingsRoot.parallelSubagents ?? settingsRoot.parallel_subagents ?? false
  );

  const settings = (() => {
    switch (workspaceType) {
      case "long":
        return {
          workspaceType: "long" as const,
          parallelSubagents,
          teams: [{ parentAgentId: "long" as const, subagents }]
        };
      case "short":
        return {
          workspaceType: "short" as const,
          parallelSubagents,
          teams: [{ parentAgentId: "short" as const, subagents }]
        };
      case "script":
        return {
          workspaceType: "script" as const,
          parallelSubagents,
          teams: [{ parentAgentId: "script" as const, subagents }]
        };
      case "mystery":
        return {
          workspaceType: "mystery" as const,
          parallelSubagents,
          teams: [{ parentAgentId: "mystery" as const, subagents }]
        };
      case "academic":
        return {
          workspaceType: "academic" as const,
          parallelSubagents,
          teams: [{ parentAgentId: "academic" as const, subagents }]
        };
    }
  })();

  return AgentTeamProfileSchema.parse({
    id: "team_import",
    name: teamName,
    workspaceType,
    settings
  });
}

export function createAgentTeamPackageJson(
  team: AgentTeamProfile,
  now = new Date()
): Buffer {
  const manifest = AgentTeamPackageManifestSchema.parse({
    format: AGENT_TEAM_PACKAGE_FORMAT,
    version: AGENT_TEAM_PACKAGE_VERSION,
    exportedAt: now.toISOString(),
    team
  });
  const data = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  if (data.length > AGENT_TEAM_CONFIG_MAX_BYTES) {
    throw new Error(nativeText("agentTeamConfigTooLarge"));
  }
  return data;
}

export function readAgentTeamPackageJson(
  data: Buffer,
  fallbackName?: string
): AgentTeamProfile {
  if (data.length === 0 || data.length > AGENT_TEAM_CONFIG_MAX_BYTES) {
    throw new Error(nativeText("agentTeamConfigTooLarge"));
  }
  let text: string;
  try {
    // TextDecoder also removes a UTF-8 BOM written by some Windows editors.
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    throw new Error(nativeText("agentTeamConfigInvalidEncoding"));
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new Error(nativeText("agentTeamConfigInvalidJson"));
  }

  const record =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const schema =
    "format" in record || "team" in record
      ? AgentTeamPackageManifestSchema
      : "settings" in record
        ? AgentTeamImportProfileSchema
        : AgentTeamImportSettingsSchema;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const adapted = tryNormalizeThirdPartyTeamJson(record, fallbackName);
    if (adapted) return adapted;
    const issue = parsed.error.issues[0];
    throw new Error(
      nativeMessages().invalidAgentTeamConfig(
        issue?.path.join(".") || "root",
        issue?.message || "Invalid configuration"
      )
    );
  }
  const value = parsed.data;
  if ("format" in value) return value.team;
  if ("settings" in value) {
    return AgentTeamProfileSchema.parse({
      ...value,
      id: value.id ?? "team_import"
    });
  }
  return createAgentTeamProfile(value.workspaceType, fallbackName, value);
}
