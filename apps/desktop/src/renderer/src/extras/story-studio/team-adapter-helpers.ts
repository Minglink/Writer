import {
  AGENT_TEAM_PROFILE_NAME_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_MAX_COUNT,
  SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH,
  isStarterWritingTeamId,
  type AdaptedTeamMemberDraft,
  type AgentTeamProfile,
  type AgentTeamProfileSaveInput,
  type ShortAgentSubagentDefinition,
  type SubagentAgentMode,
  type TeamPromptAdapterMode
} from "@writer/contracts/renderer";

export interface RoleContractPreview {
  modeLabel: string;
  lockedHighlights: string[];
}

export const AGENT_MODE_DISPLAY_LABELS: Readonly<
  Record<SubagentAgentMode, string>
> = {
  standard: "标准执行（可读写工作区）",
  "pure-read": "只读审校（禁调用写入工具）",
  "pure-bare": "无工具盲演（物理隔离大纲）"
};

export function isBuiltinOrStarterTeam(
  teamId: string,
  teamName?: string
): boolean {
  const trimmed = teamId.trim();
  const cleanName = teamName?.trim() ?? "";
  return (
    isStarterWritingTeamId(trimmed) ||
    trimmed.startsWith("starter-") ||
    trimmed === "default" ||
    /^默认(?:长篇|短篇|剧本|学术|剧本杀)团队$/u.test(cleanName)
  );
}

export function extractRoleContractPreview(
  role: Pick<
    ShortAgentSubagentDefinition,
    "id" | "name" | "description" | "systemPrompt" | "agentMode"
  >
): RoleContractPreview {
  const mode = role.agentMode ?? "standard";
  const highlights: string[] = [
    `核心职能锁死：${role.description}`,
    `运行权限模式：${AGENT_MODE_DISPLAY_LABELS[mode]}`
  ];

  const prompt = role.systemPrompt;
  const checks: Array<{ regex: RegExp; text: string }> = [
    {
      regex: /edit\s*工具|document\s*=\s*["']body["']/iu,
      text: '强制工具落盘：必须调用 edit(document="body") 写入工作区，严禁把全文只贴在对话框'
    },
    {
      regex: /create\s*（?\s*kind\s*=\s*["']draft_section["']/iu,
      text: '分节落盘协议：已有小节调 edit(document="body")，未建小节调 create(kind="draft_section")'
    },
    {
      regex: /propose_continuity_commit|handoff/iu,
      text: "连续性账本协议：通过 propose_continuity_commit 提交状态与 <=1,000 字倒金字塔 handoff"
    },
    {
      regex: /禁止透露：[\s\S]{0,40}不能写破：|视角防火墙/u,
      text: "视角防火墙四键：章卡固定保留 `视角：`、`禁止透露：`、`不能写破：`、`知情边界：`"
    },
    {
      regex: /reference_card/iu,
      text: "资料卡边界：仅允许维护 reference_card，严禁越界篡改论文 body"
    },
    {
      regex: /引号必须成对闭合|引号成对闭合/u,
      text: "排版铁律：一人一段对白与单自然段双引号成对闭合"
    },
    {
      regex: /不调用写入工具|不修改作品|严禁篡改原有核心事件/u,
      text: "禁区红线：不越权改写其他阶段文档、不篡改已确认核心剧情事实"
    }
  ];

  for (const check of checks) {
    if (check.regex.test(prompt) && highlights.length < 6) {
      highlights.push(check.text);
    }
  }

  return {
    modeLabel: AGENT_MODE_DISPLAY_LABELS[mode],
    lockedHighlights: highlights
  };
}

export function sanitizeValidSubagentId(
  raw: string,
  fallbackIndex = 1
): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^[^A-Za-z0-9]+/, "")
    .replace(/_+/g, "_")
    .slice(0, 100);
  if (cleaned && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(cleaned)) {
    return cleaned;
  }
  return `adapted_role_${fallbackIndex}`;
}

export function ensureUniqueTeamName(
  desiredName: string,
  existingNames: readonly string[]
): string {
  const normalizedSet = new Set(
    existingNames.map((n) => n.trim().toLocaleLowerCase())
  );
  const clean =
    desiredName.trim().slice(0, AGENT_TEAM_PROFILE_NAME_MAX_LENGTH) ||
    "定制创作团队";
  if (!normalizedSet.has(clean.toLocaleLowerCase())) {
    return clean;
  }
  const stem = clean.replace(/\s+\d+$/u, "").trim() || clean;
  for (let i = 2; i <= 99; i += 1) {
    const suffix = ` ${i}`;
    const candidate = `${stem.slice(0, AGENT_TEAM_PROFILE_NAME_MAX_LENGTH - suffix.length)}${suffix}`;
    if (!normalizedSet.has(candidate.toLocaleLowerCase())) {
      return candidate;
    }
  }
  return `${stem.slice(0, 72)} ${Date.now().toString(36).slice(-4)}`;
}

export function buildUniqueTeamCopyName(
  baseName: string,
  existingNames: readonly string[]
): string {
  const normalizedSet = new Set(
    existingNames.map((n) => n.trim().toLocaleLowerCase())
  );
  const strippedBase = baseName
    .trim()
    .replace(/\s*·\s*定制版(?:\s+\d+)?$/u, "")
    .trim();
  const cleanBase = strippedBase.slice(0, 62) || "定制写文团队";
  const firstCandidate = `${cleanBase} · 定制版`;

  if (
    firstCandidate.length <= AGENT_TEAM_PROFILE_NAME_MAX_LENGTH &&
    !normalizedSet.has(firstCandidate.toLocaleLowerCase())
  ) {
    return firstCandidate;
  }

  for (let i = 2; i <= 99; i += 1) {
    const suffix = ` · 定制版 ${i}`;
    const candidate = `${cleanBase.slice(0, AGENT_TEAM_PROFILE_NAME_MAX_LENGTH - suffix.length)}${suffix}`;
    if (!normalizedSet.has(candidate.toLocaleLowerCase())) {
      return candidate;
    }
  }
  return `${cleanBase.slice(0, 60)} · ${Date.now().toString(36).slice(-4)}`;
}

function fitSubagentDraft(
  draft: AdaptedTeamMemberDraft,
  existingIds: Set<string>,
  existingNames: Set<string>,
  idx: number
): ShortAgentSubagentDefinition {
  const baseId = sanitizeValidSubagentId(draft.id, idx + 1);
  let id = baseId;
  let seq = 2;
  while (existingIds.has(id.toLocaleLowerCase())) {
    id = `${baseId.slice(0, 108)}_${seq}`;
    seq += 1;
  }
  existingIds.add(id.toLocaleLowerCase());

  const baseName =
    draft.name.trim().slice(0, SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH) ||
    `定制专员 ${idx + 1}`;
  let name = baseName;
  let nameSeq = 2;
  while (existingNames.has(name.toLocaleLowerCase())) {
    const suffix = ` ${nameSeq}`;
    name = `${baseName.slice(0, SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH - suffix.length)}${suffix}`;
    nameSeq += 1;
  }
  existingNames.add(name.toLocaleLowerCase());

  return {
    id,
    name,
    description:
      draft.description
        .trim()
        .slice(0, SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH) || name,
    systemPrompt:
      draft.systemPrompt
        .trim()
        .slice(0, SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH) ||
      draft.description.trim(),
    enabled: true,
    agentMode: draft.agentMode ?? "standard",
    webSearchMode: "off",
    modelMode: "inherit"
  };
}

export function applyAdaptedMembersToTeamSettings(
  baseSettings: AgentTeamProfile["settings"],
  mode: TeamPromptAdapterMode,
  adaptedMembers: readonly AdaptedTeamMemberDraft[],
  targetRoleId?: string
): AgentTeamProfileSaveInput["settings"] {
  const cloned = structuredClone(
    baseSettings
  ) as AgentTeamProfileSaveInput["settings"];

  if (mode === "merge-role" && targetRoleId && adaptedMembers[0]) {
    const patch = adaptedMembers[0];
    let updatedAny = false;
    for (const lane of cloned.teams) {
      const targetIndex = lane.subagents.findIndex(
        (sub) => sub.id === targetRoleId
      );
      if (targetIndex < 0) continue;
      updatedAny = true;
      const original = lane.subagents[targetIndex]!;
      const otherNames = new Set(
        lane.subagents
          .filter((_, i) => i !== targetIndex)
          .map((s) => s.name.toLocaleLowerCase())
      );
      let nextName =
        patch.name.trim().slice(0, SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH) ||
        original.name;
      if (otherNames.has(nextName.toLocaleLowerCase())) {
        nextName = original.name;
      }
      lane.subagents[targetIndex] = {
        ...original,
        name: nextName,
        description:
          patch.description
            .trim()
            .slice(0, SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH) ||
          original.description,
        systemPrompt:
          patch.systemPrompt
            .trim()
            .slice(0, SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH) ||
          original.systemPrompt,
        enabled: true
      };
    }
    if (!updatedAny) {
      throw new Error(
        "所选目标团队中不存在该角色，请重新选择目标角色并运行无损适配。"
      );
    }
    return cloned;
  }

  if (mode === "split-team") {
    for (const lane of cloned.teams) {
      const usedIds = new Set<string>();
      const usedNames = new Set<string>();
      lane.subagents = adaptedMembers.map((draft, idx) =>
        fitSubagentDraft(draft, usedIds, usedNames, idx)
      );
    }
    return cloned;
  }

  // new-specialist (or merge-role fallback if targetRoleId wasn't in lanes)
  for (const lane of cloned.teams) {
    if (
      lane.subagents.length + adaptedMembers.length >
      SHORT_AGENT_SUBAGENT_MAX_COUNT
    ) {
      throw new Error(
        `目标团队角色数量已达上限（${SHORT_AGENT_SUBAGENT_MAX_COUNT} 名），请先移除闲置角色或改用「拆编为新团队」。`
      );
    }
    const usedIds = new Set(
      lane.subagents.map((s) => s.id.toLocaleLowerCase())
    );
    const usedNames = new Set(
      lane.subagents.map((s) => s.name.toLocaleLowerCase())
    );
    for (const [idx, draft] of adaptedMembers.entries()) {
      lane.subagents.push(fitSubagentDraft(draft, usedIds, usedNames, idx));
    }
  }
  return cloned;
}
