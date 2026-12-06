import { describe, expect, it } from "vitest";
import {
  BUILTIN_AI_CLICHE_RULES,
  BUILTIN_SENSITIVE_RULES,
  auditManuscript
} from "./manuscriptAudit";

describe("auditManuscript", () => {
  it("flags AI clichés, sensitive words, and custom banned terms with exact offsets", () => {
    const sample =
      "他眼神深邃，嘴角勾起一抹冷笑。总而言之，空气仿佛凝固了。对方发出淫笑，让人不禁皱眉。";
    const report = auditManuscript(sample, {
      customTerms: ["皱眉"]
    });

    expect(report.aiClicheCount).toBeGreaterThanOrEqual(4);
    expect(report.sensitiveCount).toBe(1);
    expect(report.customCount).toBe(1);
    expect(report.aiTasteScore).toBeGreaterThan(0);

    for (const m of report.matches) {
      expect(sample.slice(m.start, m.end)).toBe(m.term);
    }
  });

  it("reports clean score for natural prose", () => {
    const sample =
      "林恩蹲在石柱后面啃黑面包，抬头扫了眼白玉高台，把最后一口咽下去拍了拍手上的渣子。";
    const report = auditManuscript(sample);
    expect(report.aiClicheCount).toBe(0);
    expect(report.sensitiveCount).toBe(0);
    expect(report.aiTasteLevel).toBe("clean");
  });

  it("never suggests replacements that themselves trigger AI-cliché or sensitive matches", () => {
    for (const rule of [
      ...BUILTIN_AI_CLICHE_RULES,
      ...BUILTIN_SENSITIVE_RULES
    ]) {
      for (const suggestion of rule.suggestions) {
        if (!suggestion) continue;
        const check = auditManuscript(suggestion);
        expect(
          check.matches,
          `suggestion "${suggestion}" for "${rule.term}" should be clean`
        ).toEqual([]);
      }
    }
  });
});
