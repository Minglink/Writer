import { describe, expect, it } from "vitest";
import type { ExtrasAgentResolvedTaskOf } from "@writer/contracts";
import { PiAgentRuntimeAdapter } from "../../adapter";
import type { AgentRuntimeEvent } from "../../runtime-types";
import { planExtrasRun } from "../run-plan";
import { parseBrainholeStudioResult } from "./brainhole-studio";

const task: ExtrasAgentResolvedTaskOf<"brainhole-studio"> = {
  agentId: "brainhole-studio",
  profile: {
    id: "default",
    name: "脑洞工坊",
    description: "反套路脑洞与同类型爆款导语生成。",
    systemPrompt: ""
  },
  input: {
    jobId: "job-brainhole-1",
    mode: "lead-clone",
    seedText: "结婚三年，他让我替白月光顶罪入狱。",
    count: 1
  }
};

describe("brainholeStudioAgent", () => {
  it("parses JSON ideas cleanly", () => {
    const raw = JSON.stringify({
      mode: "anti-trope",
      ideas: [
        {
          title: "零魔力力王",
          hookLead: "测魔水晶显示零魔力那天，我一巴掌拍碎了三环火球。",
          coreContrast: "零魔力 vs 物理碾压",
          payoffTwist: "院长脑补大音希声特招进核心班",
          whyFresh: "反传统升级打怪",
          tags: ["西幻", "反套路"]
        }
      ]
    });
    const parsed = parseBrainholeStudioResult(raw);
    expect(parsed.ideas[0]?.title).toBe("零魔力力王");

    const rawLiteralMode = JSON.stringify({
      mode: "lead-clone|anti-trope|twist-escalate",
      ideas: [
        {
          title: "断剑典当行",
          hookLead: "他把折断的掌门铁剑押给当铺换了三文铜钱。",
          coreContrast: "掌门信物只值三文",
          payoffTwist: "当铺账房正是前代剑祖",
          whyFresh: "反神兵套路",
          tags: null
        }
      ]
    });
    const parsedCoerced = parseBrainholeStudioResult(
      rawLiteralMode,
      "twist-escalate"
    );
    expect(parsedCoerced.mode).toBe("twist-escalate");
    expect(parsedCoerced.ideas[0]?.tags).toEqual([]);
  });

  it("extracts JSON after leading ## 拆解 seed Markdown without Unexpected token '#' and maps field aliases", () => {
    const rawWithLeadingMarkdown = [
      "## 拆解 seed 与核心爽点分析",
      "- 原文痛点：替罪苦情；",
      "- 创新方向：改为顶级债权反杀（示例结构：{反转机制}）。",
      "",
      "```json",
      JSON.stringify({
        mode: "lead-clone",
        ideas: [
          {
            title: "三年狱期办妥财阀遗嘱",
            lead: "出狱那天前夫甩给我二十万支票，我转头坐进了收购他公司的迈巴赫。",
            contrast: "以为落魄弃妇，实为最大债权人",
            twist: "董事会上神秘资方推门而入正是主角",
            reason: "三句拉满认知差，零内耗降维反杀",
            tags: "追妻反转, 身份错位, 短篇爆款"
          }
        ]
      }),
      "```",
      "",
      "以上方案均可直接开篇。"
    ].join("\n");

    const parsed = parseBrainholeStudioResult(rawWithLeadingMarkdown);
    expect(parsed.ideas).toHaveLength(1);
    expect(parsed.ideas[0]?.hookLead).toContain("迈巴赫");
    expect(parsed.ideas[0]?.coreContrast).toBe("以为落魄弃妇，实为最大债权人");
    expect(parsed.ideas[0]?.payoffTwist).toContain("董事会");
    expect(parsed.ideas[0]?.whyFresh).toContain("降维反杀");
    expect(parsed.ideas[0]?.tags).toEqual(["追妻反转", "身份错位", "短篇爆款"]);

    expect(() =>
      parseBrainholeStudioResult(
        "## 拆解 seed\n没有任何结构化结果，仅输出了散文说明。"
      )
    ).toThrow("模型未按要求返回结构化脑洞方案，请重新生成或更换模型。");

    const unfencedWithUnclosedBracketAndTrailingNote = [
      '## 拆解 seed [第一阶段 · 3" 钩子分析',
      "先破除苦情套路：",
      JSON.stringify({
        mode: "anti-trope",
        ideas: [
          {
            title: "牌位里的死对头老祖",
            lead: "飞升失败后我住进了死对头家族的祖宗牌位。",
            contrast: "宿敌后人每晚跪求显灵",
            twist: "随手乱指挖出本命飞剑",
            reason: "迪化反差喜剧"
          }
        ]
      }),
      '补充备注：推荐标签 {"tag": "修仙脑洞"}'
    ].join("\n");
    const unfencedParsed = parseBrainholeStudioResult(
      unfencedWithUnclosedBracketAndTrailingNote,
      "anti-trope"
    );
    expect(unfencedParsed.ideas).toHaveLength(1);
    expect(unfencedParsed.ideas[0]?.title).toBe("牌位里的死对头老祖");
  });

  it("plans and runs count=1 end-to-end with requiredOutputTool submit_brainhole_ideas", async () => {
    const plan = planExtrasRun({
      runId: "run-brainhole-1",
      spec: { sessionId: "session-brainhole-1", task }
    });
    expect(plan.requiredOutputTool).toBe("submit_brainhole_ideas");
    expect(plan.fauxResponses?.("off")?.length).toBe(2);

    const runtime = new PiAgentRuntimeAdapter({ tokensPerSecond: 0 });
    const events: AgentRuntimeEvent[] = [];
    for await (const ev of runtime.startExtras({
      runId: "run-brainhole-faux",
      spec: { sessionId: "session-brainhole-faux", task }
    })) {
      events.push(ev);
    }

    expect(events.some((e) => e.type === "agent.error")).toBe(false);
    expect(events.some((e) => e.type === "agent.completed")).toBe(true);
    const out = events.find(
      (
        e
      ): e is Extract<
        AgentRuntimeEvent,
        { type: "extras_agent.output_updated" }
      > =>
        e.type === "extras_agent.output_updated" &&
        e.payload.output.kind === "brainhole-studio-result"
    );
    expect(out).toBeDefined();
    if (out?.payload.output.kind === "brainhole-studio-result") {
      expect(out.payload.output.result.ideas).toHaveLength(1);
    }
  });
});
