import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS,
  PUBLISH_ASSISTANT_DEFAULT_SCHEDULE
} from "@writer/contracts";
import {
  BUILTIN_PUBLISH_ADAPTERS,
  validatePortalUrl
} from "./builtin-adapters";
import {
  buildScheduleTimestamps,
  normalizeDailySlots
} from "./schedule-planner";
import { PublishAssistantStore } from "./store";
import {
  cleanChapterMarkdown,
  countPublishWords,
  evaluatePreflightWarnings,
  hasUnclosedChineseQuotes,
  sha256Hex
} from "./text-cleaner";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("publish-assistant text cleaner", () => {
  it("strips Markdown syntax, collapses blank lines, and indents paragraphs", () => {
    const raw = [
      "# 第一章 初入江湖",
      "",
      "> 这是一段**加粗**和*斜体*的引言，含 [链接](https://example.test)。",
      "",
      "",
      "---",
      "```",
      "code block line",
      "```",
      "正文第二段，包含 `行内代码` 与 ~~删除线~~。"
    ].join("\r\n");

    const cleaned = cleanChapterMarkdown(
      raw,
      PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS
    );
    expect(cleaned).toBe(
      [
        "\u3000\u3000第一章 初入江湖",
        "",
        "\u3000\u3000这是一段加粗和斜体的引言，含 链接。",
        "",
        "\u3000\u3000code block line",
        "\u3000\u3000正文第二段，包含 行内代码 与 删除线。"
      ].join("\n")
    );
    expect(countPublishWords(cleaned)).toBeGreaterThan(30);
  });

  it("detects unclosed Chinese quotes and word-count thresholds", () => {
    expect(hasUnclosedChineseQuotes("他说：“今天天气不错。”")).toBe(false);
    expect(hasUnclosedChineseQuotes("他说：“今天忘记关引号了。")).toBe(true);
    expect(hasUnclosedChineseQuotes("「单边直角引号")).toBe(true);

    const warnings = evaluatePreflightWarnings({
      title: "",
      cleanedBody: "他说：“字数太短",
      wordCount: 8,
      adapter: { minWordCount: 1000, maxWordCount: 20000 },
      ledgerStatus: "published"
    });
    expect(warnings).toEqual([
      "empty_title",
      "below_min_words",
      "unclosed_quotes",
      "already_published"
    ]);
  });
});

describe("publish-assistant schedule planner", () => {
  it("sorts daily slots and rolls over dates across midnight cleanly", () => {
    expect(normalizeDailySlots(["20:00", "08:00", "12:30", "08:00"])).toEqual([
      "08:00",
      "12:30",
      "20:00"
    ]);

    const slots = buildScheduleTimestamps(5, {
      ...PUBLISH_ASSISTANT_DEFAULT_SCHEDULE,
      mode: "scheduled",
      startDate: "2026-12-31",
      dailySlots: ["20:00", "08:00"]
    });
    expect(slots).toEqual([
      "2026-12-31 08:00",
      "2026-12-31 20:00",
      "2027-01-01 08:00",
      "2027-01-01 20:00",
      "2027-01-02 08:00"
    ]);
  });

  it("returns undefined timestamps in draft mode", () => {
    expect(
      buildScheduleTimestamps(3, {
        ...PUBLISH_ASSISTANT_DEFAULT_SCHEDULE,
        mode: "draft"
      })
    ).toEqual([undefined, undefined, undefined]);
  });
});

describe("publish-assistant store & adapters", () => {
  it("persists custom adapters and ledger atomically and tracks content edits", () => {
    const root = mkdtempSync(join(tmpdir(), "writer-publish-test-"));
    tempDirs.push(root);
    const store = new PublishAssistantStore(root);

    expect(store.listAllAdapters().length).toBe(
      BUILTIN_PUBLISH_ADAPTERS.length
    );

    expect(() => validatePortalUrl("javascript:alert(1)")).toThrow();
    expect(() => validatePortalUrl("http://example.test/portal")).toThrow();
    expect(() =>
      validatePortalUrl("http://127.0.0.1:4173/portal")
    ).not.toThrow();

    const afterSave = store.saveCustomAdapter({
      id: "custom-novel",
      name: "自建测试站",
      builtin: false,
      portalUrl: "https://author.example.test/write",
      loginUrlHints: ["/login"],
      minWordCount: 500,
      maxWordCount: 15000,
      defaultCleanOptions: PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS,
      selectors: {
        createChapterButton: "",
        titleInput: "#title",
        bodyEditor: "#body",
        saveDraftButton: "#draft",
        scheduleToggle: "",
        scheduleTimeInput: "",
        publishButton: "",
        confirmModalButton: "",
        pauseIndicators: []
      },
      notes: ""
    });
    expect(afterSave.some((p) => p.id === "custom-novel")).toBe(true);

    const hashV1 = sha256Hex("第一章正文 v1");
    store.upsertLedgerEntry({
      id: "entry-1",
      platformId: "fanqie",
      bookId: "book-1",
      bookTitle: "测试长篇",
      chapterId: "ch-1",
      chapterTitle: "第一章",
      contentSha256: hashV1,
      wordCount: 2100,
      mode: "draft",
      publishedAt: "2026-12-18T00:00:00.000Z",
      status: "drafted"
    });

    expect(
      store.resolveChapterLedgerStatus({
        platformId: "fanqie",
        bookId: "book-1",
        chapterId: "ch-1",
        contentSha256: hashV1
      }).status
    ).toBe("published");

    expect(
      store.resolveChapterLedgerStatus({
        platformId: "fanqie",
        bookId: "book-1",
        chapterId: "ch-1",
        contentSha256: sha256Hex("第一章正文 v2 已修改")
      }).status
    ).toBe("modified");

    expect(() => store.deleteCustomAdapter("fanqie")).toThrow();
    const afterDelete = store.deleteCustomAdapter("custom-novel");
    expect(afterDelete.some((p) => p.id === "custom-novel")).toBe(false);
  });
});
