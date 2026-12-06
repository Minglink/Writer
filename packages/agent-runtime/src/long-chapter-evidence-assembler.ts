import { randomUUID } from "node:crypto";
import {
  DEFAULT_LONG_AGENTS_MD,
  LongReadDocumentResultSchema,
  LongWorkspaceIndexResultSchema,
  createEnvelope,
  estimateTextTokens,
  latestCommittedContinuityChapter,
  type LongWorkspaceFileReference,
  type LongWorkspaceIndexSnapshot
} from "@writer/contracts";
import type { AgentRunInput } from "./runtime-types";
import { LONG_STAGE_ROOTS } from "./long-agent-tools/entity-registry";
import {
  selectApplicableContinuityCheckpoint,
  type LongChapterContinuitySelection
} from "./long-chapter-continuity-selector";
import {
  resolveLongChapterEvidenceTarget,
  type LongChapterWriteIntent
} from "./long-chapter-evidence-target";
import {
  extractPovGuardLinesFromCard,
  verifyPureBareSandboxInput
} from "./prose-guards";

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_EVIDENCE_BUDGET_TOKENS = 5_200;
const DEFAULT_LOREBOOK_RESERVED_TOKENS = 1_100;
const CARD_MAX_CHARS = 2_400;
const BODY_TAIL_MAX_CHARS = 1_500;
const HANDOFF_MAX_CHARS = 1_200;
const CHARACTER_PROFILE_MAX_CHARS = 550;
const CHARACTER_PRIOR_STATE_MAX_CHARS = 320;
const WORLDBUILDING_RULE_MAX_CHARS = 450;

export interface LongChapterEvidenceSourceMeta {
  chapterCardId: string;
  document: "card" | "body" | "handoff";
  sourceKind: "chapter_plan" | "saved_manuscript" | "continuity_handoff";
  range: "head" | "tail" | "full";
  updatedAt: string;
  characters: number;
}

export interface AssembledLongChapterEvidence {
  kind: "evidence" | "conflict";
  chapterCardId?: string;
  intent?: LongChapterWriteIntent;
  text: string;
  sources: LongChapterEvidenceSourceMeta[];
  gaps: string[];
  hasPovGuard: boolean;
}

export interface AssembleLongChapterEvidenceOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  budgetTokens?: number;
  /** Used by compaction rehydration when the active chapter is already known. */
  overrideChapterCardId?: string;
  overrideIntent?: LongChapterWriteIntent;
}

interface ReadExcerptResult {
  content: string;
  updatedAt: string;
  totalCharacters: number;
  range: "head" | "tail" | "full";
}

function extractPovGuardLines(cardContent: string): string[] {
  return [...extractPovGuardLinesFromCard(cardContent).guardLines];
}

function extractAgentsMdRedlines(agentsMd: string | undefined): string[] {
  if (!agentsMd?.trim()) return [];
  const normalizedDefault = DEFAULT_LONG_AGENTS_MD.replace(
    /\r\n/gu,
    "\n"
  ).trim();
  const normalizedInput = agentsMd.replace(/\r\n/gu, "\n");
  const withoutBoilerplate = normalizedInput.includes(normalizedDefault)
    ? normalizedInput.replace(normalizedDefault, "").trim()
    : normalizedInput.trim();
  if (!withoutBoilerplate) return [];

  const keyPattern =
    /(?:视角|语域|禁用词|严禁|禁止|不能写破|篇幅|字数|红线|POV|Do not reveal|Must not spoil|Banned)/iu;
  const authorPriorityLines: string[] = [];
  const frameworkLines: string[] = [];
  let inGeneratedFrameworkSection = false;

  for (const raw of withoutBoilerplate.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s+/u.test(line)) {
      inGeneratedFrameworkSection = /^##\s*本书网文创作总纲/u.test(line);
      continue;
    }
    if (!keyPattern.test(line)) continue;
    if (inGeneratedFrameworkSection) {
      frameworkLines.push(line);
    } else {
      authorPriorityLines.push(line);
    }
  }

  const picked: string[] = [];
  const seen = new Set<string>();
  let totalChars = 0;
  for (const line of [...authorPriorityLines, ...frameworkLines]) {
    const clipped = line.length > 220 ? `${line.slice(0, 217)}…` : line;
    const formatted = clipped.startsWith("-") ? clipped : `- ${clipped}`;
    if (seen.has(formatted)) continue;
    if (totalChars + formatted.length > 720 || picked.length >= 8) break;
    seen.add(formatted);
    picked.push(formatted);
    totalChars += formatted.length;
  }
  return picked;
}

function buildGlobalChapterOrderMap(
  index: LongWorkspaceIndexSnapshot
): Map<string, number> {
  const volumeOrder = new Map(
    index.plot.volumes.map((vol) => [vol.id, vol.order])
  );
  return new Map(
    [...index.plot.chapterCards]
      .sort(
        (left, right) =>
          (volumeOrder.get(left.volumeId) ?? Number.MAX_SAFE_INTEGER) -
            (volumeOrder.get(right.volumeId) ?? Number.MAX_SAFE_INTEGER) ||
          left.narrativeOrder - right.narrativeOrder ||
          left.id.localeCompare(right.id)
      )
      .map((card, order) => [card.id, order])
  );
}

function extractWorldbuildingMatchTerms(title: string): string[] {
  const cleaned = title.trim();
  if (!cleaned) return [];
  const terms = new Set<string>();
  if (cleaned.length >= 2) terms.add(cleaned);
  for (const part of cleaned.split(/[（()）【[\]】·:：/｜|—\-\s]+/u)) {
    const token = part.trim();
    if (token.length >= 2) terms.add(token);
  }
  return [...terms];
}

function buildForeshadowingDigest(
  index: LongWorkspaceIndexSnapshot,
  chapterCardId: string,
  targetGlobalOrder: number,
  globalOrderByChapterId: ReadonlyMap<string, number>
): string[] {
  const placementById = new Map(
    index.plot.narrativePlacements.map((p) => [p.id, p])
  );
  const scheduledLines: string[] = [];
  const priorOpenCandidates: Array<{ order: number; line: string }> = [];

  for (const thread of index.plot.foreshadowing) {
    if (thread.status === "abandoned") continue;
    for (const beat of thread.beats) {
      const resolvedBeatChapterId =
        beat.chapterCardId ??
        (beat.placementId
          ? placementById.get(beat.placementId)?.chapterCardId
          : undefined);
      if (resolvedBeatChapterId === chapterCardId) {
        const question = thread.coreQuestion.trim().slice(0, 80);
        const note = beat.note.trim().slice(0, 140);
        const guardHint =
          beat.type === "plant" ||
          beat.type === "reinforce" ||
          beat.type === "misdirect"
            ? "（仅埋设/强化，切勿提前揭底）"
            : "";
        scheduledLines.push(
          `- [本章节点｜${beat.type}｜foreshadowing_id=${thread.id}｜beat_id=${beat.id}] 《${thread.title}》${guardHint}：${note || question}`
        );
      }
    }

    const priorBeats = thread.beats.filter((b) => {
      const chId =
        b.chapterCardId ??
        (b.placementId
          ? placementById.get(b.placementId)?.chapterCardId
          : undefined);
      if (!chId) return false;
      const ord = globalOrderByChapterId.get(chId);
      return ord !== undefined && ord < targetGlobalOrder;
    });
    if (priorBeats.length === 0) continue;
    const resolvedBeforeTarget = priorBeats.some(
      (b) =>
        b.status === "committed" && (b.type === "reveal" || b.type === "payoff")
    );
    if (resolvedBeforeTarget) continue;
    const latestPrior = priorBeats[priorBeats.length - 1]!;
    const latestPriorChId =
      latestPrior.chapterCardId ??
      (latestPrior.placementId
        ? placementById.get(latestPrior.placementId)?.chapterCardId
        : undefined) ??
      "前序章";
    const latestOrder = globalOrderByChapterId.get(latestPriorChId) ?? -1;
    priorOpenCandidates.push({
      order: latestOrder,
      line: `- [前序未回收伏笔｜foreshadowing_id=${thread.id}] 《${thread.title}》（疑问：${thread.coreQuestion.trim().slice(0, 72)}；前序节点 ${latestPriorChId}：${latestPrior.note.trim().slice(0, 90)}）`
    });
  }

  priorOpenCandidates.sort((a, b) => b.order - a.order);
  return [
    ...scheduledLines.slice(0, 5),
    ...priorOpenCandidates.slice(0, 5).map((item) => item.line)
  ];
}

async function readBoundedExcerpt(
  input: AgentRunInput,
  bookId: string,
  file: LongWorkspaceFileReference,
  mode: "head" | "tail",
  maxChars: number,
  signal: AbortSignal
): Promise<ReadExcerptResult | undefined> {
  const execute = input.longCommandExecutor;
  if (!execute) return undefined;
  const context = {
    runId: input.runId,
    sessionId: input.sessionId,
    resourceId: bookId
  };

  const readPage = async (offset: number, maxCharacters: number) => {
    const reply = await execute(
      createEnvelope(
        "long.readDocument",
        { bookId, fileId: file.id, offset, maxCharacters },
        { id: randomUUID(), context }
      ),
      signal
    );
    if (reply.status !== "accepted") return undefined;
    const parsed = LongReadDocumentResultSchema.parse(reply.payload);
    if (
      parsed.bookId !== bookId ||
      parsed.file.id !== file.id ||
      parsed.offset !== offset
    ) {
      throw new Error("Core 返回了不匹配的长篇文档。");
    }
    return parsed;
  };

  if (mode === "head") {
    const res = await readPage(0, maxChars);
    if (!res || !res.content.trim()) return undefined;
    return {
      content: res.content.trimEnd(),
      updatedAt: res.file.updatedAt,
      totalCharacters: res.totalCharacters,
      range: res.nextOffset === null ? "full" : "head"
    };
  }

  // Tail read with one bounded retry on concurrent version change.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const probe = await readPage(0, 1);
    if (!probe || probe.totalCharacters === 0) return undefined;
    const offset = Math.max(0, probe.totalCharacters - maxChars);
    const tail = await readPage(offset, maxChars);
    if (!tail) return undefined;
    if (
      tail.file.updatedAt === probe.file.updatedAt &&
      tail.totalCharacters === probe.totalCharacters
    ) {
      if (!tail.content.trim()) return undefined;
      return {
        content: tail.content.trimEnd(),
        updatedAt: tail.file.updatedAt,
        totalCharacters: tail.totalCharacters,
        range: offset === 0 ? "full" : "tail"
      };
    }
  }
  return undefined;
}

function renderEvidenceHeader(
  label: string,
  meta: LongChapterEvidenceSourceMeta
): string {
  const kindLabel =
    meta.sourceKind === "chapter_plan"
      ? "章卡计划"
      : meta.sourceKind === "saved_manuscript"
        ? "已保存正文"
        : "连续性交接记录";
  const rangeLabel =
    meta.range === "full"
      ? "全文"
      : meta.range === "head"
        ? "开头片段"
        : "结尾片段";
  return `### ${label}（${meta.chapterCardId}/${meta.document}｜${kindLabel}｜${rangeLabel}｜Core 版本 ${meta.updatedAt}）`;
}

function buildContinuityNotes(
  selection: LongChapterContinuitySelection
): string[] {
  const notes: string[] = [];
  if (selection.unwrittenGapChapterIds.length > 0) {
    notes.push(
      `前置缺口：${selection.unwrittenGapChapterIds.join("、")} 尚未起稿。${
        selection.latestWrittenPrior
          ? `已回溯引用最近已写章节 ${selection.latestWrittenPrior.chapterCardId}（${selection.latestWrittenPrior.title}）的结尾。`
          : "此前暂无已写正文。"
      }`
    );
  }
  if (selection.coveringBatchCommit) {
    notes.push(
      `批次覆盖说明：目标章属于连续性批次 ${selection.coveringBatchCommit.commit.id}（覆盖 ${selection.coveringBatchCommit.chapterCardIds.join("、")}，检查点落在末章 ${selection.coveringBatchCommit.checkpointChapterCardId}）。因末章晚于或等于目标章，已忽略该批次末章 handoff，避免引入后续状态。`
    );
  }
  if (selection.priorCheckpoint?.staleDueToBodyChanges) {
    notes.push(
      `连贯状态待核对：最近前置检查点 ${selection.priorCheckpoint.commit.id}（截至 ${selection.priorCheckpoint.checkpoint.chapterCardId}）关联章节 ${selection.priorCheckpoint.changedChapterIds.join("、")} 在归档后已改稿，已忽略过期 handoff，改以最新已保存正文为准。`
    );
  } else if (
    selection.priorCheckpoint &&
    selection.priorCheckpoint.uncommittedIntermediateChapterIds.length > 0
  ) {
    notes.push(
      `未归档中间章提示：检查点 ${selection.priorCheckpoint.checkpoint.chapterCardId} 之后、目标章之前的 ${selection.priorCheckpoint.uncommittedIntermediateChapterIds.join("、")} 尚未归档，衔接以最新已保存正文为准。`
    );
  }
  return notes;
}

/**
 * Assembles bounded, version-tagged, permission-checked evidence for a single
 * unambiguous long-form chapter drafting or revision turn. Never grants write
 * or full-read credentials on the tool context.
 */
export async function assembleLongChapterEvidence(
  input: AgentRunInput,
  options: AssembleLongChapterEvidenceOptions = {}
): Promise<AssembledLongChapterEvidence | undefined> {
  if (input.disableLongChapterEvidencePrefetch) return undefined;
  const workspace = input.workspaceContext?.longWorkspace;
  const profile = input.longAgentProfile;
  const execute = input.longCommandExecutor;
  if (!workspace || !profile || !execute) return undefined;

  const readableRoots = new Set(profile.readAccess.workspaceRoots);
  const canReadCard = readableRoots.has(LONG_STAGE_ROOTS.plot);
  const canReadDraft = readableRoots.has(LONG_STAGE_ROOTS.draft);
  const canReadContinuity = readableRoots.has(LONG_STAGE_ROOTS.continuity);
  const canReadCharacters = readableRoots.has(LONG_STAGE_ROOTS.character);
  const canReadWorldbuilding = readableRoots.has(
    LONG_STAGE_ROOTS.worldbuilding
  );
  if (!canReadCard && !canReadDraft && !canReadContinuity) return undefined;

  const signal = AbortSignal.any([
    ...(input.signal ? [input.signal] : []),
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  ]);

  const indexReply = await execute(
    createEnvelope(
      "long.getWorkspaceIndex",
      { bookId: workspace.bookId },
      {
        id: randomUUID(),
        context: {
          runId: input.runId,
          sessionId: input.sessionId,
          resourceId: workspace.bookId
        }
      }
    ),
    signal
  );
  if (indexReply.status !== "accepted") return undefined;
  const parsedIndex = LongWorkspaceIndexResultSchema.parse(indexReply.payload);
  if (parsedIndex.bookId !== workspace.bookId) {
    throw new Error("取证时 Core 返回的作品索引与当前作品不匹配。");
  }
  const index = parsedIndex.workspaceIndex;

  let chapterCardId: string;
  let chapterTitle: string;
  let intent: LongChapterWriteIntent;

  if (options.overrideChapterCardId) {
    const entry = index.chapters.find(
      (c) => c.chapterCardId === options.overrideChapterCardId
    );
    const card = index.plot.chapterCards.find(
      (c) => c.id === options.overrideChapterCardId
    );
    if (!entry || !card) return undefined;
    chapterCardId = card.id;
    chapterTitle = card.title;
    intent =
      options.overrideIntent ??
      (entry.bodyStatus === "empty" ? "blank_draft" : "same_chapter_continue");
  } else {
    const target = resolveLongChapterEvidenceTarget(input, index);
    if (target.kind === "none") return undefined;
    if (target.kind === "conflict") {
      return {
        kind: "conflict",
        text: [
          "【单章取证冲突提醒】",
          `当前编辑器焦点在 ${target.focusChapterId}，但请求明确指向 ${target.explicitChapterId}。`,
          "在向正文提交修改提案前，请先向作者确认目标章节，切勿直接覆盖或写错章节。"
        ].join("\n"),
        sources: [],
        gaps: [
          `目标章冲突：focus=${target.focusChapterId}, explicit=${target.explicitChapterId}`
        ],
        hasPovGuard: false
      };
    }
    chapterCardId = target.chapterCardId;
    chapterTitle = target.chapterTitle;
    intent = target.intent;
  }

  const selection = selectApplicableContinuityCheckpoint(index, chapterCardId);
  if (!selection) return undefined;

  const needTargetBody =
    canReadDraft &&
    (intent === "same_chapter_continue" || intent === "in_chapter_revision");
  const needPriorBody =
    canReadDraft &&
    Boolean(selection.latestWrittenPrior) &&
    (intent === "blank_draft" ||
      intent === "in_chapter_revision" ||
      intent === "same_chapter_continue");
  const needPriorHandoff =
    canReadContinuity &&
    Boolean(selection.priorCheckpoint?.handoffUsable) &&
    (intent === "blank_draft" || intent === "in_chapter_revision");

  const gaps: string[] = [];
  const safeRead = async (
    label: string,
    file: LongWorkspaceFileReference | undefined,
    mode: "head" | "tail",
    maxChars: number
  ): Promise<ReadExcerptResult | undefined> => {
    if (!file) return undefined;
    try {
      const res = await readBoundedExcerpt(
        input,
        workspace.bookId,
        file,
        mode,
        maxChars,
        signal
      );
      return res;
    } catch (error) {
      if (signal.aborted) throw error;
      gaps.push(`未能自动读取 ${label}，需要时请调用 read 工具核对。`);
      return undefined;
    }
  };

  const [cardRes, targetBodyRes, priorBodyRes, handoffRes] = await Promise.all([
    canReadCard
      ? safeRead(
          `${chapterCardId}/card`,
          selection.target.chapter.card,
          "head",
          CARD_MAX_CHARS
        )
      : Promise.resolve(undefined),
    needTargetBody
      ? safeRead(
          `${chapterCardId}/body`,
          selection.target.chapter.body,
          "tail",
          BODY_TAIL_MAX_CHARS
        )
      : Promise.resolve(undefined),
    needPriorBody && selection.latestWrittenPrior
      ? safeRead(
          `${selection.latestWrittenPrior.chapterCardId}/body`,
          selection.latestWrittenPrior.chapter.body,
          "tail",
          BODY_TAIL_MAX_CHARS
        )
      : Promise.resolve(undefined),
    needPriorHandoff && selection.priorCheckpoint
      ? safeRead(
          `${selection.priorCheckpoint.checkpoint.chapterCardId}/handoff`,
          selection.priorCheckpoint.checkpoint.chapter.handoff,
          "head",
          HANDOFF_MAX_CHARS
        )
      : Promise.resolve(undefined)
  ]);

  // Same-chapter continuation only needs the previous chapter tail when the
  // current chapter is still very short (or unexpectedly empty on disk).
  const includePriorBody =
    priorBodyRes !== undefined &&
    (intent !== "same_chapter_continue" ||
      !targetBodyRes ||
      targetBodyRes.totalCharacters < 600);

  const budgetTokens = options.budgetTokens ?? DEFAULT_EVIDENCE_BUDGET_TOKENS;
  const loreReserveTokens =
    options.budgetTokens !== undefined ? 0 : DEFAULT_LOREBOOK_RESERVED_TOKENS;
  let activeBudgetCap = Math.max(800, budgetTokens - loreReserveTokens);
  const sources: LongChapterEvidenceSourceMeta[] = [];
  const blocks: string[] = [];
  let usedTokens = 0;

  const tryPushBlock = (
    text: string,
    meta?: LongChapterEvidenceSourceMeta
  ): boolean => {
    const cost = estimateTextTokens(text + "\n\n");
    if (usedTokens + cost > activeBudgetCap) return false;
    usedTokens += cost;
    blocks.push(text);
    if (meta) sources.push(meta);
    return true;
  };

  const intentLabel =
    intent === "blank_draft"
      ? "空白章起稿"
      : intent === "same_chapter_continue"
        ? "同章续写"
        : "章内回改";

  tryPushBlock(
    [
      `【本轮单章取证快照（${chapterTitle}｜${chapterCardId}｜意图：${intentLabel}）】`,
      "以下片段由系统按权限从 Core 只读桥读取，仅作取证参考，不包含未接受提案，也不授予 edit 完整读取凭证；修改已有非空文档前仍须调用 read 完整读取。若正文与章卡规划有出入，续写衔接以最新已保存正文为准。"
    ].join("\n")
  );

  const povLines = cardRes ? extractPovGuardLines(cardRes.content) : [];
  const hasPovGuard = povLines.length > 0;
  if (hasPovGuard) {
    tryPushBlock(
      [
        "### 有限视角与揭示边界（来自当前章卡）",
        ...povLines,
        "严格约束：当前章视角人物只能依据本章及之前已获知的信息行动；较早对话、摘要或后文规划中已讨论的未来真相不得提前写入本章人物认知。"
      ].join("\n")
    );
  }

  const continuityNotes = buildContinuityNotes(selection);
  if (continuityNotes.length > 0) {
    tryPushBlock(["### 连续性与版本核对说明", ...continuityNotes].join("\n"));
  }

  if (cardRes) {
    const meta: LongChapterEvidenceSourceMeta = {
      chapterCardId,
      document: "card",
      sourceKind: "chapter_plan",
      range: cardRes.range,
      updatedAt: cardRes.updatedAt,
      characters: cardRes.content.length
    };
    if (
      !tryPushBlock(
        `${renderEvidenceHeader(`当前章卡：${chapterTitle}`, meta)}\n${cardRes.content}`,
        meta
      )
    ) {
      gaps.push(
        `章卡 ${chapterCardId}/card 超出本轮取证预算，请按需调用 read。`
      );
    }
  } else if (canReadCard) {
    gaps.push(`当前章卡 ${chapterCardId}/card 为空或未读取。`);
  }

  if (targetBodyRes) {
    const meta: LongChapterEvidenceSourceMeta = {
      chapterCardId,
      document: "body",
      sourceKind: "saved_manuscript",
      range: targetBodyRes.range,
      updatedAt: targetBodyRes.updatedAt,
      characters: targetBodyRes.content.length
    };
    if (
      !tryPushBlock(
        `${renderEvidenceHeader(`当前章正文衔接：${chapterTitle}`, meta)}\n${targetBodyRes.content}`,
        meta
      )
    ) {
      gaps.push(
        `当前章正文 ${chapterCardId}/body 超出本轮取证预算，请按需调用 read。`
      );
    }
  }

  if (includePriorBody && selection.latestWrittenPrior && priorBodyRes) {
    const prior = selection.latestWrittenPrior;
    const meta: LongChapterEvidenceSourceMeta = {
      chapterCardId: prior.chapterCardId,
      document: "body",
      sourceKind: "saved_manuscript",
      range: priorBodyRes.range,
      updatedAt: priorBodyRes.updatedAt,
      characters: priorBodyRes.content.length
    };
    if (
      !tryPushBlock(
        `${renderEvidenceHeader(`前序已保存正文衔接：${prior.title}`, meta)}\n${priorBodyRes.content}`,
        meta
      )
    ) {
      gaps.push(
        `前序正文 ${prior.chapterCardId}/body 超出本轮取证预算，请按需调用 read(id="${prior.chapterCardId}", document="body", range="tail")。`
      );
    }
  }

  if (handoffRes && selection.priorCheckpoint) {
    const cp = selection.priorCheckpoint.checkpoint;
    if (handoffRes.totalCharacters > HANDOFF_MAX_CHARS) {
      gaps.push(
        `检查点交接包 ${cp.chapterCardId}/handoff 全长 ${handoffRes.totalCharacters} 字，超过 ${HANDOFF_MAX_CHARS} 字自动取证上限已发生头部截断，建议压缩为 <=1,000 字倒金字塔置顶格式，必要时调用 read 核对尾部。`
      );
    }
    const meta: LongChapterEvidenceSourceMeta = {
      chapterCardId: cp.chapterCardId,
      document: "handoff",
      sourceKind: "continuity_handoff",
      range: handoffRes.range,
      updatedAt: handoffRes.updatedAt,
      characters: handoffRes.content.length
    };
    const olderThanLatestWritten =
      selection.latestWrittenPrior !== undefined &&
      cp.chapterCardId !== selection.latestWrittenPrior.chapterCardId;
    const staleLocationNote = olderThanLatestWritten
      ? `（注意：本检查点早于最近已写章节《${selection.latestWrittenPrior!.title}》；本章开篇的即时空间位置与动作必须承接上方《${selection.latestWrittenPrior!.title}》结尾，切勿倒退回《${cp.title}》的旧场景！）\n`
      : "";
    if (
      !tryPushBlock(
        `${renderEvidenceHeader(`严格早于本章的连续性检查点：${cp.title}`, meta)}\n${staleLocationNote}${handoffRes.content}`,
        meta
      )
    ) {
      gaps.push(
        `检查点交接 ${cp.chapterCardId}/handoff 超出本轮取证预算，请按需调用 read。`
      );
    }
  }

  const agentsRedlines = extractAgentsMdRedlines(workspace.agentsMd);
  if (agentsRedlines.length > 0) {
    tryPushBlock(
      ["### 全书硬红线摘录（来自 AGENTS.md）", ...agentsRedlines].join("\n")
    );
  }

  const secretTerms = Array.from(
    new Set([
      ...(cardRes
        ? extractPovGuardLinesFromCard(cardRes.content).derivedSecretPhrases
        : []),
      ...extractPovGuardLinesFromCard(workspace.agentsMd ?? "")
        .derivedSecretPhrases
    ])
  );
  const scrubSecrets = (rawText: string): string =>
    secretTerms.length > 0
      ? verifyPureBareSandboxInput(rawText, secretTerms).sanitizedInput
      : rawText;

  activeBudgetCap = budgetTokens;
  const globalOrderByChapterId = buildGlobalChapterOrderMap(index);
  const targetGlobalOrder =
    globalOrderByChapterId.get(chapterCardId) ??
    (index.plot.chapterCards.findIndex((c) => c.id === chapterCardId) >= 0
      ? index.plot.chapterCards.findIndex((c) => c.id === chapterCardId)
      : 0);

  const targetCardMeta = index.plot.chapterCards.find(
    (c) => c.id === chapterCardId
  );

  if (canReadCard && targetCardMeta) {
    const volume = index.plot.volumes.find(
      (v) => v.id === targetCardMeta.volumeId
    );
    const arc = targetCardMeta.primaryArcId
      ? index.plot.arcs.find((a) => a.id === targetCardMeta.primaryArcId)
      : undefined;
    const plotLines: string[] = [];
    if (volume?.summary?.trim()) {
      plotLines.push(
        `- 所属分卷《${volume.title}》：${scrubSecrets(volume.summary.trim().slice(0, 260))}`
      );
    }
    const arcText = (arc?.summary?.trim() || arc?.outline?.trim() || "").slice(
      0,
      260
    );
    if (arc && arcText) {
      plotLines.push(
        `- 关联主剧情点《${arc.title}》：${scrubSecrets(arcText)}`
      );
    }
    if (plotLines.length > 0) {
      tryPushBlock(["### 分卷与剧情点定位", ...plotLines].join("\n"));
    }

    const foreshadowLines = buildForeshadowingDigest(
      index,
      chapterCardId,
      targetGlobalOrder,
      globalOrderByChapterId
    );
    if (foreshadowLines.length > 0) {
      tryPushBlock(
        [
          "### 本章及前序伏笔约束（严禁提前剧透未到节点）",
          ...foreshadowLines
        ].join("\n")
      );
    }
  }

  const readOptionalHead = async (
    file: LongWorkspaceFileReference | undefined,
    maxChars: number
  ): Promise<ReadExcerptResult | undefined> => {
    if (!file) return undefined;
    try {
      return await readBoundedExcerpt(
        input,
        workspace.bookId,
        file,
        "head",
        maxChars,
        signal
      );
    } catch (error) {
      if (signal.aborted) throw error;
      return undefined;
    }
  };

  const matchCorpus = [
    cardRes?.content ?? "",
    input.prompt,
    targetBodyRes?.content ?? "",
    priorBodyRes?.content ?? ""
  ].join("\n");

  const latestCommittedOrder = index.ledger.commits.reduce((maxOrd, commit) => {
    const ord = globalOrderByChapterId.get(commit.chapterCardId);
    return ord !== undefined && ord > maxOrd ? ord : maxOrd;
  }, -1);
  if (
    canReadContinuity &&
    index.ledger.projection &&
    latestCommittedOrder >= 0 &&
    latestCommittedOrder < targetGlobalOrder
  ) {
    const proj = index.ledger.projection;
    const ledgerLines: string[] = [];
    for (const fact of proj.facts.slice(-6)) {
      if (ledgerLines.length >= 4) break;
      const summary = `${fact.subjectId}·${fact.field}：${fact.value}`.slice(
        0,
        140
      );
      ledgerLines.push(`- [权威事实] ${scrubSecrets(summary)}`);
    }
    for (const loop of proj.openLoops
      .filter((l) => l.status === "open")
      .slice(0, 3)) {
      ledgerLines.push(
        `- [待圆隐患｜${loop.loopId}] ${scrubSecrets(loop.detail.slice(0, 140))}`
      );
    }
    if (ledgerLines.length > 0) {
      tryPushBlock(
        ["### 连续性账本事实与待圆隐患投影", ...ledgerLines].join("\n")
      );
    }
  }

  if (canReadCharacters && index.characters.length > 0) {
    const matchedChars = index.characters.filter(
      (ch) =>
        matchCorpus.includes(ch.name) ||
        ch.aliases.some(
          (alias) => alias.length >= 2 && matchCorpus.includes(alias)
        )
    );
    if (matchedChars.length < 2) {
      for (const ch of index.characters) {
        if (
          ch.group === "protagonist" &&
          !matchedChars.some((m) => m.id === ch.id)
        ) {
          matchedChars.push(ch);
          if (matchedChars.length >= 2) break;
        }
      }
    }
    const selectedChars = matchedChars.slice(0, 4);
    const charSections = await Promise.all(
      selectedChars.map(async (ch) => {
        const fileEntry = index.characterFiles.find(
          (f) => f.characterId === ch.id
        );
        const profileRes = await readOptionalHead(
          fileEntry?.coreProfile,
          CHARACTER_PROFILE_MAX_CHARS
        );
        let priorStateSourceChapterId =
          selection.priorCheckpoint?.checkpoint.chapterCardId;
        let priorCharCont =
          canReadContinuity && selection.priorCheckpoint?.handoffUsable
            ? selection.priorCheckpoint.checkpoint.chapter.characterContinuity.find(
                (entry) => entry.characterId === ch.id
              )
            : undefined;
        if (!priorCharCont && canReadContinuity && targetGlobalOrder > 0) {
          const fallbackChapter = latestCommittedContinuityChapter(
            index,
            (chapter) => {
              const ord = globalOrderByChapterId.get(chapter.chapterCardId);
              return (
                ord !== undefined &&
                ord < targetGlobalOrder &&
                chapter.characterContinuity.some(
                  (entry) => entry.characterId === ch.id
                )
              );
            }
          );
          if (fallbackChapter) {
            priorStateSourceChapterId = fallbackChapter.chapterCardId;
            priorCharCont = fallbackChapter.characterContinuity.find(
              (entry) => entry.characterId === ch.id
            );
          }
        }
        const priorStateRes = await readOptionalHead(
          priorCharCont?.currentState,
          CHARACTER_PRIOR_STATE_MAX_CHARS
        );
        if (!profileRes && !priorStateRes) return "";
        const lines = [`#### ${ch.name}（${ch.id}）`];
        if (profileRes) {
          lines.push(`核心人设摘录：${scrubSecrets(profileRes.content)}`);
        }
        if (priorStateRes && priorStateSourceChapterId) {
          lines.push(
            `截至 ${priorStateSourceChapterId} 已归档状态：${scrubSecrets(priorStateRes.content)}`
          );
        }
        return lines.join("\n");
      })
    );
    const validCharSections = charSections.filter(Boolean);
    if (validCharSections.length > 0) {
      tryPushBlock(
        [
          "### 出场与核心人物设定摘录（严守声线、软肋与当前状态）",
          ...validCharSections
        ].join("\n\n")
      );
    }
  }

  if (canReadWorldbuilding && index.worldbuilding.length > 0) {
    const isChapterOneDraft =
      targetGlobalOrder === 0 && intent === "blank_draft";
    const worldFiles: Array<{
      label: string;
      file: LongWorkspaceFileReference;
    }> = [];
    for (const cat of index.worldbuilding) {
      if (worldFiles.length >= 3) break;
      if (cat.format === "list") {
        for (const item of cat.items) {
          if (worldFiles.length >= 3) break;
          const terms = extractWorldbuildingMatchTerms(item.title);
          if (
            terms.some((term) => matchCorpus.includes(term)) ||
            (isChapterOneDraft && cat.items.length <= 3)
          ) {
            worldFiles.push({
              label: `${cat.title}·${item.title}（${item.id}）`,
              file: item.file
            });
          }
        }
      } else if (
        extractWorldbuildingMatchTerms(cat.title).some((term) =>
          matchCorpus.includes(term)
        ) ||
        (isChapterOneDraft && cat.id === "world_rules")
      ) {
        worldFiles.push({
          label: `${cat.title}（${cat.id}）`,
          file: cat.file
        });
      }
    }
    if (worldFiles.length > 0) {
      const worldSections = (
        await Promise.all(
          worldFiles.map(async (entry) => {
            const res = await readOptionalHead(
              entry.file,
              WORLDBUILDING_RULE_MAX_CHARS
            );
            return res
              ? `#### ${entry.label}\n${scrubSecrets(res.content)}`
              : "";
          })
        )
      ).filter(Boolean);
      if (worldSections.length > 0) {
        tryPushBlock(
          [
            "### 关联世界观硬规则摘录（禁止违背底层代价与设定）",
            ...worldSections
          ].join("\n\n")
        );
      }
    }
  }

  if (gaps.length > 0) {
    tryPushBlock(`### 取证缺口\n${gaps.map((g) => `- ${g}`).join("\n")}`);
  }

  if (
    sources.length === 0 &&
    continuityNotes.length === 0 &&
    gaps.length === 0
  ) {
    return undefined;
  }

  return {
    kind: "evidence",
    chapterCardId,
    intent,
    text: blocks.join("\n\n"),
    sources,
    gaps,
    hasPovGuard
  };
}
