import { computed, onScopeDispose, ref, watch } from "vue";
import { createId } from "@writer/shared";
import type {
  BrainholeIdea,
  BrainholeMode,
  ModelConfig,
  SystemEventEnvelope,
  ThinkingLevel
} from "@writer/contracts/renderer";
import {
  BrainholeStudioRuntimeContextSchema,
  assertExtrasAgentBudget
} from "@writer/contracts/renderer";
import { queuePendingWorkspacePromptIntent } from "../../stores/pendingWorkspacePromptIntent";
import {
  startExtrasAgentTask,
  type ExtrasAgentTaskHandle
} from "../agent-runtime/extrasAgentTask";
import { uiMessage } from "../../ui-feedback";
import { formatError } from "../../i18n/errors";

export type BrainholeRunStatus =
  | "idle"
  | "starting"
  | "running"
  | "stopping"
  | "stopped"
  | "completed"
  | "error";

export const VIRAL_TWIST_CHIPS = [
  {
    id: "status-gap",
    label: "身份错位·降维打脸",
    genre: "短篇爆款 / 身份错位反转",
    seed: "对方以为主角跌入谷底任人拿捏，实则主角手里握着决定对方生死的关键筹码或顶层身份。"
  },
  {
    id: "dihua-comedy",
    label: "迪化喜剧·误解升维",
    genre: "玄幻 / 脑洞沙雕迪化",
    seed: "主角只想摸鱼保命或随口胡扯，却被全员脑补成深不可测的幕后大佬，偏偏每次误打误撞都成真。"
  },
  {
    id: "rule-exploit",
    label: "规则怪谈·反向卡Bug",
    genre: "无限流 / 规则怪谈反杀",
    seed: "所有人都在战战兢兢遵守致命规则，只有主角发现了规则里的荒诞漏洞，把恐怖副本玩成自助提款机。"
  },
  {
    id: "info-asymmetry",
    label: "信息差·冷静反杀",
    genre: "都市世情 / 追妻反转",
    seed: "放弃苦情内耗，主角提前掌握背叛证据并悄然完成资产与人脉切割，在对方最得意时当众掀桌。"
  }
] as const;

export type ViralTwistChip = (typeof VIRAL_TWIST_CHIPS)[number];

export function normalizeBrainholeCount(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return 3;
  }
  return Math.max(1, Math.min(6, Math.round(raw)));
}

export interface BrainholeStudioOptions {
  models: () => readonly ModelConfig[];
  preferredModelId: () => string | null;
  onBookSaved?: (book: { id: string; title: string } | null) => void;
}

export function useBrainholeStudio(options: BrainholeStudioOptions) {
  const mode = ref<BrainholeMode>("lead-clone");
  const seedText = ref("");
  const genreHint = ref("");
  const avoidCliches = ref("不要苦情卖惨、不要平铺直叙的说明书开篇");
  const count = ref(3);
  const modelId = ref("");
  const thinkingLevel = ref<ThinkingLevel>("off");
  const status = ref<BrainholeRunStatus>("idle");
  const errorMessage = ref("");
  const ideas = ref<BrainholeIdea[]>([]);
  const savingIndex = ref<number | null>(null);

  watch(mode, () => {
    errorMessage.value = "";
  });

  function ensureValidCount(): void {
    count.value = normalizeBrainholeCount(count.value);
  }

  const isBusy = computed(() =>
    ["starting", "running", "stopping"].includes(status.value)
  );

  const availableModels = computed(() =>
    options.models().filter((m) => m.enabled !== false)
  );

  watch(
    () =>
      [
        availableModels.value,
        options.preferredModelId(),
        isBusy.value
      ] as const,
    () => {
      if (
        isBusy.value ||
        availableModels.value.some((m) => m.id === modelId.value)
      ) {
        return;
      }
      modelId.value =
        availableModels.value.find((m) => m.id === options.preferredModelId())
          ?.id ??
        availableModels.value[0]?.id ??
        "";
    },
    { immediate: true }
  );

  const selectedModel = computed(() =>
    availableModels.value.find((m) => m.id === modelId.value)
  );

  watch(
    () => [selectedModel.value, isBusy.value] as const,
    () => {
      if (selectedModel.value && !selectedModel.value.reasoning) {
        thinkingLevel.value = "off";
      }
    },
    { immediate: true, flush: "sync" }
  );

  let taskHandle: ExtrasAgentTaskHandle | null = null;
  let unsubscribe: (() => void) | undefined;

  function cleanup(): void {
    unsubscribe?.();
    unsubscribe = undefined;
    taskHandle = null;
  }

  onScopeDispose(cleanup);

  async function stop(): Promise<void> {
    if (!taskHandle || !isBusy.value) return;
    status.value = "stopping";
    try {
      await taskHandle.stop();
      status.value = "stopped";
    } finally {
      cleanup();
    }
  }

  function clearWorkspace(): void {
    if (isBusy.value) return;
    ideas.value = [];
    errorMessage.value = "";
    status.value = "idle";
  }

  function applyTwistChip(chip: ViralTwistChip): void {
    errorMessage.value = "";
    genreHint.value = chip.genre;
    if (!seedText.value.trim()) {
      seedText.value = chip.seed;
    } else if (!seedText.value.includes(chip.label)) {
      seedText.value = `${seedText.value.trim()}\n\n【附加反转骨架：${chip.label}】${chip.seed}`;
    }
  }

  async function runGenerate(): Promise<void> {
    errorMessage.value = "";
    if (isBusy.value) return;
    const api = window.writer;
    if (!api) {
      const msg = "桌面端运行时不可用。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    const model = selectedModel.value;
    if (!model || model.enabled === false) {
      const msg = "请先选择一个可用模型。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    const trimmedSeed = seedText.value.trim();
    if (!trimmedSeed) {
      const msg = "请先输入参考导语、题材方向或脑洞雏形。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    if (trimmedSeed.length > 8_000) {
      const msg = `输入内容不能超过 8000 字（当前 ${trimmedSeed.length} 字），请精简后再生成。`;
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    const effectiveCount = normalizeBrainholeCount(count.value);
    count.value = effectiveCount;

    const parsed = BrainholeStudioRuntimeContextSchema.safeParse({
      jobId: createId("brainhole"),
      mode: mode.value,
      seedText: trimmedSeed,
      ...(genreHint.value.trim()
        ? { genreHint: genreHint.value.trim().slice(0, 200) }
        : {}),
      ...(avoidCliches.value.trim()
        ? { avoidCliches: avoidCliches.value.trim().slice(0, 1_000) }
        : {}),
      count: effectiveCount
    });
    if (!parsed.success) {
      const rawIssue = parsed.error.issues[0]?.message ?? "";
      const msg = /[\u4e00-\u9fff]/u.test(rawIssue)
        ? rawIssue
        : "脑洞生成参数校验未通过，请检查输入长度（不超过 8000 字）与生成数量（1–6）。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    try {
      assertExtrasAgentBudget(
        {
          agentId: "brainhole-studio",
          profile: {
            id: "default",
            name: "脑洞工坊",
            description: "脑洞工坊",
            systemPrompt: ""
          },
          input: parsed.data
        },
        model
      );
    } catch (cause: unknown) {
      const msg = formatError(cause, "输入内容超出当前模型上下文容量。");
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    status.value = "starting";
    errorMessage.value = "";
    try {
      let received: BrainholeIdea[] | null = null;
      const handle = startExtrasAgentTask(
        api,
        {
          modelId: model.id,
          thinkingLevel: model.reasoning ? thinkingLevel.value : "off",
          task: {
            agentId: "brainhole-studio",
            profileId: "default",
            input: parsed.data
          }
        },
        {
          onAccepted: () => {
            status.value = "running";
          },
          onOutput: (out) => {
            if (out.kind === "brainhole-studio-result") {
              received = out.result.ideas;
            }
          }
        }
      );
      taskHandle = handle;
      unsubscribe = api.events.subscribe((evt: SystemEventEnvelope) => {
        handle.handleEvent(evt);
      });

      const outcome = await handle.outcome;
      cleanup();
      if (outcome.status === "stopped") {
        status.value = "stopped";
        return;
      }
      if (!received) {
        const found = outcome.outputs.find(
          (o) => o.kind === "brainhole-studio-result"
        );
        if (found?.kind === "brainhole-studio-result") {
          received = found.result.ideas;
        }
      }
      if (!received?.length) {
        status.value = "error";
        errorMessage.value = "模型未返回有效脑洞卡片，请重试。";
        return;
      }
      ideas.value = received;
      status.value = "completed";
    } catch (cause: unknown) {
      cleanup();
      status.value = "error";
      const msg = formatError(cause, "脑洞生成失败。");
      errorMessage.value = msg;
      uiMessage.error(msg);
    }
  }

  async function copyHook(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      uiMessage.success("已复制爆款导语。");
    } catch {
      uiMessage.error("复制失败，请手动复制。");
    }
  }

  function escalateIdea(idea: BrainholeIdea): void {
    mode.value = "twist-escalate";
    seedText.value = `${idea.title}\n\n${idea.hookLead}\n\n核心反差：${idea.coreContrast}`;
    uiMessage.info("已载入该脑洞到加码反转模式，点击生成即可继续深挖。");
  }

  async function saveAsShort(
    idea: BrainholeIdea,
    idx: number
  ): Promise<string | null> {
    const api = window.writer;
    if (!api) return null;
    savingIndex.value = idx;
    try {
      const created = await api.catalog.createShortBook({
        title: idea.title.slice(0, 60),
        genre: "其他",
        defaultPlotStageIds: ["intro_design", "plot_design", "plot_refine"]
      });
      if (!created) return null;

      const introStage = created.plotStages.find(
        (s) => s.id === "intro_design"
      );
      const introDoc = created.documents.find(
        (d) => d.id === (introStage?.id ?? "intro_design")
      );
      if (introDoc) {
        await api.catalog.saveDocument({
          bookId: created.id,
          documentId: introDoc.id,
          content: [`# ${idea.title}`, "", idea.hookLead].join("\n")
        });
      } else {
        const section = await api.catalog.createDraftSection({
          bookId: created.id,
          title: idea.title.slice(0, 60)
        });
        await api.catalog.saveDocument({
          bookId: created.id,
          documentId: section.body.id,
          content: `${idea.hookLead}\n\n---\n> 核心反差：${idea.coreContrast}\n> 反转爽点：${idea.payoffTwist}`
        });
      }

      const plotDoc = created.documents.find((d) => d.id === "plot_design");
      if (plotDoc) {
        await api.catalog.saveDocument({
          bookId: created.id,
          documentId: plotDoc.id,
          content: [
            "## 核心反差与信息差",
            idea.coreContrast,
            "",
            "## 中后段反转与爽点兑现",
            idea.payoffTwist,
            "",
            "## 反套路创新亮点",
            idea.whyFresh
          ].join("\n")
        });
      }

      queuePendingWorkspacePromptIntent({
        project: { projectType: "short", projectId: created.id },
        draft:
          "已从脑洞工坊导入爆款导语与核心反转设定，请结合「导语设计」与「剧情设计」，先规划分节细纲再撰写短篇正文。"
      });

      options.onBookSaved?.({ id: created.id, title: created.title });
      uiMessage.success(
        `已创建短篇《${created.title}》，写入导语与反转设定并打开创作空间。`
      );
      return created.id;
    } catch (cause: unknown) {
      uiMessage.error(formatError(cause, "创建短篇失败。"));
      return null;
    } finally {
      savingIndex.value = null;
    }
  }

  return {
    mode,
    seedText,
    genreHint,
    avoidCliches,
    count,
    modelId,
    thinkingLevel,
    status,
    errorMessage,
    ideas,
    savingIndex,
    isBusy,
    availableModels,
    selectedModel,
    ensureValidCount,
    stop,
    clearWorkspace,
    applyTwistChip,
    runGenerate,
    copyHook,
    escalateIdea,
    saveAsShort
  };
}
