import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelConfig, WriterApi } from "@writer/contracts/renderer";
import { consumePendingWorkspacePromptIntent } from "../../stores/pendingWorkspacePromptIntent";
import {
  normalizeImitationTargetWords,
  useImitationWritingStore
} from "./store";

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

const model = {
  id: "model-iw",
  label: "Test Model",
  enabled: true,
  reasoning: false
} as unknown as ModelConfig;

describe("useImitationWritingStore short-lead & cache cleanup", () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    storage.setItem(
      "writer.imitation.autonomous.v1",
      JSON.stringify({ stale: true })
    );
    vi.stubGlobal("localStorage", storage);
    setActivePinia(createPinia());
  });

  afterEach(() => {
    consumePendingWorkspacePromptIntent();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("removes legacy autonomous localStorage cache on store init and normalizes targetWordCount (100..20000)", () => {
    const store = useImitationWritingStore();
    expect(localStorage.getItem("writer.imitation.autonomous.v1")).toBeNull();
    expect(store.shortSubMode).toBe("short-lead");
    expect(store.targetWordCount).toBe(300);

    expect(normalizeImitationTargetWords(300, "short-lead")).toBe(300);
    expect(normalizeImitationTargetWords(50, "short-lead")).toBe(100);
    expect(normalizeImitationTargetWords("", "short-lead")).toBe(300);
    expect(normalizeImitationTargetWords(Number.NaN, "short-rewrite")).toBe(
      2_500
    );
  });

  it("runs short-lead at 300 words and saves into intro_design + plot_design + AGENTS.md + pendingWorkspacePromptIntent", async () => {
    const runSpy = vi.fn(
      async (_req: {
        sessionId: string;
        task: {
          input: { jobId: string; mode: string; targetWordCount?: number };
        };
      }) => ({
        sessionId: "s-iw",
        runId: "r-iw",
        runtime: { mode: "local-faux", provider: "faux", model: "faux" }
      })
    );
    const saveDocument = vi.fn(async () => ({}));
    const readWritingContext = vi.fn(async () => ({
      bookId: "short-iw-1",
      workspaceType: "short" as const,
      content: "# 短篇上下文\n\n默认守则。",
      truncated: false,
      revision: "rev-1"
    }));
    const writeWritingContext = vi.fn(async () => ({
      bookId: "short-iw-1",
      workspaceType: "short" as const,
      revision: "rev-2"
    }));

    const api = {
      extrasAgents: { run: runSpy },
      session: { abort: vi.fn() },
      events: {
        subscribe: vi.fn((cb: (ev: unknown) => void) => {
          queueMicrotask(() => {
            cb({
              type: "extras_agent.output_updated",
              payload: {
                sessionId: runSpy.mock.calls[0]?.[0]?.sessionId,
                runId: "r-iw",
                agentId: "imitation-writing",
                jobId: runSpy.mock.calls[0]?.[0]?.task?.input?.jobId,
                output: {
                  kind: "imitation-writing-result",
                  result: {
                    mode: "short-lead",
                    title: "三枚铜币买下皇室母机",
                    adaptationDesign: ["1. 蒸汽工坊换皮", "2. 前三句反转钩子"],
                    content:
                      "被工坊除名那天，我花三枚铜币买走了废料堆里的生锈母机，首席大师还在台上炫耀那颗假核心。",
                    leadExpansionOutline:
                      "第一幕：解约扫地出门\n第二幕：皇室暗访求购\n第三幕：博览会核心爆雷",
                    styleSummary: "短句快节奏，严禁背景说明书式铺垫。"
                  }
                }
              }
            });
            cb({
              type: "agent.message_completed",
              payload: {
                sessionId: runSpy.mock.calls[0]?.[0]?.sessionId,
                runId: "r-iw",
                content: "完成"
              }
            });
          });
          return () => undefined;
        })
      },
      catalog: {
        createShortBook: vi.fn(async () => ({
          id: "short-iw-1",
          title: "三枚铜币买下皇室母机",
          documents: [
            { id: "intro_design", title: "导语设计", content: "" },
            { id: "plot_design", title: "剧情设计", content: "" }
          ]
        })),
        saveDocument,
        readWritingContext,
        writeWritingContext,
        createDraftSection: vi.fn()
      }
    } as unknown as WriterApi;

    vi.stubGlobal("window", { writer: api });

    const store = useImitationWritingStore();
    store.referenceText = "退婚之日，长老把婚书扔在他面前哄堂大笑。";
    store.targetWordCount = 300;
    await store.runShortImitation(model);

    expect(store.errorMessage).toBe("");
    expect(runSpy.mock.calls[0]?.[0]?.task?.input?.mode).toBe("short-lead");
    expect(runSpy.mock.calls[0]?.[0]?.task?.input?.targetWordCount).toBe(300);
    expect(store.shortLeadExpansionOutline).toContain("第一幕");

    const savedId = await store.saveAsShortBook();
    expect(savedId).toBe("short-iw-1");

    expect(saveDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        bookId: "short-iw-1",
        documentId: "intro_design",
        content: expect.stringContaining("三枚铜币买走了废料堆")
      })
    );
    expect(saveDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        bookId: "short-iw-1",
        documentId: "plot_design",
        content: expect.stringContaining("三幕反转扩写方向")
      })
    );
    expect(writeWritingContext).toHaveBeenCalledWith(
      expect.objectContaining({
        bookId: "short-iw-1",
        expectedRevision: "rev-1",
        content: expect.stringContaining("短句快节奏")
      })
    );

    const queued = consumePendingWorkspacePromptIntent({
      projectType: "short",
      projectId: "short-iw-1"
    });
    expect(queued?.draft).toContain("导语设计");
    expect(queued?.draft).toContain("扩写完整短篇正文");
  });
});
