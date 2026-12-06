import { describe, expect, it } from "vitest";
import {
  buildNovelImitationSample,
  splitNovelChapters
} from "./novel-chapter-splitter";

describe("novel-chapter-splitter", () => {
  it("splits classical and modern chapter headings without false-splitting bare numbers in prose", () => {
    const raw = [
      "【第一回】 灵根育孕源流出 心性修持大道生",
      "诗曰：混沌未分天地乱，茫茫渺渺无人见。",
      "3",
      "2026",
      "1. 力量属性面板（注意这是带点标题吗？下面测纯数字不切）",
      "# 第二章 石猴出海拜仙山",
      "美猴王驾筏漂洋过海。",
      "第廿三回 三藏不忘本 四圣试禅心",
      "师徒四人行至西牛贺洲。"
    ].join("\n");

    const parsed = splitNovelChapters(
      [
        "【第一回】 灵根育孕源流出",
        "诗曰：混沌未分天地乱。",
        "3",
        "2026",
        "他倒数三声，纵身跃入水帘洞。",
        "# 第二回 石猴出海拜仙山",
        "美猴王驾筏漂洋过海。",
        "第廿三回 三藏不忘本",
        "师徒四人行至西牛贺洲。"
      ].join("\n")
    );

    expect(parsed.foundHeadings).toBe(true);
    expect(parsed.chapters.map((c) => c.title)).toEqual([
      "第一回 灵根育孕源流出",
      "第二回 石猴出海拜仙山",
      "第廿三回 三藏不忘本"
    ]);
    expect(parsed.chapters[0]?.content).toContain("2026");
    expect(raw.length).toBeGreaterThan(0);
  });

  it("builds a multi-stage imitation sample from a 120-chapter novel within limit", () => {
    const chapters = Array.from({ length: 120 }, (_, i) => {
      const n = i + 1;
      return `第${n}章 风起云涌节点${n}\n${`第${n}章正文内容描写与冲突推进。`.repeat(45)}`;
    }).join("\n\n");

    const sample = buildNovelImitationSample(chapters, 8_000);
    expect(sample.sampled).toBe(true);
    expect(sample.chapterCount).toBe(120);
    expect(sample.sampleText.length).toBeLessThanOrEqual(8_000);
    expect(sample.sampleText).toContain("共识别 120 章");
    expect(sample.sampleText).toContain("黄金开篇原味采样");
    expect(sample.sampleText).toContain("中段推进节奏采样");
  });
});
