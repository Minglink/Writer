import { describe, expect, it } from "vitest";
import type { ExtrasAgentResolvedTaskOf } from "@writer/contracts";
import { PiAgentRuntimeAdapter } from "../../adapter";
import type { AgentRuntimeEvent } from "../../runtime-types";
import { planExtrasRun } from "../run-plan";
import {
  imitationWritingAgent,
  parseImitationWritingResult
} from "./imitation-writing";

const shortTask: ExtrasAgentResolvedTaskOf<"imitation-writing"> = {
  agentId: "imitation-writing",
  profile: {
    id: "default",
    name: "仿写 3.0",
    description: "深层拆解与换皮重写。",
    systemPrompt: ""
  },
  input: {
    jobId: "job-imitation-1",
    mode: "short-rewrite",
    referenceText: "参考小说正文内容。",
    direction: "现代高武改写为西幻魔导学院",
    targetWordCount: 2500
  }
};

describe("imitationWritingAgent", () => {
  it("parses fenced JSON result cleanly including leading Markdown analysis", () => {
    const raw = [
      "## 九维拆解与改编构思",
      "- 原文节奏：高密短句",
      "",
      "```json",
      JSON.stringify({
        mode: "short-rewrite",
        adaptationDesign: ["世界观重构：现代改西幻。"],
        title: "新篇",
        content: "全新正文。"
      }),
      "```"
    ].join("\n");

    const parsed = parseImitationWritingResult(raw, "short-rewrite");
    expect(parsed.mode).toBe("short-rewrite");
    expect(parsed.title).toBe("新篇");
    expect(parsed.content).toBe("全新正文。");
  });

  it("plans a valid extras run with requiredOutputTool submit_imitation_result and word-count bounds", () => {
    const plan = planExtrasRun({
      runId: "run-imitation-1",
      spec: {
        sessionId: "session-imitation-1",
        task: shortTask
      }
    });

    expect(plan.requiredOutputTool).toBe("submit_imitation_result");
    expect(plan.fauxResponses).toBeDefined();
    const faux = plan.fauxResponses?.("off") ?? [];
    expect(faux.length).toBe(2);
    expect(plan.portableToolSchemaProfile).toBe("writing-workspace");

    const userPrompt = imitationWritingAgent.userMessage(shortTask);
    expect(userPrompt).toContain("15%");
    expect(userPrompt).toContain("2500");
  });

  it("supports short-lead mode with targetWordCount=300, leadExpansionOutline, and styleSummary", async () => {
    const leadTask: ExtrasAgentResolvedTaskOf<"imitation-writing"> = {
      ...shortTask,
      input: {
        jobId: "job-short-lead-1",
        mode: "short-lead",
        referenceText: "退婚当天他撕毁婚书觉醒因果词条。",
        direction: "改为蒸汽朋克机械工坊解约现场",
        targetWordCount: 300
      }
    };

    const prompt = imitationWritingAgent.userMessage(leadTask);
    expect(prompt).toContain("short-lead");
    expect(prompt).toContain("150–500");
    expect(prompt).toContain("leadExpansionOutline");
    expect(prompt).toContain("styleSummary");

    const runtime = new PiAgentRuntimeAdapter({ tokensPerSecond: 0 });
    const events: AgentRuntimeEvent[] = [];
    for await (const ev of runtime.startExtras({
      runId: "run-short-lead-faux",
      spec: { sessionId: "session-short-lead-faux", task: leadTask }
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
        e.payload.output.kind === "imitation-writing-result"
    );
    expect(out).toBeDefined();
    if (out?.payload.output.kind === "imitation-writing-result") {
      expect(out.payload.output.result.mode).toBe("short-lead");
      expect(out.payload.output.result.leadExpansionOutline).toContain(
        "第一幕"
      );
      expect(out.payload.output.result.styleSummary).toBeTruthy();
      expect(out.payload.output.result.content.length).toBeGreaterThan(80);
    }
  });

  it("strips <think> reasoning blocks and preserves task mode in finalOutput and faux", () => {
    const rawWithThink = [
      '<think>Let us draft {"mode": "invalid_example"} first.</think>',
      JSON.stringify({
        adaptationDesign: ["长篇开篇重构"],
        title: "第1章 新篇",
        content: "正式开篇正文。",
        pivotPlan: "无此模式需要规划",
        styleSummary: null
      })
    ].join("\n");

    const parsed = parseImitationWritingResult(rawWithThink, "long-opening");
    expect(parsed.mode).toBe("long-opening");
    expect(parsed.title).toBe("第1章 新篇");
    expect(parsed.content).toBe("正式开篇正文。");
    expect(parsed.pivotPlan).toBeUndefined();

    const pivotTask: ExtrasAgentResolvedTaskOf<"imitation-writing"> = {
      ...shortTask,
      input: {
        jobId: "job-pivot-1",
        mode: "long-pivot-outline",
        referenceText: "参考文本",
        pivotIdea: "无魔力纯物理流"
      }
    };
    const pivotPlan = planExtrasRun({
      runId: "run-pivot-1",
      spec: {
        sessionId: "session-pivot-1",
        task: pivotTask
      }
    });
    const pivotFaux = JSON.stringify(pivotPlan.fauxResponses?.("off") ?? []);
    expect(pivotFaux).toContain("long-pivot-outline");
    expect(pivotFaux).toContain("pivotPlan");
  });

  it("recovers full chapter prose when local models emit unescaped dialogue quotes or alias keys", () => {
    const rawUnescapedQuotes =
      '{"mode":"long-opening","title":"第1章 残铁微光","adaptationDesign":["重构世界观"],"content":"寒风掠过黑市铁廊，陆沉低声喝道："别碰那块核心！"身后的机械猎犬猛然扑出，火花沿着锈蚀甲板一路炸开，映亮了整条地下暗河的轮廓。","chapterNumber":1}';
    const recovered = parseImitationWritingResult(
      rawUnescapedQuotes,
      "long-opening"
    );
    expect(recovered.content).toContain("别碰那块核心！");
    expect(recovered.content).toContain("映亮了整条地下暗河的轮廓。");

    const rawAlias = JSON.stringify({
      mode: "long-opening",
      title: "第2章 暗河",
      chapterContent: "沿着暗河下行三百步，石壁浮现古老刻痕。"
    });
    const aliasParsed = parseImitationWritingResult(rawAlias, "long-opening");
    expect(aliasParsed.content).toBe("沿着暗河下行三百步，石壁浮现古老刻痕。");

    expect(() =>
      parseImitationWritingResult('{"brokenJson":', "short-lead")
    ).toThrow("模型未返回有效的仿写结构化结果，请重试或更换模型。");

    const markdownPlusBrokenJson = [
      "## 拆解构思",
      "1. 将现代都市背景彻底置换为蒸汽朋克齿轮工坊，保留前三句高密度身份反差与打脸钩子；",
      "2. 严格规避任何连续七字重合片段。",
      "",
      '{"mode":"short-lead","broken":'
    ].join("\n");
    expect(() =>
      parseImitationWritingResult(markdownPlusBrokenJson, "short-lead")
    ).toThrow("模型未返回有效的仿写结构化结果，请重试或更换模型。");

    expect(() =>
      parseImitationWritingResult(
        "## 错误说明\n抱歉，当前模型连接超时，未能生成完整的原创转向大纲结构，请稍后重新尝试请求。",
        "long-pivot-outline"
      )
    ).toThrow("模型未返回有效的仿写结构化结果，请重试或更换模型。");
  });
});
