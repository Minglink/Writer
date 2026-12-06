import type {
  LongWorkspaceIndexSnapshot,
  WriterApi
} from "@writer/contracts/renderer";
import { describe, expect, it, vi } from "vitest";
import { readLongBookProgress } from "./long-chapter-writer";

const bookId = "longbook_progress";
const updatedAt = "2026-01-01T00:00:00.000Z";
const chapterEnding = "章尾：铜钥交给守灯人。";
const longTail =
  "🕯" + "暮".repeat(3_499 - Array.from(chapterEnding).length) + chapterEnding;
const longBody = "起".repeat(8_000) + longTail;

function createFixture(
  chapters: ReadonlyArray<{ text?: string; title: string; handoff?: string }>,
  failRead?: (fileId: string, offset: number) => boolean
) {
  const documents = new Map<string, string[]>();
  const files = chapters.map(({ text, handoff }, index) => {
    const bodyId = `file_body_${index}`;
    const handoffId = `file_handoff_${index}`;
    documents.set(bodyId, Array.from(text ?? ""));
    documents.set(handoffId, Array.from(handoff ?? ""));
    return {
      chapterCardId: `chapter_${index}`,
      bodyStatus: text === undefined ? "empty" : "written",
      body: { id: bodyId },
      handoff: { id: handoffId }
    };
  });

  const workspaceIndex = {
    chapters: files,
    plot: {
      volumes: [{ id: "volume_first" }, { id: "volume_second" }],
      chapterCards: chapters
        .map(({ title }, index) => ({
          id: `chapter_${index}`,
          title,
          volumeId: index < 2 ? "volume_first" : "volume_second",
          narrativeOrder: index < 2 ? index + 1 : index - 1
        }))
        .reverse(),
      foreshadowing: [
        {
          title: "铜铃",
          status: "planned",
          coreQuestion: "来信是谁写的？",
          hiddenTruth: "渡船名册"
        },
        { title: "旧哨", status: "resolved" },
        { title: "废弃的雨伞", status: "abandoned" }
      ]
    }
  } as unknown as LongWorkspaceIndexSnapshot;

  let transmittedCodePoints = 0;
  let activeReads = 0;
  let peakReads = 0;
  const readDocument = vi.fn<WriterApi["long"]["readDocument"]>(
    async ({ bookId, fileId, offset = 0, maxCharacters = 1 }) => {
      activeReads++;
      peakReads = Math.max(peakReads, activeReads);
      await Promise.resolve();
      activeReads--;
      if (failRead?.(fileId, offset)) throw new Error("Cannot read draft");
      const text = documents.get(fileId)!;
      const end = Math.min(offset + maxCharacters, text.length);
      const slice = text.slice(offset, end);
      transmittedCodePoints += slice.length;
      return {
        bookId,
        file: { id: fileId, path: `long/${fileId}.md`, updatedAt },
        content: slice.join(""),
        offset,
        nextOffset: end < text.length ? end : null,
        totalCharacters: text.length
      };
    }
  );

  const api = {
    long: {
      readDocument,
      getWorkspaceIndex: vi.fn().mockResolvedValue({ workspaceIndex })
    }
  } as unknown as Pick<WriterApi, "long">;

  return {
    api,
    readDocument,
    transferred: () => transmittedCodePoints,
    peak: () => peakReads
  };
}

describe("readLongBookProgress", () => {
  it("counts legacy files without reading chapter context for a book switch", async () => {
    const sample = createFixture([
      { title: "先写", text: longBody, handoff: "未用于计数" },
      { title: "空章卡" },
      { title: "后写", text: "🦉甲\n", handoff: "后来交接" }
    ]);

    const progress = await readLongBookProgress(sample.api, bookId, 0);

    expect(progress).toMatchObject({
      chapterCount: 3,
      writtenChapterCount: 2,
      nextChapterNumber: 2,
      totalWords: Array.from(longBody).length + 3,
      recentChapters: [],
      latestHandoff: "",
      foreshadowingSummary: ""
    });
    expect(sample.readDocument.mock.calls.map(([request]) => request)).toEqual([
      { bookId, fileId: "file_body_0", offset: 0, maxCharacters: 1 },
      { bookId, fileId: "file_body_2", offset: 0, maxCharacters: 1 }
    ]);
  });

  it("reads a long chapter from its real Unicode tail and keeps the latest handoff", async () => {
    const sample = createFixture([
      { title: "更早章节", text: "早".repeat(4_000), handoff: "旧交接" },
      { title: "第一卷尾", text: longBody },
      { title: "第二卷首", text: "下一站", handoff: "  追查铜钥  " }
    ]);

    const progress = await readLongBookProgress(sample.api, bookId, 2);

    expect(progress).toMatchObject({
      nextChapterNumber: 4,
      totalWords: 4_000 + 11_500 + 3,
      recentChapters: [
        { chapterNumber: 2, title: "第一卷尾", content: longTail },
        { chapterNumber: 3, title: "第二卷首", content: "下一站" }
      ],
      latestHandoff: "追查铜钥",
      foreshadowingSummary: "- 【铜铃】悬念：来信是谁写的？｜暗线：渡船名册"
    });
    expect(sample.readDocument.mock.calls.flat()).toContainEqual({
      bookId,
      fileId: "file_body_1",
      offset: 8_000,
      maxCharacters: 3_500
    });
    expect(sample.readDocument.mock.calls.flat()).not.toContainEqual(
      expect.objectContaining({ fileId: "file_handoff_0" })
    );
    expect(sample.transferred()).toBe(3 + 3_500 + 3 + 8);
  });

  it("counts one-code-point bodies and retains count if a tail is unreadable", async () => {
    const sample = createFixture(
      [
        { title: "断章", text: longBody },
        { title: "单字章", text: "🕯", handoff: "接续" }
      ],
      (fileId, offset) => fileId === "file_body_0" && offset > 0
    );

    const progress = await readLongBookProgress(sample.api, bookId);

    expect(progress.totalWords).toBe(11_501);
    expect(progress.recentChapters).toEqual([
      { chapterNumber: 2, title: "单字章", content: "🕯" }
    ]);
    expect(progress.latestHandoff).toBe("接续");
    expect(
      sample.readDocument.mock.calls.filter(
        ([request]) => request.fileId === "file_body_1"
      )
    ).toHaveLength(1);
  });

  it("keeps the foreshadowing context for an unwritten generation target", async () => {
    const sample = createFixture([{ title: "首章" }]);

    const progress = await readLongBookProgress(sample.api, bookId, 3);

    expect(progress.totalWords).toBe(0);
    expect(progress.nextChapterNumber).toBe(1);
    expect(progress.recentChapters).toEqual([]);
    expect(progress.foreshadowingSummary).toContain("铜铃");
    expect(sample.readDocument).not.toHaveBeenCalled();
  });

  it("bounds count-only reads and payload for a large book", async () => {
    const chapterCount = 120;
    const sample = createFixture(
      Array.from({ length: chapterCount }, (_, index) => ({
        title: `第 ${index + 1} 章`,
        text: longBody
      }))
    );

    const progress = await readLongBookProgress(sample.api, bookId, 0);

    expect(progress.totalWords).toBe(chapterCount * 11_500);
    expect(sample.readDocument).toHaveBeenCalledTimes(chapterCount);
    expect(sample.transferred()).toBe(chapterCount);
    expect(sample.peak()).toBeGreaterThan(1);
    expect(sample.peak()).toBeLessThanOrEqual(8);
  });
});
