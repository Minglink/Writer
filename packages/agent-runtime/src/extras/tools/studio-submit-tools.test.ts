import { validateToolArguments, type JsonObject } from "@earendil-works/pi-ai";
import { describe, expect, it } from "vitest";
import {
  buildSubmitBrainholeIdeasTool,
  buildSubmitImitationResultTool,
  buildSubmitTheaterTurnsTool
} from "./studio-submit-tools";

function runThroughToolValidation<
  T extends ReturnType<typeof buildSubmitTheaterTurnsTool>
>(tool: T, rawArgs: unknown) {
  const prepared = tool.prepareArguments
    ? tool.prepareArguments(rawArgs)
    : rawArgs;
  const validated = validateToolArguments(tool, {
    type: "toolCall",
    id: "tc-1",
    name: tool.name,
    arguments: prepared as JsonObject
  });
  return tool.execute("tc-1", validated);
}

describe("studio-submit-tools parameter validation & execution", () => {
  it("normalizes synonym keys, stringified turns, and rejects raw JSON / empty turns in submit_theater_turns", async () => {
    const tool = buildSubmitTheaterTurnsTool({
      target: { agentId: "character-theater", jobId: "job-t1" },
      expectedMode: "roleplay",
      fallbackSpeaker: "林恩"
    });

    expect(JSON.stringify(tool.parameters)).not.toContain('"type":"boolean"');

    const res = await runThroughToolValidation(tool, {
      title: "深夜对质",
      turns: JSON.stringify([
        {
          name: "林恩",
          stageDirection: "推开茶杯",
          subtext: "稳住阵脚",
          content: "执事大人深夜来访，有何贵干？"
        },
        {
          character: "芙蕾雅",
          reply: "把账本交出来。"
        }
      ]),
      summary: "双方信息差拉满。"
    });

    expect(res.details).toMatchObject({
      kind: "extras-agent-output",
      agentId: "character-theater",
      output: {
        kind: "character-theater-result",
        result: {
          mode: "roleplay",
          sceneTitle: "深夜对质",
          turns: [
            {
              speaker: "林恩",
              action: "推开茶杯",
              innerThought: "稳住阵脚",
              dialogue: "执事大人深夜来访，有何贵干？"
            },
            {
              speaker: "芙蕾雅",
              dialogue: "把账本交出来。"
            }
          ],
          insight: "双方信息差拉满。"
        }
      }
    });

    // Over-length dialogue is safely capped instead of failing whole-batch schema validation
    const overLenRes = await runThroughToolValidation(tool, {
      turns: [{ speaker: "林恩", text: "哈".repeat(4_500) }]
    });
    expect(overLenRes.details).toBeDefined();

    // Natural dialogue with square brackets (e.g. LitRPG / stage cues) is preserved
    const bracketRes = await runThroughToolValidation(tool, {
      result: {
        turns: [
          {
            speaker: "林恩",
            content: "面板上跳出 [魔力：0] 的瞬间，全场都安静了。"
          }
        ]
      }
    });
    expect(bracketRes.details).toMatchObject({
      output: {
        kind: "character-theater-result",
        result: {
          turns: [
            {
              speaker: "林恩",
              dialogue: "面板上跳出 [魔力：0] 的瞬间，全场都安静了。"
            }
          ]
        }
      }
    });

    // Missing dialogue / raw JSON code in dialogue rejected with friendly Chinese error
    await expect(
      runThroughToolValidation(tool, {
        turns: [{ speaker: "林恩", content: '{"turns":[{"speaker":"林恩"}]}' }]
      })
    ).rejects.toThrow("submit_theater_turns");
  });

  it("normalizes field aliases, string tags, over-limit counts, and missing fields in submit_brainhole_ideas", async () => {
    const tool = buildSubmitBrainholeIdeasTool({
      target: { agentId: "brainhole-studio", jobId: "job-b1" },
      expectedMode: "anti-trope"
    });

    const res = await runThroughToolValidation(tool, {
      proposals: Array.from({ length: 8 }, (_, idx) => ({
        title: `脑洞 ${idx + 1}`,
        lead: "测魔零刻度那天，我一巴掌拍碎了禁咒法阵。",
        contrast: "零魔力废柴 vs 肉身破万法",
        twist: "全院导师脑补他是隐世法神",
        reason: "反传统苦修流",
        tags: "反套路, 迪化喜剧 / 西幻"
      }))
    });

    expect(res.details).toMatchObject({
      kind: "extras-agent-output",
      agentId: "brainhole-studio",
      output: {
        kind: "brainhole-studio-result",
        result: {
          mode: "anti-trope"
        }
      }
    });
    const output = (
      res.details as {
        output: { result: { ideas: Array<{ tags: string[] }> } };
      }
    ).output;
    expect(output.result.ideas).toHaveLength(6);
    expect(output.result.ideas[0]?.tags).toEqual([
      "反套路",
      "迪化喜剧",
      "西幻"
    ]);

    // Missing required field `hookLead` reports clear Chinese field error
    await expect(
      runThroughToolValidation(tool, {
        ideas: [
          {
            title: "缺导语脑洞",
            coreContrast: "反差",
            payoffTwist: "反转",
            whyFresh: "亮点"
          }
        ]
      })
    ).rejects.toThrow("hookLead");
  });

  it("normalizes short-lead fields and rejects empty content in submit_imitation_result", async () => {
    const tool = buildSubmitImitationResultTool({
      target: { agentId: "imitation-writing", jobId: "job-i1" },
      expectedMode: "short-lead"
    });

    const serializedSchema = JSON.stringify(tool.parameters);
    expect(serializedSchema).not.toContain("patternProperties");
    expect(serializedSchema).toContain("outlineChapters");

    const res = await runThroughToolValidation(tool, {
      data: {
        chapterTitle: "三枚铜币买下皇室母机",
        design: "1. 世界观换皮\n2. 钩子前置",
        hookLead: "解约那天，我花三枚铜币买走了工坊角落生锈的初代母机。",
        expansionOutline: [
          "第一幕：当众解约",
          "第二幕：皇室求购",
          "第三幕：博览会打脸"
        ],
        styleRules: "短句高反差，前三句必见冲突。"
      }
    });

    expect(res.details).toMatchObject({
      kind: "extras-agent-output",
      agentId: "imitation-writing",
      output: {
        kind: "imitation-writing-result",
        result: {
          mode: "short-lead",
          title: "三枚铜币买下皇室母机",
          adaptationDesign: ["1. 世界观换皮", "2. 钩子前置"],
          content: "解约那天，我花三枚铜币买走了工坊角落生锈的初代母机。",
          leadExpansionOutline:
            "第一幕：当众解约\n第二幕：皇室求购\n第三幕：博览会打脸",
          styleSummary: "短句高反差，前三句必见冲突。"
        }
      }
    });

    await expect(
      runThroughToolValidation(tool, {
        title: "空正文",
        content: "   "
      })
    ).rejects.toThrow("submit_imitation_result");
  });
});
