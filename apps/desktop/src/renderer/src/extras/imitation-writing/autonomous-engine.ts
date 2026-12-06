import { createId, createImitationOverlapScanner } from "@writer/shared";
import { toImitationOverlapSnippet } from "@writer/contracts/renderer";
import type {
  ImitationPriorChapter,
  ImitationWritingResult,
  ImitationWritingRuntimeContext,
  ModelConfig,
  SystemEventEnvelope,
  ThinkingLevel,
  WriterApi
} from "@writer/contracts/renderer";
import { startExtrasAgentTask } from "../agent-runtime/extrasAgentTask";
import { appendLongBookChapter } from "./long-chapter-writer";

export type AutonomousRunStatus =
  | "idle"
  | "running"
  | "reviewing"
  | "waiting_quota"
  | "paused"
  | "completed"
  | "error";

export interface AutonomousRunLogEntry {
  id: string;
  at: string;
  level: "info" | "warn" | "success" | "error";
  message: string;
}

export interface AutonomousRunConfig {
  bookId: string;
  bookTitle: string;
  targetWords: number;
  batchSize: number;
  pauseAfterBatch: boolean;
  quotaRetryMinutes: number;
  styleGuideText: string;
  referenceGuardText: string;
  constraints: string;
  chapterTargetWords: number;
}

export interface PersistedAutonomousJob {
  bookId: string;
  bookTitle: string;
  config: AutonomousRunConfig;
}

export interface AutonomousRunState {
  config: AutonomousRunConfig;
  status: AutonomousRunStatus;
  totalWrittenWords: number;
  chaptersWrittenInRun: number;
  currentChapterNumber: number;
  nextRetryAt: number | null;
  lastError: string;
  logs: AutonomousRunLogEntry[];
  activeJob?: PersistedAutonomousJob | null;
  statusBookId?: string | null;
  logsByBook?: Record<string, AutonomousRunLogEntry[]>;
}

const STORAGE_KEY = "writer.imitation.autonomous.v1";

const QUOTA_ERROR_PATTERNS = [
  /\b429\b/i,
  /rate[\s_-]?limit/i,
  /quota/i,
  /too many requests/i,
  /resource_exhausted/i,
  /额度/,
  /限流/,
  /配额/,
  /冷却/
];

export function isQuotaLimitError(message: string): boolean {
  return QUOTA_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export function createDefaultAutonomousState(
  partial: Partial<AutonomousRunConfig> = {}
): AutonomousRunState {
  return {
    config: {
      bookId: partial.bookId ?? "",
      bookTitle: partial.bookTitle ?? "",
      targetWords: partial.targetWords ?? 300_000,
      batchSize: partial.batchSize ?? 5,
      pauseAfterBatch: partial.pauseAfterBatch ?? false,
      quotaRetryMinutes: partial.quotaRetryMinutes ?? 5,
      styleGuideText: partial.styleGuideText ?? "",
      referenceGuardText: partial.referenceGuardText ?? "",
      constraints:
        partial.constraints ??
        "故事情节为主，不水字数，不要出现明显擦边或过度血腥描述，保持前几章文风，严禁连续 7 字抄袭。",
      chapterTargetWords: partial.chapterTargetWords ?? 2500
    },
    status: "idle",
    totalWrittenWords: 0,
    chaptersWrittenInRun: 0,
    currentChapterNumber: 1,
    nextRetryAt: null,
    lastError: "",
    logs: [],
    activeJob: null,
    statusBookId: null,
    logsByBook: {}
  };
}

export function loadPersistedAutonomousState(): AutonomousRunState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AutonomousRunState;
    if (!parsed || typeof parsed !== "object" || !parsed.config) return null;
    if (parsed.status === "running" || parsed.status === "reviewing") {
      parsed.status = "paused";
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedAutonomousState(state: AutonomousRunState): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...state,
        logs: state.logs.slice(-80)
      })
    );
  } catch {
    // Ignore storage quota errors in renderer.
  }
}

export async function runOneImitationExtrasStep(
  api: Pick<WriterApi, "extrasAgents" | "session" | "events">,
  model: ModelConfig,
  thinkingLevel: ThinkingLevel,
  input: ImitationWritingRuntimeContext,
  signal?: AbortSignal
): Promise<ImitationWritingResult> {
  if (signal?.aborted) throw new Error("ABORTED");

  let received: ImitationWritingResult | null = null;
  const handle = startExtrasAgentTask(
    api,
    {
      modelId: model.id,
      thinkingLevel: model.reasoning ? thinkingLevel : "off",
      task: {
        agentId: "imitation-writing",
        profileId: "default",
        input
      }
    },
    {
      onOutput: (output) => {
        if (output.kind === "imitation-writing-result") {
          received = output.result;
        }
      }
    }
  );

  const onAbort = () => {
    void handle.stop();
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  const unsubscribe = api.events.subscribe((event: SystemEventEnvelope) => {
    handle.handleEvent(event);
  });

  try {
    const outcome = await handle.outcome;
    if (outcome.status === "stopped") {
      throw new Error("ABORTED");
    }
    if (!received) {
      const found = outcome.outputs.find(
        (item) => item.kind === "imitation-writing-result"
      );
      if (found?.kind === "imitation-writing-result") {
        received = found.result;
      }
    }
    if (!received) {
      throw new Error("模型未返回有效的章节正文。");
    }
    return received;
  } finally {
    unsubscribe();
    signal?.removeEventListener("abort", onAbort);
  }
}

export interface BatchStepResult {
  chapterNumber: number;
  title: string;
  wordCount: number;
  deduped: boolean;
  overlapCount: number;
}

export function buildAutonomousReference(
  outline: string,
  foreshadowing: string,
  handoff: string
): string {
  const continuity = [
    foreshadowing &&
      `## 当前未回收伏笔账本（请保持呼应，勿随意吃设定）\n${foreshadowing}`,
    handoff && `## 上一章交接备忘（Handoff）\n${handoff}`
  ]
    .filter(Boolean)
    .join("\n\n");
  return [
    outline.trim().slice(0, 12_000 - continuity.length - (continuity ? 2 : 0)),
    continuity
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function executeAutonomousChapterStep(params: {
  api: Pick<WriterApi, "extrasAgents" | "session" | "events" | "long">;
  model: ModelConfig;
  thinkingLevel: ThinkingLevel;
  config: AutonomousRunConfig;
  chapterNumber: number;
  agentsMdContext: string;
  recentChapters: ImitationPriorChapter[];
  signal?: AbortSignal;
}): Promise<BatchStepResult> {
  const {
    api,
    model,
    thinkingLevel,
    config,
    chapterNumber,
    agentsMdContext,
    recentChapters,
    signal
  } = params;

  const generated = await runOneImitationExtrasStep(
    api,
    model,
    thinkingLevel,
    {
      jobId: createId("auto-ch"),
      mode: "long-opening",
      chapterNumber,
      referenceText:
        agentsMdContext.trim().slice(0, 12_000) ||
        `《${config.bookTitle}》续写第 ${chapterNumber} 章`,
      ...(config.styleGuideText.trim()
        ? {
            styleGuideText: config.styleGuideText.trim(),
            styleGuideName: "本书锁定文风"
          }
        : {}),
      direction: `严格依据总纲与前文剧情推进第 ${chapterNumber} 章，独立原创推进，章末留强钩子。`,
      constraints: config.constraints,
      targetWordCount: config.chapterTargetWords,
      priorChapters: recentChapters.slice(-3)
    },
    signal
  );

  const finalTitle = generated.title?.trim() || `第${chapterNumber}章 续章`;
  let finalContent = generated.content.trim();
  let deduped = false;
  let overlapCount = 0;

  if (config.referenceGuardText.trim() && finalContent) {
    const scanDraft = createImitationOverlapScanner(config.referenceGuardText);
    const scan = scanDraft(finalContent);
    overlapCount = scan.overlapCount;
    if (!scan.passed) {
      const polished = await runOneImitationExtrasStep(
        api,
        model,
        thinkingLevel,
        {
          jobId: createId("auto-dedupe"),
          mode: "dedupe-polish",
          referenceText: config.referenceGuardText.slice(0, 20_000),
          ...(config.styleGuideText.trim()
            ? { styleGuideText: config.styleGuideText.trim() }
            : {}),
          draftTitle: finalTitle,
          draftContent: finalContent,
          overlapSnippets: scan.matches
            .slice(0, 30)
            .map(toImitationOverlapSnippet)
        },
        signal
      );
      if (polished.content.trim()) {
        finalContent = polished.content.trim();
        deduped = true;
        overlapCount = scanDraft(finalContent).overlapCount;
      }
    }
  }

  if (signal?.aborted) throw new Error("ABORTED");
  if (!finalContent) throw new Error("模型返回的章节正文为空，请重新生成。");
  await appendLongBookChapter(api, {
    bookId: config.bookId,
    title: finalTitle,
    content: finalContent
  });

  return {
    chapterNumber,
    title: finalTitle,
    wordCount: finalContent.length,
    deduped,
    overlapCount
  };
}
