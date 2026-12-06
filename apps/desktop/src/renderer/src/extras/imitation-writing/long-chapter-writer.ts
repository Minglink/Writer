import type {
  ImitationPriorChapter,
  LongWorkspaceIndexSnapshot,
  WriterApi
} from "@writer/contracts/renderer";
import { createLongStructureMutationBuilder } from "../../types/longStructureMutations";

export interface LongBookProgressSnapshot {
  workspaceIndex: LongWorkspaceIndexSnapshot;
  chapterCount: number;
  writtenChapterCount: number;
  nextChapterNumber: number;
  totalWords: number;
  recentChapters: ImitationPriorChapter[];
  foreshadowingSummary: string;
  latestHandoff: string;
}

function orderedChapterCards(workspaceIndex: LongWorkspaceIndexSnapshot) {
  const volumeOrder = new Map(
    workspaceIndex.plot.volumes.map((v, idx) => [v.id, idx])
  );
  return [...workspaceIndex.plot.chapterCards].sort((a, b) => {
    const va = volumeOrder.get(a.volumeId) ?? 0;
    const vb = volumeOrder.get(b.volumeId) ?? 0;
    if (va !== vb) return va - vb;
    return a.narrativeOrder - b.narrativeOrder;
  });
}

const PROGRESS_READ_BATCH_SIZE = 8;
const CHAPTER_TAIL_CHARACTERS = 3_500;
const AUTO_VOLUME_CHAPTER_LIMIT = 100;
const chapterCharacterCountCache = new Map<
  string,
  { updatedAt: string; totalCharacters: number }
>();

async function readChapterProgress(
  long: Pick<WriterApi["long"], "readDocument">,
  bookId: string,
  fileId: string,
  updatedAt: string,
  includeTail: boolean
): Promise<{ totalCharacters: number; tail: string }> {
  const cacheKey = `${bookId}\u0000${fileId}`;
  const cached = chapterCharacterCountCache.get(cacheKey);
  if (!includeTail && cached && cached.updatedAt === updatedAt) {
    return { totalCharacters: cached.totalCharacters, tail: "" };
  }
  const lengthPage = await long
    .readDocument({ bookId, fileId, offset: 0, maxCharacters: 1 })
    .catch(() => null);
  if (!lengthPage) return { totalCharacters: 0, tail: "" };
  if (chapterCharacterCountCache.size >= 8_192) {
    const oldest = chapterCharacterCountCache.keys().next().value;
    if (oldest !== undefined) chapterCharacterCountCache.delete(oldest);
  }
  chapterCharacterCountCache.set(cacheKey, {
    updatedAt: lengthPage.file.updatedAt || updatedAt,
    totalCharacters: lengthPage.totalCharacters
  });
  if (!includeTail || lengthPage.nextOffset === null) {
    return {
      totalCharacters: lengthPage.totalCharacters,
      tail: includeTail ? lengthPage.content : ""
    };
  }

  const tailPage = await long
    .readDocument({
      bookId,
      fileId,
      offset: Math.max(0, lengthPage.totalCharacters - CHAPTER_TAIL_CHARACTERS),
      maxCharacters: CHAPTER_TAIL_CHARACTERS
    })
    .catch(() => null);
  return {
    totalCharacters: tailPage?.totalCharacters ?? lengthPage.totalCharacters,
    tail: tailPage?.nextOffset === null ? tailPage.content : ""
  };
}

export async function readLongBookProgress(
  api: Pick<WriterApi, "long">,
  bookId: string,
  recentLimit = 3
): Promise<LongBookProgressSnapshot> {
  const { workspaceIndex } = await api.long.getWorkspaceIndex({ bookId });
  const orderedCards = orderedChapterCards(workspaceIndex);
  const fileByCardId = new Map(
    workspaceIndex.chapters.map((entry) => [entry.chapterCardId, entry])
  );

  let firstEmptyIndex = -1;
  const writtenCards: Array<{
    index: number;
    title: string;
    bodyFileId: string;
    bodyUpdatedAt: string;
    handoffFileId: string;
  }> = [];

  for (const [index, card] of orderedCards.entries()) {
    const files = fileByCardId.get(card.id);
    if (!files || files.bodyStatus === "empty") {
      if (firstEmptyIndex < 0) firstEmptyIndex = index;
      continue;
    }
    writtenCards.push({
      index,
      title: card.title,
      bodyFileId: files.body.id,
      bodyUpdatedAt: files.body.updatedAt,
      handoffFileId: files.handoff.id
    });
  }

  const recentCount = Math.max(0, Math.trunc(recentLimit));
  const recentStart = writtenCards.length - recentCount;
  const recentChapters: ImitationPriorChapter[] = [];
  let totalWords = 0;
  for (
    let start = 0;
    start < writtenCards.length;
    start += PROGRESS_READ_BATCH_SIZE
  ) {
    const batch = writtenCards.slice(start, start + PROGRESS_READ_BATCH_SIZE);
    const progress = await Promise.all(
      batch.map(async (chapter, offset) => ({
        chapter,
        ...(await readChapterProgress(
          api.long,
          bookId,
          chapter.bodyFileId,
          chapter.bodyUpdatedAt,
          start + offset >= recentStart
        ))
      }))
    );
    for (const { chapter, totalCharacters, tail } of progress) {
      totalWords += totalCharacters;
      if (tail.trim()) {
        recentChapters.push({
          chapterNumber: chapter.index + 1,
          title: chapter.title,
          content: tail
        });
      }
    }
  }

  let latestHandoff = "";
  let foreshadowingSummary = "";
  if (recentCount > 0) {
    const latestCard = writtenCards.at(-1);
    if (latestCard) {
      const handoffDoc = await api.long
        .readDocument({
          bookId,
          fileId: latestCard.handoffFileId,
          offset: 0,
          maxCharacters: 1_500
        })
        .catch(() => null);
      latestHandoff = handoffDoc?.content.trim() ?? "";
    }
    foreshadowingSummary = workspaceIndex.plot.foreshadowing
      .filter(
        (thread) =>
          thread.status !== "resolved" && thread.status !== "abandoned"
      )
      .slice(0, 12)
      .map(
        (thread) =>
          `- 【${thread.title}】${thread.coreQuestion ? `悬念：${thread.coreQuestion}` : ""}${thread.hiddenTruth ? `｜暗线：${thread.hiddenTruth}` : ""}`
      )
      .join("\n")
      .slice(0, 1_800);
  }

  return {
    workspaceIndex,
    chapterCount: orderedCards.length,
    writtenChapterCount: writtenCards.length,
    nextChapterNumber:
      firstEmptyIndex >= 0 ? firstEmptyIndex + 1 : orderedCards.length + 1,
    totalWords,
    recentChapters,
    foreshadowingSummary,
    latestHandoff
  };
}

/**
 * Writes the next chapter in strict narrative order:
 * 1. If an empty chapter card already exists (e.g. default Chapter 1 created
 *    with a new long book), reuse the earliest empty card in place and update
 *    its title so Core's contiguous-writing rule is always satisfied.
 * 2. Otherwise append a new chapter card in the latest volume and write it.
 */
export async function appendLongBookChapter(
  api: Pick<WriterApi, "long">,
  params: {
    bookId: string;
    title: string;
    content: string;
    handoff?: string;
  }
): Promise<{ chapterCardId: string; reusedEmptyCard: boolean }> {
  const targetTitle = params.title.trim() || "未命名章节";
  let { workspaceIndex } = await api.long.getWorkspaceIndex({
    bookId: params.bookId
  });

  const ordered = orderedChapterCards(workspaceIndex);
  const fileByCardId = new Map(
    workspaceIndex.chapters.map((entry) => [entry.chapterCardId, entry])
  );
  const firstEmptyCard = ordered.find((card) => {
    const entry = fileByCardId.get(card.id);
    return !entry || entry.bodyStatus === "empty";
  });

  if (firstEmptyCard) {
    if (firstEmptyCard.title !== targetTitle) {
      const renameBatch = createLongStructureMutationBuilder(
        workspaceIndex
      ).updateChapter(firstEmptyCard.id, { title: targetTitle });
      await api.long.applyOperations({
        bookId: params.bookId,
        batch: renameBatch
      });
    }

    await api.long.writeChapter({
      bookId: params.bookId,
      chapterCardId: firstEmptyCard.id,
      body: { content: params.content },
      characterState: { content: "" },
      handoff: {
        content:
          params.handoff?.trim() ||
          `本章《${targetTitle}》已完成写作，字数 ${params.content.length} 字。`
      }
    });

    return { chapterCardId: firstEmptyCard.id, reusedEmptyCard: true };
  }

  const latestVol =
    workspaceIndex.plot.volumes[workspaceIndex.plot.volumes.length - 1];
  const latestVolChapterCount = latestVol
    ? workspaceIndex.plot.chapterCards.filter(
        (c) => c.volumeId === latestVol!.id
      ).length
    : 0;
  let volumeId = latestVol?.id;
  if (!volumeId || latestVolChapterCount >= AUTO_VOLUME_CHAPTER_LIMIT) {
    const nextVolNumber = workspaceIndex.plot.volumes.length + 1;
    const volBatch = createLongStructureMutationBuilder(
      workspaceIndex
    ).createVolume({
      title: nextVolNumber === 1 ? "第一卷" : `第${nextVolNumber}卷`
    });
    const applied = await api.long.applyOperations({
      bookId: params.bookId,
      batch: volBatch
    });
    workspaceIndex = applied.operationResult.snapshot;
    volumeId =
      workspaceIndex.plot.volumes[workspaceIndex.plot.volumes.length - 1]?.id;
  }
  if (!volumeId) {
    throw new Error("无法在长篇项目中创建默认卷目录。");
  }

  const chapterBatch = createLongStructureMutationBuilder(
    workspaceIndex
  ).createChapter({
    volumeId,
    primaryArcId: null,
    title: targetTitle
  });
  const createOp = chapterBatch.operations.find(
    (op) => op.type === "chapter.create"
  );
  if (!createOp || createOp.type !== "chapter.create") {
    throw new Error("构造章节创建操作失败。");
  }
  const chapterCardId = createOp.chapterCard.id;

  await api.long.applyOperations({
    bookId: params.bookId,
    batch: chapterBatch
  });

  await api.long.writeChapter({
    bookId: params.bookId,
    chapterCardId,
    body: { content: params.content },
    characterState: { content: "" },
    handoff: {
      content:
        params.handoff?.trim() ||
        `本章《${targetTitle}》已完成写作，字数 ${params.content.length} 字。`
    }
  });

  return { chapterCardId, reusedEmptyCard: false };
}
