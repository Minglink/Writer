import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { createId } from "@writer/shared";
import type {
  CharacterTheaterMode,
  CharacterTheaterResult,
  ChatAssistantProjectRef,
  ModelConfig,
  SystemEventEnvelope,
  TheaterCharacter,
  TheaterTranscriptEntry,
  ThinkingLevel
} from "@writer/contracts/renderer";
import {
  CharacterTheaterRuntimeContextSchema,
  assertExtrasAgentBudget
} from "@writer/contracts/renderer";
import {
  startExtrasAgentTask,
  type ExtrasAgentTaskHandle
} from "../agent-runtime/extrasAgentTask";
import { uiMessage } from "../../ui-feedback";
import { formatError } from "../../i18n/errors";

export type TheaterRunStatus =
  | "idle"
  | "starting"
  | "running"
  | "stopping"
  | "stopped"
  | "completed"
  | "error";

export interface StageMessage extends TheaterTranscriptEntry {
  id: string;
  sceneTitle?: string | undefined;
}

const DEFAULT_CAST: TheaterCharacter[] = [
  {
    id: "demo-1",
    name: "林恩",
    role: "主角 · 平民学徒",
    persona:
      "表面高冷面瘫、波澜不惊，内心疯狂吐槽，擅长一本正经地胡说八道，遇事最先盘算怎么保命和收割点数。"
  },
  {
    id: "demo-2",
    name: "芙蕾雅",
    role: "风纪执事 · 公爵之女",
    persona:
      "高傲理性、纪律严明，习惯用贵族与魔法精英的思维逻辑脑补一切，总把林恩的离谱行为解读成深不可测的高人手笔。"
  }
];

function normalizeTurnCount(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 4;
  return Math.max(2, Math.min(12, Math.round(raw)));
}

export const useCharacterTheaterStore = defineStore("character-theater", () => {
  const mode = ref<CharacterTheaterMode>("monologue");
  const projectRef = ref<ChatAssistantProjectRef | null>(null);
  const bookTitle = ref("");
  const worldContext = ref("");
  const foreshadowingContext = ref("");
  const latestChapterContext = ref("");
  const characters = ref<TheaterCharacter[]>(
    DEFAULT_CAST.map((c) => ({ ...c }))
  );
  const selectedCharacterIds = ref<string[]>(["demo-1", "demo-2"]);
  const monologueCharacterId = ref<string>("demo-1");

  const scenePrompt = ref("");
  const directorMessage = ref("");
  const nextSpeaker = ref("");
  const turnCount = ref(4);
  const includeInnerThought = ref(true);

  const modelId = ref("");
  const thinkingLevel = ref<ThinkingLevel>("off");
  const status = ref<TheaterRunStatus>("idle");
  const errorMessage = ref("");
  const stageMessages = ref<StageMessage[]>([]);
  const latestInsight = ref("");
  const stageSourceBookId = ref<string | null>(null);
  const stageByBook = new Map<
    string,
    { messages: StageMessage[]; insight: string }
  >();

  function stageKey(bookId: string | null): string {
    return bookId ?? "__scratch__";
  }

  function switchBookStage(bookId: string | null): void {
    if (!bookId) {
      projectRef.value = null;
    }
    if (stageSourceBookId.value === bookId) return;
    const prevKey = stageKey(stageSourceBookId.value);
    if (stageMessages.value.length || latestInsight.value) {
      stageByBook.set(prevKey, {
        messages: [...stageMessages.value],
        insight: latestInsight.value
      });
    } else {
      stageByBook.delete(prevKey);
    }
    stageSourceBookId.value = bookId;
    const next = stageByBook.get(stageKey(bookId));
    stageMessages.value = next ? [...next.messages] : [];
    latestInsight.value = next ? next.insight : "";
    errorMessage.value = "";
    if (!isBusy.value) {
      status.value = "idle";
    }
  }

  const isBusy = computed(() =>
    ["starting", "running", "stopping"].includes(status.value)
  );

  const activeCharacters = computed<TheaterCharacter[]>(() => {
    if (mode.value === "monologue") {
      const picked =
        characters.value.find((c) => c.id === monologueCharacterId.value) ??
        characters.value[0];
      return picked ? [picked] : [];
    }
    const chosen = characters.value
      .filter((c) => selectedCharacterIds.value.includes(c.id))
      .slice(0, 6);
    return chosen.length ? chosen : characters.value.slice(0, 2);
  });

  let taskHandle: ExtrasAgentTaskHandle | null = null;
  let unsubscribeEvents: (() => void) | undefined;

  function detachEvents(): void {
    unsubscribeEvents?.();
    unsubscribeEvents = undefined;
    taskHandle = null;
  }

  function syncThinkingModel(model: ModelConfig | undefined): void {
    if (!model) return;
    if (!model.reasoning && thinkingLevel.value !== "off") {
      thinkingLevel.value = "off";
    }
  }

  function addCharacter(): void {
    if (characters.value.length >= 30) return;
    const id = createId("char");
    characters.value.push({
      id,
      name: `新角色 ${characters.value.length + 1}`,
      role: "",
      persona: ""
    });
    if (selectedCharacterIds.value.length < 6) {
      selectedCharacterIds.value.push(id);
    }
    if (!monologueCharacterId.value) monologueCharacterId.value = id;
  }

  function removeCharacter(id: string): void {
    if (characters.value.length <= 1) return;
    characters.value = characters.value.filter((c) => c.id !== id);
    selectedCharacterIds.value = selectedCharacterIds.value.filter(
      (cid) => cid !== id
    );
    if (monologueCharacterId.value === id) {
      monologueCharacterId.value = characters.value[0]?.id ?? "";
    }
  }

  function toggleCastMember(id: string): void {
    if (selectedCharacterIds.value.includes(id)) {
      if (selectedCharacterIds.value.length <= 1) return;
      selectedCharacterIds.value = selectedCharacterIds.value.filter(
        (cid) => cid !== id
      );
    } else if (selectedCharacterIds.value.length < 6) {
      selectedCharacterIds.value.push(id);
    }
  }

  function applyLoadedCast(payload: {
    projectRef?: ChatAssistantProjectRef | null;
    bookTitle: string;
    worldContext: string;
    foreshadowingContext?: string;
    latestChapterContext?: string;
    characters: TheaterCharacter[];
  }): void {
    projectRef.value = payload.projectRef ?? null;
    bookTitle.value = payload.bookTitle;
    worldContext.value = payload.worldContext;
    foreshadowingContext.value = payload.foreshadowingContext ?? "";
    latestChapterContext.value = payload.latestChapterContext ?? "";
    if (payload.characters.length) {
      characters.value = payload.characters.slice(0, 30);
      monologueCharacterId.value = characters.value[0]!.id;
      selectedCharacterIds.value = characters.value
        .slice(0, 4)
        .map((c) => c.id);
      nextSpeaker.value = "";
      uiMessage.success(
        `已从《${payload.bookTitle}》载入 ${characters.value.length} 位人物。`
      );
    } else {
      characters.value = [];
      monologueCharacterId.value = "";
      selectedCharacterIds.value = [];
      nextSpeaker.value = "";
      uiMessage.info(
        `《${payload.bookTitle}》暂无已建人物卡，已载入剧情背景，你可手动新增角色。`
      );
    }
  }

  function clearStage(): void {
    if (isBusy.value) return;
    stageByBook.delete(stageKey(stageSourceBookId.value));
    stageMessages.value = [];
    latestInsight.value = "";
    errorMessage.value = "";
    status.value = "idle";
  }

  async function stop(): Promise<void> {
    if (!taskHandle || !isBusy.value) return;
    status.value = "stopping";
    try {
      await taskHandle.stop();
      status.value = "stopped";
    } finally {
      detachEvents();
    }
  }

  async function perform(
    model: ModelConfig | undefined,
    sourceBookId: string | null = null,
    explicitProjectRef?: ChatAssistantProjectRef | null
  ): Promise<void> {
    if (isBusy.value) return;
    errorMessage.value = "";
    const api = window.writer;
    if (!api) {
      const msg = "桌面端运行时不可用。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    if (!model || model.enabled === false) {
      const msg = "请先选择一个可用模型。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    const cast = activeCharacters.value
      .filter((c) => c.name.trim() && c.persona.trim())
      .slice(0, 6);
    if (!cast.length) {
      const msg = "请至少完善 1 位角色的名称与人设。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    if (!directorMessage.value.trim()) {
      const msg = "请输入提问、话题或冲突指令。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    syncThinkingModel(model);
    if (stageSourceBookId.value !== sourceBookId) {
      switchBookStage(sourceBookId);
    }
    const effectiveProject =
      explicitProjectRef !== undefined
        ? explicitProjectRef
        : sourceBookId && projectRef.value?.projectId === sourceBookId
          ? projectRef.value
          : null;

    const effectiveTurns =
      mode.value === "monologue" ? 1 : normalizeTurnCount(turnCount.value);
    if (mode.value !== "monologue") {
      turnCount.value = effectiveTurns;
    }

    const promptText = directorMessage.value.trim();
    const jobId = createId("theater");
    const history: TheaterTranscriptEntry[] = stageMessages.value
      .slice(-24)
      .map(({ speaker, isDirector, action, innerThought, dialogue }) => ({
        speaker,
        ...(isDirector ? { isDirector: true } : {}),
        ...(action ? { action } : {}),
        ...(innerThought ? { innerThought } : {}),
        dialogue
      }));

    const parsed = CharacterTheaterRuntimeContextSchema.safeParse({
      jobId,
      mode: mode.value,
      ...(effectiveProject ? { project: effectiveProject } : {}),
      ...(bookTitle.value.trim() ? { bookTitle: bookTitle.value.trim() } : {}),
      ...(worldContext.value.trim()
        ? { worldContext: worldContext.value.trim().slice(0, 6_000) }
        : {}),
      ...(foreshadowingContext.value.trim()
        ? {
            foreshadowingContext: foreshadowingContext.value
              .trim()
              .slice(0, 4_000)
          }
        : {}),
      ...(latestChapterContext.value.trim()
        ? {
            latestChapterContext: latestChapterContext.value
              .trim()
              .slice(0, 4_000)
          }
        : {}),
      characters: cast.map((c) => ({
        ...c,
        name: c.name.trim().slice(0, 80),
        persona: c.persona.trim().slice(0, 8_000),
        ...(c.role?.trim() ? { role: c.role.trim().slice(0, 80) } : {})
      })),
      ...(scenePrompt.value.trim()
        ? { scenePrompt: scenePrompt.value.trim().slice(0, 2_000) }
        : {}),
      directorMessage: promptText.slice(0, 4_000),
      ...(nextSpeaker.value.trim()
        ? { nextSpeaker: nextSpeaker.value.trim().slice(0, 80) }
        : {}),
      turnCount: effectiveTurns,
      includeInnerThought: includeInnerThought.value,
      history
    });

    if (!parsed.success) {
      const rawIssue = parsed.error.issues[0]?.message ?? "";
      const msg = /[\u4e00-\u9fff]/u.test(rawIssue)
        ? rawIssue
        : "剧场参数校验未通过，请检查角色人设与指令长度。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    try {
      assertExtrasAgentBudget(
        {
          agentId: "character-theater",
          profile: {
            id: "default",
            name: "人物剧场",
            description: "人物剧场",
            systemPrompt: ""
          },
          input: parsed.data
        },
        model
      );
    } catch (cause: unknown) {
      const msg = formatError(cause, "输入内容超出模型上下文容量。");
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    const directorMsgId = createId("msg");
    stageMessages.value.push({
      id: directorMsgId,
      speaker: "导演 / 作者",
      isDirector: true,
      dialogue: promptText
    });
    directorMessage.value = "";
    status.value = "starting";
    errorMessage.value = "";

    const rollbackDirectorTurn = (): void => {
      const idx = stageMessages.value.findIndex((m) => m.id === directorMsgId);
      if (idx >= 0) {
        stageMessages.value.splice(idx, 1);
      }
      if (!directorMessage.value.trim()) {
        directorMessage.value = promptText;
      }
    };

    try {
      let received: CharacterTheaterResult | null = null;
      const handle = startExtrasAgentTask(
        api,
        {
          modelId: model.id,
          thinkingLevel: model.reasoning ? thinkingLevel.value : "off",
          task: {
            agentId: "character-theater",
            profileId: "default",
            input: parsed.data
          }
        },
        {
          onAccepted: () => {
            status.value = "running";
          },
          onOutput: (output) => {
            if (output.kind === "character-theater-result") {
              received = output.result;
            }
          }
        }
      );

      taskHandle = handle;
      unsubscribeEvents = api.events.subscribe((event: SystemEventEnvelope) => {
        handle.handleEvent(event);
      });

      const outcome = await handle.outcome;
      detachEvents();
      if (outcome.status === "stopped") {
        status.value = "stopped";
        return;
      }
      if (!received) {
        const found = outcome.outputs.find(
          (o) => o.kind === "character-theater-result"
        );
        if (found?.kind === "character-theater-result") {
          received = found.result;
        }
      }
      if (!received) {
        rollbackDirectorTurn();
        status.value = "error";
        errorMessage.value = "模型未返回有效的人物剧场结果。";
        return;
      }

      received.turns.forEach((turn, idx) => {
        stageMessages.value.push({
          id: createId("turn"),
          ...turn,
          ...(idx === 0 && received?.sceneTitle
            ? { sceneTitle: received.sceneTitle }
            : {})
        });
      });
      if (received.insight?.trim()) {
        latestInsight.value = received.insight.trim();
      }
      status.value = "completed";
    } catch (cause: unknown) {
      detachEvents();
      rollbackDirectorTurn();
      status.value = "error";
      const msg = formatError(cause, "人物剧场演绎失败。");
      errorMessage.value = msg;
      uiMessage.error(msg);
    }
  }

  function exportTranscriptText(): string {
    return stageMessages.value
      .map((m) => {
        if (m.isDirector) return `【导演提示】${m.dialogue}`;
        const lines: string[] = [];
        if (m.sceneTitle) lines.push(`### ${m.sceneTitle}`);
        const act = m.action ? `（${m.action}）` : "";
        lines.push(`${m.speaker}${act}：“${m.dialogue}”`);
        if (m.innerThought) lines.push(`  [潜台词] ${m.innerThought}`);
        return lines.join("\n");
      })
      .join("\n\n");
  }

  return {
    mode,
    projectRef,
    bookTitle,
    worldContext,
    foreshadowingContext,
    latestChapterContext,
    characters,
    selectedCharacterIds,
    monologueCharacterId,
    scenePrompt,
    directorMessage,
    nextSpeaker,
    turnCount,
    includeInnerThought,
    modelId,
    thinkingLevel,
    status,
    errorMessage,
    stageMessages,
    latestInsight,
    stageSourceBookId,
    switchBookStage,
    isBusy,
    activeCharacters,
    syncThinkingModel,
    addCharacter,
    removeCharacter,
    toggleCastMember,
    applyLoadedCast,
    clearStage,
    stop,
    perform,
    exportTranscriptText
  };
});
