import { describe, expect, it } from "vitest";
import { countDocumentCharacters } from "../utils/bookImageText";

describe("editor character-count hot path", () => {
  it("full 60k recount stays under the previous candidate typing budget", () => {
    const prose = "测".repeat(60_000);
    const samples: number[] = [];
    for (let i = 0; i < 24; i += 1) {
      const started = performance.now();
      countDocumentCharacters(prose);
      samples.push(performance.now() - started);
    }
    samples.sort((a, b) => a - b);
    const p95 = samples[Math.floor(samples.length * 0.95)] ?? samples.at(-1)!;
    // Candidate short typing→frame P95 was 2.10ms; a lone recount must stay well under that.
    expect(p95).toBeLessThan(2);
  });
});
