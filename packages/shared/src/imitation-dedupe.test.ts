import { describe, expect, it } from "vitest";
import {
  createImitationOverlapScanner,
  scanImitationOverlap
} from "./imitation-dedupe";

describe("scanImitationOverlap", () => {
  it("passes when no 7 consecutive normalized characters overlap", () => {
    const reference =
      "现代都市的操场上大雨倾盆，他握紧竹剑，在众人嘲笑声中一步步走上高台。";
    const generated =
      "银月魔导学院的大殿穹顶亮如白昼，平民学徒林恩蹲在石柱阴影里啃着黑面包。";

    const report = scanImitationOverlap(reference, generated);
    expect(report.passed).toBe(true);
    expect(report.overlapCount).toBe(0);
    expect(report.matches).toEqual([]);
  });

  it("detects overlaps of 7+ characters even across punctuation and whitespace", () => {
    const reference = "他冷笑一声，眼神深邃得仿佛在凝视深渊，随后转身离开。";
    const generated =
      "林恩没有说话，眼神深邃得、仿佛在凝视深渊！他心里却疯狂吐槽。";

    const report = scanImitationOverlap(reference, generated);
    expect(report.passed).toBe(false);
    expect(report.overlapCount).toBe(1);
    expect(report.matches[0]?.normalized).toBe("眼神深邃得仿佛在凝视深渊");
    expect(report.matches[0]?.generatedExcerpt).toBe(
      "眼神深邃得、仿佛在凝视深渊"
    );
    expect(report.matches[0]?.length).toBe(12);
    expect(
      generated.slice(
        report.matches[0]!.generatedStart,
        report.matches[0]!.generatedEnd
      )
    ).toBe("眼神深邃得、仿佛在凝视深渊");
  });

  it("reuses the reference across edits and keeps the earliest tied match", () => {
    const reference = "甲乙丙丁戊己庚，末。甲乙丙丁戊己庚，辛壬癸。";
    const scan = createImitationOverlapScanner(reference);
    const tied = scan("甲乙丙丁戊己庚。");
    expect(tied.matches[0]?.referenceStart).toBe(0);
    expect(tied.matches[0]?.length).toBe(7);

    const longer = scan("甲乙丙丁戊己庚、辛壬癸。");
    expect(longer.matches[0]?.referenceStart).toBe(reference.lastIndexOf("甲"));
    expect(longer.matches[0]?.referenceExcerpt).toBe("甲乙丙丁戊己庚，辛壬癸");
    expect(longer.matches[0]?.length).toBe(10);
    expect(scan("只有独立情节，未沿用该段文字。").passed).toBe(true);
  });

  it("ignores matches shorter than minChars", () => {
    const reference = "一二三四五六七八九";
    const generated = "甲乙一二三四五六丙丁";
    const report = scanImitationOverlap(reference, generated, { minChars: 7 });
    expect(report.passed).toBe(true);
  });
});
