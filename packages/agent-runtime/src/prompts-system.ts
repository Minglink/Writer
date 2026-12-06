import type { CloudExpertRef, PromptLocale } from "@writer/contracts";
import { mainAgentHasWebSearch } from "./web-search/mount";
import { webSearchPromptForProvider } from "./web-search/prompt";
import { buildWriterSystemPrompt } from "./prompts-base";
import {
  buildLibraryRuntimeRequirements,
  libraryAgentHeader
} from "./prompts-library";
import { buildLongWorkspaceRules } from "./prompts-long-rules";
import { buildAcademicSystemPrompt } from "./prompts-academic";
import { buildMysteryWorkspaceRules } from "./mystery";
import { buildWritingSystemPrompt } from "./prompts-writing";
import { promptLocaleOf } from "./prompt-locale";
import type { AgentRunInput } from "./runtime-types";
import { renderSubagentAuthoringSystemPrompt } from "./subagent-authoring-tools";
import { writeApprovalBoundary } from "./write-approval";
import { bookImagePreservationRule } from "./prompts-book-images";

export { buildWriterSystemPrompt } from "./prompts-base";

function appendWorkspaceWebSearchPrompt(
  prompt: string,
  input: AgentRunInput
): string {
  if (!input.webSearch || !mainAgentHasWebSearch(input)) return prompt;
  return [
    prompt,
    "",
    webSearchPromptForProvider(
      input.webSearch.providerId,
      promptLocaleOf(input)
    )
  ].join("\n");
}

function buildSubagentAuthoringPrompt(
  basePrompt: string,
  input: AgentRunInput
): string {
  const english = promptLocaleOf(input) === "en-US";
  return [
    basePrompt,
    "",
    english
      ? "[Current task: turn a skill into a team member]"
      : "【当前任务：技能转子智能体】",
    renderSubagentAuthoringSystemPrompt(
      input.workspaceContext!.subagentAuthoring!
    ).trim(),
    "",
    english
      ? "[Writer tool boundary for turning a skill into a team member]"
      : "【Writer 技能转子智能体工具边界】",
    english
      ? "Use only the tools listed for this turn (reading skills, writing the draft and so on). write_subagent_draft only updates the preview; it never writes to an agent team. Adding the member requires the user's confirmation in the interface."
      : "只能使用本轮列出的工具（技能读取、草稿写入等）。write_subagent_draft 只更新预览区，不会写入智能体团队；正式加入必须等待用户在界面中确认。"
  ].join("\n");
}

function buildWorkspaceAgentSystemPrompt(
  basePrompt: string,
  input: AgentRunInput,
  toolNames?: readonly string[]
): string {
  if (input.workspaceContext?.subagentAuthoring) {
    return buildSubagentAuthoringPrompt(basePrompt, input);
  }
  const locale = promptLocaleOf(input);
  const libraryProfile = input.libraryAgentProfile;
  const libraryWorkspace = input.workspaceContext?.libraryWorkspace;
  if (libraryProfile && libraryWorkspace) {
    return [
      basePrompt,
      "",
      libraryAgentHeader(libraryProfile, locale),
      libraryProfile.systemPrompt.trim(),
      "",
      buildLibraryRuntimeRequirements(libraryWorkspace, input, locale)
    ].join("\n");
  }
  const longWorkspace = input.workspaceContext?.longWorkspace;
  const longProfile = input.longAgentProfile;
  if (longProfile && longWorkspace) {
    return [
      basePrompt,
      "",
      locale === "en-US"
        ? `[Current long-form agent: ${longProfile.label}]`
        : `【当前长篇智能体：${longProfile.label}】`,
      longProfile.systemPrompt.trim(),
      "",
      buildLongWorkspaceRules(locale),
      "",
      writeApprovalBoundary(input.writeApprovalMode, locale)
    ].join("\n");
  }
  if (input.academicAgentProfile && input.workspaceContext?.academicWorkspace) {
    return buildAcademicSystemPrompt(basePrompt, input, toolNames);
  }
  const mysteryWorkspace = input.workspaceContext?.mysteryWorkspace;
  const mysteryProfile = input.mysteryAgentProfile;
  if (mysteryProfile && mysteryWorkspace) {
    return [
      basePrompt,
      "",
      locale === "en-US"
        ? `[Current murder-mystery agent: ${mysteryProfile.label}]`
        : `【当前剧本杀智能体：${mysteryProfile.label}】`,
      mysteryProfile.systemPrompt.trim(),
      "",
      buildMysteryWorkspaceRules(
        locale,
        mysteryWorkspace.workspaceIndex.boardSpec.narrativePerson,
        toolNames
      ),
      "",
      writeApprovalBoundary(input.writeApprovalMode, locale)
    ].join("\n");
  }
  return buildWritingSystemPrompt(basePrompt, input, toolNames);
}

function stageLabelForCloudExpert(
  stageTag: string | undefined,
  english: boolean
): string {
  switch (stageTag) {
    case "opening-hook":
      return english
        ? "Opening hook & early retention"
        : "开篇黄金三章与追读钩子";
    case "worldbuilding":
      return english
        ? "Worldbuilding & core premise"
        : "世界观硬规则与核心设定";
    case "chapter-outline":
      return english ? "Chapter outline & beat cards" : "分卷细纲与章卡卡点";
    case "draft-writing":
      return english
        ? "Chapter/scene prose drafting"
        : "章节正文执笔与节奏推进";
    case "polish-deai":
      return english ? "De-AI voice polishing" : "去AI味与真人呼吸润色";
    case "continuity-audit":
      return english
        ? "Continuity & anti-retcon audit"
        : "连贯性校验与防穿帮归档";
    default:
      return english ? "Co-writing specialty" : "核心创作专长";
  }
}

function buildActiveCloudExpertSynergyBlock(
  expert: CloudExpertRef | undefined,
  toolNames: readonly string[] | undefined,
  locale: PromptLocale
): string {
  if (!expert) return "";
  const english = locale === "en-US";
  const stageLabel = stageLabelForCloudExpert(expert.stageTag, english);
  const hasTeam = Boolean(toolNames?.includes("spawn_subagent"));
  if (english) {
    return [
      `[Active Cloud Co-Writer: ${expert.expertTitle} (${stageLabel})]`,
      "1. Book canon & AGENTS.md first: this work's AGENTS.md, POV firewall (Do not reveal / Must not spoil), character voice, lexicon register, and continuity ledger strictly outrank generic style templates.",
      "2. Pure manuscript tool writes: when calling create or edit on work documents, pass ONLY pure manuscript/card text in content or new_text — never include wrapper headings such as [Polished Text], [Diagnostic Summary], or chapter titles inside document bodies; keep diagnostic notes in your chat reply.",
      ...(hasTeam
        ? [
            `3. Stage-aware team synergy: because you are the active cloud specialist for "${stageLabel}", execute tasks matching this specialty YOURSELF instead of outsourcing them to a generic subagent, while delegating other pipeline stages via spawn_subagent.`
          ]
        : [])
    ].join("\n");
  }
  return [
    `【当前伴写专家协同规则：${expert.expertTitle}（专攻：${stageLabel}）】`,
    "1. 本书设定与 AGENTS.md 最高优先：当前作品的 AGENTS.md、章卡视角防火墙（禁止透露/不能写破）、时代语域、人物声线与连续性硬账本具有最高约束力；专家技法必须服从本书人称、语域与事实边界，严禁串味或越界剧透。",
    "2. 纯净文稿写入铁律：调用 create / edit 写入或精修作品文件时，content / new_text 参数内只能提交纯正式文稿或设定文本，严禁把【精修正文】【诊断摘要】【改稿说明】或章节标题写进正文文件；分析与改动要点一律只放在对话回复中。",
    ...(hasTeam
      ? [
          `3. 伴写专家与写文团分工协同：当前同时启用了写文团队（spawn_subagent），凡属你专攻的「${stageLabel}」环节由你作为伴写专家亲自执笔把关（不要转包给同工种普通本地成员而浪费专家能力），其余上下游环节（如前置设定/大纲或后续连贯归档）仍通过 spawn_subagent 调度对应团队成员协同完成。`
        ]
      : [])
  ].join("\n");
}

/**
 * Layers: ground rules → editable role prompt → short/script AGENTS.md →
 * non-editable workspace rules and write approval → optional web search. `basePrompt` overrides the ground
 * rules (tests and embedders); otherwise they follow the run's language.
 *
 * @internal Exported for workspace-type prompt regression tests.
 */
export function buildEffectiveSystemPrompt(
  basePrompt: string | undefined,
  input: AgentRunInput,
  toolNames?: readonly string[]
): string {
  const locale = promptLocaleOf(input);
  const activeExpert =
    input.activeCloudExpert ??
    (input.runtimeConfig?.cloudExpert
      ? {
          expertId: input.runtimeConfig.cloudExpert.expertId,
          expertTitle: input.runtimeConfig.cloudExpert.expertTitle
        }
      : undefined);
  const expertBlock = buildActiveCloudExpertSynergyBlock(
    activeExpert,
    toolNames,
    locale
  );
  return appendWorkspaceWebSearchPrompt(
    [
      buildWorkspaceAgentSystemPrompt(
        basePrompt ?? buildWriterSystemPrompt(locale),
        input,
        toolNames
      ),
      ...(expertBlock ? ["", expertBlock] : []),
      "",
      bookImagePreservationRule(locale)
    ].join("\n"),
    input
  );
}
