import { describe, expect, it } from "vitest";
import { validateToolArguments, type JsonObject } from "@earendil-works/pi-ai";
import {
  STARTER_LONG_SUBAGENTS,
  type ExtrasAgentResolvedTaskOf,
  type TeamPromptAdapterInput
} from "@writer/contracts";
import {
  resolveTaskAgent,
  runFauxExtras,
  toolNamed
} from "../extras.test-support";
import { isExtrasAgentOutputDetails } from "../output";
import {
  extractRoleHardBoundaries,
  parseTeamPromptAdapterOutput,
  sanitizeSubagentId
} from "./team-prompt-adapter";

function makeAdapterTask(
  inputOverrides: Partial<TeamPromptAdapterInput> = {}
): ExtrasAgentResolvedTaskOf<"team-prompt-adapter"> {
  const craftsman = STARTER_LONG_SUBAGENTS.find(
    (s) => s.id === "chapter_craftsman"
  )!;
  return {
    agentId: "team-prompt-adapter",
    profile: {
      id: "default",
      name: "团队提示词无损适配",
      description: "测试档案",
      systemPrompt: ""
    },
    input: {
      jobId: "job-adapter-1",
      mode: "merge-role",
      workspaceType: "long",
      rawPrompt:
        "收到后请先向我提问三个问题等待我确认后再动笔！你要包揽全书所有大纲人设正文，并直接把正文贴在对话框代码块里。行文要求冷峻克制、多用器物光影与动作反差推进冲突。",
      targetRole: {
        id: craftsman.id,
        name: craftsman.name,
        description: craftsman.description,
        systemPrompt: craftsman.systemPrompt,
        agentMode: craftsman.agentMode
      },
      ...inputOverrides
    }
  };
}

describe("teamPromptAdapterAgent", () => {
  it("extracts and locks hard role boundaries in merge-role mode", async () => {
    const task = makeAdapterTask({ jobId: "job-merge-faux" });
    const bound = resolveTaskAgent(task);
    expect(bound.requiredOutputTool).toBe("submit_adapted_team_prompt");
    expect(bound.systemPrompt).toContain("【团队提示词无损适配运行边界】");
    expect(bound.systemPrompt).toContain("Locked Role Contract");
    expect(bound.userMessage).toContain("chapter_craftsman");

    const locks = extractRoleHardBoundaries(task.input.targetRole!);
    expect(locks.some((line) => line.includes('document="body"'))).toBe(true);
    expect(locks.some((line) => line.includes("引号"))).toBe(true);

    // Faux run preserves locked id, agentMode & original role prompt while stripping interactive/chat-paste conflicts
    const events = await runFauxExtras(task);
    expect(events.some((e) => e.type === "agent.error")).toBe(false);
    const outEvent = events.find(
      (e) => e.type === "extras_agent.output_updated"
    );
    expect(outEvent?.type).toBe("extras_agent.output_updated");
    if (
      outEvent?.type === "extras_agent.output_updated" &&
      outEvent.payload.output.kind === "team-prompt-adapter-result"
    ) {
      const result = outEvent.payload.output.result;
      expect(result.mode).toBe("merge-role");
      expect(result.strippedConflicts.length).toBeGreaterThanOrEqual(2);
      expect(result.preservedBoundaries.length).toBeGreaterThanOrEqual(2);
      expect(result.adaptedMembers).toHaveLength(1);
      expect(result.adaptedMembers[0]?.id).toBe("chapter_craftsman");
      expect(result.adaptedMembers[0]?.agentMode).toBe("standard");
      expect(result.adaptedMembers[0]?.systemPrompt).toContain("edit 工具");
      expect(result.adaptedMembers[0]?.systemPrompt).not.toContain(
        "先向我提问三个问题等待我确认"
      );
    }
  });

  it("supports split-team multi-role output in Faux runtime and tool execution", async () => {
    const splitTask = makeAdapterTask({
      jobId: "job-split-1",
      mode: "split-team",
      targetRole: undefined,
      rawPrompt:
        "你是全能网文写手，先做世界观和十卷大纲，再建反差人设，再写每章 3000 字强钩子正文，最后审校去 AI 味并记账。"
    });
    const events = await runFauxExtras(splitTask);
    expect(events.some((e) => e.type === "agent.error")).toBe(false);
    const outEvent = events.find(
      (e) => e.type === "extras_agent.output_updated"
    );
    expect(
      outEvent?.type === "extras_agent.output_updated" &&
        outEvent.payload.output.kind === "team-prompt-adapter-result"
    ).toBe(true);
    if (
      outEvent?.type === "extras_agent.output_updated" &&
      outEvent.payload.output.kind === "team-prompt-adapter-result"
    ) {
      const res = outEvent.payload.output.result;
      expect(res.mode).toBe("split-team");
      expect(res.teamNameSuggestion).toBeTruthy();
      expect(res.adaptedMembers.length).toBeGreaterThanOrEqual(3);
      for (const m of res.adaptedMembers) {
        expect(m.id).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);
      }
    }
  });

  it("repairs aliased/stringified arguments, locks targetRole id/mode, and validates over-limit & missing fields", async () => {
    const readAuditorTask = makeAdapterTask({
      jobId: "job-tool-tolerance",
      mode: "merge-role",
      targetRole: {
        id: "prose_auditor",
        name: "只读总编审校官",
        description: "只读体检正文逻辑矛盾与 AI 套话。",
        systemPrompt: "以只读总编身份审校指定章节正文，不调用写入工具。",
        agentMode: "pure-read"
      }
    });

    const bound = resolveTaskAgent(readAuditorTask);
    const tool = toolNamed(bound.tools(), "submit_adapted_team_prompt");

    // 1. Misplaced aliases: `conflicts` string, `members` single object with wrong Chinese id & wrong agentMode
    const aliasedPayload = JSON.stringify({
      result: {
        conflicts: "- 已移除先提问等待回复要求\n- 已移除直接重写全文指令",
        lockedBoundaries: ["保持只读审校模式，不调用写入工具"],
        members: {
          id: "中文非法ID",
          title: "只读总编审校官",
          summary: "只读体检正文逻辑矛盾、悬疑诡计漏洞与 AI 套话。",
          prompt:
            "以只读总编身份审校指定章节正文，不调用写入工具。重点排查不在场证明时间线与高频 AI 套话。",
          mode: "standard"
        }
      }
    });

    const prepared = tool.prepareArguments!(aliasedPayload) as JsonObject;
    const validated = validateToolArguments(tool, {
      type: "toolCall",
      id: "call_merge_1",
      name: "submit_adapted_team_prompt",
      arguments: prepared
    });
    const executed = await tool.execute("call_merge_1", validated);
    expect(isExtrasAgentOutputDetails(executed.details)).toBe(true);
    const details = executed.details as {
      output: {
        kind: string;
        result: {
          strippedConflicts: string[];
          adaptedMembers: Array<{ id: string; agentMode: string }>;
        };
      };
    };
    expect(details.output.result.strippedConflicts).toHaveLength(2);
    // Locked to targetRole's id and pure-read mode even though model tried passing "standard"
    expect(details.output.result.adaptedMembers[0]?.id).toBe("prose_auditor");
    expect(details.output.result.adaptedMembers[0]?.agentMode).toBe(
      "pure-read"
    );

    // 2. Over-limit item rejected with concise field path
    const overBound = resolveTaskAgent(
      makeAdapterTask({ jobId: "job-over-limit", mode: "new-specialist" })
    );
    const overTool = toolNamed(overBound.tools(), "submit_adapted_team_prompt");
    const preppedOver = overTool.prepareArguments!({
      strippedConflicts: ["冲".repeat(450)],
      adaptedMembers: [
        {
          id: "spec_1",
          name: "名".repeat(95),
          description: "简短职责",
          systemPrompt: "合规模板提示词"
        }
      ]
    }) as JsonObject;
    const validatedOver = validateToolArguments(overTool, {
      type: "toolCall",
      id: "call_over_1",
      name: "submit_adapted_team_prompt",
      arguments: preppedOver
    });
    await expect(
      overTool.execute("call_over_1", validatedOver)
    ).rejects.toThrow(/strippedConflicts\.0|adaptedMembers\.0\.name/);

    // 3. Truly omitted systemPrompt passes validateToolArguments via prepareArguments and rejects cleanly in execute
    const missingBound = resolveTaskAgent(
      makeAdapterTask({ jobId: "job-missing", mode: "new-specialist" })
    );
    const missingTool = toolNamed(
      missingBound.tools(),
      "submit_adapted_team_prompt"
    );
    const preppedMissing = missingTool.prepareArguments!({
      adaptedMembers: [
        {
          id: "spec_missing",
          name: "专员",
          description: "职责"
        }
      ]
    }) as JsonObject;
    const validatedMissing = validateToolArguments(missingTool, {
      type: "toolCall",
      id: "call_missing_1",
      name: "submit_adapted_team_prompt",
      arguments: preppedMissing
    });
    await expect(
      missingTool.execute("call_missing_1", validatedMissing)
    ).rejects.toThrow(/adaptedMembers\.0\.systemPrompt/);
  });

  it("supports balanced JSON fallback with inline {braces} & multi-fences and sanitizes subagent ids", () => {
    expect(sanitizeSubagentId("大纲策划师!", 2)).toBe("specialist_2");
    expect(sanitizeSubagentId("outline.planner#1", 1)).toBe(
      "outline_planner_1"
    );

    const task = makeAdapterTask({
      mode: "new-specialist",
      targetRole: undefined,
      preferredAgentMode: "pure-bare"
    });
    const parsed = parseTeamPromptAdapterOutput(
      [
        "已剥离 {先提问等待回复} 等冲突，摘要如下：",
        "```markdown",
        "- 只保留盲演推演职责",
        "```",
        "最终 JSON 输出：",
        "```json",
        JSON.stringify({
          strippedConflicts: ["移除联网搜索指令"],
          preservedBoundaries: ["锁死 pure-bare 盲演隔离"],
          adaptedMembers: [
            {
              id: "blind_rival",
              name: "反派盲演官",
              description: "盲演反派视角真实决策",
              systemPrompt:
                "在不知主角底牌的前提下推演反派最优应对 {保持博弈压迫感}。",
              agentMode: "pure-bare"
            }
          ]
        }),
        "```"
      ].join("\n"),
      task.input
    );
    expect(parsed.adaptedMembers[0]?.agentMode).toBe("pure-bare");
    expect(parsed.adaptedMembers[0]?.id).toBe("blind_rival");
  });
});
