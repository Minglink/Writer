import { computed, ref, watch } from "vue";
import { defineStore } from "pinia";
import {
  createId,
  createImitationOverlapScanner,
  type ImitationOverlapReport
} from "@writer/shared";
import type {
  ModelConfig,
  ThinkingLevel,
  ImitationPivotPlan,
  ImitationPriorChapter,
  ImitationWritingMode,
  ImitationWritingResult,
  SystemEventEnvelope
} from "@writer/contracts/renderer";
import {
  IMITATION_METHOD_LIMIT,
  ImitationWritingRuntimeContextSchema,
  LONG_AGENTS_MD_MAX_CHARACTERS,
  WRITING_CONTEXT_MAX_CHARACTERS,
  assertExtrasAgentBudget,
  toImitationOverlapSnippet,
  writingContextCharacterCount
} from "@writer/contracts/renderer";
import { queuePendingWorkspacePromptIntent } from "../../stores/pendingWorkspacePromptIntent";
import { createLongStructureMutationBuilder } from "../../types/longStructureMutations";
import {
  startExtrasAgentTask,
  type ExtrasAgentTaskHandle
} from "../agent-runtime/extrasAgentTask";
import { uiMessage } from "../../ui-feedback";
import { formatError } from "../../i18n/errors";
import { appendLongBookChapter } from "./long-chapter-writer";

export type ImitationWorkshopTrack = "short" | "long";
export type ImitationShortSubMode = "short-lead" | "short-rewrite";

export type ImitationRunStatus =
  | "idle"
  | "starting"
  | "running"
  | "stopping"
  | "stopped"
  | "completed"
  | "error";

export interface ImitationOpeningChapter extends ImitationPriorChapter {
  adaptationDesign: string[];
  analysisJson?: Record<string, unknown> | undefined;
}

const LEGACY_AUTONOMOUS_STORAGE_KEY = "writer.imitation.autonomous.v1";

export function clearLegacyAutonomousImitationCache(): void {
  try {
    globalThis.localStorage?.removeItem(LEGACY_AUTONOMOUS_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability in non-browser test environments.
  }
}

export function normalizeImitationTargetWords(
  raw: unknown,
  mode: ImitationWritingMode
): number {
  const fallback = mode === "short-lead" ? 300 : 2_500;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return fallback;
  }
  return Math.max(100, Math.min(20_000, Math.round(raw)));
}

function normalizeOutlineCount(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return 10;
  }
  return Math.max(3, Math.min(30, Math.round(raw)));
}

export const useImitationWritingStore = defineStore("imitation-writing", () => {
  clearLegacyAutonomousImitationCache();

  const track = ref<ImitationWorkshopTrack>("short");
  const shortSubMode = ref<ImitationShortSubMode>("short-lead");
  const referenceText = ref("");
  const referenceName = ref("");
  const styleGuideText = ref("");
  const styleGuideName = ref("");
  const direction = ref("");
  const constraints = ref(
    "不要水字数，不要出现明显擦边或过度血腥桥段，严格遵守连续 7 字不重复。"
  );
  const targetWordCount = ref(300);

  const pivotIdea = ref("");
  const outlineChapterCount = ref(10);

  const modelId = ref("");
  const thinkingLevel = ref<ThinkingLevel>("off");
  const status = ref<ImitationRunStatus>("idle");
  const activeMode = ref<ImitationWritingMode | null>(null);
  const activityText = ref("");
  const streamPreview = ref("");
  const errorMessage = ref("");

  const shortResult = ref<ImitationWritingResult | null>(null);
  const shortDraftTitle = ref("");
  const shortDraftContent = ref("");
  const shortLeadExpansionOutline = ref("");

  const openingChapters = ref<ImitationOpeningChapter[]>([]);
  const activeOpeningIndex = ref(0);
  const pivotPlan = ref<ImitationPivotPlan | null>(null);
  const latestStyleSummary = ref("");
  const savingBook = ref(false);

  watch(
    () => [track.value, shortSubMode.value] as const,
    ([nextTrack, nextSubMode]) => {
      errorMessage.value = "";
      if (nextTrack === "short" && nextSubMode === "short-lead") {
        if (
          typeof targetWordCount.value !== "number" ||
          !Number.isFinite(targetWordCount.value) ||
          targetWordCount.value < 100 ||
          targetWordCount.value > 800
        ) {
          targetWordCount.value = 300;
        }
      } else if (
        typeof targetWordCount.value !== "number" ||
        !Number.isFinite(targetWordCount.value) ||
        targetWordCount.value < 800
      ) {
        targetWordCount.value = 2_500;
      }
    }
  );

  function ensureValidTargetWordCount(): void {
    const mode: ImitationWritingMode =
      track.value === "short" ? shortSubMode.value : "long-opening";
    targetWordCount.value = normalizeImitationTargetWords(
      targetWordCount.value,
      mode
    );
  }

  const isBusy = computed(() =>
    ["starting", "running", "stopping"].includes(status.value)
  );

  const isShortLeadResult = computed(() => {
    if (shortResult.value) return shortResult.value.mode === "short-lead";
    return shortSubMode.value === "short-lead";
  });

  const currentChapter = computed(() =>
    track.value === "long"
      ? (openingChapters.value[activeOpeningIndex.value] ?? null)
      : null
  );

  const activeDraftContent = computed({
    get(): string {
      if (track.value === "short") return shortDraftContent.value;
      return currentChapter.value?.content ?? "";
    },
    set(value: string): void {
      if (track.value === "short") {
        shortDraftContent.value = value;
        return;
      }
      const chapter = openingChapters.value[activeOpeningIndex.value];
      if (chapter) chapter.content = value;
    }
  });

  const activeDraftTitle = computed({
    get(): string {
      if (track.value === "short") return shortDraftTitle.value;
      return currentChapter.value?.title ?? "";
    },
    set(value: string): void {
      if (track.value === "short") {
        shortDraftTitle.value = value;
        return;
      }
      const chapter = openingChapters.value[activeOpeningIndex.value];
      if (chapter) chapter.title = value;
    }
  });

  const scanOverlap = computed(() =>
    createImitationOverlapScanner(referenceText.value, { minChars: 7 })
  );
  const overlapReport = computed<ImitationOverlapReport>(() =>
    scanOverlap.value(activeDraftContent.value)
  );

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

  function resetWorkspace(): void {
    if (isBusy.value) return;
    status.value = "idle";
    activeMode.value = null;
    activityText.value = "";
    streamPreview.value = "";
    errorMessage.value = "";
    shortResult.value = null;
    shortDraftTitle.value = "";
    shortDraftContent.value = "";
    shortLeadExpansionOutline.value = "";
    openingChapters.value = [];
    activeOpeningIndex.value = 0;
    pivotPlan.value = null;
    latestStyleSummary.value = "";
  }

  async function stop(): Promise<void> {
    if (!taskHandle || !isBusy.value) return;
    status.value = "stopping";
    activityText.value = "正在停止当前仿写任务…";
    try {
      await taskHandle.stop();
      status.value = "stopped";
      activityText.value = "已停止当前仿写任务。";
    } finally {
      detachEvents();
    }
  }

  async function executeMode(
    mode: ImitationWritingMode,
    model: ModelConfig | undefined,
    extra: Partial<{
      chapterNumber: number;
      priorChapters: ImitationPriorChapter[];
      pivotIdea: string;
      outlineChapterCount: number;
      draftTitle: string;
      draftContent: string;
      overlapSnippets: Array<{
        generatedExcerpt: string;
        referenceExcerpt: string;
      }>;
    }> = {}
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
    if (!referenceText.value.trim()) {
      const msg = "请先粘贴或导入参考范文。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    syncThinkingModel(model);
    const effectiveTargetWords = normalizeImitationTargetWords(
      targetWordCount.value,
      mode
    );
    targetWordCount.value = effectiveTargetWords;
    const normalizedExtra = {
      ...extra,
      ...(extra.outlineChapterCount !== undefined
        ? {
            outlineChapterCount: normalizeOutlineCount(
              extra.outlineChapterCount
            )
          }
        : {})
    };

    const jobId = createId("imitation");
    let effectiveRefText = referenceText.value.trim();
    let effectiveStyleText = styleGuideText.value.trim();
    let effectivePrior = normalizedExtra.priorChapters;
    if (model.contextWindow && model.contextWindow > 0) {
      const reserveTokens = (model.maxTokens ?? 4_096) + 2_200;
      const availableChars = Math.max(
        1_800,
        Math.floor(
          (model.contextWindow - reserveTokens) / 0.85 - IMITATION_METHOD_LIMIT
        )
      );
      const currentTotal =
        effectiveRefText.length +
        effectiveStyleText.length +
        (effectivePrior?.reduce((sum, ch) => sum + ch.content.length, 0) ?? 0);
      if (currentTotal > availableChars) {
        const refCap = Math.max(1_200, Math.floor(availableChars * 0.55));
        const styleCap = Math.max(600, Math.floor(availableChars * 0.25));
        const priorCap = Math.max(600, availableChars - refCap - styleCap);
        if (effectiveRefText.length > refCap) {
          effectiveRefText = effectiveRefText.slice(0, refCap);
        }
        if (effectiveStyleText.length > styleCap) {
          effectiveStyleText = effectiveStyleText.slice(0, styleCap);
        }
        if (effectivePrior?.length) {
          const recentSlice = effectivePrior.slice(-3);
          const perChCap = Math.max(
            300,
            Math.floor(priorCap / recentSlice.length)
          );
          effectivePrior = recentSlice.map((ch) => ({
            ...ch,
            content:
              ch.content.length > perChCap
                ? ch.content.slice(-perChCap)
                : ch.content
          }));
        }
      }
    }

    const parsedInput = ImitationWritingRuntimeContextSchema.safeParse({
      jobId,
      mode,
      referenceText: effectiveRefText,
      ...(effectiveStyleText
        ? {
            styleGuideText: effectiveStyleText,
            styleGuideName: styleGuideName.value.trim() || "自定义文风文档"
          }
        : {}),
      ...(direction.value.trim() ? { direction: direction.value.trim() } : {}),
      ...(constraints.value.trim()
        ? { constraints: constraints.value.trim() }
        : {}),
      targetWordCount: effectiveTargetWords,
      ...normalizedExtra,
      ...(effectivePrior !== undefined ? { priorChapters: effectivePrior } : {})
    });
    if (!parsedInput.success) {
      const rawIssue = parsedInput.error.issues[0]?.message ?? "";
      const msg = /[\u4e00-\u9fff]/u.test(rawIssue)
        ? rawIssue
        : "仿写输入参数校验未通过，请检查参考范文、方向说明长度与目标字数（100–20000）。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    try {
      assertExtrasAgentBudget(
        {
          agentId: "imitation-writing",
          profile: {
            id: "default",
            name: "仿写 3.0",
            description: "仿写 3.0",
            systemPrompt: ""
          },
          input: parsedInput.data
        },
        model
      );
    } catch (cause: unknown) {
      const msg = formatError(cause, "输入内容超出模型上下文容量。");
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }

    status.value = "starting";
    activeMode.value = mode;
    errorMessage.value = "";
    streamPreview.value = "";
    activityText.value =
      mode === "short-lead"
        ? "正在提炼原文钩子节奏，生成短篇黄金导语与扩写大纲…"
        : mode === "short-rewrite"
          ? "正在深层拆解原文并执行换皮重写…"
          : mode === "long-opening"
            ? `正在撰写长篇开篇第 ${normalizedExtra.chapterNumber ?? 1} 章…`
            : mode === "long-pivot-outline"
              ? "正在脱离原书框架，规划全新原创长篇大纲…"
              : "正在针对 7 字重合片段执行局部去重润色…";

    try {
      let receivedResult: ImitationWritingResult | null = null;
      const handle = startExtrasAgentTask(
        api,
        {
          modelId: model.id,
          thinkingLevel: model.reasoning ? thinkingLevel.value : "off",
          task: {
            agentId: "imitation-writing",
            profileId: "default",
            input: parsedInput.data
          }
        },
        {
          onAccepted: () => {
            status.value = "running";
          },
          onDelta: (delta) => {
            streamPreview.value += delta;
          },
          onOutput: (output) => {
            if (output.kind === "imitation-writing-result") {
              receivedResult = output.result;
            }
          }
        }
      );

      taskHandle = handle;
      unsubscribeEvents = api.events.subscribe((event: SystemEventEnvelope) => {
        if (
          event.type === "tool.call_stream" &&
          event.payload.sessionId === handle.sessionId &&
          event.payload.argumentsDelta
        ) {
          streamPreview.value += event.payload.argumentsDelta;
        }
        handle.handleEvent(event);
      });

      const outcome = await handle.outcome;
      detachEvents();
      if (outcome.status === "stopped") {
        status.value = "stopped";
        activityText.value = "已停止当前仿写任务。";
        return;
      }
      if (!receivedResult) {
        const fromOutputs = outcome.outputs.find(
          (item) => item.kind === "imitation-writing-result"
        );
        if (fromOutputs?.kind === "imitation-writing-result") {
          receivedResult = fromOutputs.result;
        }
      }
      if (!receivedResult) {
        status.value = "error";
        errorMessage.value = "模型未返回可用的仿写结果，请重试。";
        return;
      }
      applyResult(receivedResult);
      status.value = "completed";
      activityText.value = "仿写任务已完成。";
    } catch (cause: unknown) {
      detachEvents();
      status.value = "error";
      const msg = formatError(cause, "仿写任务失败。");
      errorMessage.value = msg;
      activityText.value = "仿写任务未完成。";
      uiMessage.error(msg);
    }
  }

  function applyResult(result: ImitationWritingResult): void {
    if (result.styleSummary?.trim()) {
      latestStyleSummary.value = result.styleSummary.trim();
    }
    if (result.mode === "short-lead" || result.mode === "short-rewrite") {
      shortResult.value = result;
      shortSubMode.value = result.mode;
      shortDraftTitle.value =
        result.title?.trim() ||
        (result.mode === "short-lead" ? "仿写黄金导语新作" : "未命名仿写短篇");
      shortDraftContent.value = result.content;
      shortLeadExpansionOutline.value =
        result.leadExpansionOutline?.trim() ?? "";
      return;
    }
    if (result.mode === "long-opening") {
      const nextNum = result.chapterNumber ?? openingChapters.value.length + 1;
      const nextChapter: ImitationOpeningChapter = {
        chapterNumber: nextNum,
        title: result.title?.trim() || `第${nextNum}章 新开篇`,
        content: result.content,
        adaptationDesign: result.adaptationDesign,
        ...(result.analysisJson ? { analysisJson: result.analysisJson } : {})
      };
      const existingIndex = openingChapters.value.findIndex(
        (c) => c.chapterNumber === nextNum
      );
      if (existingIndex >= 0) {
        openingChapters.value.splice(existingIndex, 1, nextChapter);
        activeOpeningIndex.value = existingIndex;
      } else {
        openingChapters.value.push(nextChapter);
        activeOpeningIndex.value = openingChapters.value.length - 1;
      }
      return;
    }
    if (result.mode === "long-pivot-outline" && result.pivotPlan) {
      pivotPlan.value = result.pivotPlan;
      if (result.pivotPlan.styleSummary?.trim()) {
        latestStyleSummary.value = result.pivotPlan.styleSummary.trim();
      }
      return;
    }
    if (result.mode === "dedupe-polish") {
      if (track.value === "short") {
        shortDraftContent.value = result.content;
        if (result.title?.trim()) shortDraftTitle.value = result.title.trim();
      } else {
        const chapter = openingChapters.value[activeOpeningIndex.value];
        if (chapter) {
          chapter.content = result.content;
          if (result.title?.trim()) chapter.title = result.title.trim();
        }
      }
    }
  }

  async function runShortImitation(
    model: ModelConfig | undefined
  ): Promise<void> {
    track.value = "short";
    await executeMode(shortSubMode.value, model);
  }

  async function runShortLead(model: ModelConfig | undefined): Promise<void> {
    track.value = "short";
    shortSubMode.value = "short-lead";
    await executeMode("short-lead", model);
  }

  async function runShortRewrite(
    model: ModelConfig | undefined
  ): Promise<void> {
    track.value = "short";
    shortSubMode.value = "short-rewrite";
    await executeMode("short-rewrite", model);
  }

  async function runLongOpening(
    model: ModelConfig | undefined,
    chapterNumber?: number
  ): Promise<void> {
    track.value = "long";
    const targetChapter = chapterNumber ?? openingChapters.value.length + 1;
    const prior = openingChapters.value
      .filter((c) => c.chapterNumber < targetChapter)
      .map(({ chapterNumber: num, title, content }) => ({
        chapterNumber: num,
        title,
        content
      }));
    await executeMode("long-opening", model, {
      chapterNumber: targetChapter,
      priorChapters: prior
    });
  }

  async function runLongPivotOutline(
    model: ModelConfig | undefined
  ): Promise<void> {
    track.value = "long";
    if (!openingChapters.value.length) {
      const msg = "请先仿写至少 1 章开篇正文，再生成原创转向大纲。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    if (!pivotIdea.value.trim()) {
      const msg = "请先输入你的原创转向想法（如新金手指、核心路线等）。";
      errorMessage.value = msg;
      uiMessage.error(msg);
      return;
    }
    outlineChapterCount.value = normalizeOutlineCount(
      outlineChapterCount.value
    );
    await executeMode("long-pivot-outline", model, {
      priorChapters: openingChapters.value.map(
        ({ chapterNumber, title, content }) => ({
          chapterNumber,
          title,
          content
        })
      ),
      pivotIdea: pivotIdea.value.trim(),
      outlineChapterCount: outlineChapterCount.value
    });
  }

  async function runDedupePolish(
    model: ModelConfig | undefined
  ): Promise<void> {
    const report = overlapReport.value;
    if (report.passed || !activeDraftContent.value.trim()) {
      uiMessage.success("当前正文未检出连续 7 字重合，无需去重。");
      return;
    }
    await executeMode("dedupe-polish", model, {
      draftTitle: activeDraftTitle.value,
      draftContent: activeDraftContent.value,
      overlapSnippets: report.matches
        .slice(0, 40)
        .map(toImitationOverlapSnippet)
    });
  }

  async function syncShortBookWritingContext(
    api: NonNullable<typeof window.writer>,
    bookId: string
  ): Promise<void> {
    const styleRules =
      styleGuideText.value.trim() ||
      shortResult.value?.styleSummary?.trim() ||
      latestStyleSummary.value.trim();
    if (!styleRules) return;

    const currentCtx = await api.catalog.readWritingContext({ bookId });
    const styleBlock = [
      "## 专属文风执行守则（仿写工坊同步）",
      "",
      styleRules.slice(0, 3_000),
      ...(constraints.value.trim()
        ? ["", "### 创作红线与叮嘱", constraints.value.trim().slice(0, 800)]
        : [])
    ].join("\n");
    const base = currentCtx.content.trim();
    const room = Math.max(
      0,
      WRITING_CONTEXT_MAX_CHARACTERS -
        writingContextCharacterCount(base) -
        (base ? 4 : 1)
    );
    if (room < 40) return;
    const fittedBlock =
      writingContextCharacterCount(styleBlock) <= room
        ? styleBlock
        : Array.from(styleBlock).slice(0, room).join("");
    const nextContent = base
      ? `${base}\n\n${fittedBlock}\n`
      : `${fittedBlock}\n`;
    await api.catalog.writeWritingContext({
      bookId,
      content: nextContent,
      ...(currentCtx.revision ? { expectedRevision: currentCtx.revision } : {})
    });
  }

  async function saveAsShortBook(): Promise<string | null> {
    const api = window.writer;
    if (!api || !shortDraftContent.value.trim()) return null;
    const latestOverlap = scanOverlap.value(shortDraftContent.value);
    if (!latestOverlap.passed) {
      uiMessage.error(
        `仍检出 ${latestOverlap.overlapCount} 处连续 ≥7 字重合，请先点击「一键去重润色」或手动修改后再保存。`
      );
      return null;
    }
    savingBook.value = true;
    try {
      const title = shortDraftTitle.value.trim() || "仿写短篇新作";
      const isLead = isShortLeadResult.value;
      const created = await api.catalog.createShortBook({
        title: title.slice(0, 60),
        genre: "其他",
        ...(isLead
          ? {
              defaultPlotStageIds: [
                "intro_design",
                "plot_design",
                "plot_refine"
              ]
            }
          : {})
      });
      if (!created) return null;
      const plotParts = [
        shortLeadExpansionOutline.value.trim()
          ? `## 三幕反转扩写方向\n\n${shortLeadExpansionOutline.value.trim()}`
          : "",
        shortResult.value?.adaptationDesign?.length
          ? `## 换皮改编设计要点\n\n${shortResult.value.adaptationDesign.map((item) => `- ${item}`).join("\n")}`
          : ""
      ].filter(Boolean);
      const plotDoc = created.documents.find((d) => d.id === "plot_design");
      if (plotDoc && plotParts.length > 0) {
        await api.catalog.saveDocument({
          bookId: created.id,
          documentId: plotDoc.id,
          content: plotParts.join("\n\n")
        });
      }

      if (isLead) {
        const introDoc = created.documents.find((d) => d.id === "intro_design");
        const leadMarkdown = `# ${title}\n\n${shortDraftContent.value.trim()}`;
        if (introDoc) {
          await api.catalog.saveDocument({
            bookId: created.id,
            documentId: introDoc.id,
            content: leadMarkdown
          });
        } else {
          const section = await api.catalog.createDraftSection({
            bookId: created.id,
            title: "黄金导语"
          });
          await api.catalog.saveDocument({
            bookId: created.id,
            documentId: section.body.id,
            content: shortDraftContent.value.trim()
          });
        }

        await syncShortBookWritingContext(api, created.id);

        queuePendingWorkspacePromptIntent({
          project: { projectType: "short", projectId: created.id },
          draft:
            "已将仿写导语存入「导语设计」并同步文风守则，请结合导语与剧情反转方向，先规划分节细纲再扩写完整短篇正文。"
        });
        uiMessage.success(
          `已创建短篇《${created.title}》，写入导语与扩写方向并打开创作空间。`
        );
      } else {
        const section = await api.catalog.createDraftSection({
          bookId: created.id,
          title: title.slice(0, 60)
        });
        await api.catalog.saveDocument({
          bookId: created.id,
          documentId: section.body.id,
          content: shortDraftContent.value
        });
        await syncShortBookWritingContext(api, created.id);
        uiMessage.success(`已保存为短篇作品《${created.title}》的正文。`);
      }

      return created.id;
    } catch (cause: unknown) {
      uiMessage.error(formatError(cause, "保存短篇作品失败。"));
      return null;
    } finally {
      savingBook.value = false;
    }
  }

  async function saveAsLongBook(): Promise<string | null> {
    const api = window.writer;
    if (!api || !openingChapters.value.length) return null;
    savingBook.value = true;
    let createdBookId: string | null = null;
    try {
      const plan = pivotPlan.value;
      const bookTitle =
        plan?.bookTitle.trim() ||
        openingChapters.value[0]?.title.replace(/^第\d+章\s*/, "").trim() ||
        "仿写长篇新作";
      const created = await api.long.create({
        title: bookTitle,
        genre: "玄幻"
      });
      if (!created) return null;
      const bookId = created.book.id;
      createdBookId = bookId;

      const styleText = (
        styleGuideText.value.trim() || latestStyleSummary.value
      ).slice(0, 2_800);
      const agentsSections = [
        `# 《${bookTitle}》创作总纲与文风守则`,
        "",
        plan?.synopsis ? `## 简介\n${plan.synopsis.slice(0, 1_200)}\n` : "",
        plan?.worldbuilding
          ? `## 世界观核心基线\n${plan.worldbuilding.slice(0, 2_200)}\n`
          : "",
        plan?.characters?.length
          ? [
              "## 核心人物",
              ...plan.characters.map(
                (c) =>
                  `- **${c.name}**（${c.role} / ${c.identity}）：${(c.traits ?? "").slice(0, 180)} ${c.desire ? `核心欲望：${c.desire.slice(0, 120)}` : ""}`
              ),
              ""
            ].join("\n")
          : "",
        styleText ? ["## 保持文风特征", styleText, ""].join("\n") : "",
        constraints.value.trim()
          ? `## 创作红线与叮嘱\n${constraints.value.trim().slice(0, 1_200)}\n`
          : ""
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, LONG_AGENTS_MD_MAX_CHARACTERS - 200);

      const currentAgents = await api.long.readAgentsMd({ bookId });
      await api.long.writeAgentsMd({
        bookId,
        content: agentsSections,
        ...(currentAgents.revision
          ? { expectedRevision: currentAgents.revision }
          : {})
      });

      const orderedChapters = [...openingChapters.value].sort(
        (a, b) => a.chapterNumber - b.chapterNumber
      );
      for (const chapter of orderedChapters) {
        await appendLongBookChapter(api, {
          bookId,
          title: chapter.title,
          content: chapter.content
        });
      }

      if (plan) {
        let { workspaceIndex } = await api.long.getWorkspaceIndex({ bookId });
        if (plan.worldbuilding.trim()) {
          const rulesCat =
            workspaceIndex.worldbuilding.find((c) => c.id === "world_rules") ??
            workspaceIndex.worldbuilding[0];
          if (rulesCat && rulesCat.format === "list") {
            const worldBatch = createLongStructureMutationBuilder(
              workspaceIndex
            ).createWorldbuildingItem(rulesCat.id, "核心世界观设定");
            const appliedWorld = await api.long.applyOperations({
              bookId,
              batch: worldBatch
            });
            workspaceIndex = appliedWorld.operationResult.snapshot;
            const updatedRulesCat = workspaceIndex.worldbuilding.find(
              (c) => c.id === rulesCat.id
            );
            const createdItem =
              updatedRulesCat?.format === "list"
                ? updatedRulesCat.items.at(-1)
                : undefined;
            if (createdItem) {
              await api.long.writeDocument({
                bookId,
                fileId: createdItem.file.id,
                content: plan.worldbuilding.trim()
              });
            }
          }
        }

        for (const [idx, ch] of plan.characters.entries()) {
          const group =
            idx === 0 || /主角|女主|男主/u.test(ch.role)
              ? ("protagonist" as const)
              : ("major_supporting" as const);
          const charBatch = createLongStructureMutationBuilder(
            workspaceIndex
          ).createCharacter({
            name: ch.name,
            group
          });
          const appliedChar = await api.long.applyOperations({
            bookId,
            batch: charBatch
          });
          workspaceIndex = appliedChar.operationResult.snapshot;
          const createdChar = workspaceIndex.characters.at(-1);
          const charFile = createdChar
            ? workspaceIndex.characterFiles.find(
                (f) => f.characterId === createdChar.id
              )
            : undefined;
          if (charFile) {
            await api.long.writeDocument({
              bookId,
              fileId: charFile.coreProfile.id,
              content: [
                `# ${ch.name}（${ch.role}）`,
                `- 身份定位：${ch.identity}`,
                ch.desire ? `- 核心欲望：${ch.desire}` : "",
                ch.traits ? `- 性格与特征：${ch.traits}` : ""
              ]
                .filter(Boolean)
                .join("\n")
            });
          }
        }

        const writtenMaxNum = orderedChapters.at(-1)?.chapterNumber ?? 0;
        const futureOutlines = [...plan.outlineChapters]
          .filter((o) => o.chapterNumber > writtenMaxNum)
          .sort((a, b) => a.chapterNumber - b.chapterNumber);
        for (const outline of futureOutlines) {
          let latestVol =
            workspaceIndex.plot.volumes[workspaceIndex.plot.volumes.length - 1];
          const volCardCount = latestVol
            ? workspaceIndex.plot.chapterCards.filter(
                (c) => c.volumeId === latestVol!.id
              ).length
            : 0;
          if (!latestVol || volCardCount >= 100) {
            const nextVolNum = workspaceIndex.plot.volumes.length + 1;
            const volBatch = createLongStructureMutationBuilder(
              workspaceIndex
            ).createVolume({
              title: nextVolNum === 1 ? "第一卷" : `第${nextVolNum}卷`
            });
            const appliedVol = await api.long.applyOperations({
              bookId,
              batch: volBatch
            });
            workspaceIndex = appliedVol.operationResult.snapshot;
            latestVol =
              workspaceIndex.plot.volumes[
                workspaceIndex.plot.volumes.length - 1
              ];
          }
          if (!latestVol) continue;
          const cardTitle = outline.title.startsWith("第")
            ? outline.title
            : `第${outline.chapterNumber}章 ${outline.title}`;
          const cardBatch = createLongStructureMutationBuilder(
            workspaceIndex
          ).createChapter({
            volumeId: latestVol.id,
            primaryArcId: null,
            title: cardTitle
          });
          const appliedCard = await api.long.applyOperations({
            bookId,
            batch: cardBatch
          });
          workspaceIndex = appliedCard.operationResult.snapshot;
          const createdCard = workspaceIndex.plot.chapterCards.at(-1);
          const createdChapterFiles = createdCard
            ? workspaceIndex.chapters.find(
                (entry) => entry.chapterCardId === createdCard.id
              )
            : undefined;
          if (createdChapterFiles) {
            await api.long.writeDocument({
              bookId,
              fileId: createdChapterFiles.card.id,
              content: [
                `# ${cardTitle}`,
                "",
                outline.summary,
                outline.hook ? `\n- 章末钩子：${outline.hook}` : ""
              ]
                .filter(Boolean)
                .join("\n")
            });
          }
        }
      }

      createdBookId = null;
      uiMessage.success(
        `已创建长篇作品《${bookTitle}》并导入 ${orderedChapters.length} 章开篇与设定。`
      );
      return bookId;
    } catch (cause: unknown) {
      if (createdBookId) {
        await api.long.delete({ bookId: createdBookId }).catch(() => undefined);
      }
      uiMessage.error(formatError(cause, "一键建书导入长篇工作台失败。"));
      return null;
    } finally {
      savingBook.value = false;
    }
  }

  return {
    track,
    shortSubMode,
    referenceText,
    referenceName,
    styleGuideText,
    styleGuideName,
    direction,
    constraints,
    targetWordCount,
    pivotIdea,
    outlineChapterCount,
    modelId,
    thinkingLevel,
    status,
    activeMode,
    activityText,
    streamPreview,
    errorMessage,
    shortResult,
    shortDraftTitle,
    shortDraftContent,
    shortLeadExpansionOutline,
    isShortLeadResult,
    openingChapters,
    activeOpeningIndex,
    currentChapter,
    pivotPlan,
    latestStyleSummary,
    savingBook,
    isBusy,
    activeDraftTitle,
    activeDraftContent,
    overlapReport,
    ensureValidTargetWordCount,
    syncThinkingModel,
    resetWorkspace,
    stop,
    runShortImitation,
    runShortLead,
    runShortRewrite,
    runLongOpening,
    runLongPivotOutline,
    runDedupePolish,
    saveAsShortBook,
    saveAsLongBook
  };
});
