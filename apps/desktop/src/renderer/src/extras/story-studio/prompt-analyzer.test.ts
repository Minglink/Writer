import { describe, expect, it } from "vitest";
import { diagnosePrompt } from "./prompt-analyzer";

describe("diagnosePrompt", () => {
  it("flags conflicting, ineffective, and hard-to-execute clauses", () => {
    const sample =
      "请你成为世界顶级作家，请尽你最大的努力。必须保持极简惜字如金，同时细节详尽、充分展开心理。每章必须恰好 2500 字，禁止使用任何形容词。";
    const report = diagnosePrompt(sample);

    expect(report.conflictCount).toBeGreaterThanOrEqual(1);
    expect(report.ineffectiveCount).toBeGreaterThanOrEqual(1);
    expect(report.hardToExecuteCount).toBeGreaterThanOrEqual(2);
    expect(report.score).toBeLessThan(60);
    expect(report.optimizedDraft).toContain("优化后的结构化角色提示词");
  });

  it("scores clean actionable prompt high", () => {
    const sample =
      "你是长篇小说的毒点审校官，仅指出本章的人设 OOC、战力崩坏与断章无力问题，每条给出具体段落依据和 1 条改法建议，不直接重写正文。";
    const report = diagnosePrompt(sample);
    expect(report.issues.length).toBe(0);
    expect(report.score).toBe(100);
    expect(report.grade).toBe("excellent");
  });

  it("reconciles conflicting directives without erasing unrelated settings", () => {
    const source = [
      "必须使用第一人称，守钟人收藏银色邮戳。禁止使用第一人称。",
      "设定：必须保持极简惜字如金，同时细节详尽、充分展开心理。",
      "使用潮表核对事故时间，成为世界顶级作家。"
    ].join("\n");

    const report = diagnosePrompt(source);
    expect(report.conflictCount).toBe(2);
    expect(diagnosePrompt(report.optimizedDraft).conflictCount).toBe(0);
    expect(report.optimizedDraft).not.toContain("必须使用第一人称");
    expect(report.optimizedDraft).not.toContain("禁止使用第一人称");
    expect(report.optimizedDraft).not.toContain("成为世界顶级作家");
    expect(report.optimizedDraft).toContain("守钟人收藏银色邮戳");
    expect(report.optimizedDraft).toContain("使用潮表核对事故时间");
    expect(report.optimizedDraft).toContain("叙事视角");

    const clean = "校对人员只标出矛盾，不重写正文，并核对人物随身物件的归属。";
    expect(diagnosePrompt(clean).optimizedDraft).toContain(clean);
  });
});
