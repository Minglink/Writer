import { describe, expect, it } from "vitest";
import {
  assertImitationWritingBudget,
  ImitationWritingInputSchema,
  ImitationWritingResultSchema,
  toImitationOverlapSnippet
} from "./imitation-writing";

describe("imitation-writing contracts", () => {
  it("accepts polishing requests with an overlap longer than the excerpt field", () => {
    const repeated = "海图上还没有这座灯塔。".repeat(100);
    const match = { generatedExcerpt: repeated, referenceExcerpt: repeated };
    const request = ImitationWritingInputSchema.parse({
      mode: "dedupe-polish",
      referenceText: repeated,
      draftContent: repeated,
      overlapSnippets: [toImitationOverlapSnippet(match)]
    });
    expect(request.overlapSnippets?.[0]?.generatedExcerpt).toBe(
      repeated.slice(0, 400)
    );
    expect(request.overlapSnippets?.[0]?.referenceExcerpt).toBe(
      repeated.slice(0, 400)
    );
    expect(request.draftContent).toBe(repeated);
  });

  it("parses valid imitation inputs and results", () => {
    const input = ImitationWritingInputSchema.parse({
      mode: "short-rewrite",
      referenceText: "一段足够长的参考小说正文。",
      direction: "现代高武改写为西幻魔导学院",
      targetWordCount: 3000
    });
    expect(input.mode).toBe("short-rewrite");

    const result = ImitationWritingResultSchema.parse({
      mode: "short-rewrite",
      adaptationDesign: ["世界观重构：现代校园改为西幻银月魔导学院。"],
      title: "第一章 癫狂成神系统",
      content: "银月魔导学院，奥斯兰帝国最顶尖的魔法圣殿。"
    });
    expect(result.title).toBe("第一章 癫狂成神系统");
  });

  it("rejects inputs exceeding model context budget", () => {
    expect(() =>
      assertImitationWritingBudget(
        {
          mode: "short-rewrite",
          referenceText: "甲".repeat(20_000)
        },
        { systemPrompt: "" },
        { contextWindow: 8_000, maxTokens: 4_096 }
      )
    ).toThrow(/上下文容量/);
  });
});
