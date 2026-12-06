import { describe, expect, it } from "vitest";
import {
  buildAutonomousReference,
  createDefaultAutonomousState,
  isQuotaLimitError
} from "./autonomous-engine";

describe("autonomous-engine", () => {
  it("keeps the active threads and previous chapter handoff in the request when the outline fills the context", () => {
    const outline = "总".repeat(10_000);
    const ledger = "线".repeat(1_800);
    const handoff = "接".repeat(1_500);
    const reference = buildAutonomousReference(outline, ledger, handoff);
    expect(reference.length).toBeLessThanOrEqual(12_000);
    expect(reference.startsWith("总")).toBe(true);
    expect(reference).toContain(ledger);
    expect(reference).toContain(handoff);
    expect(buildAutonomousReference(outline, "", "")).toBe(outline);
  });

  it("detects 429 / quota / rate-limit errors reliably", () => {
    expect(isQuotaLimitError("HTTP 429 Too Many Requests")).toBe(true);
    expect(isQuotaLimitError("当前账号额度已耗尽，请等待 5 小时后重试")).toBe(
      true
    );
    expect(isQuotaLimitError("RESOURCE_EXHAUSTED: quota exceeded")).toBe(true);
    expect(isQuotaLimitError("Network socket hang up")).toBe(false);
  });

  it("initializes sensible defaults for 5-chapter batches", () => {
    const state = createDefaultAutonomousState({
      bookId: "book-1",
      bookTitle: "测试长篇"
    });
    expect(state.config.batchSize).toBe(5);
    expect(state.config.targetWords).toBe(300_000);
    expect(state.config.quotaRetryMinutes).toBe(5);
    expect(state.status).toBe("idle");
  });
});
