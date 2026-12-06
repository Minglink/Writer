import { describe, expect, it } from "vitest";
import {
  assertCharacterTheaterBudget,
  CharacterTheaterInputSchema,
  CharacterTheaterResultSchema
} from "./character-theater";

describe("character-theater contracts", () => {
  it("parses monologue, roleplay, and mini-theater inputs and outputs", () => {
    const input = CharacterTheaterInputSchema.parse({
      mode: "roleplay",
      bookTitle: "银月魔导学院",
      characters: [
        {
          id: "c1",
          name: "林恩",
          role: "主角",
          persona: "表面高冷面瘫，内心疯狂吐槽的平民学徒"
        },
        {
          id: "c2",
          name: "芙蕾雅",
          role: "风纪执事",
          persona: "高傲理性的公爵之女，容易过度脑补"
        }
      ],
      directorMessage: "两人在魔药课上撞见林恩用坩埚煮火锅，展开对质。",
      turnCount: 4,
      includeInnerThought: true
    });
    expect(input.characters.length).toBe(2);

    const result = CharacterTheaterResultSchema.parse({
      mode: "roleplay",
      sceneTitle: "魔药课上的炼金火锅",
      turns: [
        {
          speaker: "芙蕾雅",
          action: "皱眉停在炼金台前，银色长发微微晃动",
          innerThought:
            "他竟敢在秘银坩埚里熬煮不明红油，莫非是失传的火系禁术？",
          dialogue: "林恩，请你立刻解释，坩埚里翻滚的究竟是什么魔药？"
        }
      ],
      insight: "芙蕾雅对林恩的误解加深，喜剧张力来自信息差。"
    });
    expect(result.turns[0]?.speaker).toBe("芙蕾雅");
  });

  it("rejects oversized context budgets", () => {
    expect(() =>
      assertCharacterTheaterBudget(
        {
          mode: "monologue",
          characters: [{ id: "c1", name: "林恩", persona: "甲".repeat(2500) }],
          worldContext: "乙".repeat(5500),
          directorMessage: "说说你的真实想法。"
        },
        { systemPrompt: "" },
        { contextWindow: 6_000, maxTokens: 4_096 }
      )
    ).toThrow(/上下文容量/);
  });

  it("ignores Main-injected projectRuntime metadata and caps output reserve in budget checks", () => {
    expect(() =>
      assertCharacterTheaterBudget(
        {
          mode: "monologue",
          characters: [
            { id: "c1", name: "宋戈", persona: "剑祖设定".repeat(400) }
          ],
          worldContext: "世界观".repeat(300),
          directorMessage: "你知不知道现在剧情发展到哪一步了",
          projectRuntime: { hugeIndexBlob: "x".repeat(200_000) }
        },
        { systemPrompt: "系统提示词" },
        { contextWindow: 128_000, maxTokens: 128_000 }
      )
    ).not.toThrow();
  });
});
