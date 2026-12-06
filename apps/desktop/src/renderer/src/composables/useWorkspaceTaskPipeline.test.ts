import {
  computed,
  createRenderer,
  defineComponent,
  effectScope,
  h,
  nextTick,
  ref,
  ssrContextKey,
  type Component
} from "vue";
import { describe, expect, it, vi } from "vitest";
import type {
  AgentTeamRunMode,
  AgentTeamWorkspaceType,
  UserPromptAttachment
} from "@writer/contracts";
import ConversationComposer from "../components/ConversationComposer.vue";
import TaskPipelinePopover from "../components/TaskPipelinePopover.vue";
import composerSource from "../components/ConversationComposer.vue?raw";
import {
  consumePendingWorkspacePromptIntent,
  pendingWorkspacePromptIntent,
  queuePendingWorkspacePromptIntent
} from "../stores/pendingWorkspacePromptIntent";
import { countPendingEditReviews } from "./agent-conversation/pending-review";
import type {
  AgentApprovalMode,
  AgentEditProposal,
  ChatMessage
} from "../types/conversation";
import {
  buildTaskPipelinePrompt,
  clampChapterCount,
  clampWordCountRange,
  createInitialPipelineConfigState,
  createInitialPipelineRuntimeSnapshot,
  useWorkspaceTaskPipeline,
  type TaskPipelineLongProposalSnapshot,
  type TaskPipelineTeamMemberRef
} from "./useWorkspaceTaskPipeline";

function createMockProposal(
  id: string,
  status: AgentEditProposal["status"],
  extra: Partial<AgentEditProposal> = {}
): AgentEditProposal {
  return {
    id,
    runId: "run-1",
    workspaceId: "book-1",
    stageId: "long-draft",
    documentId: "doc-1",
    title: "第 1 章正文",
    summary: "撰写第 1 章正文",
    status,
    toolCallIds: ["tool-1"],
    additions: 120,
    deletions: 0,
    hunks: [],
    createdAt: "2026-12-05T10:00:00.000Z",
    updatedAt: "2026-12-05T10:00:00.000Z",
    ...extra
  };
}

function updateProposalStatus(
  messages: { value: ChatMessage[] },
  proposalId: string,
  status: AgentEditProposal["status"]
): void {
  for (const message of messages.value) {
    const index =
      message.editProposals?.findIndex((item) => item.id === proposalId) ?? -1;
    if (message.editProposals && index >= 0) {
      message.editProposals[index] = {
        ...message.editProposals[index]!,
        status
      };
      return;
    }
  }
}

function createAssistantMessage(
  id: string,
  options: {
    status?: ChatMessage["status"];
    errorMessage?: string;
    editProposals?: AgentEditProposal[];
  } = {}
): ChatMessage {
  return {
    id,
    role: "assistant",
    content: "已完成本轮任务。",
    createdAt: "2026-12-05T10:00:00.000Z",
    status: options.status ?? "completed",
    ...(options.errorMessage ? { errorMessage: options.errorMessage } : {}),
    ...(options.editProposals ? { editProposals: options.editProposals } : {})
  };
}

function createPipelineHarness(initial?: {
  workspaceType?: AgentTeamWorkspaceType | undefined;
  bookId?: string | undefined;
  sessionId?: string;
  approvalMode?: AgentApprovalMode;
  agentTeamMode?: AgentTeamRunMode;
  teamAvailable?: boolean;
  enabledTeamMembers?: TaskPipelineTeamMemberRef[];
  preflightStallMs?: number;
}) {
  const workspaceType = ref<AgentTeamWorkspaceType | undefined>(
    initial?.workspaceType ?? "long"
  );
  const bookId = ref<string | undefined>(initial?.bookId ?? "book-long-1");
  const sessionId = ref(initial?.sessionId ?? "session-1");
  const draft = ref("");
  const responding = ref(false);
  const messages = ref<ChatMessage[]>([]);
  const longProposals = ref<TaskPipelineLongProposalSnapshot[]>([]);
  const approvalMode = ref<AgentApprovalMode>(
    initial?.approvalMode ?? "request-approval"
  );
  const agentTeamMode = ref<AgentTeamRunMode>(
    initial?.agentTeamMode ?? "normal"
  );
  const teamAvailable = ref(initial?.teamAvailable ?? true);
  const enabledTeamMembers = ref<TaskPipelineTeamMemberRef[]>(
    initial?.enabledTeamMembers ?? [
      { id: "outline_architect", name: "大纲与结构策划师" },
      { id: "chapter_craftsman", name: "黄金四段式主笔" },
      { id: "deai_voice_polisher", name: "去AI味真人润色师" },
      { id: "continuity_guardian", name: "连贯与伏笔总监" }
    ]
  );

  const sentPrompts: Array<{
    prompt: string;
    attachments: UserPromptAttachment[];
    approvalModeAtSend: AgentApprovalMode;
    teamModeAtSend: AgentTeamRunMode;
  }> = [];

  const canSend = computed(
    () =>
      !responding.value &&
      countPendingEditReviews(messages.value) === 0 &&
      draft.value.trim().length > 0
  );

  const emitDraft = vi.fn((value: string) => {
    draft.value = value;
  });
  const emitSend = vi.fn((attachments: UserPromptAttachment[]) => {
    sentPrompts.push({
      prompt: draft.value,
      attachments,
      approvalModeAtSend: approvalMode.value,
      teamModeAtSend: agentTeamMode.value
    });
    messages.value.push({
      id: `user-${sentPrompts.length}`,
      role: "user",
      content: draft.value,
      createdAt: "2026-12-05T10:00:00.000Z"
    });
    draft.value = "";
    responding.value = true;
  });
  const emitStop = vi.fn(() => {
    responding.value = false;
  });
  const emitSelectApproval = vi.fn((mode: AgentApprovalMode) => {
    approvalMode.value = mode;
  });
  const emitSelectAgentTeamMode = vi.fn((mode: AgentTeamRunMode) => {
    agentTeamMode.value = mode;
  });
  const onNotify = vi.fn();

  const scope = effectScope();
  const pipeline = scope.run(() =>
    useWorkspaceTaskPipeline({
      workspaceType: () => workspaceType.value,
      bookId: () => bookId.value,
      bookTitle: () => "雾海长歌",
      sessionId: () => sessionId.value,
      draft: () => draft.value,
      responding: () => responding.value,
      canSend: () => canSend.value,
      messages: () => messages.value,
      longProposalItems: () => longProposals.value,
      approvalMode: () => approvalMode.value,
      agentTeamMode: () => agentTeamMode.value,
      teamAvailable: () => teamAvailable.value,
      enabledTeamMembers: () => enabledTeamMembers.value,
      ...(initial?.preflightStallMs !== undefined
        ? { preflightStallMs: initial.preflightStallMs }
        : {}),
      emitDraft,
      emitSend,
      emitStop,
      emitSelectApproval,
      emitSelectAgentTeamMode,
      onNotify
    })
  )!;

  return {
    scope,
    pipeline,
    workspaceType,
    bookId,
    sessionId,
    draft,
    responding,
    messages,
    longProposals,
    approvalMode,
    agentTeamMode,
    teamAvailable,
    sentPrompts,
    emitDraft,
    emitSend,
    emitStop,
    emitSelectApproval,
    emitSelectAgentTeamMode,
    onNotify
  };
}

describe("useWorkspaceTaskPipeline", () => {
  it("drives long-form single chapter through Phase A -> waiting proposal approval -> auto Phase B continuity commit", async () => {
    const harness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval",
      agentTeamMode: "normal",
      teamAvailable: true
    });

    try {
      const started = await harness.pipeline.startPipeline();
      expect(started).toBe(true);
      expect(harness.emitSelectAgentTeamMode).toHaveBeenCalledWith("team");
      expect(harness.emitSelectApproval).not.toHaveBeenCalled();
      expect(harness.sentPrompts).toHaveLength(1);

      const stepAPrompt = harness.sentPrompts[0]!.prompt;
      expect(stepAPrompt).toContain("阶段 A：创作与精修");
      expect(stepAPrompt).toContain("3000–3600 字");
      expect(stepAPrompt).toContain("spawn_subagent");
      expect(stepAPrompt).toContain("depends_on");
      expect(stepAPrompt).toContain("本轮先不要调用 propose_continuity_commit");
      expect(harness.pipeline.status.value).toBe("running");
      expect(harness.pipeline.currentPhase.value).toBe("step-a");

      const bodyProposal = createMockProposal("prop-body-1", "pending");
      harness.messages.value.push(
        createAssistantMessage("asst-1", {
          status: "completed",
          editProposals: [bodyProposal]
        })
      );
      harness.responding.value = false;
      await nextTick();

      expect(harness.pipeline.status.value).toBe("waiting-approval");
      expect(harness.pipeline.waitingApprovalHint.value).toContain("接受");
      expect(harness.sentPrompts).toHaveLength(1);

      updateProposalStatus(harness.messages, "prop-body-1", "accepting");
      await nextTick();
      expect(harness.pipeline.status.value).toBe("waiting-approval");
      expect(harness.sentPrompts).toHaveLength(1);

      updateProposalStatus(harness.messages, "prop-body-1", "accepted");
      await nextTick();
      await nextTick();

      expect(harness.sentPrompts).toHaveLength(2);
      expect(harness.pipeline.status.value).toBe("running");
      expect(harness.pipeline.currentPhase.value).toBe("step-b");

      const stepBPrompt = harness.sentPrompts[1]!.prompt;
      expect(stepBPrompt).toContain("阶段 B：提交连续性报告");
      expect(stepBPrompt).toContain("propose_continuity_commit");
      expect(stepBPrompt).toContain("chapter_end_state");
      expect(stepBPrompt).toContain("<=1,000");

      harness.messages.value.push(
        createAssistantMessage("asst-2", { status: "completed" })
      );
      harness.responding.value = false;
      await nextTick();

      expect(harness.pipeline.isActive.value).toBe(false);
      expect(harness.pipeline.status.value).toBe("idle");
      expect(harness.pipeline.lastStopReason.value).toBe("completed");
    } finally {
      harness.scope.stop();
    }
  });

  it("temporarily switches to auto-approve and restores the original approvalMode on completion or cancellation", async () => {
    const completeHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });

    try {
      completeHarness.pipeline.config.value.tempAutoApprove = true;
      await completeHarness.pipeline.startPipeline();

      expect(completeHarness.emitSelectApproval).toHaveBeenNthCalledWith(
        1,
        "auto-approve"
      );
      expect(completeHarness.approvalMode.value).toBe("auto-approve");
      expect(completeHarness.sentPrompts).toHaveLength(1);

      completeHarness.messages.value.push(
        createAssistantMessage("asst-a", {
          status: "completed",
          editProposals: [createMockProposal("prop-a", "accepted")]
        })
      );
      completeHarness.responding.value = false;
      await nextTick();
      await nextTick();

      expect(completeHarness.sentPrompts).toHaveLength(2);
      expect(completeHarness.approvalMode.value).toBe("auto-approve");

      completeHarness.messages.value.push(
        createAssistantMessage("asst-b", { status: "completed" })
      );
      completeHarness.responding.value = false;
      await nextTick();

      expect(completeHarness.pipeline.isActive.value).toBe(false);
      expect(completeHarness.emitSelectApproval).toHaveBeenLastCalledWith(
        "request-approval"
      );
      expect(completeHarness.approvalMode.value).toBe("request-approval");
    } finally {
      completeHarness.scope.stop();
    }

    const cancelHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });

    try {
      cancelHarness.pipeline.config.value.tempAutoApprove = true;
      await cancelHarness.pipeline.startPipeline();
      expect(cancelHarness.approvalMode.value).toBe("auto-approve");

      cancelHarness.pipeline.cancelPipeline({ stopCurrentRun: true });
      expect(cancelHarness.emitStop).toHaveBeenCalledOnce();
      expect(cancelHarness.pipeline.isActive.value).toBe(false);
      expect(cancelHarness.pipeline.lastStopReason.value).toBe("cancelled");
      expect(cancelHarness.approvalMode.value).toBe("request-approval");
    } finally {
      cancelHarness.scope.stop();
    }
  });

  it("loops across multiple chapters and halts safely on mid-run error or manual cancel", async () => {
    const loopHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "auto-approve"
    });

    try {
      loopHarness.pipeline.totalChapters.value = 2;
      loopHarness.pipeline.targetNote.value = "加快北境防线失守节奏";
      await loopHarness.pipeline.startPipeline();

      expect(loopHarness.sentPrompts).toHaveLength(1);
      expect(loopHarness.sentPrompts[0]!.prompt).toContain("第 1/2 章");
      expect(loopHarness.pipeline.capsuleLabel.value).toContain(
        "第 1/2 章 阶段A"
      );

      loopHarness.messages.value.push(
        createAssistantMessage("ch1-a", { status: "completed" })
      );
      loopHarness.responding.value = false;
      await nextTick();
      await nextTick();

      expect(loopHarness.sentPrompts).toHaveLength(2);
      expect(loopHarness.sentPrompts[1]!.prompt).toContain(
        "第 1/2 章 · 阶段 B"
      );
      expect(loopHarness.pipeline.capsuleLabel.value).toContain(
        "第 1/2 章 阶段B"
      );

      loopHarness.messages.value.push(
        createAssistantMessage("ch1-b", { status: "completed" })
      );
      loopHarness.responding.value = false;
      await nextTick();
      await nextTick();

      expect(loopHarness.sentPrompts).toHaveLength(3);
      expect(loopHarness.pipeline.currentChapter.value).toBe(2);
      expect(loopHarness.sentPrompts[2]!.prompt).toContain(
        "第 2/2 章 · 阶段 A"
      );
      expect(loopHarness.sentPrompts[2]!.prompt).toContain(
        "加快北境防线失守节奏"
      );

      loopHarness.messages.value.push(
        createAssistantMessage("ch2-a", { status: "completed" })
      );
      loopHarness.responding.value = false;
      await nextTick();
      await nextTick();

      expect(loopHarness.sentPrompts).toHaveLength(4);
      expect(loopHarness.sentPrompts[3]!.prompt).toContain(
        "第 2/2 章 · 阶段 B"
      );

      loopHarness.messages.value.push(
        createAssistantMessage("ch2-b", { status: "completed" })
      );
      loopHarness.responding.value = false;
      await nextTick();

      expect(loopHarness.pipeline.isActive.value).toBe(false);
      expect(loopHarness.pipeline.lastStopReason.value).toBe("completed");
      expect(loopHarness.emitSelectApproval).not.toHaveBeenCalled();
    } finally {
      loopHarness.scope.stop();
    }

    const errorHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });

    try {
      errorHarness.pipeline.config.value.tempAutoApprove = true;
      errorHarness.pipeline.totalChapters.value = 3;
      await errorHarness.pipeline.startPipeline();
      expect(errorHarness.approvalMode.value).toBe("auto-approve");

      errorHarness.messages.value.push(
        createAssistantMessage("err-msg", {
          status: "error",
          errorMessage: "Upstream connection reset"
        })
      );
      errorHarness.responding.value = false;
      await nextTick();

      expect(errorHarness.pipeline.isActive.value).toBe(false);
      expect(errorHarness.pipeline.lastStopReason.value).toBe("error");
      expect(errorHarness.sentPrompts).toHaveLength(1);
      expect(errorHarness.approvalMode.value).toBe("request-approval");
    } finally {
      errorHarness.scope.stop();
    }
  });

  it("stops safely when all pending proposals are rejected or when workspace/session switches", async () => {
    const rejectHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });

    try {
      await rejectHarness.pipeline.startPipeline();
      const proposal = createMockProposal("prop-reject", "pending");
      rejectHarness.messages.value.push(
        createAssistantMessage("asst-r1", {
          status: "completed",
          editProposals: [proposal]
        })
      );
      rejectHarness.responding.value = false;
      await nextTick();
      expect(rejectHarness.pipeline.status.value).toBe("waiting-approval");

      updateProposalStatus(rejectHarness.messages, "prop-reject", "rejected");
      await nextTick();

      expect(rejectHarness.pipeline.isActive.value).toBe(false);
      expect(rejectHarness.pipeline.lastStopReason.value).toBe("rejected");
      expect(rejectHarness.sentPrompts).toHaveLength(1);
    } finally {
      rejectHarness.scope.stop();
    }

    const emptyStepsHarness = createPipelineHarness({
      workspaceType: "long"
    });
    try {
      emptyStepsHarness.pipeline.applyLongPreset("card_only");
      emptyStepsHarness.pipeline.setLongStep("planCard", false);
      expect(emptyStepsHarness.pipeline.canStart.value).toBe(false);
      const started = await emptyStepsHarness.pipeline.startPipeline();
      expect(started).toBe(false);
      expect(emptyStepsHarness.onNotify).toHaveBeenCalledWith(
        "warning",
        expect.stringContaining("至少勾选一个执行步骤")
      );

      emptyStepsHarness.pipeline.applyLongPreset("card_only");
      expect(emptyStepsHarness.pipeline.canStart.value).toBe(true);
      await emptyStepsHarness.pipeline.startPipeline();
      expect(emptyStepsHarness.sentPrompts[0]!.prompt).toContain("章纲规划");
      expect(emptyStepsHarness.sentPrompts[0]!.prompt).not.toContain(
        "propose_continuity_commit"
      );
      emptyStepsHarness.messages.value.push(
        createAssistantMessage("card-done", { status: "completed" })
      );
      emptyStepsHarness.responding.value = false;
      await nextTick();
      expect(emptyStepsHarness.pipeline.isActive.value).toBe(false);
      expect(emptyStepsHarness.pipeline.lastStopReason.value).toBe("completed");
      expect(emptyStepsHarness.sentPrompts).toHaveLength(1);
    } finally {
      emptyStepsHarness.scope.stop();
    }

    const switchHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });

    try {
      switchHarness.pipeline.config.value.tempAutoApprove = true;
      await switchHarness.pipeline.startPipeline();
      expect(switchHarness.approvalMode.value).toBe("auto-approve");

      switchHarness.sessionId.value = "session-2";
      await nextTick();

      expect(switchHarness.pipeline.isActive.value).toBe(false);
      expect(switchHarness.approvalMode.value).toBe("request-approval");
    } finally {
      switchHarness.scope.stop();
    }
  });

  it("generates single-turn short-story and screenplay prompts with word count anchors and clamps boundary inputs", async () => {
    expect(clampWordCountRange("long", 200, 99_000)).toEqual({
      minWords: 1_000,
      maxWords: 10_000
    });
    expect(clampWordCountRange("long", 4_200, 2_800)).toEqual({
      minWords: 2_800,
      maxWords: 4_200
    });
    expect(clampChapterCount(0)).toBe(1);
    expect(clampChapterCount(12)).toBe(5);

    const shortHarness = createPipelineHarness({
      workspaceType: "short",
      bookId: "short-book-1",
      approvalMode: "auto-approve",
      enabledTeamMembers: [
        { id: "short_structure_planner", name: "短篇骨架与导语师" },
        { id: "short_scene_writer", name: "强钩子正文主笔" },
        { id: "short_deai_editor", name: "真人语感与闭环审校师" }
      ]
    });

    try {
      shortHarness.pipeline.setWordRange(1_800, 2_400);
      shortHarness.pipeline.targetNote.value = "第三段亮出旧怀表破绽";
      await shortHarness.pipeline.startPipeline();

      expect(shortHarness.sentPrompts).toHaveLength(1);
      const shortPrompt = shortHarness.sentPrompts[0]!.prompt;
      expect(shortPrompt).toContain("1800–2400 字");
      expect(shortPrompt).toContain("第三段亮出旧怀表破绽");
      expect(shortPrompt).toContain("细纲核对");
      expect(shortPrompt).toContain("小节正文扩写");
      expect(shortPrompt).toContain("去AI味与前后闭环审校");
      expect(shortPrompt).not.toContain("propose_continuity_commit");

      shortHarness.messages.value.push(
        createAssistantMessage("short-done", { status: "completed" })
      );
      shortHarness.responding.value = false;
      await nextTick();

      expect(shortHarness.pipeline.isActive.value).toBe(false);
      expect(shortHarness.pipeline.lastStopReason.value).toBe("completed");
      expect(shortHarness.sentPrompts).toHaveLength(1);
    } finally {
      shortHarness.scope.stop();
    }

    const scriptPrompt = buildTaskPipelinePrompt({
      workspaceType: "script",
      phase: "step-a",
      longSteps: createInitialPipelineConfigState().longSteps,
      shortSteps: {
        checkOutline: true,
        writeSection: true,
        polishAndAudit: true
      },
      wordRange: { minWords: 1_300, maxWords: 1_900 },
      targetNote: "集末停在审讯室门被推开",
      currentChapter: 1,
      totalChapters: 1,
      teamActive: true,
      enabledTeamMembers: [
        { id: "drama_episode_writer", name: "黄金三秒分集编剧" }
      ]
    });
    expect(scriptPrompt).toContain("1300–1900 字");
    expect(scriptPrompt).toContain("集末停在审讯室门被推开");
    expect(scriptPrompt).toContain("△");
  });

  it("preserves active pipeline state across component remount via sharedRuntimeState and lazy-loads popover in ConversationComposer", async () => {
    const sharedRuntimeState = ref(createInitialPipelineRuntimeSnapshot());
    const sharedConfigState = ref(createInitialPipelineConfigState());
    const responding = ref(false);
    const draft = ref("");
    const messages = ref<ChatMessage[]>([]);
    const approvalMode = ref<AgentApprovalMode>("request-approval");
    const sentPrompts: string[] = [];

    const makeOptions = () => ({
      workspaceType: () => "long" as const,
      bookId: () => "book-remount-1",
      sessionId: () => "session-remount-1",
      responding: () => responding.value,
      canSend: () => !responding.value && draft.value.length > 0,
      messages: () => messages.value,
      approvalMode: () => approvalMode.value,
      emitDraft: (value: string) => {
        draft.value = value;
      },
      emitSend: () => {
        sentPrompts.push(draft.value);
        messages.value.push({
          id: `u-${sentPrompts.length}`,
          role: "user",
          content: draft.value,
          createdAt: "2026-12-05T10:00:00.000Z"
        });
        draft.value = "";
        responding.value = true;
      },
      emitSelectApproval: (mode: AgentApprovalMode) => {
        approvalMode.value = mode;
      },
      sharedRuntimeState,
      sharedConfigState
    });

    const scope1 = effectScope();
    const first = scope1.run(() => useWorkspaceTaskPipeline(makeOptions()))!;
    first.config.value.tempAutoApprove = true;
    await first.startPipeline();
    expect(sentPrompts).toHaveLength(1);
    expect(approvalMode.value).toBe("auto-approve");

    // Simulate temporary unmount while userInputRequest card replaces ConversationComposer
    scope1.stop();
    expect(sharedRuntimeState.value.status).toBe("running");
    expect(approvalMode.value).toBe("auto-approve");

    const scope2 = effectScope();
    const second = scope2.run(() => useWorkspaceTaskPipeline(makeOptions()))!;
    try {
      expect(second.isActive.value).toBe(true);
      messages.value.push(
        createAssistantMessage("remount-a", { status: "completed" })
      );
      responding.value = false;
      await nextTick();
      await nextTick();

      expect(sentPrompts).toHaveLength(2);
      expect(sentPrompts[1]).toContain("阶段 B：提交连续性报告");

      messages.value.push(
        createAssistantMessage("remount-b", { status: "completed" })
      );
      responding.value = false;
      await nextTick();

      expect(second.isActive.value).toBe(false);
      expect(approvalMode.value).toBe("request-approval");
    } finally {
      scope2.stop();
    }

    expect(composerSource).toContain(
      'defineAsyncComponent(\n  () => import("./TaskPipelinePopover.vue")\n)'
    );
    expect(composerSource).toContain("consumePendingWorkspacePromptIntent");
  });

  it("consumes matching pendingWorkspacePromptIntent in ConversationComposer and sends queued attachments", async () => {
    vi.stubGlobal("window", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    consumePendingWorkspacePromptIntent();
    const renderer = createRenderer({
      patchProp: () => {},
      insert: () => {},
      remove: () => {},
      createElement: () => ({}),
      createText: () => ({}),
      createComment: () => ({}),
      setText: () => {},
      setElementText: () => {},
      parentNode: () => null,
      nextSibling: () => null
    });

    const attachment: UserPromptAttachment = {
      id: "intent-att-1",
      kind: "text",
      name: "outline-seed.md",
      mediaType: "text/markdown",
      size: 24,
      content: "# 第一章种子构想"
    };

    queuePendingWorkspacePromptIntent({
      project: { projectType: "long", projectId: "other-book" },
      draft: "不匹配的草稿",
      attachments: [attachment]
    });

    const draft = ref("");
    const emittedDrafts: string[] = [];
    const emittedSends: UserPromptAttachment[][] = [];

    const app = renderer.createApp(
      { ...ConversationComposer, render: () => null },
      {
        draft: "",
        responding: false,
        canSend: true,
        canSendAttachments: true,
        canStop: false,
        runtimeAvailable: true,
        currentSessionId: "session-intent-1",
        messages: [],
        messagesEmpty: true,
        bookTitle: "星海回响",
        stageLabel: "正文创作",
        selectedModelId: "model-1",
        selectedModel: undefined,
        thinkingLevel: "off" as const,
        temperature: 0.7,
        approvalMode: "request-approval" as const,
        agentTeamMode: "normal" as const,
        agentId: "long" as const,
        agentWorkspaceType: "long" as const,
        agentBookId: "target-book-1",
        libraryDomain: undefined,
        availableSkills: [],
        availableMaterials: [],
        editorReferences: [],
        modelOptions: [],
        availableThinkingOptions: [],
        webSearchEnabled: false,
        webSearchAvailable: false,
        webSearchDisabledReason: "",
        showsTemperature: false,
        temperatureSelectOptions: [],
        approvalOptions: [],
        approvalModeIcon: "check" as const,
        "onUpdate:draft": (value: string) => {
          draft.value = value;
          emittedDrafts.push(value);
        },
        onSend: (attachments: UserPromptAttachment[]) => {
          emittedSends.push(attachments);
        }
      }
    );
    app.provide(ssrContextKey, { modules: new Set() });

    // Stub Pinia settingsStore if not initialized by creating a minimal pinia or checking setupState
    const { createPinia } = await import("pinia");
    app.use(createPinia());

    const vm = app.mount({});
    try {
      // Mismatched project intent must remain unconsumed
      expect(pendingWorkspacePromptIntent.value?.project.projectId).toBe(
        "other-book"
      );
      expect(emittedDrafts).toEqual([]);

      // Queue matching intent for target-book-1
      queuePendingWorkspacePromptIntent({
        project: { projectType: "long", projectId: "target-book-1" },
        draft: "请按跨页签预设构想扩写第 1 章",
        attachments: [attachment]
      });
      await nextTick();

      expect(pendingWorkspacePromptIntent.value).toBeNull();
      expect(emittedDrafts).toEqual(["请按跨页签预设构想扩写第 1 章"]);

      const { setupState } = vm.$ as unknown as {
        setupState: {
          pendingAttachments: UserPromptAttachment[];
          submitMessage: () => void;
        };
      };
      expect(setupState.pendingAttachments).toEqual([attachment]);

      setupState.submitMessage();
      expect(emittedSends).toEqual([[attachment]]);
      expect(setupState.pendingAttachments).toEqual([]);
    } finally {
      app.unmount();
      consumePendingWorkspacePromptIntent();
      vi.unstubAllGlobals();
    }
  });

  it("gates multi-chapter manual & auto-approve runs on longProposalItems (mutation_proposal & ledger_commit_proposal) and halts on rejection or error", async () => {
    const manualHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });

    try {
      manualHarness.pipeline.totalChapters.value = 2;
      await manualHarness.pipeline.startPipeline();
      expect(manualHarness.sentPrompts).toHaveLength(1);

      // Chapter 1 Phase A emits both a chapter card long.mutation_proposal and a body editProposal
      manualHarness.longProposals.value = [
        {
          id: "long-card-1",
          type: "long.mutation_proposal",
          status: "ready",
          approvalMode: "request-approval"
        }
      ];
      manualHarness.messages.value.push(
        createAssistantMessage("ch1-a", {
          status: "completed",
          editProposals: [createMockProposal("body-1", "pending")]
        })
      );
      manualHarness.responding.value = false;
      await nextTick();

      expect(manualHarness.pipeline.status.value).toBe("waiting-approval");
      // Accepting body-1 while long-card-1 is still 'ready' MUST NOT advance yet
      updateProposalStatus(manualHarness.messages, "body-1", "accepted");
      await nextTick();
      await nextTick();
      expect(manualHarness.pipeline.status.value).toBe("waiting-approval");
      expect(manualHarness.sentPrompts).toHaveLength(1);

      // Accept long-card-1 -> now Phase B continuity commit fires
      manualHarness.longProposals.value = [
        {
          id: "long-card-1",
          type: "long.mutation_proposal",
          status: "accepted",
          approvalMode: "request-approval"
        }
      ];
      await nextTick();
      await nextTick();
      expect(manualHarness.sentPrompts).toHaveLength(2);
      expect(manualHarness.pipeline.currentPhase.value).toBe("step-b");

      // Chapter 1 Phase B emits long.ledger_commit_proposal in 'ready' state
      manualHarness.longProposals.value = [
        ...manualHarness.longProposals.value,
        {
          id: "long-ledger-1",
          type: "long.ledger_commit_proposal",
          status: "ready",
          approvalMode: "request-approval"
        }
      ];
      manualHarness.messages.value.push(
        createAssistantMessage("ch1-b", { status: "completed" })
      );
      manualHarness.responding.value = false;
      await nextTick();

      // Must pause in waiting-approval instead of prematurely firing Chapter 2!
      expect(manualHarness.pipeline.status.value).toBe("waiting-approval");
      expect(manualHarness.sentPrompts).toHaveLength(2);
      expect(manualHarness.pipeline.waitingApprovalHint.value).toContain(
        "下一章"
      );

      // User accepts long-ledger-1 -> transitions submitting -> accepted -> Chapter 2 Phase A fires!
      manualHarness.longProposals.value = [
        manualHarness.longProposals.value[0]!,
        {
          id: "long-ledger-1",
          type: "long.ledger_commit_proposal",
          status: "submitting",
          approvalMode: "request-approval"
        }
      ];
      await nextTick();
      expect(manualHarness.sentPrompts).toHaveLength(2);

      manualHarness.longProposals.value = [
        manualHarness.longProposals.value[0]!,
        {
          id: "long-ledger-1",
          type: "long.ledger_commit_proposal",
          status: "accepted",
          approvalMode: "request-approval"
        }
      ];
      await nextTick();
      await nextTick();

      expect(manualHarness.sentPrompts).toHaveLength(3);
      expect(manualHarness.pipeline.currentChapter.value).toBe(2);
      expect(manualHarness.sentPrompts[2]!.prompt).toContain(
        "第 2/2 章 · 阶段 A"
      );

      // Suppose Chapter 2 card proposal is rejected (removed from longProposals without reaching accepted)
      manualHarness.longProposals.value = [
        ...manualHarness.longProposals.value,
        {
          id: "long-card-2",
          type: "long.mutation_proposal",
          status: "ready",
          approvalMode: "request-approval"
        }
      ];
      manualHarness.messages.value.push(
        createAssistantMessage("ch2-a", { status: "completed" })
      );
      manualHarness.responding.value = false;
      await nextTick();
      expect(manualHarness.pipeline.status.value).toBe("waiting-approval");

      manualHarness.longProposals.value =
        manualHarness.longProposals.value.filter(
          (item) => item.id !== "long-card-2"
        );
      await nextTick();

      expect(manualHarness.pipeline.isActive.value).toBe(false);
      expect(manualHarness.pipeline.lastStopReason.value).toBe("rejected");
      expect(manualHarness.sentPrompts).toHaveLength(3);
    } finally {
      manualHarness.scope.stop();
    }

    // Verify auto-approve mode holds Save Gate without flickering status to waiting-approval
    const autoHarness = createPipelineHarness({
      workspaceType: "long",
      approvalMode: "request-approval"
    });
    try {
      autoHarness.pipeline.config.value.tempAutoApprove = true;
      await autoHarness.pipeline.startPipeline();
      expect(autoHarness.approvalMode.value).toBe("auto-approve");

      autoHarness.messages.value.push(
        createAssistantMessage("auto-a", {
          status: "completed",
          editProposals: [createMockProposal("auto-body", "accepting")]
        })
      );
      autoHarness.responding.value = false;
      await nextTick();

      // Still saving to disk: status stays 'running' (no amber flash), Step B not fired yet
      expect(autoHarness.pipeline.status.value).toBe("running");
      expect(autoHarness.sentPrompts).toHaveLength(1);

      updateProposalStatus(autoHarness.messages, "auto-body", "accepted");
      await nextTick();
      await nextTick();
      expect(autoHarness.sentPrompts).toHaveLength(2);

      // Step B auto-approve ledger commit still submitting -> do not restore approvalMode prematurely
      autoHarness.longProposals.value = [
        {
          id: "auto-ledger",
          type: "long.ledger_commit_proposal",
          status: "submitting",
          approvalMode: "auto-approve"
        }
      ];
      autoHarness.messages.value.push(
        createAssistantMessage("auto-b", { status: "completed" })
      );
      autoHarness.responding.value = false;
      await nextTick();

      expect(autoHarness.pipeline.isActive.value).toBe(true);
      expect(autoHarness.pipeline.status.value).toBe("running");
      expect(autoHarness.approvalMode.value).toBe("auto-approve");

      autoHarness.longProposals.value = [
        {
          id: "auto-ledger",
          type: "long.ledger_commit_proposal",
          status: "accepted",
          approvalMode: "auto-approve"
        }
      ];
      await nextTick();

      expect(autoHarness.pipeline.isActive.value).toBe(false);
      expect(autoHarness.approvalMode.value).toBe("request-approval");
    } finally {
      autoHarness.scope.stop();
    }
  });

  it("handles preflight cancellation, user draft preservation, preflight stall recovery, word-range non-swapping, and cold-hydration intent safety", async () => {
    // 1. Preflight cancel while sendPreflightPending blocks synchronous selectApproval + restores user draft
    const preflightBusy = ref(false);
    const draft = ref("作者原本未发送的随手灵感草稿");
    const responding = ref(false);
    const approvalMode = ref<AgentApprovalMode>("request-approval");
    const messages = ref<ChatMessage[]>([]);

    const preflightScope = effectScope();
    const preflightPipeline = preflightScope.run(() =>
      useWorkspaceTaskPipeline({
        workspaceType: () => "long",
        bookId: () => "book-preflight",
        sessionId: () => "session-preflight",
        draft: () => draft.value,
        responding: () => responding.value,
        canSend: () =>
          !preflightBusy.value &&
          !responding.value &&
          draft.value.trim().length > 0,
        messages: () => messages.value,
        approvalMode: () => approvalMode.value,
        emitDraft: (value) => {
          draft.value = value;
          // Simulate useLongConversationCoordinator.updateDraft invalidating send preflight on next tick
          if (preflightBusy.value) {
            void nextTick(() => {
              preflightBusy.value = false;
            });
          }
        },
        emitSend: () => {
          preflightBusy.value = true;
        },
        emitSelectApproval: (mode) => {
          // Simulate useLongConversationCoordinator ignoring selectApprovalMode while preflightBusy is true
          if (preflightBusy.value) return;
          approvalMode.value = mode;
        }
      })
    )!;

    try {
      preflightPipeline.config.value.tempAutoApprove = true;
      await preflightPipeline.startPipeline();
      expect(preflightBusy.value).toBe(true);
      expect(approvalMode.value).toBe("auto-approve");

      // Cancel mid-preflight
      preflightPipeline.cancelPipeline({ stopCurrentRun: false });
      expect(draft.value).toBe("作者原本未发送的随手灵感草稿");

      await nextTick();
      await nextTick();
      await nextTick();
      expect(preflightBusy.value).toBe(false);
      expect(approvalMode.value).toBe("request-approval");
    } finally {
      preflightScope.stop();
    }

    // 2. Preflight stall recovery when emitSend fails without toggling canSend to false
    const stallScope = effectScope();
    const stallDraft = ref("");
    const stallApproval = ref<AgentApprovalMode>("request-approval");
    const stallPipeline = stallScope.run(() =>
      useWorkspaceTaskPipeline({
        workspaceType: () => "short",
        bookId: () => "book-stall",
        sessionId: () => "session-stall",
        draft: () => stallDraft.value,
        responding: () => false,
        canSend: () => stallDraft.value.trim().length > 0,
        messages: () => [],
        approvalMode: () => stallApproval.value,
        preflightStallMs: 15,
        emitDraft: (value) => {
          stallDraft.value = value;
        },
        emitSend: () => {
          // Simulate rejected preflight that never sets responding = true
        },
        emitSelectApproval: (mode) => {
          stallApproval.value = mode;
        }
      })
    )!;

    try {
      stallPipeline.config.value.tempAutoApprove = true;
      await stallPipeline.startPipeline();
      expect(stallPipeline.isActive.value).toBe(true);
      expect(stallApproval.value).toBe("auto-approve");

      await new Promise((resolve) => setTimeout(resolve, 35));
      expect(stallPipeline.isActive.value).toBe(false);
      expect(stallPipeline.lastStopReason.value).toBe("cancelled");
      expect(stallApproval.value).toBe("request-approval");
      expect(stallDraft.value).toBe("");
    } finally {
      stallScope.stop();
    }

    // 3. TaskPipelinePopover word range editing pushes maxWords up instead of swapping + ancestor longProposalItems resolution
    vi.stubGlobal("window", {
      innerWidth: 1000,
      innerHeight: 680,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal("document", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });

    const renderer = createRenderer({
      patchProp: () => {},
      insert: () => {},
      remove: () => {},
      createElement: () => ({}),
      createText: () => ({}),
      createComment: () => ({}),
      setText: () => {},
      setElementText: () => {},
      parentNode: () => null,
      nextSibling: () => null
    });
    const { createPinia } = await import("pinia");

    const ancestorProposals = ref([
      {
        event: { id: "anc-1", type: "long.ledger_commit_proposal" },
        status: "ready" as const,
        approvalMode: "request-approval" as const
      }
    ]);

    let popoverVm: unknown;
    const HeadlessPopover = {
      ...TaskPipelinePopover,
      render: () => null
    } as Component;
    const MockAgentConversationParent = defineComponent({
      props: {
        longProposalItems: {
          type: Array,
          default: () => []
        }
      },
      setup() {
        return () =>
          h(HeadlessPopover, {
            ref: (inst: unknown) => {
              popoverVm = inst;
            },
            open: false,
            anchorEl: null,
            draft: "",
            responding: false,
            canSend: true,
            runtimeAvailable: true,
            currentSessionId: "s-pop",
            messages: [],
            bookTitle: "测试书",
            approvalMode: "request-approval",
            agentTeamMode: "normal",
            agentId: "long",
            agentWorkspaceType: "long",
            agentBookId: "book-pop"
          });
      }
    });

    const popApp = renderer.createApp({
      setup() {
        return () =>
          h(MockAgentConversationParent, {
            longProposalItems: ancestorProposals.value
          });
      }
    });
    popApp.provide(ssrContextKey, { modules: new Set() });
    popApp.use(createPinia());
    popApp.mount({});

    try {
      const { setupState } = (
        popoverVm as {
          $: {
            setupState: {
              minWordsDraft: string;
              maxWordsDraft: string;
              commitMinWordDraft: () => void;
              commitMaxWordDraft: () => void;
              pipeline: ReturnType<typeof useWorkspaceTaskPipeline>;
            };
          };
        }
      ).$;

      // Ancestor longProposalItems with status 'ready' blocks start
      expect(setupState.pipeline.pendingReviewsBlockingStart.value).toBe(true);
      ancestorProposals.value = [];
      await nextTick();
      expect(setupState.pipeline.pendingReviewsBlockingStart.value).toBe(false);

      // Typing 4500 into minWords when maxWords is 3600 bumps maxWords to 4500 instead of swapping to 3600-4500
      setupState.pipeline.setWordRange(3_000, 3_600);
      setupState.minWordsDraft = "4500";
      setupState.commitMinWordDraft();
      expect(setupState.minWordsDraft).toBe("4500");
      expect(setupState.maxWordsDraft).toBe("4500");
      setupState.maxWordsDraft = "5200";
      setupState.commitMaxWordDraft();
      expect(setupState.pipeline.minWords.value).toBe(4_500);
      expect(setupState.pipeline.maxWords.value).toBe(5_200);
    } finally {
      popApp.unmount();
    }

    // 4. Cold book open hydration protection for pendingWorkspacePromptIntent
    consumePendingWorkspacePromptIntent();
    const coldAttachment: UserPromptAttachment = {
      id: "cold-att-1",
      kind: "text",
      name: "graph-diff.md",
      mediaType: "text/markdown",
      size: 18,
      content: "## 人物关系调整"
    };
    queuePendingWorkspacePromptIntent({
      project: { projectType: "short", projectId: "cold-book-1" },
      draft: "请同步图谱设定",
      attachments: [coldAttachment]
    });

    const coldSessionId = ref("session-temp-initial");
    const coldSelectedModelId = ref("");
    const coldEmittedDrafts: string[] = [];
    const HeadlessComposer = {
      ...ConversationComposer,
      render: () => null
    } as Component;

    const coldApp = renderer.createApp({
      setup() {
        return () =>
          h(HeadlessComposer, {
            draft: coldEmittedDrafts.at(-1) ?? "",
            responding: false,
            canSend: true,
            canSendAttachments: true,
            canStop: false,
            runtimeAvailable: true,
            currentSessionId: coldSessionId.value,
            messages: [],
            messagesEmpty: true,
            bookTitle: "冷启动短篇",
            stageLabel: "正文",
            selectedModelId: coldSelectedModelId.value,
            selectedModel: undefined,
            thinkingLevel: "off" as const,
            temperature: 0.7,
            approvalMode: "request-approval" as const,
            agentTeamMode: "normal" as const,
            agentId: "short_plot" as const,
            agentWorkspaceType: "short" as const,
            agentBookId: "cold-book-1",
            libraryDomain: undefined,
            availableSkills: [],
            availableMaterials: [],
            editorReferences: [],
            modelOptions: [],
            availableThinkingOptions: [],
            webSearchEnabled: false,
            webSearchAvailable: false,
            webSearchDisabledReason: "",
            showsTemperature: false,
            temperatureSelectOptions: [],
            approvalOptions: [],
            approvalModeIcon: "check" as const,
            "onUpdate:draft": (val: string) => {
              coldEmittedDrafts.push(val);
            }
          });
      }
    });
    coldApp.provide(ssrContextKey, { modules: new Set() });
    coldApp.use(createPinia());
    const rootVm = coldApp.mount({});
    const composerInstance = (
      rootVm.$ as unknown as { subTree: { component: unknown } }
    ).subTree.component;

    try {
      // Before hydration finishes (selectedModelId === ''), draft is NOT emitted yet so restorePersistenceHistory isn't aborted
      expect(coldEmittedDrafts).toEqual([]);
      expect(pendingWorkspacePromptIntent.value).not.toBeNull();

      // Simulate hydrateConversation finishing: sessionId updates AND selectedModelId is applied
      coldSessionId.value = "session-persisted-real";
      coldSelectedModelId.value = "model-ready";
      await nextTick();
      await nextTick();

      expect(pendingWorkspacePromptIntent.value).toBeNull();
      expect(coldEmittedDrafts).toEqual(["请同步图谱设定"]);
      const composerSetup = (
        composerInstance as {
          setupState: { pendingAttachments: UserPromptAttachment[] };
        }
      ).setupState;
      expect(composerSetup.pendingAttachments).toEqual([coldAttachment]);
    } finally {
      coldApp.unmount();
      consumePendingWorkspacePromptIntent();
      vi.unstubAllGlobals();
    }
  });
});
