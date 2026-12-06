import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelConfig } from "@writer/contracts/renderer";
import * as engine from "./autonomous-engine";
import { useAutonomousWritingStore } from "./autonomous-store";
import * as chapterWriter from "./long-chapter-writer";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
}

describe("useAutonomousWritingStore restart & book isolation regression", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("localStorage", createMemoryStorage());
    vi.stubGlobal("window", {});
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps the restarted Book A job when Book B is viewed or commanded", async () => {
    const persisted = engine.createDefaultAutonomousState({
      bookId: "book-b",
      bookTitle: "B 书"
    });
    persisted.status = "waiting_quota";
    persisted.nextRetryAt = Date.now() + 60_000;
    persisted.activeJob = {
      bookId: "book-a",
      bookTitle: "A 书",
      config: {
        ...persisted.config,
        bookId: "book-a",
        bookTitle: "A 书"
      }
    };
    localStorage.setItem(
      "writer.imitation.autonomous.v1",
      JSON.stringify(persisted)
    );

    const store = useAutonomousWritingStore();
    expect(store.activeJobBookId).toBe("book-a");
    expect(store.state.config.bookId).toBe("book-b");
    expect(store.viewedStatus).toBe("idle");
    expect(store.isViewingActiveJob).toBe(false);

    const readAgentsMd = vi.fn(async () => ({ content: "合成总纲" }));
    vi.stubGlobal("window", { writer: { long: { readAgentsMd } } });
    const model = { id: "local-fixture" } as ModelConfig;
    await store.startLoop(model, "off");
    expect(readAgentsMd).not.toHaveBeenCalled();
    store.resetLoop();
    store.pauseLoop();
    expect(store.activeJobBookId).toBe("book-a");
    expect(store.state.status).toBe("waiting_quota");
    expect(store.state.nextRetryAt).toBe(persisted.nextRetryAt);
  });

  it("safely degrades legacy waiting_quota records without activeJob to idle", () => {
    const legacy = engine.createDefaultAutonomousState({
      bookId: "book-b",
      bookTitle: "B 书"
    });
    legacy.status = "waiting_quota";
    legacy.nextRetryAt = Date.now() + 30_000;
    delete legacy.activeJob;
    localStorage.setItem(
      "writer.imitation.autonomous.v1",
      JSON.stringify(legacy)
    );

    const store = useAutonomousWritingStore();
    expect(store.state.status).toBe("idle");
    expect(store.state.nextRetryAt).toBeNull();
    expect(store.activeJobBookId).toBeNull();
  });

  it("does not show Book A paused status when viewing Book B", async () => {
    const store = useAutonomousWritingStore();
    store.books = [
      { id: "book-a", title: "A 书" },
      { id: "book-b", title: "B 书" }
    ];
    await store.selectBook("book-a");
    store.pauseLoop();
    expect(store.viewedStatus).toBe("paused");

    await store.selectBook("book-b");
    expect(store.viewedStatus).toBe("idle");

    setActivePinia(createPinia());
    const reopened = useAutonomousWritingStore();
    expect(reopened.state.config.bookId).toBe("book-b");
    expect(reopened.viewedStatus).toBe("idle");
    await reopened.selectBook("book-a");
    expect(reopened.viewedStatus).toBe("paused");
  });

  it.each(["paused", "error"] as const)(
    "restores a legacy %s status only to the uniquely identified book",
    async (status) => {
      const legacy = engine.createDefaultAutonomousState({ bookId: "book-b" });
      legacy.status = status;
      legacy.logsByBook = {
        "book-a": [{ id: "1", at: "12:00", level: "warn", message: "A 书记录" }]
      };
      delete legacy.statusBookId;
      localStorage.setItem(
        "writer.imitation.autonomous.v1",
        JSON.stringify(legacy)
      );
      const reopened = useAutonomousWritingStore();
      expect(reopened.viewedStatus).toBe("idle");
      await reopened.selectBook("book-a");
      expect(reopened.viewedStatus).toBe(status);
    }
  );

  it("hides previous book progress and discards a late selection read", async () => {
    type Progress = Awaited<
      ReturnType<typeof chapterWriter.readLongBookProgress>
    >;
    function progress(totalWords: number, nextChapterNumber: number): Progress {
      return { totalWords, nextChapterNumber } as Progress;
    }
    let finishA: (value: Progress) => void = () => undefined;
    const pendingA = new Promise<Progress>((resolve) => {
      finishA = resolve;
    });
    vi.stubGlobal("window", { writer: {} });
    vi.spyOn(chapterWriter, "readLongBookProgress")
      .mockImplementationOnce(async () => progress(42, 2))
      .mockImplementationOnce(() => pendingA)
      .mockImplementationOnce(async () => progress(42, 2));

    const store = useAutonomousWritingStore();
    await store.selectBook("book-b");
    expect(store.hasViewedProgress).toBe(true);
    expect(store.state.totalWrittenWords).toBe(42);

    const visitA = store.selectBook("book-a");
    expect(store.hasViewedProgress).toBe(false);
    expect(store.state.totalWrittenWords).toBe(0);
    await store.selectBook("book-b");
    finishA(progress(118, 3));
    await visitA;
    expect(store.hasViewedProgress).toBe(true);
    expect(store.state.config.bookId).toBe("book-b");
    expect(store.state.totalWrittenWords).toBe(42);
    expect(store.state.currentChapterNumber).toBe(2);
  });

  it("keeps the new run bound when an aborted old run settles", async () => {
    type Result = Awaited<
      ReturnType<typeof engine.executeAutonomousChapterStep>
    >;
    let failFirst: (error: Error) => void = () => undefined;
    let finishSecond: (result: Result) => void = () => undefined;
    let startedFirst: (signal: AbortSignal) => void = () => undefined;
    let startedSecond: (signal: AbortSignal) => void = () => undefined;
    const pendingFirst = new Promise<Result>((_resolve, reject) => {
      failFirst = reject;
    });
    const pendingSecond = new Promise<Result>((resolve) => {
      finishSecond = resolve;
    });
    const sawFirst = new Promise<AbortSignal>((resolve) => {
      startedFirst = resolve;
    });
    const sawSecond = new Promise<AbortSignal>((resolve) => {
      startedSecond = resolve;
    });
    vi.stubGlobal("window", {
      writer: { long: { readAgentsMd: async () => ({ content: "合成总纲" }) } }
    });
    vi.spyOn(chapterWriter, "readLongBookProgress").mockResolvedValue({
      workspaceIndex: {
        chapters: [],
        plot: { volumes: [], chapterCards: [], foreshadowing: [] }
      } as unknown as Awaited<
        ReturnType<typeof chapterWriter.readLongBookProgress>
      >["workspaceIndex"],
      chapterCount: 0,
      writtenChapterCount: 0,
      totalWords: 0,
      nextChapterNumber: 1,
      recentChapters: [],
      foreshadowingSummary: "",
      latestHandoff: ""
    } as Awaited<ReturnType<typeof chapterWriter.readLongBookProgress>>);
    vi.spyOn(engine, "executeAutonomousChapterStep")
      .mockImplementationOnce(({ signal }) => {
        startedFirst(signal!);
        return pendingFirst;
      })
      .mockImplementationOnce(({ signal }) => {
        startedSecond(signal!);
        return pendingSecond;
      });

    const store = useAutonomousWritingStore();
    const model = { id: "local-fixture" } as ModelConfig;
    await store.selectBook("book-a");
    const first = store.startLoop(model, "off");
    const firstSignal = await sawFirst;

    store.pauseLoop();
    expect(firstSignal.aborted).toBe(true);
    await store.selectBook("book-b");
    const second = store.startLoop(model, "off");
    const secondSignal = await sawSecond;

    failFirst(new Error("ABORTED"));
    await first;
    expect(store.activeJobBookId).toBe("book-b");
    expect(store.isRunning).toBe(true);

    store.pauseLoop();
    expect(secondSignal.aborted).toBe(true);
    finishSecond({
      chapterNumber: 1,
      title: "合成结果",
      wordCount: 0,
      deduped: false,
      overlapCount: 0
    });
    await second;
  });
});
