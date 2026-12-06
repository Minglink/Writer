import { describe, expect, it } from "vitest";
import {
  BrainholeStudioInputSchema,
  BrainholeStudioResultSchema
} from "./brainhole-studio";

describe("brainhole-studio contracts", () => {
  it("validates brainhole input and structured idea cards", () => {
    const input = BrainholeStudioInputSchema.parse({
      mode: "lead-clone",
      seedText:
        "结婚三年，老公为了白月光让我顶罪入狱，出狱那天他跪在雨里求我回头。",
      genreHint: "短篇追妻/反转",
      count: 4
    });
    expect(input.count).toBe(4);

    const result = BrainholeStudioResultSchema.parse({
      mode: "lead-clone",
      ideas: [
        {
          title: "我替他坐了三年牢，顺手把狱友发展成了他甲方",
          hookLead:
            "出狱那天，前夫开着迈巴赫停在铁门外，递给我一张五十万的支票说别再纠缠。我没接，而是转身拉开了后面那辆劳斯莱斯的车门。",
          coreContrast:
            "前夫以为她在底层熬废了，实际她在狱中帮顶级财阀老太太治好了旧疾",
          payoffTwist:
            "前夫公司生死存亡的并购案，签字桌对面坐着的正是刚出狱的她",
          whyFresh: "抛弃苦情卖惨和哭着求公道，直接用顶级资源错位碾压",
          tags: ["追妻反转", "身份错位", "爽文"]
        }
      ]
    });
    expect(result.ideas[0]?.tags.length).toBe(3);
  });
});
