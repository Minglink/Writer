import { describe, expect, it } from "vitest";
import { z } from "zod";
import { installZodErrorMap } from "./zod-error-map";
import { ImitationWritingInputSchema } from "./imitation-writing";
import { BrainholeStudioInputSchema } from "./brainhole-studio";

describe("installZodErrorMap", () => {
  it("replaces raw Zod v4 Invalid input messages with localized Chinese reasons", () => {
    installZodErrorMap();

    const tooSmallNumber = ImitationWritingInputSchema.safeParse({
      mode: "short-lead",
      referenceText: "示例导语范文",
      targetWordCount: 50
    });
    expect(tooSmallNumber.success).toBe(false);
    expect(tooSmallNumber.error?.issues[0]?.message).toContain("100");
    expect(tooSmallNumber.error?.issues[0]?.message).not.toBe("Invalid input");

    const validLead300 = ImitationWritingInputSchema.safeParse({
      mode: "short-lead",
      referenceText: "示例导语范文",
      targetWordCount: 300
    });
    expect(validLead300.success).toBe(true);

    const validBrainholeSingle = BrainholeStudioInputSchema.safeParse({
      mode: "anti-trope",
      seedText: "重生回到婚礼当天",
      count: 1
    });
    expect(validBrainholeSingle.success).toBe(true);

    const emptyRequired = z.string().min(1).safeParse("");
    expect(emptyRequired.success).toBe(false);
    expect(emptyRequired.error?.issues[0]?.message).toBe("请填写必填内容。");
  });
});
