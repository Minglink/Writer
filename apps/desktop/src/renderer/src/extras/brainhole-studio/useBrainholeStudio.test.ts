import { effectScope, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModelConfig, WriterApi } from "@writer/contracts/renderer";
import { consumePendingWorkspacePromptIntent } from "../../stores/pendingWorkspacePromptIntent";
import {
  normalizeBrainholeCount,
  useBrainholeStudio
} from "./useBrainholeStudio";

const model = {
  id: "model-bh",
  label: "Test Model",
  enabled: true,
  reasoning: false
} as unknown as ModelConfig;

describe("useBrainholeStudio", () => {
  afterEach(() => {
    consumePendingWorkspacePromptIntent();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("normalizes count (1..6, empty/NaN -> 3), clears error on mode switch, and never freezes stale error on validation early-return", async () => {
    expect(normalizeBrainholeCount(1)).toBe(1);
    expect(normalizeBrainholeCount(6)).toBe(6);
    expect(normalizeBrainholeCount(NaN)).toBe(3);
    expect(normalizeBrainholeCount("")).toBe(3);

    const runSpy = vi.fn(
      async (_req: {
        sessionId: string;
        task: { input: { jobId: string; count: number } };
      }) => ({
        sessionId: "s-bh",
        runId: "r-bh",
        runtime: { mode: "local-faux", provider: "faux", model: "faux" }
      })
    );

    const api = {
      extrasAgents: { run: runSpy },
      session: { abort: vi.fn() },
      events: {
        subscribe: vi.fn((cb: (ev: unknown) => void) => {
          queueMicrotask(() => {
            cb({
              type: "extras_agent.output_updated",
              payload: {
                sessionId: runSpy.mock.calls.at(-1)?.[0]?.sessionId,
                runId: "r-bh",
                agentId: "brainhole-studio",
                jobId: runSpy.mock.calls.at(-1)?.[0]?.task?.input?.jobId,
                output: {
                  kind: "brainhole-studio-result",
                  result: {
                    mode: "lead-clone",
                    ideas: [
                      {
                        title: "单条爆款脑洞",
                        hookLead: "导语正文",
                        coreContrast: "反差",
                        payoffTwist: "反转",
                        whyFresh: "新鲜点",
                        tags: ["短篇"]
                      }
                    ]
                  }
                }
              }
            });
            cb({
              type: "agent.message_completed",
              payload: {
                sessionId: runSpy.mock.calls.at(-1)?.[0]?.sessionId,
                runId: "r-bh",
                content: "完成"
              }
            });
          });
          return () => undefined;
        })
      },
      catalog: {
        createShortBook: vi.fn(async () => ({
          id: "short-bh-1",
          title: "单条爆款脑洞",
          plotStages: [{ id: "intro_design", enabled: true }],
          documents: [
            { id: "intro_design", title: "导语设计", content: "" },
            { id: "plot_design", title: "剧情设计", content: "" }
          ]
        })),
        saveDocument: vi.fn(async () => ({}))
      }
    } as unknown as WriterApi;

    vi.stubGlobal("window", { writer: api });

    const savedBooks: Array<{ id: string; title: string } | null> = [];
    const scope = effectScope();
    const studio = scope.run(() =>
      useBrainholeStudio({
        models: () => [model],
        preferredModelId: () => model.id,
        onBookSaved: (saved) => savedBooks.push(saved)
      })
    )!;

    // 1. Seed a stale error, then switch mode -> error clears immediately
    studio.errorMessage.value = "上一轮旧报错";
    studio.mode.value = "anti-trope";
    await nextTick();
    expect(studio.errorMessage.value).toBe("");

    // 2. Seed another stale error, then call runGenerate with empty seedText -> replaces with clear Chinese error instead of freezing old error
    studio.errorMessage.value = "残留异常 Unexpected token '#'";
    studio.seedText.value = "   ";
    await studio.runGenerate();
    expect(studio.errorMessage.value).not.toContain("Unexpected token");
    expect(studio.errorMessage.value).toContain("请先输入");

    // 2b. Over-8000-char seedText produces localized Chinese error instead of raw English Zod message
    studio.seedText.value = "甲".repeat(8_100);
    await studio.runGenerate();
    expect(studio.errorMessage.value).toContain("8000");
    expect(studio.errorMessage.value).not.toMatch(/Too big|expected string/i);
    // 3. count = 1 works cleanly; NaN normalizes to 3
    studio.seedText.value = "结婚三年顶罪入狱";
    studio.count.value = 1;
    await studio.runGenerate();
    expect(studio.errorMessage.value).toBe("");
    expect(studio.ideas.value).toHaveLength(1);
    expect(runSpy.mock.calls[0]?.[0]?.task?.input?.count).toBe(1);

    (studio.count as { value: unknown }).value = Number.NaN;
    await studio.runGenerate();
    expect(studio.count.value).toBe(3);
    expect(runSpy.mock.calls[1]?.[0]?.task?.input?.count).toBe(3);

    // 4. saveAsShort creates book, writes intro_design + plot_design, queues prompt, and notifies onBookSaved
    const bookId = await studio.saveAsShort(studio.ideas.value[0]!, 0);
    expect(bookId).toBe("short-bh-1");
    expect(savedBooks).toEqual([{ id: "short-bh-1", title: "单条爆款脑洞" }]);
    const intent = consumePendingWorkspacePromptIntent({
      projectType: "short",
      projectId: "short-bh-1"
    });
    expect(intent?.draft).toContain("导语设计");

    scope.stop();
  });
});
