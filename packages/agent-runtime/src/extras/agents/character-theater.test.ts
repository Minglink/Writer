import { describe, expect, it } from "vitest";
import type {
  ChatAssistantProjectRuntimeSnapshot,
  ExtrasAgentResolvedTaskOf
} from "@writer/contracts";
import { PiAgentRuntimeAdapter } from "../../adapter";
import type { AgentRuntimeEvent } from "../../runtime-types";
import { planExtrasRun } from "../run-plan";
import {
  characterTheaterAgent,
  parseCharacterTheaterResult
} from "./character-theater";

const task: ExtrasAgentResolvedTaskOf<"character-theater"> = {
  agentId: "character-theater",
  profile: {
    id: "default",
    name: "人物剧场",
    description: "独白访谈、多角色同桌对戏与情景小剧场。",
    systemPrompt: ""
  },
  input: {
    jobId: "job-theater-1",
    mode: "roleplay",
    characters: [
      { id: "c1", name: "林恩", persona: "面瘫吐槽役平民学徒" },
      { id: "c2", name: "芙蕾雅", persona: "高傲理性的贵族执事" }
    ],
    directorMessage: "两人撞见彼此在禁地门口，开始试探。"
  }
};

describe("characterTheaterAgent", () => {
  it("parses JSON theater turns cleanly", () => {
    const raw = JSON.stringify({
      mode: "monologue",
      sceneTitle: "独自面对选择",
      turns: [
        {
          speaker: "林恩",
          action: "沉默片刻",
          innerThought: "绝不能退让。",
          dialogue: "我不会哭，哭解决不了任何问题。"
        }
      ],
      insight: "角色防御机制极强。"
    });
    const parsed = parseCharacterTheaterResult(raw);
    expect(parsed.mode).toBe("monologue");
    expect(parsed.turns[0]?.dialogue).toContain("我不会哭");

    const rawWithNulls = JSON.stringify({
      mode: "invalid-mode",
      sceneTitle: null,
      turns: [
        {
          speaker: "林恩",
          action: null,
          innerThought: null,
          dialogue: "不用潜台词也能接招。"
        }
      ],
      insight: null
    });
    const parsedNulls = parseCharacterTheaterResult(rawWithNulls, {
      mode: "roleplay",
      characters: [{ id: "c1", name: "林恩", persona: "面瘫" }]
    });
    expect(parsedNulls.mode).toBe("roleplay");
    expect(parsedNulls.turns[0]?.dialogue).toBe("不用潜台词也能接招。");
  });

  it("maps content/text/line/speech/reply synonyms and strips leading Markdown headings", () => {
    const rawWithMarkdownAndSynonyms = [
      "## 演绎构思与人物动机分析",
      "1. 林恩此刻表面镇定，实则在转移注意力；",
      "2. 芙蕾雅步步紧逼。",
      "",
      "```json",
      JSON.stringify({
        mode: "roleplay",
        sceneTitle: "禁地夜谈",
        turns: [
          {
            speaker: "林恩",
            action: "收起撬锁铁丝",
            content: "这么巧，执事大人也出来散步？"
          },
          {
            speaker: "芙蕾雅",
            text: "散步可不需要带着禁地钥匙拓片。"
          },
          {
            speaker: "林恩",
            reply: "这是魔药课的模具，您一定看错了。"
          }
        ]
      }),
      "```"
    ].join("\n");

    const parsed = parseCharacterTheaterResult(rawWithMarkdownAndSynonyms, {
      mode: "roleplay",
      characters: task.input.characters
    });
    expect(parsed.turns).toHaveLength(3);
    expect(parsed.turns[0]?.dialogue).toBe("这么巧，执事大人也出来散步？");
    expect(parsed.turns[1]?.dialogue).toBe("散步可不需要带着禁地钥匙拓片。");
    expect(parsed.turns[2]?.dialogue).toBe("这是魔药课的模具，您一定看错了。");
  });

  it("strictly rejects malformed JSON fragments instead of stuffing raw JSON into turns[0].dialogue", () => {
    const brokenJson =
      '{"mode":"roleplay","turns":[{"speaker":"林恩","content":';
    expect(() =>
      parseCharacterTheaterResult(brokenJson, {
        mode: "roleplay",
        characters: task.input.characters
      })
    ).toThrow("模型返回格式异常，未能提取到有效角色台词，请重试或切换模型。");

    const rawCodeDump = ["## 演绎构思", '```json\n{"turns": []}\n```'].join(
      "\n"
    );
    expect(() =>
      parseCharacterTheaterResult(rawCodeDump, {
        mode: "monologue",
        characters: task.input.characters
      })
    ).toThrow("模型返回格式异常，未能提取到有效角色台词，请重试或切换模型。");

    const partiallyTruncatedOuterJson =
      '{"mode":"roleplay","turns":[{"speaker":"林恩","content":"面板上亮着 [魔力：0]，你们就真信了？"},{"speaker":"芙蕾雅","content":"半句被截断';
    const salvaged = parseCharacterTheaterResult(partiallyTruncatedOuterJson, {
      mode: "roleplay",
      characters: task.input.characters
    });
    expect(salvaged.turns).toHaveLength(1);
    expect(salvaged.turns[0]?.dialogue).toBe(
      "面板上亮着 [魔力：0]，你们就真信了？"
    );
  });

  it("mounts read-only project query tools alongside submit_theater_turns when projectRuntime is attached", () => {
    const now = "2026-06-01T00:00:00.000Z";
    const shortRuntime = {
      software: {
        name: "Writer",
        version: "1.0.0",
        platform: "win32",
        arch: "x64",
        currentTime: now,
        timezone: "Asia/Shanghai"
      },
      projectBook: {
        id: "book-short-1",
        title: "测试短篇",
        bookType: "short",
        genre: "悬疑",
        status: "editing",
        linkedMaterialIdsByKind: {
          character: [],
          gimmick: [],
          plot: [],
          draft: [],
          other: []
        },
        linkedSkillIdsByKind: {
          general: [],
          plot: [],
          style: [],
          other: []
        },
        characterStructure: { format: "text" },
        plotStages: [
          {
            id: "intro_design",
            title: "导语设计",
            description: "导语",
            enabled: true
          }
        ],
        documents: [
          {
            id: "character_design",
            title: "人物设计",
            content: "## 林恩\n冷面学徒",
            createdAt: now,
            updatedAt: now
          }
        ],
        draft: {
          id: "draft",
          title: "正文",
          sections: [],
          createdAt: now,
          updatedAt: now
        },
        createdAt: now,
        updatedAt: now
      }
    } as unknown as ChatAssistantProjectRuntimeSnapshot;

    const withProjectTask: ExtrasAgentResolvedTaskOf<"character-theater"> = {
      ...task,
      input: {
        ...task.input,
        project: { projectType: "short", projectId: "book-short-1" },
        projectRuntime: shortRuntime
      }
    };

    const tools = characterTheaterAgent.tools(withProjectTask, {
      runId: "r1",
      sessionId: "s1"
    });
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toContain("read_workspace_content");
    expect(toolNames).toContain("read_character");
    expect(toolNames).toContain("submit_theater_turns");

    const boundaryText = characterTheaterAgent
      .boundary(withProjectTask)
      .join("\n");
    expect(boundaryText).toContain("只读查询工具");
    expect(boundaryText).toContain("submit_theater_turns");
  });

  it("completes end-to-end Faux run via submit_theater_turns without finalOutput clobbering", async () => {
    const plan = planExtrasRun({
      runId: "run-theater-1",
      spec: { sessionId: "session-theater-1", task }
    });
    expect(plan.requiredOutputTool).toBe("submit_theater_turns");
    expect(plan.fauxResponses?.("off")?.length).toBe(2);

    const runtime = new PiAgentRuntimeAdapter({ tokensPerSecond: 0 });
    const events: AgentRuntimeEvent[] = [];
    for await (const ev of runtime.startExtras({
      runId: "run-theater-faux",
      spec: { sessionId: "session-theater-faux", task }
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
        e.payload.output.kind === "character-theater-result"
    );
    expect(out).toBeDefined();
    if (out?.payload.output.kind === "character-theater-result") {
      expect(out.payload.output.result.turns.length).toBeGreaterThanOrEqual(2);
    }
  });
});
