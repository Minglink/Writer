import { describe, expect, it } from "vitest";
import {
  CloudExpertGatewayRuntimeConfigSchema,
  CloudExpertRefSchema,
  EXPERT_MARKET_PRICING_FILTERS,
  ExpertMarketDetailSchema,
  ExpertMarketListFilterSchema,
  ExpertMarketSummarySchema
} from "./expert-market";
import { EXPERT_MARKET_PRICING_FILTERS as RENDERER_PRICING_FILTERS } from "./renderer";

describe("expert-market contracts", () => {
  it("parses legacy ExpertMarketSummary, ExpertMarketDetail, and CloudExpertRef payloads with free/attribution defaults", () => {
    const legacySummary = ExpertMarketSummarySchema.parse({
      id: "exp_1",
      slug: "legacy-expert",
      title: "旧版专家"
    });
    expect(legacySummary.isFree).toBe(false);
    expect(legacySummary.sourceRepoUrl).toBe("");
    expect(legacySummary.sourceLicense).toBe("");
    expect(legacySummary.sourceAuthor).toBe("");
    expect(legacySummary.sourceFileUrl).toBe("");

    const detailWithAttribution = ExpertMarketDetailSchema.parse({
      id: "exp_2",
      slug: "free-oss-expert",
      title: "开源写作技能",
      isFree: true,
      sourceRepoUrl: "https://example.test/org/writing-skills",
      sourceLicense: "MIT",
      sourceAuthor: "example-author",
      sourceFileUrl:
        "https://example.test/org/writing-skills/blob/main/SKILL.md"
    });
    expect(detailWithAttribution.isFree).toBe(true);
    expect(detailWithAttribution.sourceRepoUrl).toBe(
      "https://example.test/org/writing-skills"
    );
    expect(detailWithAttribution.sourceLicense).toBe("MIT");
    expect(detailWithAttribution.sourceAuthor).toBe("example-author");
    expect(detailWithAttribution.sourceFileUrl).toContain("SKILL.md");

    const legacyRef = CloudExpertRefSchema.parse({
      expertId: "exp_1",
      expertTitle: "旧版专家"
    });
    expect(legacyRef.isFree).toBeUndefined();

    const freeRef = CloudExpertRefSchema.parse({
      expertId: "exp_2",
      expertTitle: "开源写作技能",
      isFree: true
    });
    expect(freeRef.isFree).toBe(true);
  });

  it("supports keyless free CloudExpertGatewayRuntimeConfig while validating keyCode length when provided", () => {
    const keylessConfig = CloudExpertGatewayRuntimeConfigSchema.parse({
      baseUrl: "https://market.example.test",
      expertId: "exp_free_1",
      expertTitle: "免费写作助手",
      isFree: true,
      deviceId: "device_1234"
    });
    expect(keylessConfig.keyCode).toBeUndefined();
    expect(keylessConfig.isFree).toBe(true);

    const keyedConfig = CloudExpertGatewayRuntimeConfigSchema.parse({
      baseUrl: "https://market.example.test",
      expertId: "exp_paid_1",
      expertTitle: "付费写作助手",
      keyCode: "WEXP-1234-5678",
      isFree: false,
      deviceId: "device_1234"
    });
    expect(keyedConfig.keyCode).toBe("WEXP-1234-5678");

    expect(
      CloudExpertGatewayRuntimeConfigSchema.safeParse({
        baseUrl: "https://market.example.test",
        expertId: "exp_paid_1",
        expertTitle: "付费写作助手",
        keyCode: "short",
        deviceId: "device_1234"
      }).success
    ).toBe(false);
  });

  it("validates pricing filter values and matches renderer exports", () => {
    expect(RENDERER_PRICING_FILTERS).toEqual(EXPERT_MARKET_PRICING_FILTERS);
    expect(EXPERT_MARKET_PRICING_FILTERS).toEqual(["all", "free", "paid"]);

    for (const pricing of ["all", "free", "paid"] as const) {
      expect(ExpertMarketListFilterSchema.parse({ pricing }).pricing).toBe(
        pricing
      );
    }
    expect(
      ExpertMarketListFilterSchema.safeParse({ pricing: "trial" }).success
    ).toBe(false);
  });
});
