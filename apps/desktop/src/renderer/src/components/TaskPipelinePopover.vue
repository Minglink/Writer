<script lang="ts">
import { ref } from "vue";
import {
  createInitialPipelineConfigState,
  createInitialPipelineRuntimeSnapshot,
  type TaskPipelineRuntimeSnapshot,
  type WorkspaceTaskPipelineConfigState
} from "../composables/useWorkspaceTaskPipeline";

const sharedRuntimeState = ref<TaskPipelineRuntimeSnapshot>(
  createInitialPipelineRuntimeSnapshot()
);
const sharedConfigState = ref<WorkspaceTaskPipelineConfigState>(
  createInitialPipelineConfigState()
);
</script>

<script setup lang="ts">
import {
  computed,
  getCurrentInstance,
  nextTick,
  onBeforeUnmount,
  onMounted,
  watch,
  type CSSProperties
} from "vue";
import type {
  AcademicAgentId,
  AgentTeamRunMode,
  AgentTeamWorkspaceType,
  LongAgentId,
  MysteryAgentId,
  UserPromptAttachment,
  WorkspaceAgentId
} from "@writer/contracts";
import { locale } from "../i18n";
import { useSettingsStore } from "../stores/settingsStore";
import type { AgentApprovalMode, ChatMessage } from "../types/conversation";
import { uiMessage } from "../ui-feedback";
import {
  enabledTeamMembers,
  resolveAgentTeamModeAvailability
} from "../utils/agentTeamModeAvailability";
import type { LongWorkspaceProposalItem } from "../composables/useLongWorkspaceProposals";
import {
  WORD_COUNT_BOUNDS,
  useWorkspaceTaskPipeline,
  type LongTaskPipelinePresetId,
  type LongTaskPipelineSteps,
  type ShortTaskPipelinePresetId,
  type ShortTaskPipelineSteps,
  type TaskPipelineLongProposalSnapshot,
  type TaskPipelineRunStatus
} from "../composables/useWorkspaceTaskPipeline";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{
  open: boolean;
  anchorEl: HTMLElement | null | undefined;
  draft: string;
  responding: boolean;
  canSend: boolean;
  runtimeAvailable: boolean;
  currentSessionId: string;
  messages: ChatMessage[];
  bookTitle: string;
  approvalMode: AgentApprovalMode;
  agentTeamMode: AgentTeamRunMode;
  agentId:
    | WorkspaceAgentId
    | LongAgentId
    | AcademicAgentId
    | MysteryAgentId
    | undefined;
  agentWorkspaceType: AgentTeamWorkspaceType | undefined;
  agentBookId: string | undefined;
}>();

const emit = defineEmits<{
  "update:open": [value: boolean];
  "update:draft": [value: string];
  send: [attachments: UserPromptAttachment[]];
  stop: [];
  selectApproval: [mode: AgentApprovalMode];
  selectAgentTeamMode: [mode: AgentTeamRunMode];
  statusChange: [
    payload: {
      active: boolean;
      status: TaskPipelineRunStatus;
      label: string;
    }
  ];
  returnFocus: [];
}>();

const settingsStore = useSettingsStore();
const currentInstance = getCurrentInstance();
const popoverRef = ref<HTMLElement | null>(null);
const panelStyle = ref<CSSProperties>({});

const ancestorLongProposalItems = computed<
  readonly TaskPipelineLongProposalSnapshot[]
>(() => {
  let cursor = currentInstance?.parent ?? null;
  while (cursor) {
    const candidate = cursor.props as
      { longProposalItems?: readonly LongWorkspaceProposalItem[] } | undefined;
    if (candidate && "longProposalItems" in candidate) {
      const list = candidate.longProposalItems;
      if (!Array.isArray(list) || list.length === 0) return [];
      return list.map((item) => ({
        id: item.event.id,
        type: item.event.type,
        status: item.status,
        approvalMode: item.approvalMode
      }));
    }
    cursor = cursor.parent;
  }
  return [];
});

const teamAvailability = computed(() => {
  if (!props.agentWorkspaceType || !props.agentId) {
    return { available: false, description: "" };
  }
  return resolveAgentTeamModeAvailability({
    catalog: settingsStore.agentTeamCatalog,
    workspaceType: props.agentWorkspaceType,
    parentAgentId: props.agentId,
    bookId: props.agentBookId,
    loaded: settingsStore.agentTeamLoaded,
    loading: settingsStore.agentTeamLoading,
    loadError: settingsStore.agentTeamLoadError
  });
});

const availableTeamMemberRefs = computed(() => {
  if (
    !settingsStore.agentTeamCatalog ||
    !props.agentWorkspaceType ||
    !props.agentId
  ) {
    return [];
  }
  return enabledTeamMembers(
    settingsStore.agentTeamCatalog,
    props.agentWorkspaceType,
    props.agentId,
    props.agentBookId
  ).map((member) => ({
    id: member.id,
    name: member.name,
    description: member.description
  }));
});

const pipeline = useWorkspaceTaskPipeline({
  workspaceType: () => props.agentWorkspaceType,
  bookId: () => props.agentBookId,
  bookTitle: () => props.bookTitle,
  sessionId: () => props.currentSessionId,
  draft: () => props.draft,
  responding: () => props.responding,
  canSend: () => props.canSend,
  runtimeAvailable: () => props.runtimeAvailable,
  messages: () => props.messages,
  longProposalItems: () => ancestorLongProposalItems.value,
  approvalMode: () => props.approvalMode,
  agentTeamMode: () => props.agentTeamMode,
  teamAvailable: () => teamAvailability.value.available,
  enabledTeamMembers: () => availableTeamMemberRefs.value,
  emitDraft: (value) => emit("update:draft", value),
  emitSend: (attachments) => emit("send", attachments),
  emitStop: () => emit("stop"),
  emitSelectApproval: (mode) => emit("selectApproval", mode),
  emitSelectAgentTeamMode: (mode) => emit("selectAgentTeamMode", mode),
  onNotify: (kind, message) => {
    uiMessage[kind](message);
  },
  sharedRuntimeState,
  sharedConfigState
});

const minWordsDraft = ref(String(pipeline.minWords.value));
const maxWordsDraft = ref(String(pipeline.maxWords.value));

function syncWordDraftsFromStore(): void {
  minWordsDraft.value = String(pipeline.minWords.value);
  maxWordsDraft.value = String(pipeline.maxWords.value);
}

function commitMinWordDraft(): void {
  const parsedMin = Number.parseInt(minWordsDraft.value, 10);
  if (Number.isFinite(parsedMin)) {
    pipeline.minWords.value = parsedMin;
  }
  syncWordDraftsFromStore();
}

function commitMaxWordDraft(): void {
  const parsedMax = Number.parseInt(maxWordsDraft.value, 10);
  if (Number.isFinite(parsedMax)) {
    pipeline.maxWords.value = parsedMax;
  }
  syncWordDraftsFromStore();
}

function commitAllWordDrafts(): void {
  commitMinWordDraft();
  commitMaxWordDraft();
}

watch(
  () => [pipeline.activeWorkspaceType.value, props.open] as const,
  () => {
    syncWordDraftsFromStore();
  }
);

watch(
  () =>
    [
      pipeline.isActive.value,
      pipeline.status.value,
      pipeline.capsuleLabel.value
    ] as const,
  ([active, status, label]) => {
    emit("statusChange", { active, status, label });
  },
  { immediate: true }
);

const isEn = computed(() => locale.value.startsWith("en"));

const wordBounds = computed(
  () => WORD_COUNT_BOUNDS[pipeline.activeWorkspaceType.value]
);

const copy = computed(() => {
  const type = pipeline.activeWorkspaceType.value;
  const en = isEn.value;
  const workspaceBadge =
    type === "long"
      ? en
        ? "Novel"
        : "长篇创作"
      : type === "script"
        ? en
          ? "Screenplay"
          : "短剧 / 剧本"
        : en
          ? "Short story"
          : "短篇创作";

  const unitLabel =
    type === "long"
      ? en
        ? "ch"
        : "章"
      : type === "script"
        ? en
          ? "ep"
          : "集"
        : en
          ? "sec"
          : "节";

  return {
    dialogTitle: en ? "Task pipeline" : "目标任务流水线",
    workspaceBadge,
    runningBadge: en ? "Active" : "运行中",
    waitingBadge: en ? "Awaiting review" : "待审阅落盘",
    subtitle:
      type === "long"
        ? en
          ? "Orchestrate outline, draft, audit, de-AI polish, and post-save continuity archiving without manual conflicts."
          : "按团队工序串联章纲、正文、审校去味与落盘后连续性归档，告别续写串味与字数波动。"
        : type === "script"
          ? en
            ? "Chain episode hook check, formatted script writing, and spoken-line de-AI review."
            : "串联分集卡点核对、标准剧本执笔与台词去 AI 味连贯审稿。"
          : en
            ? "Chain section outline check, high-hook prose expansion, and de-AI closure review."
            : "串联分节细纲核对、黄金四段式扩写与去 AI 味前后闭环审校。",
    closeLabel: en ? "Close task pipeline panel" : "关闭目标任务面板",
    presetLabel: en ? "Quick presets" : "快捷预设模板",
    stepsLabel: en ? "Execution steps" : "勾选执行步骤",
    stepsHint:
      type === "long"
        ? en
          ? "Auto-splits Phase A & B when continuity is checked"
          : "勾选连续性报告时自动拆为阶段 A 落盘 → 阶段 B 归档"
        : en
          ? "Runs sequentially in selected order"
          : "按顺序依次执行勾选环节",
    wordRangeLabel: en ? "Target word count anchor" : "目标字数锚定区间",
    wordRangeHint: en
      ? `${wordBounds.value.min.toLocaleString("en-US")}–${wordBounds.value.max.toLocaleString("en-US")} chars`
      : `${wordBounds.value.min}–${wordBounds.value.max} 字双重核验`,
    minWordsAria: en ? "Minimum target word count" : "目标字数下限",
    maxWordsAria: en ? "Maximum target word count" : "目标字数上限",
    rangeTo: "–",
    chapterCountLabel:
      type === "long"
        ? en
          ? "Consecutive chapters"
          : "连写章数"
        : type === "script"
          ? en
            ? "Consecutive episodes"
            : "连写集数"
          : en
            ? "Consecutive sections"
            : "连写节数",
    chapterUnit: unitLabel,
    targetNoteLabel:
      type === "long"
        ? en
          ? "Target chapter & direction (optional)"
          : "目标章节与微调说明（可选）"
        : type === "script"
          ? en
            ? "Episode & hook note (optional)"
            : "目标分集与卡点备注（可选）"
          : en
            ? "Section & focus note (optional)"
            : "目标小节与方向备注（可选）",
    targetNotePlaceholder:
      type === "long"
        ? en
          ? "e.g. Continue next chapter from latest progress, or Ch 12 focus note"
          : "如：承接最新进度写下一章，或指定章节号与本章微调方向"
        : type === "script"
          ? en
            ? "e.g. Expand Episode 3 with cliffhanger reveal at the end"
            : "如：顺延扩写下一集，强化结尾掉马卡点"
          : en
            ? "e.g. Expand next section, tighten dialogue tension"
            : "如：顺延扩写下一小节，强化对手戏潜台词拉扯",
    policySectionLabel: en
      ? "Collaboration & approval policy"
      : "团队调度与审批策略",
    autoEnableTeamLabel: en
      ? `Auto-enable bound writing team (${availableTeamMemberRefs.value.length} active roles)`
      : `自动开启作品写文团队协作（已就绪 ${availableTeamMemberRefs.value.length} 位成员）`,
    teamAlreadyActiveNote: en
      ? `Team mode is active (${availableTeamMemberRefs.value.length} roles ready for serial delegation).`
      : `当前已开启团队模式（${availableTeamMemberRefs.value.length} 位岗位成员可按串行依赖链调度）。`,
    teamUnavailableNote: en
      ? "No writing team is bound or enabled for this book; the primary agent will execute all steps sequentially."
      : "当前作品未启用子智能体团队，主智能体将按勾选工序顺序独立完成。",
    tempAutoApproveLabel: en
      ? "Temporarily enable auto-accept proposals for this task (recommended for multi-chapter runs; fully reversible via version history)"
      : "本轮任务临时开启自动接受提案（适合多章连跑，所有修改仍可通过版本历史随时回滚）",
    manualApprovalNote:
      type === "long"
        ? en
          ? "When unchecked, the pipeline pauses after Phase A so you can click Accept on the diff card above before automatically running Phase B continuity / next chapter."
          : "不勾选时，阶段 A 正文提案生成后将自动挂起，等待你在上方差异卡点击【接受】落盘后，再自动继续提交连续性报告或下一章。"
        : en
          ? "When unchecked, multi-step runs pause after proposals appear until you click Accept on the diff card above."
          : "不勾选时，提案生成后将等待你在上方差异卡点击【接受】落盘后再推进后续小节。",
    alreadyAutoApproveNote: en
      ? "Current conversation is already in auto-accept mode; proposals will save automatically with restore points."
      : "当前会话已处于自动接受修改模式，提案将自动落盘并保留历史回滚点。",
    footerIdleReady: en
      ? "Drives current conversation & bound AgentTeam"
      : "直接驱动当前创作会话与绑定团队，不改动外部设定",
    footerBlockedResponding: en
      ? "Wait for the current reply to finish before starting."
      : "请等待当前回复完成后再启动。",
    footerBlockedReview: en
      ? "Accept or reject pending diff cards above first."
      : "请先处理上方待审阅的修改提案后再启动。",
    footerBlockedNoSteps: en
      ? "Check at least one step above."
      : "请至少勾选一个执行步骤。",
    cancelBtn: en ? "Cancel" : "取消",
    startBtn: en ? "Start task pipeline" : "开始执行任务",
    collapseBtn: en ? "Hide panel" : "收起面板",
    stopAfterTurnBtn: en ? "Stop pipeline" : "停止目标任务",
    stopNowBtn: en ? "Abort reply & stop" : "终止当前生成并停止",
    progressChapterText:
      pipeline.activeTotalChapters.value > 1
        ? en
          ? `Progress: ${pipeline.currentChapter.value} / ${pipeline.activeTotalChapters.value} ${unitLabel}`
          : `当前进度：第 ${pipeline.currentChapter.value} / ${pipeline.activeTotalChapters.value} ${unitLabel}`
        : en
          ? `Single-${unitLabel} task pipeline`
          : `单${unitLabel}目标任务执行中`,
    phaseALabel:
      type === "long"
        ? en
          ? "Phase A · Draft & Polish"
          : "阶段 A · 创作与精修"
        : en
          ? "Draft & Review"
          : "正文创作与审校",
    phaseGateLabel: en ? "Save Gate" : "正文落盘门禁",
    phaseBLabel: en ? "Phase B · Continuity Commit" : "阶段 B · 连续性报告归档",
    metaWordAnchor: en
      ? `Word anchor: ${pipeline.runtime.value.wordRange.minWords}–${pipeline.runtime.value.wordRange.maxWords}`
      : `字数锚定：${pipeline.runtime.value.wordRange.minWords}–${pipeline.runtime.value.wordRange.maxWords} 字`,
    metaTempAutoApprove: en
      ? "Temp auto-accept on (restores on finish)"
      : "已临时开启自动接受（结束自动还原）"
  };
});

const longPresets = computed<
  Array<{ id: LongTaskPipelinePresetId; label: string }>
>(() =>
  isEn.value
    ? [
        {
          id: "standard_full",
          label: "Standard single-chapter loop (Recommended)"
        },
        {
          id: "from_existing_card",
          label: "Draft from existing card + Audit & Continuity"
        },
        {
          id: "card_only",
          label: "Deduce next high-density chapter card only"
        }
      ]
    : [
        {
          id: "standard_full",
          label: "标准单章精写闭环（推荐）"
        },
        {
          id: "from_existing_card",
          label: "从已有章纲直出正文 + 审校去味 + 连续性报告"
        },
        {
          id: "card_only",
          label: "仅推演下一章高密度章纲"
        }
      ]
);

const shortPresets = computed<
  Array<{ id: ShortTaskPipelinePresetId; label: string }>
>(() => {
  const isScript = pipeline.activeWorkspaceType.value === "script";
  if (isEn.value) {
    return [
      {
        id: "standard_full",
        label: isScript
          ? "Full episode loop (Recommended)"
          : "Full section loop (Recommended)"
      },
      {
        id: "from_existing_outline",
        label: isScript
          ? "Write script from outline + De-AI polish"
          : "Expand prose from outline + De-AI review"
      },
      {
        id: "polish_only",
        label: isScript
          ? "Dialogue de-AI & continuity check only"
          : "De-AI polish & closure audit only"
      }
    ];
  }
  return [
    {
      id: "standard_full",
      label: isScript ? "标准单集精写闭环（推荐）" : "标准单节精写闭环（推荐）"
    },
    {
      id: "from_existing_outline",
      label: isScript
        ? "按现有集纲直出剧本 + 去AI味审稿"
        : "按现有细纲直出正文 + 去AI味审校"
    },
    {
      id: "polish_only",
      label: isScript ? "仅台词去AI味与跨集连贯审稿" : "仅去AI味与前后闭环审校"
    }
  ];
});

const longStepItems = computed<
  Array<{
    key: keyof LongTaskPipelineSteps;
    title: string;
    phaseBadge: string;
    description: string;
  }>
>(() =>
  isEn.value
    ? [
        {
          key: "planCard",
          title: "1. Chapter card planning",
          phaseBadge: "Phase A",
          description:
            "Verify or complete target chapter card with the 4 POV firewall keys and ledger arithmetic check."
        },
        {
          key: "writeBody",
          title: "2. Chapter body writing",
          phaseBadge: "Phase A",
          description:
            "Write pure novel prose aligned with AGENTS.md and previous handoff within the anchored word range."
        },
        {
          key: "auditProse",
          title: "3. Chief editor audit",
          phaseBadge: "Phase A",
          description:
            "Audit spatial geometry, character knowledge boundaries, ledger consistency, and word count target."
        },
        {
          key: "polishDeai",
          title: "4. De-AI voice polish",
          phaseBadge: "Phase A",
          description:
            "Apply targeted replacements to break symmetrical clichés and preserve natural human cadence."
        },
        {
          key: "commitContinuity",
          title: "5. Continuity ledger commit",
          phaseBadge: "Phase B",
          description:
            "Runs after body is saved to archive chapter_end_state, character states, and <=1,000-char handoff."
        }
      ]
    : [
        {
          key: "planCard",
          title: "1. 章纲规划",
          phaseBadge: "阶段 A",
          description:
            "核对或补全目标章 card，写齐视角防火墙四键（视角/禁止透露/不能写破/知情边界）与算术自检。"
        },
        {
          key: "writeBody",
          title: "2. 正文撰写",
          phaseBadge: "阶段 A",
          description:
            "严格贴合本书 AGENTS.md 与上章交接撰写 body，守住字数锚定区间，拒绝串味。"
        },
        {
          key: "auditProse",
          title: "3. 总编审校",
          phaseBadge: "阶段 A",
          description:
            "核查物理空间、人物知情边界、伤势道具账本矛盾与字数达标度。"
        },
        {
          key: "polishDeai",
          title: "4. 去AI味精修",
          phaseBadge: "阶段 A",
          description:
            "使用局部 replacements 打破对称排比、清剿高频机器套话，保留真人呼吸语感。"
        },
        {
          key: "commitContinuity",
          title: "5. 提交连续性报告",
          phaseBadge: "阶段 B",
          description:
            "正文落盘后自动触发，归档 chapter_end_state、人物动态与 <=1,000 字倒金字塔 handoff。"
        }
      ]
);

const shortStepItems = computed<
  Array<{
    key: keyof ShortTaskPipelineSteps;
    title: string;
    description: string;
  }>
>(() => {
  const isScript = pipeline.activeWorkspaceType.value === "script";
  if (isEn.value) {
    return [
      {
        key: "checkOutline",
        title: isScript
          ? "1. Episode hook & beat check"
          : "1. Section outline check",
        description: isScript
          ? "Verify 1–2 high-density conflicts, POV boundaries, and end-of-episode cliffhanger."
          : "Verify single core plot progression, POV boundaries, emotional peak, and ending hook."
      },
      {
        key: "writeSection",
        title: isScript
          ? "2. Episode script writing"
          : "2. Section prose expansion",
        description: isScript
          ? "Write standard scene headings and △ visual actions, opening with a 3-second hook."
          : "Expand pure prose in 4-part rhythm within the target word count range."
      },
      {
        key: "polishAndAudit",
        title: isScript
          ? "3. Spoken de-AI & cross-episode audit"
          : "3. De-AI polish & closure audit",
        description: isScript
          ? "Sharpen natural spoken subtext, strip machine phrasing, and verify prop/timeline continuity."
          : "Break symmetrical phrasing via local replacements and verify foreshadowing & character closure."
      }
    ];
  }
  return [
    {
      key: "checkOutline",
      title: isScript ? "1. 细纲/卡点核对" : "1. 细纲核对",
      description: isScript
        ? "核对分集 1-2 个核心冲突事件、角色知情边界与集末强视觉卡点。"
        : "核对分节唯一核心推进事件、视角知情边界、情绪峰值与节末落点。"
    },
    {
      key: "writeSection",
      title: isScript ? "2. 分集正文扩写" : "2. 小节正文扩写",
      description: isScript
        ? "按标准场次标题与 △ 动作格式执笔，开场 3 秒引爆冲突，严格达到目标字数区间。"
        : "贴合 AGENTS.md 按黄金四段式扩写纯正文，前 20% 冲突直入，严格达到目标字数区间。"
    },
    {
      key: "polishAndAudit",
      title: isScript ? "3. 去AI味与前后闭环审校" : "3. 去AI味与前后闭环审校",
      description: isScript
        ? "打磨台词自然口语度与潜台词，清剿机器动作词，核查跨集时间线与道具伤势连贯。"
        : "局部 replacements 破排比换套话，七分写三分藏，同步核查伏笔呼应与人设闭环。"
    }
  ];
});

const footerHintText = computed(() => {
  if (props.responding) return copy.value.footerBlockedResponding;
  if (pipeline.pendingReviewsBlockingStart.value) {
    return copy.value.footerBlockedReview;
  }
  if (!pipeline.hasSelectedSteps.value) return copy.value.footerBlockedNoSteps;
  return copy.value.footerIdleReady;
});

function placePopover(): void {
  if (!props.open || !props.anchorEl) return;
  const rect = props.anchorEl.getBoundingClientRect();
  const topMargin = 42;
  const sideMargin = 12;
  const bottomMargin = 12;
  const gap = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const measuredWidth =
    popoverRef.value?.offsetWidth ?? Math.min(440, vw - sideMargin * 2);
  const left = Math.min(
    Math.max(sideMargin, rect.left),
    Math.max(sideMargin, vw - measuredWidth - sideMargin)
  );
  const spaceAbove = rect.top - gap - topMargin;
  const spaceBelow = vh - rect.bottom - gap - bottomMargin;
  const openUpward = spaceAbove >= 200 || spaceAbove >= spaceBelow;

  if (openUpward) {
    panelStyle.value = {
      left: `${Math.round(left)}px`,
      bottom: `${Math.round(vh - rect.top + gap)}px`,
      maxHeight: `${Math.max(180, Math.floor(spaceAbove))}px`
    };
  } else {
    const clampedTop = Math.max(topMargin, Math.round(rect.bottom + gap));
    const clampedSpaceBelow = vh - clampedTop - bottomMargin;
    panelStyle.value = {
      left: `${Math.round(left)}px`,
      top: `${clampedTop}px`,
      maxHeight: `${Math.max(180, Math.floor(clampedSpaceBelow))}px`
    };
  }
}

function closePopover(returnFocus = false): void {
  if (!props.open) return;
  emit("update:open", false);
  if (returnFocus) {
    emit("returnFocus");
  }
}

async function handleStart(): Promise<void> {
  commitAllWordDrafts();
  const started = await pipeline.startPipeline();
  if (started) {
    closePopover(false);
  }
}

function handleStopPipeline(stopCurrentRun: boolean): void {
  pipeline.cancelPipeline({ stopCurrentRun });
  closePopover(true);
}

function handleDocumentPointerdown(event: PointerEvent): void {
  if (!props.open) return;
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (popoverRef.value?.contains(target)) return;
  if (props.anchorEl?.contains(target)) return;
  closePopover(false);
}

function handleDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  closePopover(true);
}

function handleViewportChange(): void {
  if (props.open) placePopover();
}

watch(
  () => props.anchorEl,
  () => {
    if (props.open) placePopover();
  }
);

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return;
    syncWordDraftsFromStore();
    placePopover();
    await nextTick();
    if (!props.open) return;
    placePopover();
    const firstFocusable = popoverRef.value?.querySelector<HTMLElement>(
      "button:not(:disabled), input:not(:disabled)"
    );
    firstFocusable?.focus();
  },
  { immediate: true }
);

onMounted(() => {
  document.addEventListener("pointerdown", handleDocumentPointerdown);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("scroll", handleViewportChange, true);
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", handleDocumentPointerdown);
  document.removeEventListener("keydown", handleDocumentKeydown);
  window.removeEventListener("resize", handleViewportChange);
  window.removeEventListener("scroll", handleViewportChange, true);
});

defineExpose({
  cancelPipeline: pipeline.cancelPipeline
});
</script>

<template>
  <Teleport to="body">
    <section
      v-if="open"
      ref="popoverRef"
      class="task-pipeline-popover"
      role="dialog"
      :aria-label="copy.dialogTitle"
      :style="panelStyle"
      @keydown.esc.prevent.stop="closePopover(true)"
    >
      <header class="task-pipeline-header">
        <div class="task-pipeline-heading">
          <div class="task-pipeline-title-row">
            <h2 class="task-pipeline-title">{{ copy.dialogTitle }}</h2>
            <span class="task-pipeline-badge">{{ copy.workspaceBadge }}</span>
            <span
              v-if="pipeline.isActive.value"
              class="task-pipeline-badge is-active"
            >
              {{
                pipeline.status.value === "waiting-approval"
                  ? copy.waitingBadge
                  : copy.runningBadge
              }}
            </span>
          </div>
          <p class="task-pipeline-subtitle">{{ copy.subtitle }}</p>
        </div>
        <button
          type="button"
          class="task-pipeline-close"
          :aria-label="copy.closeLabel"
          :title="copy.closeLabel"
          @click="closePopover(true)"
        >
          <AppIcon name="close" :size="15" />
        </button>
      </header>

      <div v-if="pipeline.isActive.value" class="task-pipeline-body">
        <div class="task-pipeline-progress-card">
          <div class="task-pipeline-progress-head">
            <span class="task-pipeline-status-indicator">
              <span
                class="task-pipeline-dot"
                :class="{
                  'is-waiting': pipeline.status.value === 'waiting-approval'
                }"
              />
              <span>{{ copy.progressChapterText }}</span>
            </span>
          </div>

          <div
            v-if="pipeline.runtime.value.phases.length > 1"
            class="task-pipeline-phase-track"
          >
            <span
              class="task-pipeline-phase-pill"
              :class="{
                'is-current':
                  pipeline.currentPhase.value === 'step-a' &&
                  pipeline.status.value === 'running',
                'is-done':
                  pipeline.currentPhase.value === 'step-b' ||
                  pipeline.status.value === 'waiting-approval'
              }"
            >
              {{ copy.phaseALabel }}
            </span>
            <span
              class="task-pipeline-phase-pill"
              :class="{
                'is-current': pipeline.status.value === 'waiting-approval',
                'is-done': pipeline.currentPhase.value === 'step-b'
              }"
            >
              {{ copy.phaseGateLabel }}
            </span>
            <span
              class="task-pipeline-phase-pill"
              :class="{
                'is-current': pipeline.currentPhase.value === 'step-b'
              }"
            >
              {{ copy.phaseBLabel }}
            </span>
          </div>

          <div
            v-if="pipeline.waitingApprovalHint.value"
            class="task-pipeline-waiting-banner"
          >
            {{ pipeline.waitingApprovalHint.value }}
          </div>

          <div class="task-pipeline-meta-list">
            <span class="task-pipeline-meta-chip">{{
              copy.metaWordAnchor
            }}</span>
            <span
              v-if="pipeline.runtime.value.savedApprovalMode"
              class="task-pipeline-meta-chip"
            >
              {{ copy.metaTempAutoApprove }}
            </span>
          </div>
        </div>
      </div>

      <div v-else class="task-pipeline-body">
        <div class="task-pipeline-section">
          <div class="task-pipeline-section-label">
            <span>{{ copy.presetLabel }}</span>
          </div>
          <div
            v-if="pipeline.activeWorkspaceType.value === 'long'"
            class="task-pipeline-presets"
          >
            <button
              v-for="preset in longPresets"
              :key="preset.id"
              type="button"
              class="task-pipeline-preset-btn"
              :class="{
                'is-selected': pipeline.config.value.longPreset === preset.id
              }"
              @click="pipeline.applyLongPreset(preset.id)"
            >
              {{ preset.label }}
            </button>
          </div>
          <div v-else class="task-pipeline-presets">
            <button
              v-for="preset in shortPresets"
              :key="preset.id"
              type="button"
              class="task-pipeline-preset-btn"
              :class="{
                'is-selected': pipeline.config.value.shortPreset === preset.id
              }"
              @click="pipeline.applyShortPreset(preset.id)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>

        <div class="task-pipeline-section">
          <div class="task-pipeline-section-label">
            <span>{{ copy.stepsLabel }}</span>
            <span class="task-pipeline-section-hint">{{ copy.stepsHint }}</span>
          </div>
          <div
            v-if="pipeline.activeWorkspaceType.value === 'long'"
            class="task-pipeline-steps"
          >
            <label
              v-for="step in longStepItems"
              :key="step.key"
              class="task-pipeline-step-card"
              :class="{
                'is-checked': pipeline.config.value.longSteps[step.key]
              }"
            >
              <input
                type="checkbox"
                :checked="pipeline.config.value.longSteps[step.key]"
                @change="
                  pipeline.setLongStep(
                    step.key,
                    ($event.target as HTMLInputElement).checked
                  )
                "
              />
              <span class="task-pipeline-step-copy">
                <span class="task-pipeline-step-title">
                  <span>{{ step.title }}</span>
                  <span class="task-pipeline-phase-tag">{{
                    step.phaseBadge
                  }}</span>
                </span>
                <span class="task-pipeline-step-desc">{{
                  step.description
                }}</span>
              </span>
            </label>
          </div>
          <div v-else class="task-pipeline-steps">
            <label
              v-for="step in shortStepItems"
              :key="step.key"
              class="task-pipeline-step-card"
              :class="{
                'is-checked': pipeline.config.value.shortSteps[step.key]
              }"
            >
              <input
                type="checkbox"
                :checked="pipeline.config.value.shortSteps[step.key]"
                @change="
                  pipeline.setShortStep(
                    step.key,
                    ($event.target as HTMLInputElement).checked
                  )
                "
              />
              <span class="task-pipeline-step-copy">
                <span class="task-pipeline-step-title">
                  <span>{{ step.title }}</span>
                </span>
                <span class="task-pipeline-step-desc">{{
                  step.description
                }}</span>
              </span>
            </label>
          </div>
        </div>

        <div class="task-pipeline-grid-two">
          <div class="task-pipeline-section">
            <div class="task-pipeline-section-label">
              <span>{{ copy.wordRangeLabel }}</span>
              <span class="task-pipeline-section-hint">{{
                copy.wordRangeHint
              }}</span>
            </div>
            <div class="task-pipeline-word-inputs">
              <input
                v-model="minWordsDraft"
                class="task-pipeline-input"
                type="number"
                :min="wordBounds.min"
                :max="wordBounds.max"
                step="100"
                :aria-label="copy.minWordsAria"
                @blur="commitMinWordDraft"
                @change="commitMinWordDraft"
              />
              <span class="task-pipeline-range-sep">{{ copy.rangeTo }}</span>
              <input
                v-model="maxWordsDraft"
                class="task-pipeline-input"
                type="number"
                :min="wordBounds.min"
                :max="wordBounds.max"
                step="100"
                :aria-label="copy.maxWordsAria"
                @blur="commitMaxWordDraft"
                @change="commitMaxWordDraft"
              />
            </div>
          </div>

          <div class="task-pipeline-section">
            <div class="task-pipeline-section-label">
              <span>{{ copy.chapterCountLabel }}</span>
            </div>
            <div
              class="task-pipeline-segmented"
              role="group"
              :aria-label="copy.chapterCountLabel"
            >
              <button
                v-for="count in [1, 2, 3, 4, 5]"
                :key="count"
                type="button"
                class="task-pipeline-segment-btn"
                :class="{
                  'is-selected': pipeline.totalChapters.value === count
                }"
                :aria-pressed="pipeline.totalChapters.value === count"
                @click="pipeline.totalChapters.value = count"
              >
                {{ `${count} ${copy.chapterUnit}` }}
              </button>
            </div>
          </div>
        </div>

        <div class="task-pipeline-section">
          <label class="task-pipeline-section-label" for="task-pipeline-note">
            <span>{{ copy.targetNoteLabel }}</span>
          </label>
          <input
            id="task-pipeline-note"
            v-model="pipeline.targetNote.value"
            class="task-pipeline-input"
            type="text"
            maxlength="400"
            :placeholder="copy.targetNotePlaceholder"
          />
        </div>

        <div class="task-pipeline-policy-box">
          <div class="task-pipeline-section-label">
            <span>{{ copy.policySectionLabel }}</span>
          </div>

          <label
            v-if="teamAvailability.available && agentTeamMode !== 'team'"
            class="task-pipeline-checkbox-row"
          >
            <input
              v-model="pipeline.config.value.autoEnableTeam"
              type="checkbox"
            />
            <span>{{ copy.autoEnableTeamLabel }}</span>
          </label>
          <p
            v-else-if="teamAvailability.available && agentTeamMode === 'team'"
            class="task-pipeline-note"
          >
            {{ copy.teamAlreadyActiveNote }}
          </p>
          <p
            v-else-if="
              !settingsStore.agentTeamLoaded && settingsStore.agentTeamLoading
            "
            class="task-pipeline-note"
          >
            {{ teamAvailability.description }}
          </p>
          <p v-else class="task-pipeline-note">
            {{ copy.teamUnavailableNote }}
          </p>

          <template v-if="approvalMode !== 'auto-approve'">
            <label class="task-pipeline-checkbox-row">
              <input
                v-model="pipeline.config.value.tempAutoApprove"
                type="checkbox"
              />
              <span>{{ copy.tempAutoApproveLabel }}</span>
            </label>
            <p
              v-if="!pipeline.config.value.tempAutoApprove"
              class="task-pipeline-note"
            >
              {{ copy.manualApprovalNote }}
            </p>
          </template>
          <p v-else class="task-pipeline-note">
            {{ copy.alreadyAutoApproveNote }}
          </p>
        </div>
      </div>

      <footer class="task-pipeline-footer">
        <template v-if="pipeline.isActive.value">
          <div class="task-pipeline-actions">
            <button
              type="button"
              class="dialog-secondary-button"
              @click="closePopover(true)"
            >
              {{ copy.collapseBtn }}
            </button>
            <button
              v-if="responding"
              type="button"
              class="dialog-secondary-button"
              @click="handleStopPipeline(false)"
            >
              {{ copy.stopAfterTurnBtn }}
            </button>
            <button
              type="button"
              class="dialog-primary-button"
              @click="handleStopPipeline(responding)"
            >
              {{ responding ? copy.stopNowBtn : copy.stopAfterTurnBtn }}
            </button>
          </div>
        </template>
        <template v-else>
          <span class="task-pipeline-footer-hint">{{ footerHintText }}</span>
          <div class="task-pipeline-actions">
            <button
              type="button"
              class="dialog-secondary-button"
              @click="closePopover(true)"
            >
              {{ copy.cancelBtn }}
            </button>
            <button
              type="button"
              class="dialog-primary-button"
              :disabled="!pipeline.canStart.value"
              @click="handleStart"
            >
              <AppIcon name="wand" :size="15" />
              <span>{{ copy.startBtn }}</span>
            </button>
          </div>
        </template>
      </footer>
    </section>
  </Teleport>
</template>

<style scoped src="../styles/task-pipeline.css"></style>
