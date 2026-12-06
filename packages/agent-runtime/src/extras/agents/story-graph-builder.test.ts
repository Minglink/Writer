import { describe, expect, it } from "vitest";
import { validateToolArguments, type JsonObject } from "@earendil-works/pi-ai";
import type { ExtrasAgentResolvedTaskOf } from "@writer/contracts";
import {
  resolveTaskAgent,
  runFauxExtras,
  toolNamed
} from "../extras.test-support";
import { isExtrasAgentOutputDetails } from "../output";
import { longProjectRuntime, shortProjectRuntime } from "./chat.test-support";
import { parseStoryGraphBuilderOutput } from "./story-graph-builder";

function makeLongGraphTask(
  jobId = "job-graph-long-1"
): ExtrasAgentResolvedTaskOf<"story-graph-builder"> {
  return {
    agentId: "story-graph-builder",
    profile: {
      id: "default",
      name: "剧情与人物图谱构建",
      description: "测试档案",
      systemPrompt: "优先关注阵营暗线。"
    },
    input: {
      jobId,
      project: { projectType: "long", projectId: "long-a" },
      focusHint: "重点梳理师徒暗战与伏笔闭环",
      projectRuntime: longProjectRuntime()
    }
  };
}

function makeShortGraphTask(
  jobId = "job-graph-short-1"
): ExtrasAgentResolvedTaskOf<"story-graph-builder"> {
  return {
    agentId: "story-graph-builder",
    profile: {
      id: "default",
      name: "剧情与人物图谱构建",
      description: "测试档案",
      systemPrompt: ""
    },
    input: {
      jobId,
      project: { projectType: "short", projectId: "short-a" },
      projectRuntime: shortProjectRuntime()
    }
  };
}

describe("storyGraphBuilderAgent", () => {
  it("mounts read-only project tools plus submit_story_graph for both long and short books", () => {
    const longAgent = resolveTaskAgent(makeLongGraphTask());
    expect(longAgent.systemPrompt).toContain("【故事图谱构建运行边界】");
    expect(longAgent.systemPrompt).toContain("拒绝假星型连线");
    expect(longAgent.requiredOutputTool).toBe("submit_story_graph");
    expect(longAgent.tools().map((t) => t.name)).toEqual([
      "list",
      "read",
      "submit_story_graph"
    ]);

    const shortAgent = resolveTaskAgent(makeShortGraphTask());
    const shortToolNames = shortAgent.tools().map((t) => t.name);
    expect(shortToolNames).toContain("list_workspace_content");
    expect(shortToolNames).toContain("read_character");
    expect(shortToolNames).toContain("submit_story_graph");
  });

  it("repairs misplaced/aliased tool arguments and validates item limits & missing fields", async () => {
    const agent = resolveTaskAgent(makeLongGraphTask("job-graph-validate"));
    const submitTool = toolNamed(agent.tools(), "submit_story_graph");

    // 1. Misplaced/aliased fields + stringified JSON + omitted optional collections
    const rawAliased = JSON.stringify({
      graph: {
        nodes: [
          {
            name: "林恩",
            type: "主角",
            role: "平民学徒",
            profile: "零魔力纯力量加点"
          },
          {
            name: "芙蕾雅",
            type: "人物",
            role: "风纪执事",
            description: "高傲理性但极易脑补"
          },
          {
            title: "银月魔导学院",
            category: "势力",
            summary: "帝国最高魔法学府"
          }
        ],
        links: [
          {
            source: "林恩",
            target: "芙蕾雅",
            relation: "迪化怀疑",
            note: "把纯肉身怪力当成失落禁咒"
          }
        ],
        overview: "双核反差关系网"
      }
    });

    const prepared = submitTool.prepareArguments!(rawAliased) as JsonObject;
    const validatedArgs = validateToolArguments(submitTool, {
      type: "toolCall",
      id: "call_1",
      name: "submit_story_graph",
      arguments: prepared
    });
    const res = await submitTool.execute("call_1", validatedArgs);
    expect(isExtrasAgentOutputDetails(res.details)).toBe(true);
    const details = res.details as {
      output: {
        kind: string;
        result: {
          nodes: Array<{ id: string; kind: string }>;
          edges: Array<{ from: string; to: string; label: string }>;
        };
      };
    };
    expect(details.output.kind).toBe("story-graph-builder-result");
    expect(details.output.result.nodes).toHaveLength(3);
    expect(details.output.result.nodes[2]?.kind).toBe("faction");
    expect(details.output.result.edges[0]?.label).toBe("迪化怀疑");

    // 2. Over-limit item checked at execute layer with concise path message
    const agentOverLimit = resolveTaskAgent(
      makeLongGraphTask("job-graph-over")
    );
    const overTool = toolNamed(agentOverLimit.tools(), "submit_story_graph");
    const preppedOver = overTool.prepareArguments!({
      nodes: [
        {
          id: "n1",
          label: "超长设定角色",
          kind: "character",
          detail: "设".repeat(1_700)
        }
      ]
    }) as JsonObject;
    const validatedOver = validateToolArguments(overTool, {
      type: "toolCall",
      id: "call_over",
      name: "submit_story_graph",
      arguments: preppedOver
    });
    await expect(overTool.execute("call_over", validatedOver)).rejects.toThrow(
      /nodes\.0\.detail/
    );

    // 3. Truly omitted required fields pass validateToolArguments via prepareArguments and report concise path in execute
    const agentMissing = resolveTaskAgent(
      makeLongGraphTask("job-graph-missing")
    );
    const missingTool = toolNamed(agentMissing.tools(), "submit_story_graph");
    const preppedMissing = missingTool.prepareArguments!({
      nodes: [{ id: "n1", kind: "character" }],
      edges: [{ id: "e1", from: "n1", to: "non_existent" }]
    }) as JsonObject;
    const validatedMissing = validateToolArguments(missingTool, {
      type: "toolCall",
      id: "call_missing",
      name: "submit_story_graph",
      arguments: preppedMissing
    });
    await expect(
      missingTool.execute("call_missing", validatedMissing)
    ).rejects.toThrow(/nodes\.0\.label/);
  });

  it("supports balanced JSON extraction fallback even with inline {braces} in prose and multiple code fences", () => {
    const wrapped = [
      "<think>正在分析角色之间的真实互动，包含 {花括号} 干扰</think>",
      "我已核对 {沈砚} 与 {裴玄度} 的暗线，先附上要点草稿：",
      "```markdown",
      "- 沈砚 -> 裴玄度：师徒暗战",
      "```",
      "以下是提炼完成的故事图谱结果：",
      "```json",
      JSON.stringify({
        nodes: [
          {
            id: "c1",
            label: "沈砚",
            kind: "character",
            subtitle: "守夜司暗桩",
            detail: "口头禅“{先记一笔}”，实则步步设局。"
          },
          {
            id: "f1",
            label: "伏笔：断印",
            kind: "foreshadowing",
            detail: "指向十年前封档手令。"
          }
        ],
        edges: [{ id: "e1", from: "f1", to: "c1", label: "追查真相" }],
        summary: "测试平衡 JSON 提取"
      }),
      "```",
      "以上已完成。"
    ].join("\n");

    const parsed = parseStoryGraphBuilderOutput(wrapped);
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.edges[0]?.label).toBe("追查真相");

    const unfencedWithInlineBraces = `梳理完 {林恩} 与 {芙蕾雅} 的互动后，输出 JSON：\n${JSON.stringify(
      {
        nodes: [{ id: "n1", label: "林恩", kind: "character" }],
        edges: []
      }
    )}`;
    expect(
      parseStoryGraphBuilderOutput(unfencedWithInlineBraces).nodes[0]?.label
    ).toBe("林恩");
  });

  it("completes end-to-end on Faux runtime without errors", async () => {
    const events = await runFauxExtras(makeLongGraphTask("job-graph-faux"));
    expect(events.some((e) => e.type === "agent.error")).toBe(false);
    expect(events.some((e) => e.type === "agent.completed")).toBe(true);
    const outputs = events.filter(
      (e) => e.type === "extras_agent.output_updated"
    );
    expect(outputs.length).toBeGreaterThanOrEqual(1);
    const first = outputs[0];
    expect(
      first?.type === "extras_agent.output_updated" &&
        first.payload.output.kind === "story-graph-builder-result"
    ).toBe(true);
  });
});
