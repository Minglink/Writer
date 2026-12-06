import { computed, reactive, ref } from "vue";
import { defineStore } from "pinia";
import type { ModelConfig, ThinkingLevel } from "@writer/contracts/renderer";
import { uiMessage } from "../../ui-feedback";
import { formatError } from "../../i18n/errors";
import {
  buildAutonomousReference,
  createDefaultAutonomousState,
  executeAutonomousChapterStep,
  isQuotaLimitError,
  loadPersistedAutonomousState,
  savePersistedAutonomousState,
  type AutonomousRunConfig,
  type AutonomousRunLogEntry,
  type AutonomousRunState
} from "./autonomous-engine";
import { readLongBookProgress } from "./long-chapter-writer";

interface ActiveAutonomousJob {
  jobId: number;
  bookId: string;
  bookTitle: string;
  config: AutonomousRunConfig;
}

function restoreStatusBookId(state: AutonomousRunState): string | null {
  if (state.status === "idle") return null;
  if (state.activeJob?.bookId) return state.activeJob.bookId;
  if (state.statusBookId !== undefined) return state.statusBookId;
  const booksWithLogs = Object.entries(state.logsByBook ?? {})
    .filter(([id, logs]) => id !== "__global__" && logs.length > 0)
    .map(([id]) => id);
  if (booksWithLogs.length === 1) return booksWithLogs[0]!;
  if (!state.logsByBook && state.logs.length)
    return state.config.bookId || null;
  return null;
}

export const useAutonomousWritingStore = defineStore(
  "imitation-autonomous",
  () => {
    const books = ref<Array<{ id: string; title: string }>>([]);
    const state = reactive<AutonomousRunState>(
      loadPersistedAutonomousState() ?? createDefaultAutonomousState()
    );
    const persistedLogsByBook = state.logsByBook ?? {};
    const logsByBook = reactive<Record<string, AutonomousRunLogEntry[]>>({
      ...persistedLogsByBook
    });
    const remainingSeconds = ref(0);

    const persistedJob =
      state.status === "waiting_quota" && state.activeJob?.bookId
        ? state.activeJob
        : null;
    if (state.status === "waiting_quota" && !persistedJob) {
      state.status = "idle";
      state.nextRetryAt = null;
      state.activeJob = null;
    }

    state.statusBookId = restoreStatusBookId(state);
    const activeJobBookId = ref<string | null>(persistedJob?.bookId ?? null);
    const activeJobBookTitle = ref<string>(persistedJob?.bookTitle ?? "");
    const viewedProgressBookId = ref<string | null>(null);
    let progressRequestSeq = 0;

    let activeJob: ActiveAutonomousJob | null = persistedJob
      ? {
          jobId: 1,
          bookId: persistedJob.bookId,
          bookTitle: persistedJob.bookTitle,
          config: { ...persistedJob.config }
        }
      : null;
    let nextJobSeq = activeJob ? 2 : 1;
    let abortController: AbortController | null = null;
    let quotaTimer: ReturnType<typeof setTimeout> | null = null;
    let countdownTimer: ReturnType<typeof setInterval> | null = null;
    let lastModel: ModelConfig | undefined;
    let lastThinking: ThinkingLevel = "off";
    let refreshCallback: (() => void) | undefined;

    if (
      !state.logsByBook &&
      state.config.bookId &&
      state.logs.length &&
      !logsByBook[state.config.bookId]?.length
    ) {
      logsByBook[state.config.bookId] = [...state.logs];
    }

    const activeLogs = computed<AutonomousRunLogEntry[]>(() => {
      const id = state.config.bookId;
      if (!id) return [];
      return logsByBook[id] ?? [];
    });

    const isRunning = computed(
      () => state.status === "running" || state.status === "reviewing"
    );

    const isViewingActiveJob = computed(
      () =>
        !activeJobBookId.value || activeJobBookId.value === state.config.bookId
    );

    const viewedStatus = computed<AutonomousRunState["status"]>(() =>
      state.config.bookId === state.statusBookId ? state.status : "idle"
    );

    const hasViewedProgress = computed(
      () => state.config.bookId === viewedProgressBookId.value
    );

    const progressPercent = computed(() => {
      if (!hasViewedProgress.value || state.config.targetWords <= 0) return 0;
      return Math.min(
        100,
        Math.round((state.totalWrittenWords / state.config.targetWords) * 100)
      );
    });

    function clearTimers(): void {
      if (quotaTimer) {
        clearTimeout(quotaTimer);
        quotaTimer = null;
      }
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      remainingSeconds.value = 0;
    }

    function syncPersistedActiveJob(job: ActiveAutonomousJob | null): void {
      activeJob = job;
      activeJobBookId.value = job?.bookId ?? null;
      activeJobBookTitle.value = job?.bookTitle ?? "";
      if (job?.bookId) {
        state.statusBookId = job.bookId;
      }
      state.activeJob = job
        ? {
            bookId: job.bookId,
            bookTitle: job.bookTitle,
            config: { ...job.config }
          }
        : null;
    }

    function clearActiveJob(): void {
      syncPersistedActiveJob(null);
    }

    function persistState(): void {
      state.logsByBook = Object.fromEntries(
        Object.entries(logsByBook).map(([id, entries]) => [
          id,
          entries.slice(0, 80)
        ])
      );
      savePersistedAutonomousState(state);
    }

    function pushLog(
      level: AutonomousRunLogEntry["level"],
      message: string,
      targetBookId?: string
    ): void {
      const bookId = targetBookId || state.config.bookId || "__global__";
      const list = logsByBook[bookId] ?? [];
      list.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toLocaleTimeString(),
        level,
        message
      });
      if (list.length > 80) list.length = 80;
      logsByBook[bookId] = list;
      if (bookId === state.config.bookId) {
        state.logs = list;
      }
      persistState();
    }

    function syncCountdownFromDeadline(): void {
      if (
        state.status !== "waiting_quota" ||
        !state.nextRetryAt ||
        !activeJob
      ) {
        remainingSeconds.value = 0;
        return;
      }
      const boundJob = activeJob;
      const leftMs = state.nextRetryAt - Date.now();
      if (leftMs <= 0) {
        remainingSeconds.value = 0;
        if (!quotaTimer && lastModel) {
          void runLoopForJob(
            boundJob,
            lastModel,
            lastThinking,
            refreshCallback
          );
        }
        return;
      }
      remainingSeconds.value = Math.ceil(leftMs / 1000);
      if (!countdownTimer) {
        countdownTimer = setInterval(() => {
          if (!state.nextRetryAt) return;
          remainingSeconds.value = Math.max(
            0,
            Math.ceil((state.nextRetryAt - Date.now()) / 1000)
          );
        }, 1000);
      }
      if (!quotaTimer) {
        quotaTimer = setTimeout(() => {
          clearTimers();
          if (
            state.status === "waiting_quota" &&
            activeJob?.jobId === boundJob.jobId &&
            activeJob.bookId === boundJob.bookId &&
            lastModel
          ) {
            pushLog(
              "info",
              `等待周期结束，尝试自动恢复《${boundJob.bookTitle}》连写…`,
              boundJob.bookId
            );
            void runLoopForJob(
              boundJob,
              lastModel,
              lastThinking,
              refreshCallback
            );
          }
        }, leftMs);
      }
    }

    function scheduleQuotaResume(job: ActiveAutonomousJob): void {
      clearTimers();
      const waitMs = Math.max(1, job.config.quotaRetryMinutes) * 60_000;
      syncPersistedActiveJob(job);
      state.status = "waiting_quota";
      state.nextRetryAt = Date.now() + waitMs;
      persistState();
      syncCountdownFromDeadline();
    }

    async function refreshBooks(initialBookId?: string): Promise<void> {
      const api = window.writer;
      if (!api) return;
      try {
        const listed = await api.long.list();
        books.value = listed.books.map((b) => ({ id: b.id, title: b.title }));
        if (initialBookId && books.value.some((b) => b.id === initialBookId)) {
          await selectBook(initialBookId);
        } else {
          const bookId = state.config.bookId || books.value[0]?.id;
          if (bookId) await selectBook(bookId);
        }
      } catch {
        books.value = [];
      }
    }

    function updateViewedProgress(
      bookId: string,
      totalWords: number,
      nextChapterNumber: number
    ): void {
      if (state.config.bookId !== bookId) return;
      progressRequestSeq += 1;
      state.totalWrittenWords = totalWords;
      state.currentChapterNumber = nextChapterNumber;
      viewedProgressBookId.value = bookId;
    }

    async function selectBook(bookId: string): Promise<void> {
      const requestSeq = ++progressRequestSeq;
      if (state.config.bookId !== bookId) {
        viewedProgressBookId.value = null;
        state.totalWrittenWords = 0;
        state.currentChapterNumber = 1;
      }
      const found = books.value.find((b) => b.id === bookId);
      state.config.bookId = bookId;
      state.config.bookTitle = found?.title ?? "";
      state.logs = logsByBook[bookId] ?? [];
      persistState();
      if (!bookId || !window.writer) return;
      try {
        const progress = await readLongBookProgress(window.writer, bookId, 0);
        if (requestSeq !== progressRequestSeq) return;
        updateViewedProgress(
          bookId,
          progress.totalWords,
          progress.nextChapterNumber
        );
        persistState();
      } catch {
        // A failed refresh leaves any prior progress for this same book visible.
      }
    }

    function pauseLoop(): void {
      if (!isViewingActiveJob.value) return;
      const targetBookId = activeJob?.bookId ?? state.config.bookId;
      clearTimers();
      abortController?.abort();
      abortController = null;
      clearActiveJob();
      state.statusBookId = targetBookId || null;
      state.status = "paused";
      state.nextRetryAt = null;
      pushLog("info", "已手动暂停自动连写，随时可继续。", targetBookId);
    }

    function resetLoop(): void {
      if (!isViewingActiveJob.value) return;
      clearTimers();
      abortController?.abort();
      abortController = null;
      clearActiveJob();
      state.status = "idle";
      state.statusBookId = null;
      state.chaptersWrittenInRun = 0;
      state.nextRetryAt = null;
      state.lastError = "";
      if (state.config.bookId) {
        logsByBook[state.config.bookId] = [];
      }
      state.logs = [];
      persistState();
    }

    async function runLoopForJob(
      job: ActiveAutonomousJob,
      selectedModel: ModelConfig,
      thinkingLevel: ThinkingLevel,
      onRefreshCatalog?: () => void
    ): Promise<void> {
      if (isRunning.value) return;
      const api = window.writer;
      if (!api) {
        uiMessage.error("桌面端运行时不可用。");
        return;
      }

      lastModel = selectedModel;
      lastThinking = thinkingLevel;
      refreshCallback = onRefreshCatalog;
      clearTimers();
      syncPersistedActiveJob(job);
      state.lastError = "";
      state.nextRetryAt = null;
      state.status = "running";
      const controller = new AbortController();
      abortController = controller;
      const signal = controller.signal;

      pushLog(
        "info",
        `启动自动连写：《${job.bookTitle}》，目标 ${job.config.targetWords.toLocaleString()} 字，每轮 ${job.config.batchSize} 章。`,
        job.bookId
      );

      let writtenInCurrentBatch = 0;

      try {
        while (!signal.aborted) {
          if (
            activeJob?.jobId !== job.jobId ||
            activeJob.bookId !== job.bookId
          ) {
            return;
          }

          const [agents, progress] = await Promise.all([
            api.long.readAgentsMd({ bookId: job.bookId }),
            readLongBookProgress(api, job.bookId, 3)
          ]);
          if (signal.aborted || activeJob?.jobId !== job.jobId) return;

          let currentTotalWords = progress.totalWords;
          updateViewedProgress(
            job.bookId,
            progress.totalWords,
            progress.nextChapterNumber
          );

          if (currentTotalWords >= job.config.targetWords) {
            state.status = "completed";
            clearActiveJob();
            pushLog(
              "success",
              `已达成目标字数（${currentTotalWords.toLocaleString()} / ${job.config.targetWords.toLocaleString()} 字），连写完本！`,
              job.bookId
            );
            onRefreshCatalog?.();
            return;
          }

          pushLog(
            "info",
            `开始撰写第 ${progress.nextChapterNumber} 章（已回看最近 ${progress.recentChapters.length} 章前文）…`,
            job.bookId
          );

          const enrichedAgentsContext = buildAutonomousReference(
            agents.content,
            progress.foreshadowingSummary,
            progress.latestHandoff
          );

          const result = await executeAutonomousChapterStep({
            api,
            model: selectedModel,
            thinkingLevel,
            config: job.config,
            chapterNumber: progress.nextChapterNumber,
            agentsMdContext: enrichedAgentsContext,
            recentChapters: progress.recentChapters,
            signal
          });

          if (signal.aborted || activeJob?.jobId !== job.jobId) return;

          currentTotalWords += result.wordCount;
          state.chaptersWrittenInRun += 1;
          updateViewedProgress(
            job.bookId,
            currentTotalWords,
            result.chapterNumber + 1
          );
          writtenInCurrentBatch += 1;

          const overlapNote = !job.config.referenceGuardText.trim()
            ? "未配置对照原文"
            : result.overlapCount > 0
              ? `复检仍有 ${result.overlapCount} 处重合，请人工复核`
              : result.deduped
                ? "已自动去重至 0 重合"
                : "7 字查重通过 (0 重合)";

          pushLog(
            result.overlapCount > 0 ? "warn" : "success",
            `第 ${result.chapterNumber} 章《${result.title}》落盘成功（${result.wordCount} 字，${overlapNote}）。`,
            job.bookId
          );
          onRefreshCatalog?.();

          if (writtenInCurrentBatch >= Math.max(1, job.config.batchSize)) {
            state.status = "reviewing";
            const pct =
              job.config.targetWords > 0
                ? Math.min(
                    100,
                    Math.round(
                      (currentTotalWords / job.config.targetWords) * 100
                    )
                  )
                : 0;
            pushLog(
              "info",
              `本轮 ${writtenInCurrentBatch} 章已完成，累计 ${currentTotalWords.toLocaleString()} 字（${pct}%），下一章为第 ${result.chapterNumber + 1} 章。`,
              job.bookId
            );
            writtenInCurrentBatch = 0;

            if (job.config.pauseAfterBatch) {
              state.status = "paused";
              clearActiveJob();
              pushLog(
                "warn",
                "已按设置在本轮结束后暂停，请审阅后点击继续。",
                job.bookId
              );
              return;
            }
            state.status = "running";
          }
        }
      } catch (cause: unknown) {
        if (activeJob?.jobId !== job.jobId) return;
        const message = formatError(cause, "自动连写遇到异常。");
        if (message === "ABORTED" || signal.aborted) {
          state.status = "paused";
          clearActiveJob();
          return;
        }
        if (isQuotaLimitError(message)) {
          pushLog(
            "warn",
            `触发模型额度/限流（${message}），已自动挂起，将在 ${job.config.quotaRetryMinutes} 分钟后自动续跑《${job.bookTitle}》。`,
            job.bookId
          );
          scheduleQuotaResume(job);
          return;
        }
        state.status = "error";
        state.lastError = message;
        clearActiveJob();
        pushLog("error", `连写中断：${message}`, job.bookId);
        uiMessage.error(message);
      } finally {
        if (abortController === controller) {
          abortController = null;
          persistState();
        }
      }
    }

    async function startLoop(
      selectedModel: ModelConfig | undefined,
      thinkingLevel: ThinkingLevel,
      onRefreshCatalog?: () => void
    ): Promise<void> {
      if (isRunning.value || !isViewingActiveJob.value) return;
      if (!selectedModel || selectedModel.enabled === false) {
        uiMessage.error("请先在页面顶部选择一个可用模型。");
        return;
      }
      if (!state.config.bookId) {
        uiMessage.error("请先选择一本目标长篇作品。");
        return;
      }

      const job: ActiveAutonomousJob = {
        jobId: nextJobSeq++,
        bookId: state.config.bookId,
        bookTitle: state.config.bookTitle || state.config.bookId,
        config: { ...state.config }
      };
      await runLoopForJob(job, selectedModel, thinkingLevel, onRefreshCatalog);
    }

    function bindRuntimeContext(
      selectedModel: ModelConfig | undefined,
      thinkingLevel: ThinkingLevel,
      onRefreshCatalog?: () => void
    ): void {
      if (selectedModel) lastModel = selectedModel;
      lastThinking = thinkingLevel;
      if (onRefreshCatalog) refreshCallback = onRefreshCatalog;
      syncCountdownFromDeadline();
    }

    return {
      books,
      state,
      activeLogs,
      activeJobBookId,
      activeJobBookTitle,
      isViewingActiveJob,
      viewedStatus,
      remainingSeconds,
      isRunning,
      hasViewedProgress,
      progressPercent,
      refreshBooks,
      selectBook,
      pauseLoop,
      resetLoop,
      startLoop,
      bindRuntimeContext
    };
  }
);
