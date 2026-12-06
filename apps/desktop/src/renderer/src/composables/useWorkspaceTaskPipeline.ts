import { computed, nextTick, onScopeDispose, ref, watch, type Ref } from "vue";
import type {
  AgentTeamRunMode,
  AgentTeamWorkspaceType,
  UserPromptAttachment
} from "@writer/contracts";
import { locale } from "../i18n";
import type {
  AgentApprovalMode,
  AgentEditProposal,
  ChatMessage
} from "../types/conversation";
import { countPendingEditReviews } from "./agent-conversation/pending-review";

export type TaskPipelineWorkspaceType = "long" | "short" | "script";

export type LongTaskPipelinePresetId =
  "standard_full" | "from_existing_card" | "card_only";

export type ShortTaskPipelinePresetId =
  "standard_full" | "from_existing_outline" | "polish_only";

export interface LongTaskPipelineSteps {
  planCard: boolean;
  writeBody: boolean;
  auditProse: boolean;
  polishDeai: boolean;
  commitContinuity: boolean;
}

export interface ShortTaskPipelineSteps {
  checkOutline: boolean;
  writeSection: boolean;
  polishAndAudit: boolean;
}

export interface TaskPipelineWordRange {
  minWords: number;
  maxWords: number;
}

export interface TaskPipelineTeamMemberRef {
  id: string;
  name: string;
  description?: string;
}

export interface TaskPipelineLongProposalSnapshot {
  id: string;
  type: string;
  status:
    "waiting" | "previewing" | "ready" | "submitting" | "accepted" | "error";
  approvalMode?: AgentApprovalMode;
}

export type TaskPipelineRunStatus = "idle" | "running" | "waiting-approval";
export type TaskPipelinePhase = "step-a" | "step-b";
export type TaskPipelineStopReason =
  "completed" | "cancelled" | "error" | "stopped" | "rejected";

type DispatchSubState =
  | "idle"
  | "preparing"
  | "waiting-can-send"
  | "awaiting-run-start"
  | "running"
  | "waiting-approval";

export interface TaskPipelineRuntimeOwner {
  workspaceType: TaskPipelineWorkspaceType;
  bookId: string;
  sessionId: string;
}

export interface TaskPipelineRuntimeSnapshot {
  status: TaskPipelineRunStatus;
  dispatchSubState: DispatchSubState;
  owner: TaskPipelineRuntimeOwner | null;
  workspaceType: TaskPipelineWorkspaceType;
  longSteps: LongTaskPipelineSteps;
  shortSteps: ShortTaskPipelineSteps;
  wordRange: TaskPipelineWordRange;
  targetNote: string;
  currentChapter: number;
  totalChapters: number;
  phases: TaskPipelinePhase[];
  phaseIndex: number;
  savedApprovalMode: AgentApprovalMode | null;
  savedUserDraft: string | null;
  stepBaselineMessageCount: number;
  stepBaselineLongProposalIds: string[];
  stepSeenLongProposalIds: string[];
  stepAcceptedLongProposalIds: string[];
  sawPreflightBusy: boolean;
  runEpoch: number;
  lastStopReason: TaskPipelineStopReason | null;
}

export interface WorkspaceTaskPipelineConfigState {
  longPreset: LongTaskPipelinePresetId | "custom";
  shortPreset: ShortTaskPipelinePresetId | "custom";
  longSteps: LongTaskPipelineSteps;
  shortSteps: ShortTaskPipelineSteps;
  wordRanges: Record<TaskPipelineWorkspaceType, TaskPipelineWordRange>;
  targetNotes: Record<TaskPipelineWorkspaceType, string>;
  totalChaptersByType: Record<TaskPipelineWorkspaceType, number>;
  tempAutoApprove: boolean;
  autoEnableTeam: boolean;
}

export interface UseWorkspaceTaskPipelineOptions {
  workspaceType: () => AgentTeamWorkspaceType | undefined;
  bookId: () => string | undefined;
  bookTitle?: () => string;
  sessionId: () => string;
  draft?: () => string;
  responding: () => boolean;
  canSend: () => boolean;
  runtimeAvailable?: () => boolean;
  messages: () => readonly ChatMessage[];
  longProposalItems?: () => readonly TaskPipelineLongProposalSnapshot[];
  approvalMode: () => AgentApprovalMode;
  agentTeamMode?: () => AgentTeamRunMode;
  teamAvailable?: () => boolean;
  enabledTeamMembers?: () => readonly TaskPipelineTeamMemberRef[];
  preflightStallMs?: number;
  emitDraft: (value: string) => void;
  emitSend: (attachments: UserPromptAttachment[]) => void;
  emitStop?: () => void;
  emitSelectApproval: (mode: AgentApprovalMode) => void;
  emitSelectAgentTeamMode?: (mode: AgentTeamRunMode) => void;
  onNotify?: (
    kind: "info" | "success" | "warning" | "error",
    message: string
  ) => void;
  sharedRuntimeState?: Ref<TaskPipelineRuntimeSnapshot>;
  sharedConfigState?: Ref<WorkspaceTaskPipelineConfigState>;
}

export const LONG_PRESET_STEPS: Readonly<
  Record<LongTaskPipelinePresetId, LongTaskPipelineSteps>
> = {
  standard_full: {
    planCard: true,
    writeBody: true,
    auditProse: true,
    polishDeai: true,
    commitContinuity: true
  },
  from_existing_card: {
    planCard: false,
    writeBody: true,
    auditProse: true,
    polishDeai: true,
    commitContinuity: true
  },
  card_only: {
    planCard: true,
    writeBody: false,
    auditProse: false,
    polishDeai: false,
    commitContinuity: false
  }
};

export const SHORT_PRESET_STEPS: Readonly<
  Record<ShortTaskPipelinePresetId, ShortTaskPipelineSteps>
> = {
  standard_full: {
    checkOutline: true,
    writeSection: true,
    polishAndAudit: true
  },
  from_existing_outline: {
    checkOutline: false,
    writeSection: true,
    polishAndAudit: true
  },
  polish_only: {
    checkOutline: false,
    writeSection: false,
    polishAndAudit: true
  }
};

export const WORD_COUNT_BOUNDS: Readonly<
  Record<
    TaskPipelineWorkspaceType,
    { min: number; max: number; defaultMin: number; defaultMax: number }
  >
> = {
  long: { min: 1_000, max: 10_000, defaultMin: 3_000, defaultMax: 3_600 },
  short: { min: 500, max: 10_000, defaultMin: 2_200, defaultMax: 3_000 },
  script: { min: 500, max: 10_000, defaultMin: 1_200, defaultMax: 1_800 }
};

export function isTaskPipelineWorkspaceType(
  value: AgentTeamWorkspaceType | undefined
): value is TaskPipelineWorkspaceType {
  return value === "long" || value === "short" || value === "script";
}

export function clampWordCountRange(
  workspaceType: TaskPipelineWorkspaceType,
  minWords: number,
  maxWords: number
): TaskPipelineWordRange {
  const bounds = WORD_COUNT_BOUNDS[workspaceType];
  const rawMin = Number.isFinite(minWords)
    ? Math.round(minWords)
    : bounds.defaultMin;
  const rawMax = Number.isFinite(maxWords)
    ? Math.round(maxWords)
    : bounds.defaultMax;
  const clampedMin = Math.min(bounds.max, Math.max(bounds.min, rawMin));
  const clampedMax = Math.min(bounds.max, Math.max(bounds.min, rawMax));
  return clampedMin <= clampedMax
    ? { minWords: clampedMin, maxWords: clampedMax }
    : { minWords: clampedMax, maxWords: clampedMin };
}

export function clampChapterCount(totalChapters: number): number {
  if (!Number.isFinite(totalChapters)) return 1;
  return Math.min(5, Math.max(1, Math.round(totalChapters)));
}

export function hasLongCreationPhaseSteps(
  steps: LongTaskPipelineSteps
): boolean {
  return (
    steps.planCard || steps.writeBody || steps.auditProse || steps.polishDeai
  );
}

export function hasAnyShortPipelineSteps(
  steps: ShortTaskPipelineSteps
): boolean {
  return steps.checkOutline || steps.writeSection || steps.polishAndAudit;
}

export function resolveChapterPhases(
  workspaceType: TaskPipelineWorkspaceType,
  longSteps: LongTaskPipelineSteps,
  shortSteps: ShortTaskPipelineSteps
): TaskPipelinePhase[] {
  if (workspaceType === "long") {
    const phases: TaskPipelinePhase[] = [];
    if (hasLongCreationPhaseSteps(longSteps)) phases.push("step-a");
    if (longSteps.commitContinuity) phases.push("step-b");
    return phases;
  }
  return hasAnyShortPipelineSteps(shortSteps) ? ["step-a"] : [];
}

function detectLongPreset(
  steps: LongTaskPipelineSteps
): LongTaskPipelinePresetId | "custom" {
  for (const [id, preset] of Object.entries(LONG_PRESET_STEPS) as [
    LongTaskPipelinePresetId,
    LongTaskPipelineSteps
  ][]) {
    if (
      preset.planCard === steps.planCard &&
      preset.writeBody === steps.writeBody &&
      preset.auditProse === steps.auditProse &&
      preset.polishDeai === steps.polishDeai &&
      preset.commitContinuity === steps.commitContinuity
    ) {
      return id;
    }
  }
  return "custom";
}

function detectShortPreset(
  steps: ShortTaskPipelineSteps
): ShortTaskPipelinePresetId | "custom" {
  for (const [id, preset] of Object.entries(SHORT_PRESET_STEPS) as [
    ShortTaskPipelinePresetId,
    ShortTaskPipelineSteps
  ][]) {
    if (
      preset.checkOutline === steps.checkOutline &&
      preset.writeSection === steps.writeSection &&
      preset.polishAndAudit === steps.polishAndAudit
    ) {
      return id;
    }
  }
  return "custom";
}

function formatTeamDelegationBlock(
  teamActive: boolean,
  enabledMembers: readonly TaskPipelineTeamMemberRef[]
): string {
  if (teamActive && enabledMembers.length > 0) {
    const roster = enabledMembers
      .map((member) => `${member.name}（${member.id}）`)
      .join("、");
    return [
      `【团队串行编排】当前作品已启用写文团队成员：${roster}。`,
      "请优先调用 spawn_subagent（必须使用 depends_on 建立严格由前向后的串行依赖链，严禁并行改写同一份文稿）依次调度对应岗位子智能体；若某一步骤对应的专职岗位未启用，则由已启用的相近岗位或你（主智能体）直接承接落地，不得因缺少某个子角色而跳过步骤。"
    ].join("\n");
  }
  return "【顺序执行准则】请严格按下方步骤由前向后依次完成，涉及文稿写入或精修时必须调用写入工具提交修改提案，切勿只把正文贴在对话回复里。";
}

export interface BuildPipelinePromptInput {
  workspaceType: TaskPipelineWorkspaceType;
  phase: TaskPipelinePhase;
  longSteps: LongTaskPipelineSteps;
  shortSteps: ShortTaskPipelineSteps;
  wordRange: TaskPipelineWordRange;
  targetNote: string;
  currentChapter: number;
  totalChapters: number;
  bookTitle?: string;
  teamActive?: boolean;
  enabledTeamMembers?: readonly TaskPipelineTeamMemberRef[];
}

export function buildTaskPipelinePrompt(
  input: BuildPipelinePromptInput
): string {
  const range = clampWordCountRange(
    input.workspaceType,
    input.wordRange.minWords,
    input.wordRange.maxWords
  );
  const note = input.targetNote.trim();
  const teamBlock = formatTeamDelegationBlock(
    Boolean(input.teamActive),
    input.enabledTeamMembers ?? []
  );

  if (input.workspaceType === "long") {
    const hasStepA = hasLongCreationPhaseSteps(input.longSteps);
    const hasStepB = input.longSteps.commitContinuity;
    const chapterBadge =
      input.totalChapters > 1
        ? `第 ${input.currentChapter}/${input.totalChapters} 章`
        : "单章闭环";

    if (input.phase === "step-b") {
      const targetLine = hasStepA
        ? '上一轮目标章节的正文修改提案已完成落盘保存（磁盘 bodyStatus === "written"）。请立即对刚落盘的这一章执行连续性核查与账本归档：'
        : note
          ? `请针对目标章节说明「${note}」定位已落盘章节（bodyStatus === "written"），执行连续性核查与账本归档：`
          : '请针对当前最新已落盘正文的章节（bodyStatus === "written"），执行连续性核查与账本归档：';

      const roleHint =
        input.teamActive && (input.enabledTeamMembers?.length ?? 0) > 0
          ? "优先通过 spawn_subagent 委派团队中的连续性/伏笔负责角色（如 continuity_guardian / continuity_recorder；若未单独启用则由主智能体直接承接）"
          : "由你直接完整读取刚落盘的目标章正文、对应章卡与既有伏笔候选触点";

      return [
        `【🎯 目标任务 · ${chapterBadge} · 阶段 B：提交连续性报告】`,
        targetLine,
        `1. ${roleHint}，逐项核查五维人物动态（位置、情绪关系、能力伤势与银钱道具账本、认知防火墙）及前后时间线是否严丝合缝。`,
        '2. 调用 propose_continuity_commit 一并提交准确的 chapter_end_state（章末状态与本章剧情轨迹）、相关人物的 current_state / history 更新、本章既有伏笔候选触点核验（status 只能填 "committed" 或 "missed"，无候选触点时传 []），以及严格 <=1,000 字的倒金字塔 handoff（置顶三块：①即时时空与动作接续点；②五维硬账本快照；③跨章必圆隐患）。',
        "3. 本轮只做连续性核查与归档提案，不要重写已落盘的章节正文。"
      ].join("\n");
    }

    const headerSuffix = hasStepB ? " · 阶段 A：创作与精修" : " · 创作执行";
    const lines: string[] = [
      `【🎯 目标任务 · ${chapterBadge}${headerSuffix}】`
    ];

    if (input.currentChapter > 1) {
      lines.push(
        `【多章连写接续】当前是本轮连写的第 ${input.currentChapter}/${input.totalChapters} 章，前一章已完成正文落盘与连续性归档。请先读取最新归档的上一章 handoff 与结尾正文，紧接最新进度顺延推进下一章。${note ? `作者备注：${note}` : ""}`
      );
    } else if (note) {
      lines.push(`【目标章节与方向备注】${note}`);
    } else {
      lines.push(
        "【目标章节定位】请紧接本书当前最新进度推进下一待写章节（若当前编辑器已聚焦指定目标章卡，则围绕该章执行）。"
      );
    }

    lines.push(
      "【防串味与接续铁律】动笔或改稿前必须先读取本书 AGENTS.md、目标章卡（card）、上一章正文末尾与最新交接包（handoff），严格遵守既定叙事人称、时代语域、人物专属声线与章卡视角防火墙四键（视角 / 禁止透露 / 不能写破 / 知情边界），严禁越界剧透或与已有伤势/物资/时间线账本产生冲突。"
    );

    if (
      input.longSteps.writeBody ||
      input.longSteps.auditProse ||
      input.longSteps.polishDeai
    ) {
      lines.push(
        `【字数硬性锚定：${range.minWords}–${range.maxWords} 字】本章最终落盘纯小说正文字数必须严格落在 ${range.minWords}–${range.maxWords} 字区间内！主笔执笔时必须锚定篇幅密度（不足 ${range.minWords} 字时用空间器物质感、潜台词博弈与关键感官细节扎实扩充张力，绝不注水凑字；超出 ${range.maxWords} 字时果断删减无效日常过渡），审校与精修环节必须双重复核最终字数达标度，终结字数抽奖。`
      );
    }

    lines.push(teamBlock);
    lines.push("【本轮勾选执行步骤】");

    const stepItems: string[] = [];
    if (input.longSteps.planCard) {
      stepItems.push(
        "章纲规划：核对或补全目标章 card，明确不可删减的核心推进事件、承接上章与章末钩子，在「## 写作上下文」固定写齐 `视角：`、`禁止透露：`、`不能写破：`、`知情边界：` 四项视角防火墙键名，并附一行银钱/物资/时间算术自检（对应岗位参考：outline_architect / plot_architect）。"
      );
    }
    if (input.longSteps.writeBody) {
      stepItems.push(
        `正文撰写：严格依据本章 card、AGENTS.md 与上章 handoff 撰写纯小说正文并调用 edit 写入目标章 body（切勿混入章节标题或说明文字），开篇前 20% 强钩子直入、对话一人一段且双引号成对闭合，成稿纯正文字数严格达到 ${range.minWords}–${range.maxWords} 字（对应岗位参考：chapter_craftsman / chapter_writer）。`
      );
    }
    if (input.longSteps.auditProse) {
      stepItems.push(
        `总编审校：严查目标章正文与章卡的物理空间几何、单手伤势与道具归属账本、角色知情边界穿帮及字数是否达标（${range.minWords}–${range.maxWords} 字），输出精准原句定位与局部修改方案（对应岗位参考：prose_auditor / continuity_reviewer / continuity_guardian）。`
      );
    }
    if (input.longSteps.polishDeai) {
      stepItems.push(
        `去AI味精修：优先使用 edit 的局部 replacements 精修目标章 body，彻底打破三段式对称排比与连续等长工整句，清剿“眼底/眸光/蓦地/骤然/旋即/嘴角勾起一抹/五味杂陈/空气仿佛凝固”等高频机器词，严控破折号密度，七分写三分藏保留真人呼吸感，同时确保定稿字数保持在 ${range.minWords}–${range.maxWords} 字且不篡改原有剧情事实（对应岗位参考：deai_voice_polisher）。`
      );
    }
    lines.push(...stepItems.map((item, index) => `${index + 1}. ${item}`));

    if (hasStepB) {
      lines.push(
        '【两阶段落盘门禁（严格遵守）】本轮为「阶段 A」，完成上述文稿提案后请直接汇总交回，**本轮先不要调用 propose_continuity_commit**！待本章正文提案获批落盘（bodyStatus === "written"）后，下一轮将立即自动触发「阶段 B：提交连续性报告」。'
      );
    }

    return lines.join("\n");
  }

  const isScript = input.workspaceType === "script";
  const unitLabel = isScript ? "集" : "节";
  const progressBadge =
    input.totalChapters > 1
      ? `第 ${input.currentChapter}/${input.totalChapters} ${unitLabel}`
      : isScript
        ? "单集剧本闭环"
        : "单节短篇闭环";

  const lines: string[] = [`【🎯 目标任务 · ${progressBadge}】`];

  if (input.currentChapter > 1) {
    lines.push(
      `【连续推进】当前是本轮连写的第 ${input.currentChapter}/${input.totalChapters} ${unitLabel}，前一${unitLabel}已落盘。请先读取前一${unitLabel}末尾与状态记录，紧接最新进度顺延推进下一${unitLabel}。${note ? `作者备注：${note}` : ""}`
    );
  } else if (note) {
    lines.push(`【目标${unitLabel}与方向备注】${note}`);
  } else {
    lines.push(
      `【目标${unitLabel}定位】请结合当前作品目录与最新进度，围绕当前选中或下一待推进小${unitLabel}执行任务。`
    );
  }

  lines.push(
    isScript
      ? "【剧本格式与防串味铁律】动笔前先核对本书 AGENTS.md、分集细纲与人物档案，严守标准场次标题（序号. 内景/外景 地点 - 时间）、△可见动作调度与听声辨人角色对白格式，写入 body 时绝不混入集标题或非剧本分析说明。"
      : "【防串味与接续铁律】动笔前先核对本书 AGENTS.md、分节细纲与人物设定，严守既定叙事视角、时代语域、角色声线与知情边界，写入 body 时只写纯小说正文，绝不混入小节标题或分析说明。"
  );

  if (input.shortSteps.writeSection || input.shortSteps.polishAndAudit) {
    lines.push(
      `【字数硬性锚定：${range.minWords}–${range.maxWords} 字】本${unitLabel}最终落盘纯正文字数必须严格控制在 ${range.minWords}–${range.maxWords} 字区间内！主笔与审校环节须双重核验字数落在 ${range.minWords}–${range.maxWords} 字之间，拒绝篇幅缩水或注水拖沓。`
    );
  }

  lines.push(teamBlock);
  lines.push("【本轮勾选执行步骤】");

  const shortStepItems: string[] = [];
  if (input.shortSteps.checkOutline) {
    shortStepItems.push(
      isScript
        ? "细纲/卡点核对：核对或完善本集核心冲突事件（1-2 个高密度冲突，零日常注水）、角色知情边界与集末强视觉卡点（对应岗位参考：drama_hook_planner）。"
        : "细纲核对：核对或完善本节细纲，锁定唯一核心推进事件、视角知情边界、情绪峰值与节末钩子（对应岗位参考：short_structure_planner）。"
    );
  }
  if (input.shortSteps.writeSection) {
    shortStepItems.push(
      isScript
        ? `分集正文扩写：严格贴合 AGENTS.md 与人设执笔剧本正文并调用 edit / create 写入目标分集 body，开场 3 秒直接引爆冲突，台词短促有潜台词，篇幅严格达到 ${range.minWords}–${range.maxWords} 字（对应岗位参考：drama_episode_writer）。`
        : `小节正文扩写：按黄金四段式撰写纯小说正文并调用 edit / create 写入目标小节 body，前 20% 强冲突直入、对话一人一段且引号闭合，篇幅严格达到 ${range.minWords}–${range.maxWords} 字（对应岗位参考：short_scene_writer）。`
    );
  }
  if (input.shortSteps.polishAndAudit) {
    shortStepItems.push(
      isScript
        ? `去AI味与前后闭环审校：优先用 edit 的局部 replacements 打磨台词自然口语度，清除排比书面腔与“眸光/蓦地/骤然/嘴角勾起一抹”等机器词，核查跨集时间线、伤势妆造与道具状态连贯，并复核定稿字数在 ${range.minWords}–${range.maxWords} 字区间内（对应岗位参考：drama_script_polisher）。`
        : `去AI味与前后闭环审校：优先用 edit 的局部 replacements 打破对称排比与等长句，清剿“眼底/眸光/蓦地/骤然/嘴角勾起一抹/五味杂陈”等高频套话，七分写三分藏，同步核查前后伏笔、时间线与人设闭环，并复核定稿字数在 ${range.minWords}–${range.maxWords} 字区间内（对应岗位参考：short_deai_editor）。`
    );
  }
  lines.push(...shortStepItems.map((item, index) => `${index + 1}. ${item}`));

  return lines.join("\n");
}

export function createInitialPipelineRuntimeSnapshot(): TaskPipelineRuntimeSnapshot {
  return {
    status: "idle",
    dispatchSubState: "idle",
    owner: null,
    workspaceType: "long",
    longSteps: { ...LONG_PRESET_STEPS.standard_full },
    shortSteps: { ...SHORT_PRESET_STEPS.standard_full },
    wordRange: { minWords: 3_000, maxWords: 3_600 },
    targetNote: "",
    currentChapter: 1,
    totalChapters: 1,
    phases: [],
    phaseIndex: 0,
    savedApprovalMode: null,
    savedUserDraft: null,
    stepBaselineMessageCount: 0,
    stepBaselineLongProposalIds: [],
    stepSeenLongProposalIds: [],
    stepAcceptedLongProposalIds: [],
    sawPreflightBusy: false,
    runEpoch: 0,
    lastStopReason: null
  };
}

export function createInitialPipelineConfigState(): WorkspaceTaskPipelineConfigState {
  return {
    longPreset: "standard_full",
    shortPreset: "standard_full",
    longSteps: { ...LONG_PRESET_STEPS.standard_full },
    shortSteps: { ...SHORT_PRESET_STEPS.standard_full },
    wordRanges: {
      long: { minWords: 3_000, maxWords: 3_600 },
      short: { minWords: 2_200, maxWords: 3_000 },
      script: { minWords: 1_200, maxWords: 1_800 }
    },
    targetNotes: {
      long: "",
      short: "",
      script: ""
    },
    totalChaptersByType: {
      long: 1,
      short: 1,
      script: 1
    },
    tempAutoApprove: false,
    autoEnableTeam: true
  };
}

function collectStepProposals(
  messages: readonly ChatMessage[],
  baselineIndex: number
): AgentEditProposal[] {
  const proposals: AgentEditProposal[] = [];
  for (let i = Math.max(0, baselineIndex); i < messages.length; i += 1) {
    const message = messages[i];
    if (!message || message.role !== "assistant") continue;
    for (const proposal of message.editProposals ?? []) {
      proposals.push(proposal);
    }
  }
  return proposals;
}

function latestStepAssistantMessage(
  messages: readonly ChatMessage[],
  baselineIndex: number
): ChatMessage | undefined {
  for (let i = messages.length - 1; i >= Math.max(0, baselineIndex); i -= 1) {
    const message = messages[i];
    if (message?.role === "assistant") return message;
  }
  return undefined;
}

function hasActionableUserReviews(
  messages: readonly ChatMessage[],
  longItems: readonly TaskPipelineLongProposalSnapshot[]
): boolean {
  for (const message of messages) {
    for (const proposal of message.editProposals ?? []) {
      if (proposal.status === "pending") return true;
    }
  }
  return longItems.some(
    (item) =>
      item.status !== "accepted" &&
      item.status !== "error" &&
      item.approvalMode !== "auto-approve"
  );
}

function hasAnyUnsettledProposals(
  messages: readonly ChatMessage[],
  longItems: readonly TaskPipelineLongProposalSnapshot[]
): boolean {
  if (countPendingEditReviews(messages) > 0) return true;
  return longItems.some(
    (item) => item.status !== "accepted" && item.status !== "error"
  );
}

function recordStepLongProposals(
  snap: TaskPipelineRuntimeSnapshot,
  longItems: readonly TaskPipelineLongProposalSnapshot[]
): void {
  if (longItems.length === 0) return;
  const baseline = new Set(snap.stepBaselineLongProposalIds);
  const seen = new Set(snap.stepSeenLongProposalIds);
  const accepted = new Set(snap.stepAcceptedLongProposalIds);
  let seenChanged = false;
  let acceptedChanged = false;

  for (const item of longItems) {
    if (baseline.has(item.id)) continue;
    if (!seen.has(item.id)) {
      seen.add(item.id);
      seenChanged = true;
    }
    if (item.status === "accepted" && !accepted.has(item.id)) {
      accepted.add(item.id);
      acceptedChanged = true;
    }
  }

  if (seenChanged) snap.stepSeenLongProposalIds = [...seen];
  if (acceptedChanged) snap.stepAcceptedLongProposalIds = [...accepted];
}

export function useWorkspaceTaskPipeline(
  options: UseWorkspaceTaskPipelineOptions
) {
  const runtime =
    options.sharedRuntimeState ??
    ref<TaskPipelineRuntimeSnapshot>(createInitialPipelineRuntimeSnapshot());
  const config =
    options.sharedConfigState ??
    ref<WorkspaceTaskPipelineConfigState>(createInitialPipelineConfigState());

  const isEn = computed(() => locale.value.startsWith("en"));

  const activeWorkspaceType = computed<TaskPipelineWorkspaceType>(() => {
    const current = options.workspaceType();
    return isTaskPipelineWorkspaceType(current) ? current : "long";
  });

  const isSupportedWorkspace = computed(() => {
    const current = options.workspaceType();
    return isTaskPipelineWorkspaceType(current) && Boolean(options.bookId());
  });

  const minWords = computed({
    get: () => config.value.wordRanges[activeWorkspaceType.value].minWords,
    set: (value: number) => {
      const type = activeWorkspaceType.value;
      const currentMax = config.value.wordRanges[type].maxWords;
      const bounds = WORD_COUNT_BOUNDS[type];
      const nextMin = Number.isFinite(value)
        ? Math.min(bounds.max, Math.max(bounds.min, Math.round(value)))
        : bounds.defaultMin;
      config.value.wordRanges[type] = {
        minWords: nextMin,
        maxWords: Math.max(nextMin, currentMax)
      };
    }
  });

  const maxWords = computed({
    get: () => config.value.wordRanges[activeWorkspaceType.value].maxWords,
    set: (value: number) => {
      const type = activeWorkspaceType.value;
      const currentMin = config.value.wordRanges[type].minWords;
      const bounds = WORD_COUNT_BOUNDS[type];
      const nextMax = Number.isFinite(value)
        ? Math.min(bounds.max, Math.max(bounds.min, Math.round(value)))
        : bounds.defaultMax;
      config.value.wordRanges[type] = {
        minWords: Math.min(currentMin, nextMax),
        maxWords: nextMax
      };
    }
  });

  const targetNote = computed({
    get: () => config.value.targetNotes[activeWorkspaceType.value],
    set: (value: string) => {
      config.value.targetNotes[activeWorkspaceType.value] = value;
    }
  });

  const totalChapters = computed({
    get: () => config.value.totalChaptersByType[activeWorkspaceType.value],
    set: (value: number) => {
      config.value.totalChaptersByType[activeWorkspaceType.value] =
        clampChapterCount(value);
    }
  });

  function applyLongPreset(presetId: LongTaskPipelinePresetId): void {
    config.value.longSteps = { ...LONG_PRESET_STEPS[presetId] };
    config.value.longPreset = presetId;
  }

  function setLongStep<K extends keyof LongTaskPipelineSteps>(
    key: K,
    enabled: boolean
  ): void {
    config.value.longSteps = {
      ...config.value.longSteps,
      [key]: enabled
    };
    config.value.longPreset = detectLongPreset(config.value.longSteps);
  }

  function applyShortPreset(presetId: ShortTaskPipelinePresetId): void {
    config.value.shortSteps = { ...SHORT_PRESET_STEPS[presetId] };
    config.value.shortPreset = presetId;
  }

  function setShortStep<K extends keyof ShortTaskPipelineSteps>(
    key: K,
    enabled: boolean
  ): void {
    config.value.shortSteps = {
      ...config.value.shortSteps,
      [key]: enabled
    };
    config.value.shortPreset = detectShortPreset(config.value.shortSteps);
  }

  function setWordRange(nextMin: number, nextMax: number): void {
    const type = activeWorkspaceType.value;
    config.value.wordRanges[type] = clampWordCountRange(type, nextMin, nextMax);
  }

  const selectedPhasesPreview = computed(() =>
    resolveChapterPhases(
      activeWorkspaceType.value,
      config.value.longSteps,
      config.value.shortSteps
    )
  );

  const hasSelectedSteps = computed(
    () => selectedPhasesPreview.value.length > 0
  );

  const pendingReviewsBlockingStart = computed(
    () =>
      countPendingEditReviews(options.messages()) > 0 ||
      (options.longProposalItems?.() ?? []).some(
        (item) => item.status !== "accepted"
      )
  );

  const isActive = computed(() => runtime.value.status !== "idle");
  const status = computed(() => runtime.value.status);
  const currentChapter = computed(() => runtime.value.currentChapter);
  const activeTotalChapters = computed(() => runtime.value.totalChapters);
  const currentPhase = computed<TaskPipelinePhase>(
    () => runtime.value.phases[runtime.value.phaseIndex] ?? "step-a"
  );
  const lastStopReason = computed(() => runtime.value.lastStopReason);

  const canStart = computed(
    () =>
      isSupportedWorkspace.value &&
      (options.runtimeAvailable?.() ?? true) &&
      !isActive.value &&
      !options.responding() &&
      !pendingReviewsBlockingStart.value &&
      hasSelectedSteps.value
  );

  const capsuleLabel = computed(() => {
    if (!isActive.value) {
      return isEn.value ? "Task pipeline" : "目标任务";
    }
    const snap = runtime.value;
    const phase = snap.phases[snap.phaseIndex] ?? "step-a";
    const twoPhases = snap.phases.length > 1;
    const waiting = snap.status === "waiting-approval";

    if (snap.workspaceType === "long") {
      if (snap.totalChapters > 1) {
        if (waiting) {
          return isEn.value
            ? `Pipeline · Ch ${snap.currentChapter}/${snap.totalChapters} Review`
            : `目标任务 · 第 ${snap.currentChapter}/${snap.totalChapters} 章 待接受`;
        }
        if (twoPhases) {
          return isEn.value
            ? `Pipeline · Ch ${snap.currentChapter}/${snap.totalChapters} ${phase === "step-a" ? "Phase A" : "Phase B"}`
            : `目标任务 · 第 ${snap.currentChapter}/${snap.totalChapters} 章 ${phase === "step-a" ? "阶段A" : "阶段B"}`;
        }
        return isEn.value
          ? `Pipeline · Ch ${snap.currentChapter}/${snap.totalChapters}`
          : `目标任务 · 第 ${snap.currentChapter}/${snap.totalChapters} 章 执行中`;
      }
      if (waiting) {
        return isEn.value
          ? "Pipeline · Awaiting approval"
          : "目标任务 · 待接受提案";
      }
      if (twoPhases) {
        return isEn.value
          ? `Pipeline · ${phase === "step-a" ? "Phase A" : "Phase B"}`
          : `目标任务 · ${phase === "step-a" ? "阶段A 创作精修" : "阶段B 连续性归档"}`;
      }
      return isEn.value ? "Pipeline · Running" : "目标任务 · 执行中";
    }

    const unitZh = snap.workspaceType === "script" ? "集" : "节";
    const unitEn = snap.workspaceType === "script" ? "Ep" : "Sec";
    if (snap.totalChapters > 1) {
      return isEn.value
        ? `Pipeline · ${unitEn} ${snap.currentChapter}/${snap.totalChapters} ${waiting ? "Review" : "Running"}`
        : `目标任务 · 第 ${snap.currentChapter}/${snap.totalChapters} ${unitZh} ${waiting ? "待接受" : "执行中"}`;
    }
    return isEn.value
      ? `Pipeline · ${waiting ? "Awaiting approval" : "Running"}`
      : `目标任务 · ${waiting ? "待接受提案" : "执行中"}`;
  });

  const waitingApprovalHint = computed(() => {
    if (runtime.value.status !== "waiting-approval") return "";
    const snap = runtime.value;
    const hasMorePhases = snap.phaseIndex + 1 < snap.phases.length;
    const hasMoreChapters = snap.currentChapter < snap.totalChapters;
    if (hasMorePhases) {
      return isEn.value
        ? "Waiting for you to click Accept on the manuscript diff card above; Phase B continuity archiving will start automatically once saved."
        : "等待你在上方差异卡点击【接受】落盘后，将自动继续提交连续性报告。";
    }
    if (hasMoreChapters) {
      return isEn.value
        ? "Waiting for you to click Accept on the diff card above; the next chapter will start automatically once saved."
        : "等待你在上方差异卡点击【接受】落盘后，将自动推进下一章。";
    }
    return isEn.value
      ? "Waiting for you to review the diff card above to complete this task pipeline."
      : "等待你在上方差异卡点击【接受】落盘后完成本轮目标任务。";
  });

  let scopeDisposed = false;
  let preflightStallTimer: ReturnType<typeof setTimeout> | undefined;

  function clearPreflightStallTimer(): void {
    if (preflightStallTimer !== undefined) {
      clearTimeout(preflightStallTimer);
      preflightStallTimer = undefined;
    }
  }

  function schedulePreflightStallGuard(): void {
    clearPreflightStallTimer();
    const snap = runtime.value;
    if (
      snap.status === "idle" ||
      snap.dispatchSubState !== "awaiting-run-start" ||
      options.responding() ||
      !options.canSend()
    ) {
      return;
    }
    const expectedEpoch = snap.runEpoch;
    preflightStallTimer = setTimeout(() => {
      preflightStallTimer = undefined;
      if (
        scopeDisposed ||
        runtime.value.status === "idle" ||
        runtime.value.runEpoch !== expectedEpoch ||
        runtime.value.dispatchSubState !== "awaiting-run-start" ||
        options.responding() ||
        !options.canSend() ||
        options.messages().length > runtime.value.stepBaselineMessageCount
      ) {
        return;
      }
      finishPipeline(
        "cancelled",
        isEn.value
          ? "Sending preflight was canceled; task pipeline stopped."
          : "发送前校验未通过或已取消，目标任务流水线已停止。",
        "warning"
      );
    }, options.preflightStallMs ?? 2_500);
  }

  function restoreSavedApprovalMode(): void {
    const saved = runtime.value.savedApprovalMode;
    if (!saved) return;
    runtime.value.savedApprovalMode = null;
    options.emitSelectApproval(saved);
    if (options.approvalMode() !== saved) {
      void nextTick()
        .then(() => nextTick())
        .then(() => {
          if (
            !scopeDisposed &&
            runtime.value.status === "idle" &&
            options.approvalMode() !== saved
          ) {
            options.emitSelectApproval(saved);
          }
        });
    }
  }

  function finishPipeline(
    reason: TaskPipelineStopReason,
    notifyMessage?: string,
    notifyKind: "info" | "success" | "warning" | "error" = "info",
    finishOptions?: { ownerChanged?: boolean }
  ): void {
    clearPreflightStallTimer();
    const prevSubState = runtime.value.dispatchSubState;
    const savedDraft = runtime.value.savedUserDraft;
    runtime.value.savedUserDraft = null;
    runtime.value.runEpoch += 1;

    const wasBeforeRunStart =
      prevSubState === "preparing" ||
      prevSubState === "waiting-can-send" ||
      prevSubState === "awaiting-run-start";

    if (!finishOptions?.ownerChanged) {
      if (wasBeforeRunStart) {
        options.emitDraft(savedDraft ?? "");
      } else if (savedDraft && (options.draft?.() ?? "").trim().length === 0) {
        options.emitDraft(savedDraft);
      }
    }

    restoreSavedApprovalMode();
    runtime.value.status = "idle";
    runtime.value.dispatchSubState = "idle";
    runtime.value.owner = null;
    runtime.value.phases = [];
    runtime.value.phaseIndex = 0;
    runtime.value.stepBaselineLongProposalIds = [];
    runtime.value.stepSeenLongProposalIds = [];
    runtime.value.stepAcceptedLongProposalIds = [];
    runtime.value.sawPreflightBusy = false;
    runtime.value.lastStopReason = reason;
    if (notifyMessage) {
      options.onNotify?.(notifyKind, notifyMessage);
    }
  }

  function fireCurrentSend(): void {
    const snap = runtime.value;
    if (snap.status === "idle") return;
    snap.stepBaselineMessageCount = options.messages().length;
    snap.stepBaselineLongProposalIds = (
      options.longProposalItems?.() ?? []
    ).map((item) => item.id);
    snap.stepSeenLongProposalIds = [];
    snap.stepAcceptedLongProposalIds = [];
    snap.sawPreflightBusy = false;
    snap.dispatchSubState = "awaiting-run-start";
    options.emitSend([]);
    if (
      options.responding() ||
      options.messages().length > snap.stepBaselineMessageCount
    ) {
      clearPreflightStallTimer();
      snap.dispatchSubState = "running";
      if (!options.responding()) {
        evaluateCompletedTurn();
      }
      return;
    }
    schedulePreflightStallGuard();
  }

  async function dispatchCurrentPhase(): Promise<void> {
    const snap = runtime.value;
    const phase = snap.phases[snap.phaseIndex];
    if (snap.status === "idle" || !phase) return;

    const epoch = ++snap.runEpoch;
    snap.status = "running";
    snap.dispatchSubState = "preparing";

    const members = options.enabledTeamMembers?.() ?? [];
    const teamCanRun = options.teamAvailable?.() ?? members.length > 0;
    const teamModeOn =
      teamCanRun &&
      ((options.agentTeamMode?.() ?? "normal") === "team" ||
        config.value.autoEnableTeam);

    const promptText = buildTaskPipelinePrompt({
      workspaceType: snap.workspaceType,
      phase,
      longSteps: snap.longSteps,
      shortSteps: snap.shortSteps,
      wordRange: snap.wordRange,
      targetNote: snap.targetNote,
      currentChapter: snap.currentChapter,
      totalChapters: snap.totalChapters,
      bookTitle: options.bookTitle?.() ?? "",
      teamActive: teamModeOn,
      enabledTeamMembers: options.enabledTeamMembers?.() ?? []
    });

    options.emitDraft(promptText);
    await nextTick();

    if (runtime.value.runEpoch !== epoch || runtime.value.status === "idle") {
      return;
    }

    if (!options.responding() && options.canSend()) {
      fireCurrentSend();
    } else {
      runtime.value.dispatchSubState = "waiting-can-send";
    }
  }

  function advanceToNextPhaseOrChapter(): void {
    const snap = runtime.value;
    if (snap.status === "idle") return;

    if (snap.phaseIndex + 1 < snap.phases.length) {
      snap.phaseIndex += 1;
      void dispatchCurrentPhase();
      return;
    }

    if (snap.currentChapter < snap.totalChapters) {
      snap.currentChapter += 1;
      snap.phaseIndex = 0;
      void dispatchCurrentPhase();
      return;
    }

    finishPipeline(
      "completed",
      isEn.value ? "Task pipeline completed." : "目标任务流水线已全部完成。",
      "success"
    );
  }

  function checkSettledProposalsAndAdvance(): void {
    const snap = runtime.value;
    const msgs = options.messages();
    const longItems = options.longProposalItems?.() ?? [];
    recordStepLongProposals(snap, longItems);

    const assistant = latestStepAssistantMessage(
      msgs,
      snap.stepBaselineMessageCount
    );
    if (
      assistant &&
      (assistant.status === "error" || Boolean(assistant.errorMessage))
    ) {
      finishPipeline(
        "error",
        isEn.value
          ? "Agent run encountered an error; task pipeline stopped safely."
          : "智能体执行出错，已安全停止后续目标任务。",
        "warning"
      );
      return;
    }
    if (assistant?.status === "stopped") {
      finishPipeline("stopped");
      return;
    }

    const stepProposals = collectStepProposals(
      msgs,
      snap.stepBaselineMessageCount
    );
    const baselineLongIds = new Set(snap.stepBaselineLongProposalIds);
    const stepLongItems = longItems.filter(
      (item) => !baselineLongIds.has(item.id)
    );

    if (
      stepProposals.some(
        (proposal) =>
          proposal.status === "error" || proposal.status === "conflict"
      ) ||
      stepLongItems.some((item) => item.status === "error")
    ) {
      finishPipeline(
        "error",
        isEn.value
          ? "A manuscript proposal encountered a conflict or save error; task pipeline stopped."
          : "修改提案出现冲突或保存异常，已停止后续目标任务。",
        "warning"
      );
      return;
    }

    const presentLongIds = new Set(longItems.map((item) => item.id));
    const acceptedLongIds = new Set(snap.stepAcceptedLongProposalIds);
    const rejectedLongCount = snap.stepSeenLongProposalIds.filter(
      (id) => !acceptedLongIds.has(id) && !presentLongIds.has(id)
    ).length;
    const totalStepProposalCount =
      stepProposals.length + snap.stepSeenLongProposalIds.length;
    const totalRejectedCount =
      stepProposals.filter((proposal) => proposal.status === "rejected")
        .length + rejectedLongCount;

    if (
      totalStepProposalCount > 0 &&
      totalRejectedCount === totalStepProposalCount
    ) {
      finishPipeline(
        "rejected",
        isEn.value
          ? "Proposals were rejected; task pipeline stopped."
          : "本轮修改提案已拒绝，目标任务流水线已停止。",
        "info"
      );
      return;
    }

    const currentPhaseId = snap.phases[snap.phaseIndex];
    const hasNextContinuity =
      snap.workspaceType === "long" &&
      currentPhaseId === "step-a" &&
      snap.phases.includes("step-b") &&
      snap.longSteps.writeBody;
    if (hasNextContinuity) {
      const draftProposals = stepProposals.filter(
        (proposal) => proposal.longDraftTarget !== undefined
      );
      if (
        draftProposals.length > 0 &&
        draftProposals.every((proposal) => proposal.status === "rejected")
      ) {
        finishPipeline(
          "rejected",
          isEn.value
            ? "Chapter draft proposal was rejected; skipped continuity archiving."
            : "本章正文提案已拒绝，已停止连续性报告归档。",
          "info"
        );
        return;
      }
    }

    advanceToNextPhaseOrChapter();
  }

  function evaluateCompletedTurn(): void {
    const snap = runtime.value;
    if (snap.status === "idle") return;
    const msgs = options.messages();
    const longItems = options.longProposalItems?.() ?? [];
    recordStepLongProposals(snap, longItems);

    const assistant = latestStepAssistantMessage(
      msgs,
      snap.stepBaselineMessageCount
    );

    if (
      assistant &&
      (assistant.status === "error" || Boolean(assistant.errorMessage))
    ) {
      finishPipeline(
        "error",
        isEn.value
          ? "Agent run encountered an error; task pipeline stopped safely."
          : "智能体执行出错，已安全停止后续目标任务。",
        "warning"
      );
      return;
    }
    if (assistant?.status === "stopped") {
      finishPipeline("stopped");
      return;
    }

    if (hasAnyUnsettledProposals(msgs, longItems)) {
      snap.dispatchSubState = "waiting-approval";
      if (hasActionableUserReviews(msgs, longItems)) {
        snap.status = "waiting-approval";
      }
      return;
    }

    checkSettledProposalsAndAdvance();
  }

  const trackedStateSignature = computed(() => {
    if (runtime.value.status === "idle") return "idle";
    const msgs = options.messages();
    const longItems = options.longProposalItems?.() ?? [];
    const lastMsg = msgs.at(-1);
    const proposalsSig = msgs
      .map((msg) =>
        (msg.editProposals ?? [])
          .map((proposal) => `${proposal.id}:${proposal.status}`)
          .join(",")
      )
      .filter(Boolean)
      .join("|");
    const longProposalsSig = longItems
      .map((item) => `${item.id}:${item.status}:${item.approvalMode ?? ""}`)
      .join("|");
    return [
      runtime.value.dispatchSubState,
      options.responding() ? "1" : "0",
      options.canSend() ? "1" : "0",
      String(msgs.length),
      lastMsg?.id ?? "",
      lastMsg?.role ?? "",
      lastMsg?.status ?? "",
      lastMsg?.errorMessage ?? "",
      proposalsSig,
      longProposalsSig
    ].join("#");
  });

  const stopStateWatch = watch(
    trackedStateSignature,
    () => {
      const snap = runtime.value;
      if (snap.status === "idle") {
        clearPreflightStallTimer();
        return;
      }
      const longItems = options.longProposalItems?.() ?? [];
      recordStepLongProposals(snap, longItems);

      if (snap.dispatchSubState === "waiting-can-send") {
        if (!options.responding() && options.canSend()) {
          fireCurrentSend();
        }
        return;
      }

      if (snap.dispatchSubState === "awaiting-run-start") {
        if (
          options.responding() ||
          options.messages().length > snap.stepBaselineMessageCount
        ) {
          clearPreflightStallTimer();
          snap.dispatchSubState = "running";
          if (!options.responding()) {
            evaluateCompletedTurn();
          }
          return;
        }
        if (!options.canSend()) {
          clearPreflightStallTimer();
          snap.sawPreflightBusy = true;
        } else if (snap.sawPreflightBusy) {
          clearPreflightStallTimer();
          finishPipeline(
            "cancelled",
            isEn.value
              ? "Sending preflight was canceled; task pipeline stopped."
              : "发送前校验未通过或已取消，目标任务流水线已停止。",
            "warning"
          );
        } else {
          schedulePreflightStallGuard();
        }
        return;
      }

      if (snap.dispatchSubState === "running") {
        if (!options.responding()) {
          evaluateCompletedTurn();
        }
        return;
      }

      if (snap.dispatchSubState === "waiting-approval") {
        if (options.responding()) {
          snap.dispatchSubState = "running";
          snap.status = "running";
          return;
        }
        const msgs = options.messages();
        if (hasAnyUnsettledProposals(msgs, longItems)) {
          if (
            hasActionableUserReviews(msgs, longItems) &&
            snap.status !== "waiting-approval"
          ) {
            snap.status = "waiting-approval";
          }
          return;
        }
        checkSettledProposalsAndAdvance();
      }
    },
    { immediate: true }
  );

  const stopOwnerWatch = watch(
    () =>
      [options.workspaceType(), options.bookId(), options.sessionId()] as const,
    ([workspaceType, bookId, sessionId]) => {
      const owner = runtime.value.owner;
      if (!owner || runtime.value.status === "idle") return;
      if (
        owner.workspaceType !== workspaceType ||
        owner.bookId !== bookId ||
        owner.sessionId !== sessionId
      ) {
        finishPipeline("cancelled", undefined, "info", { ownerChanged: true });
      }
    },
    { immediate: true }
  );

  async function startPipeline(): Promise<boolean> {
    const workspaceType = options.workspaceType();
    const bookId = options.bookId();
    if (!isTaskPipelineWorkspaceType(workspaceType) || !bookId) {
      return false;
    }
    if (
      isActive.value ||
      options.responding() ||
      !(options.runtimeAvailable?.() ?? true)
    ) {
      return false;
    }
    if (pendingReviewsBlockingStart.value) {
      options.onNotify?.(
        "warning",
        isEn.value
          ? "Please accept or reject pending edit proposals before starting a task pipeline."
          : "请先处理上方待审阅的修改提案，再启动目标任务流水线。"
      );
      return false;
    }

    const longSteps = { ...config.value.longSteps };
    const shortSteps = { ...config.value.shortSteps };
    const phases = resolveChapterPhases(workspaceType, longSteps, shortSteps);
    if (phases.length === 0) {
      options.onNotify?.(
        "warning",
        isEn.value
          ? "Select at least one execution step."
          : "请至少勾选一个执行步骤。"
      );
      return false;
    }

    const normalizedRange = clampWordCountRange(
      workspaceType,
      config.value.wordRanges[workspaceType].minWords,
      config.value.wordRanges[workspaceType].maxWords
    );
    config.value.wordRanges[workspaceType] = normalizedRange;

    const normalizedChapters = clampChapterCount(
      config.value.totalChaptersByType[workspaceType]
    );
    config.value.totalChaptersByType[workspaceType] = normalizedChapters;

    const initialDraft = options.draft?.() ?? "";
    runtime.value.savedUserDraft =
      initialDraft.trim().length > 0 ? initialDraft : null;

    let savedApproval: AgentApprovalMode | null = null;
    if (
      config.value.tempAutoApprove &&
      options.approvalMode() !== "auto-approve"
    ) {
      savedApproval = options.approvalMode();
      options.emitSelectApproval("auto-approve");
    }

    if (
      config.value.autoEnableTeam &&
      (options.teamAvailable?.() ?? false) &&
      (options.agentTeamMode?.() ?? "normal") !== "team"
    ) {
      options.emitSelectAgentTeamMode?.("team");
    }

    runtime.value.owner = {
      workspaceType,
      bookId,
      sessionId: options.sessionId()
    };
    runtime.value.workspaceType = workspaceType;
    runtime.value.longSteps = longSteps;
    runtime.value.shortSteps = shortSteps;
    runtime.value.wordRange = normalizedRange;
    runtime.value.targetNote = config.value.targetNotes[workspaceType].trim();
    runtime.value.currentChapter = 1;
    runtime.value.totalChapters = normalizedChapters;
    runtime.value.phases = phases;
    runtime.value.phaseIndex = 0;
    runtime.value.savedApprovalMode = savedApproval;
    runtime.value.lastStopReason = null;
    runtime.value.status = "running";

    await dispatchCurrentPhase();
    return true;
  }

  function cancelPipeline(stopOptions?: { stopCurrentRun?: boolean }): void {
    const wasActive = runtime.value.status !== "idle";
    if (stopOptions?.stopCurrentRun && options.responding()) {
      options.emitStop?.();
    }
    if (!wasActive) {
      restoreSavedApprovalMode();
      return;
    }
    finishPipeline(
      "cancelled",
      isEn.value ? "Task pipeline stopped." : "已停止目标任务流水线。",
      "info"
    );
  }

  onScopeDispose(() => {
    scopeDisposed = true;
    clearPreflightStallTimer();
    stopStateWatch();
    stopOwnerWatch();
    if (!options.sharedRuntimeState && runtime.value.status !== "idle") {
      finishPipeline("cancelled");
    }
  });

  return {
    config,
    runtime,
    activeWorkspaceType,
    isSupportedWorkspace,
    isActive,
    status,
    currentChapter,
    activeTotalChapters,
    currentPhase,
    lastStopReason,
    canStart,
    hasSelectedSteps,
    pendingReviewsBlockingStart,
    minWords,
    maxWords,
    targetNote,
    totalChapters,
    capsuleLabel,
    waitingApprovalHint,
    applyLongPreset,
    setLongStep,
    applyShortPreset,
    setShortStep,
    setWordRange,
    startPipeline,
    cancelPipeline
  };
}
