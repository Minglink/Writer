import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import {
  AgentTeamProfileSaveInputSchema,
  DEFAULT_AGENT_TEAM_SETTINGS,
  DEFAULT_LONG_AGENT_TEAM_SETTINGS,
  PromptTextAttachmentSchema,
  STARTER_LONG_AI_WRITING_TEAM_ID,
  type AgentTeamProfile,
  longChapterCardFileId,
  longCharacterCoreProfileFileId,
  longCharacterRelationshipsFileId,
  longWorldbuildingItemFileId,
  type LongWorkspaceIndexSnapshot,
  type WriterApi
} from "@writer/contracts/renderer";
import AgentTeamSubagentEditor from "../../components/AgentTeamSubagentEditor.vue";
import { useSubagentModelConfig } from "../../components/useSubagentModelConfig";
import {
  consumePendingWorkspacePromptIntent,
  queuePendingWorkspacePromptIntent
} from "../../stores/pendingWorkspacePromptIntent";
import {
  addChildSnowflakeNode,
  addGraphEdge,
  addGraphNode,
  buildGraphModificationAttachment,
  buildLongBookSnowflakeTree,
  buildSnowflakeModificationAttachment,
  computeSnowflakeTreeLayout,
  countGraphModifications,
  createSampleStoryDataset,
  deleteGraphEdge,
  exportSnowflakeTreeMarkdown,
  loadLongBookStoryDataset,
  revertGraphNode,
  toggleSnowflakeCollapse,
  updateGraphEdge,
  updateGraphNode,
  updateSnowflakeNode
} from "./graph-builder";
import { storyCopy } from "./messages";
import SnowflakeTreeCanvas from "./SnowflakeTreeCanvas.vue";
import StoryGraphCanvas from "./StoryGraphCanvas.vue";
import StoryStudioPage from "./StoryStudioPage.vue";
import {
  applyAdaptedMembersToTeamSettings,
  buildUniqueTeamCopyName,
  ensureUniqueTeamName,
  extractRoleContractPreview,
  isBuiltinOrStarterTeam
} from "./team-adapter-helpers";

const NOW = "2026-12-05T10:00:00.000Z";
const MOCK_DEFAULT_LONG_AGENTS_MD = `# 长篇上下文

本文说明五个阶段各自写什么、根据什么来写。

## 写作思路

## 世界观阶段
`;
const EMPTY_LEDGER: LongWorkspaceIndexSnapshot["ledger"] = {
  committedThroughChapterId: null,
  commits: [],
  projection: {
    throughCommitId: null,
    facts: [],
    knowledge: [],
    openLoops: [],
    latestHandoff: null
  }
};
const MOCK_STARTER_LONG_TEAM: AgentTeamProfile = {
  id: STARTER_LONG_AI_WRITING_TEAM_ID,
  name: "通用写文团·长篇",
  workspaceType: "long",
  settings: {
    ...DEFAULT_LONG_AGENT_TEAM_SETTINGS,
    teams: [
      {
        parentAgentId: "long",
        subagents: [
          {
            id: "chapter_craftsman",
            name: "黄金四段式主笔",
            description:
              "负责写正文（Stage 3）：严格执行开篇前 20% 强钩子与落盘规范。",
            systemPrompt:
              '成稿后必须亲自调用 edit 工具（传入 content=完整纯小说正文、document="body"、id=目标章卡ID）写入工作区，每段双引号必须成对闭合。',
            enabled: true,
            agentMode: "standard",
            webSearchMode: "off",
            modelMode: "inherit"
          },
          ...DEFAULT_LONG_AGENT_TEAM_SETTINGS.teams[0]!.subagents
        ]
      }
    ]
  }
};
const MOCK_STARTER_SHORT_TEAM: AgentTeamProfile = {
  id: "starter-short-ai-writing-team",
  name: "通用写文团·短篇",
  workspaceType: "short",
  settings: structuredClone(DEFAULT_AGENT_TEAM_SETTINGS)
};

function createMockLongApi(): Pick<WriterApi, "long"> {
  const charA = "character_shenyan";
  const charB = "character_peixuandu";
  const charC = "character_xiezhiwei";
  const vol1 = "volume_v1";
  const vol2 = "volume_v2";
  const arc1 = "arc_a1";
  const ev1 = "event_steal";
  const ev2 = "event_seal";
  const card1 = "chapter_c1";
  const fsAnchored = "foreshadow_seal";
  const fsUnanchored = "foreshadow_floating";
  const worldCat = "world_factions";
  const worldItem = "worlditem_nightwatch";

  const workspaceIndex: LongWorkspaceIndexSnapshot = {
    schemaVersion: 1,
    bookId: "longbook_test1",
    updatedAt: NOW,
    bookLine: {
      id: "file_long-book-line",
      path: "long/plot/book-line.md",
      updatedAt: NOW
    },
    featureSettings: {
      worldbuildingItemLayout: "top-tabs",
      characterAndContinuityItemLayout: "top-tabs",
      plotItemLayout: "top-tabs"
    },
    worldbuilding: [
      {
        id: worldCat,
        title: "朝堂势力",
        order: 1,
        format: "list",
        contentAuthority: "files",
        items: [
          {
            id: worldItem,
            title: "守夜司",
            order: 1,
            file: {
              id: longWorldbuildingItemFileId(worldItem),
              path: `long/worldbuilding/${worldCat}/items/${worldItem}.md`,
              updatedAt: NOW
            }
          }
        ]
      }
    ],
    characterTypes: [
      { id: "protagonist", title: "主角", order: 1 },
      { id: "major_supporting", title: "主要配角", order: 2 }
    ],
    characters: [
      {
        id: charA,
        name: "沈砚",
        group: "protagonist",
        order: 1,
        aliases: ["沈小吏"]
      },
      {
        id: charB,
        name: "裴玄度",
        group: "major_supporting",
        order: 2,
        aliases: ["裴掌司"]
      },
      {
        id: charC,
        name: "谢知微",
        group: "major_supporting",
        order: 3,
        aliases: ["七"]
      }
    ],
    characterFiles: [charA, charB, charC].map((cid) => ({
      characterId: cid,
      coreProfile: {
        id: longCharacterCoreProfileFileId(cid),
        path: `long/characters/${cid}/core-profile.md`,
        updatedAt: NOW
      },
      relationships: {
        id: longCharacterRelationshipsFileId(cid),
        path: `long/characters/${cid}/relationships.md`,
        updatedAt: NOW
      }
    })),
    plot: {
      volumes: [
        {
          id: vol1,
          title: "第一卷：禁库残卷",
          order: 1,
          summary: "残卷失窃引发朝堂暗战。"
        },
        {
          id: vol2,
          title: "第二卷：北境烽烟",
          order: 2,
          summary: "旧案真相延伸至北境。"
        }
      ],
      arcs: [
        {
          id: arc1,
          volumeId: vol1,
          title: "夜查钦天监",
          order: 1,
          summary: "双司联手勘验失窃现场",
          outline: "查获半枚断印"
        }
      ],
      chapterCards: [
        {
          id: card1,
          volumeId: vol1,
          primaryArcId: arc1,
          title: "雨夜封档",
          narrativeOrder: 1
        }
      ],
      storyEvents: [
        {
          id: ev1,
          title: "禁库失火失窃",
          summary: "子时禁库起火，十年前卷宗残页不翼而飞。",
          timeMode: "exact",
          timeLabel: "永宁三年冬夜",
          storyOrder: 1,
          location: "钦天监禁库",
          arcIds: [arc1],
          characterIds: [charB, charC]
        },
        {
          id: ev2,
          title: "断印密谈",
          summary: "裴玄度深夜销毁副册。",
          timeMode: "sequence",
          timeLabel: "次日五更",
          storyOrder: 2,
          location: "守夜司值房",
          arcIds: [arc1],
          characterIds: [charB]
        }
      ],
      storyPlots: [],
      eventConnections: [
        {
          id: "connection_c1",
          sourceEventId: ev1,
          targetEventId: ev2,
          type: "causes",
          note: "失窃倒逼销毁副册"
        }
      ],
      narrativePlacements: [],
      foreshadowing: [
        {
          id: fsAnchored,
          title: "朱砂断印",
          coreQuestion: "半枚断印为何出现在禁库灰烬？",
          hiddenTruth: "当年封档手令实为代笔。",
          truthEventId: ev2,
          expectedReaderEffect: "怀疑幕后另有其人",
          status: "open",
          beats: [
            {
              id: "beat_b1",
              type: "plant",
              order: 1,
              volumeId: vol1,
              arcId: arc1,
              eventId: ev1,
              placementId: null,
              chapterCardId: card1,
              plannedScope: "第一章",
              note: "灰烬中现出半枚残印",
              status: "planned",
              commitId: null
            }
          ]
        },
        {
          id: fsUnanchored,
          title: "无主铜铃",
          coreQuestion: "城外枯井铜铃从何而来？",
          truthEventId: null,
          expectedReaderEffect: "远期悬念",
          status: "planned",
          beats: []
        }
      ]
    },
    chapters: [],
    ledger: EMPTY_LEDGER
  };

  const docs: Record<string, string> = {
    "file_long-book-line": [
      "# 全书故事线",
      "守夜司小吏沈砚借一桩禁库失窃案撬开十年前封档铁幕。",
      "## 第一阶段：禁库惊变",
      "残卷失窃迫使各方势力浮出水面。",
      "## 第二阶段：师徒博弈",
      "沈砚察觉恩师隐瞒当年真相，与钦天监暗中换证。",
      "## 第三阶段：铁幕揭穿",
      "北境旧部入京，十年前全案闭环。"
    ].join("\n"),
    [longCharacterCoreProfileFileId(charA)]:
      "# 沈砚核心档案\n守夜司记档暗桩，表面散漫嗜睡，实则过目不忘，执念查清十年前满门旧案。",
    [longCharacterRelationshipsFileId(charA)]:
      "- 裴玄度：七年前便暗中提拔沈砚，表面恭敬奉命，实则师徒暗战互相试探底牌。\n",
    [longCharacterCoreProfileFileId(charB)]:
      "# 裴玄度核心档案\n守夜司掌司，城府极深，执掌守夜司封档最高禁令。",
    [longCharacterRelationshipsFileId(charB)]:
      "- 谢知微：朝堂死对头，屡次在钦天监旧案上针锋相对。",
    [longCharacterCoreProfileFileId(charC)]:
      "# 谢知微核心档案\n钦天监年轻司辰，作风冷厉。",
    [longCharacterRelationshipsFileId(charC)]: "",
    [longWorldbuildingItemFileId(worldItem)]:
      "皇城直属秘档监察衙门，由裴玄度统领，专司诡案卷宗封存。",
    [longChapterCardFileId(card1)]:
      "本章核心事件：沈砚勘验钦天监灰烬，拾获半枚朱砂断印；章末钩子：门外响起掌司脚步声。"
  };

  return {
    long: {
      getWorkspaceIndex: async () => ({ workspaceIndex }),
      readAgentsMd: async () => ({
        content: MOCK_DEFAULT_LONG_AGENTS_MD,
        revision: "rev_1",
        truncated: false
      }),
      readDocument: async ({ fileId }: { fileId: string }) => ({
        content: docs[fileId] ?? "",
        nextOffset: null,
        totalCharacters: (docs[fileId] ?? "").length,
        file: { id: fileId, path: "long/doc.md", updatedAt: NOW }
      })
    } as unknown as WriterApi["long"]
  };
}

describe("Story Studio upgraded modules", () => {
  it("builds authentic multi-polar long-book topology without fake radial chars[0] links or file paths", async () => {
    const api = createMockLongApi();
    const loaded = await loadLongBookStoryDataset(
      api,
      "longbook_test1",
      "守夜残卷"
    );

    // 1. Node details contain real summaries, never raw `.md` file paths
    for (const node of loaded.nodes) {
      expect(node.detail).not.toContain("core-profile.md");
      expect(node.detail).not.toContain("long/characters/");
    }

    const protagonistId = "character_shenyan";
    const mentorId = "character_peixuandu";
    const rivalId = "character_xiezhiwei";

    // 2. Real supporting-to-supporting edge extracted from relationships (mentor <-> rival)
    const mentorRivalEdge = loaded.edges.find(
      (e) =>
        (e.from === mentorId && e.to === rivalId) ||
        (e.from === rivalId && e.to === mentorId)
    );
    expect(mentorRivalEdge).toBeDefined();
    expect(mentorRivalEdge?.label).toContain("朝堂死对头");

    // 2b. Single-character alias "七" on charC must NOT false-match "七年前" in charA's relationships
    expect(
      loaded.edges.some(
        (e) =>
          (e.from === protagonistId && e.to === rivalId) ||
          (e.from === rivalId && e.to === protagonistId)
      )
    ).toBe(false);

    // 3. Unanchored foreshadowing & volumes are NOT radially hardcoded to chars[0]
    expect(
      loaded.edges.some(
        (e) =>
          (e.from === "foreshadow_floating" && e.to === protagonistId) ||
          (e.to === "foreshadow_floating" && e.from === protagonistId)
      )
    ).toBe(false);
    expect(
      loaded.edges.some(
        (e) =>
          (e.from === "volume_v2" && e.to === protagonistId) ||
          (e.to === "volume_v2" && e.from === protagonistId)
      )
    ).toBe(false);

    // 4. Anchored foreshadowing links to real event & causal event connection exists
    expect(
      loaded.edges.some(
        (e) => e.from === "foreshadow_seal" && e.to === "event_steal"
      )
    ).toBe(true);
    expect(
      loaded.edges.some(
        (e) =>
          e.from === "event_steal" &&
          e.to === "event_seal" &&
          e.label.includes("导致")
      )
    ).toBe(true);

    // 5. Worldbuilding faction node extracted & anti-overlap coordinates distinct
    expect(
      loaded.nodes.some((n) => n.kind === "faction" && n.label === "守夜司")
    ).toBe(true);
    const coordPairs = new Set(loaded.nodes.map((n) => `${n.x},${n.y}`));
    expect(coordPairs.size).toBe(loaded.nodes.length);
  });

  it("auto-marks modified nodes/edges, supports revert, and builds valid PromptTextAttachment for workspace handoff", () => {
    const ds = createSampleStoryDataset();
    expect(countGraphModifications(ds)).toBe(0);

    // Modify existing node -> modified=true; revert -> modified=false
    updateGraphNode(ds, "char-1", {
      detail: "觉醒上古体修圣体，准备正面掀翻长老会。"
    });
    expect(ds.nodes.find((n) => n.id === "char-1")?.modified).toBe(true);
    expect(countGraphModifications(ds)).toBe(1);

    revertGraphNode(ds, "char-1");
    expect(ds.nodes.find((n) => n.id === "char-1")?.modified).toBe(false);
    expect(countGraphModifications(ds)).toBe(0);

    // Apply real edits: update node, update edge, add custom node & edge, delete existing edge
    updateGraphNode(ds, "char-2", { subtitle: "反水盟友 · 前风纪执事" });
    // Simultaneous endpoint swap works cleanly and marks edge modified
    updateGraphEdge(ds, "e1", {
      from: "char-2",
      to: "char-1",
      label: "秘密结盟反水",
      detail: "大殿决裂后暗中倒向林恩"
    });
    const swappedE1 = ds.edges.find((e) => e.id === "e1");
    expect(swappedE1?.from).toBe("char-2");
    expect(swappedE1?.to).toBe("char-1");
    expect(swappedE1?.modified).toBe(true);
    const customNode = addGraphNode(ds, {
      label: "暗影议会",
      kind: "faction",
      subtitle: "幕后黑手",
      detail: "操控学院禁地封印"
    });
    addGraphEdge(ds, {
      from: customNode.id,
      to: "char-1",
      label: "派人围剿"
    });
    deleteGraphEdge(ds, "e2");

    expect(countGraphModifications(ds)).toBe(5);

    const attachment = buildGraphModificationAttachment(ds);
    expect(() => PromptTextAttachmentSchema.parse(attachment)).not.toThrow();
    expect(attachment.kind).toBe("text");
    expect(attachment.name).toBe("图谱设定与剧情走向修改清单.md");
    if (attachment.kind === "text") {
      expect(attachment.content).toContain("原图谱设定");
      expect(attachment.content).toContain("作者最新修改");
      expect(attachment.content).toContain("秘密结盟反水");
      expect(attachment.content).toContain("暗影议会");
      expect(attachment.content).toContain("已删除连线");
    }

    // Queue & consume workspace prompt intent
    queuePendingWorkspacePromptIntent({
      project: { projectType: "long", projectId: "longbook_test1" },
      attachments: [attachment],
      draft: "同步图谱修改"
    });
    const consumed = consumePendingWorkspacePromptIntent({
      projectType: "long",
      projectId: "longbook_test1"
    });
    expect(consumed?.attachments).toHaveLength(1);
    expect(consumed?.draft).toBe("同步图谱修改");
  });

  it("generates 5-layer Snowflake synapse tree from real book data while filtering DEFAULT_LONG_AGENTS_MD", async () => {
    const api = createMockLongApi();
    const loaded = await loadLongBookStoryDataset(
      api,
      "longbook_test1",
      "守夜残卷"
    );

    const layers = new Set(loaded.snowflakeNodes.map((n) => n.layer));
    expect([...layers].sort()).toEqual([1, 2, 3, 4, 5]);

    // Strictly verify DEFAULT_LONG_AGENTS_MD boilerplate never leaked into any synapse
    for (const node of loaded.snowflakeNodes) {
      expect(node.title).not.toContain("长篇上下文");
      expect(node.summary).not.toContain("本文说明五个阶段各自写什么");
      expect(node.summary).not.toContain("写作思路");
    }

    const l5Card = loaded.snowflakeNodes.find((n) => n.layer === 5);
    expect(l5Card?.title).toContain("雨夜封档");
    expect(l5Card?.summary).toContain("朱砂断印");

    // Layout & collapse test
    const fullLayout = computeSnowflakeTreeLayout(loaded.snowflakeNodes);
    expect(fullLayout.nodes.length).toBe(loaded.snowflakeNodes.length);
    expect(fullLayout.links.every((l) => l.path.includes(" C "))).toBe(true);

    const l1 = loaded.snowflakeNodes.find((n) => n.layer === 1)!;
    toggleSnowflakeCollapse(loaded.snowflakeNodes, l1.id);
    const collapsedLayout = computeSnowflakeTreeLayout(loaded.snowflakeNodes);
    expect(collapsedLayout.nodes).toHaveLength(1);
    toggleSnowflakeCollapse(loaded.snowflakeNodes, l1.id);

    // Edit & add child synapse -> [已修改] + Markdown export + Attachment
    updateSnowflakeNode(loaded.snowflakeNodes, l1.id, {
      summary: "新精炼一句话立意：微末暗桩掀翻十年朝堂铁案。"
    });
    const addedL5 = addChildSnowflakeNode(
      loaded.snowflakeNodes,
      loaded.snowflakeNodes.find((n) => n.layer === 4)!.id,
      { title: "第 2 章 · 值房夜审", summary: "裴玄度深夜试探沈砚口风。" }
    );
    expect(addedL5?.modified).toBe(true);

    const md = exportSnowflakeTreeMarkdown("守夜残卷", loaded.snowflakeNodes);
    expect(md).toContain("[已修改]");
    expect(md).toContain("第 2 章 · 值房夜审");

    const snowAttachment = buildSnowflakeModificationAttachment(
      "守夜残卷",
      loaded.snowflakeNodes,
      loaded.deletedSnowflakeItems
    );
    expect(() =>
      PromptTextAttachmentSchema.parse(snowAttachment)
    ).not.toThrow();
  });

  it("validates starter team protection and applies adapted roles across long & short team schemas", () => {
    expect(isBuiltinOrStarterTeam(STARTER_LONG_AI_WRITING_TEAM_ID)).toBe(true);
    expect(isBuiltinOrStarterTeam("starter-custom-1")).toBe(true);
    expect(isBuiltinOrStarterTeam("team_abc", "默认长篇团队")).toBe(true);
    expect(isBuiltinOrStarterTeam("team_user_123", "我的悬疑团")).toBe(false);

    const copyName = buildUniqueTeamCopyName("通用写文团·长篇", [
      "通用写文团·长篇",
      "通用写文团·长篇 · 定制版"
    ]);
    expect(copyName).toBe("通用写文团·长篇 · 定制版 2");
    // Passing an already-suffixed copy name must not append a duplicate "· 定制版"
    expect(
      buildUniqueTeamCopyName("通用写文团·长篇 · 定制版 2", [
        "通用写文团·长篇",
        "通用写文团·长篇 · 定制版"
      ])
    ).toBe("通用写文团·长篇 · 定制版 2");
    // User-typed custom team names stay verbatim unless colliding
    expect(ensureUniqueTeamName("悬疑古风专班", ["通用写文团·长篇"])).toBe(
      "悬疑古风专班"
    );
    expect(ensureUniqueTeamName("悬疑古风专班", ["悬疑古风专班"])).toBe(
      "悬疑古风专班 2"
    );

    const craftsman = MOCK_STARTER_LONG_TEAM.settings.teams[0]!.subagents.find(
      (s) => s.id === "chapter_craftsman"
    )!;
    const preview = extractRoleContractPreview(craftsman);
    expect(
      preview.lockedHighlights.some((h) => h.includes('document="body"'))
    ).toBe(true);

    // Merge-role on Long team passes AgentTeamProfileSaveInputSchema
    const mergedLong = applyAdaptedMembersToTeamSettings(
      MOCK_STARTER_LONG_TEAM.settings,
      "merge-role",
      [
        {
          id: "chapter_craftsman",
          name: "黄金四段式主笔",
          description: craftsman.description,
          systemPrompt: `${craftsman.systemPrompt}\n\n【新增冷峻推理文风约束】`,
          agentMode: "standard"
        }
      ],
      "chapter_craftsman"
    );
    expect(() =>
      AgentTeamProfileSaveInputSchema.parse({
        teamId: "team_copy_long",
        settings: mergedLong
      })
    ).not.toThrow();

    // Merge-role rejects mismatched targetRoleId rather than silently appending to another team
    expect(() =>
      applyAdaptedMembersToTeamSettings(
        MOCK_STARTER_SHORT_TEAM.settings,
        "merge-role",
        [
          {
            id: "chapter_craftsman",
            name: "黄金四段式主笔",
            description: craftsman.description,
            systemPrompt: craftsman.systemPrompt,
            agentMode: "standard"
          }
        ],
        "chapter_craftsman"
      )
    ).toThrow(/不存在该角色/);

    // Split-team on multi-lane Short team passes AgentTeamProfileSaveInputSchema
    const splitShort = applyAdaptedMembersToTeamSettings(
      MOCK_STARTER_SHORT_TEAM.settings,
      "split-team",
      [
        {
          id: "planner_1",
          name: "骨架策划",
          description: "策划短篇反转骨架",
          systemPrompt: "只读规划分节细纲",
          agentMode: "pure-read"
        },
        {
          id: "writer_1",
          name: "正文执笔",
          description: "撰写短篇小节正文",
          systemPrompt: '调用 edit(document="body") 落盘正文',
          agentMode: "standard"
        }
      ]
    );
    expect(() =>
      AgentTeamProfileSaveInputSchema.parse({
        teamId: "team_split_short",
        settings: splitShort
      })
    ).not.toThrow();
  });

  it("SSR-renders StoryStudioPage (book picker always visible), canvases with [已修改] badges, and AgentTeamSubagentEditor inline adapter", async () => {
    const pageHtml = await renderToString(
      createSSRApp(StoryStudioPage, { models: [], preferredModelId: null })
    );
    expect(pageHtml).toContain("人物与伏笔图谱");
    expect(pageHtml).toContain("五层雪花大纲");
    expect(pageHtml).toContain("示例图谱");

    const ds = createSampleStoryDataset();
    updateGraphNode(ds, "char-1", { subtitle: "已黑化主角" });
    const graphHtml = await renderToString(
      createSSRApp(StoryGraphCanvas, {
        dataset: ds,
        filterKind: "all",
        selectedNodeId: "char-1",
        copy: storyCopy("zh-CN")
      })
    );
    expect(graphHtml).toContain("已修改");

    updateSnowflakeNode(ds.snowflakeNodes, ds.snowflakeNodes[0]!.id, {
      title: "修改后的晶核"
    });
    const snowHtml = await renderToString(
      createSSRApp(SnowflakeTreeCanvas, {
        nodes: ds.snowflakeNodes,
        deletedItems: [],
        copy: storyCopy("zh-CN")
      })
    );
    expect(snowHtml).toContain("修改后的晶核");
    expect(snowHtml).toContain("已修改");

    const role = MOCK_STARTER_LONG_TEAM.settings.teams[0]!.subagents[0]!;
    const modelCfg = useSubagentModelConfig({
      models: () => [],
      disabled: () => false
    });
    const editorHtml = await renderToString(
      createSSRApp(AgentTeamSubagentEditor, {
        name: role.name,
        description: role.description,
        systemPrompt: role.systemPrompt,
        agentMode: role.agentMode,
        webSearchMode: role.webSearchMode,
        draw: role.draw,
        subagent: role,
        disabled: false,
        modelOptions: [],
        thinkingOptions: [],
        temperatureOptions: [],
        modelConfig: modelCfg
      })
    );
    expect(editorHtml).toContain("粘贴外部提示词无损适配当前角色");
  });

  it("handles empty long books and rejects exceeding the 60-subagent team capacity limit", async () => {
    const emptyApi: Pick<WriterApi, "long"> = {
      long: {
        getWorkspaceIndex: async () => ({
          workspaceIndex: {
            schemaVersion: 1,
            bookId: "longbook_empty",
            updatedAt: NOW,
            bookLine: {
              id: "file_long-book-line",
              path: "long/plot/book-line.md",
              updatedAt: NOW
            },
            featureSettings: {
              worldbuildingItemLayout: "top-tabs",
              characterAndContinuityItemLayout: "top-tabs",
              plotItemLayout: "top-tabs"
            },
            worldbuilding: [],
            characterTypes: [],
            characters: [],
            characterFiles: [],
            plot: {
              volumes: [],
              arcs: [],
              chapterCards: [],
              storyEvents: [],
              storyPlots: [],
              eventConnections: [],
              narrativePlacements: [],
              foreshadowing: []
            },
            chapters: [],
            ledger: { commits: [] }
          }
        }),
        readAgentsMd: async () => ({
          content: MOCK_DEFAULT_LONG_AGENTS_MD,
          revision: "r0",
          truncated: false
        }),
        readDocument: async () => ({
          content: "",
          nextOffset: null,
          totalCharacters: 0,
          file: {
            id: "file_long-book-line",
            path: "long/plot/book-line.md",
            updatedAt: NOW
          }
        })
      } as unknown as WriterApi["long"]
    };

    const emptyLoaded = await loadLongBookStoryDataset(
      emptyApi,
      "longbook_empty",
      "空白新书"
    );
    expect(emptyLoaded.nodes).toEqual([]);
    expect(emptyLoaded.edges).toEqual([]);
    expect(new Set(emptyLoaded.snowflakeNodes.map((n) => n.layer)).size).toBe(
      5
    );

    const fullSettings = structuredClone(MOCK_STARTER_LONG_TEAM.settings);
    fullSettings.teams[0]!.subagents = Array.from({ length: 60 }, (_, i) => ({
      id: `member_${i + 1}`,
      name: `成员 ${i + 1}`,
      description: "职责",
      systemPrompt: "提示词",
      enabled: true,
      agentMode: "standard" as const,
      modelMode: "inherit" as const
    }));
    expect(() =>
      applyAdaptedMembersToTeamSettings(fullSettings, "new-specialist", [
        {
          id: "extra_61",
          name: "第61人",
          description: "超限测试",
          systemPrompt: "提示词",
          agentMode: "standard"
        }
      ])
    ).toThrow(/已达上限/);

    // Multi-arc volume produces distinct L4 synapses per arc with mapped chapter cards
    const multiArcSnow = buildLongBookSnowflakeTree({
      bookTitle: "双弧测试长篇",
      workspaceIndex: {
        schemaVersion: 1,
        bookId: "longbook_multi_arc",
        updatedAt: NOW,
        bookLine: {
          id: "file_long-book-line",
          path: "long/plot/book-line.md",
          updatedAt: NOW
        },
        featureSettings: {
          worldbuildingItemLayout: "top-tabs",
          characterAndContinuityItemLayout: "top-tabs",
          plotItemLayout: "top-tabs"
        },
        worldbuilding: [],
        characterTypes: [{ id: "protagonist", title: "主角", order: 1 }],
        characters: [
          {
            id: "character_a",
            name: "沈砚",
            group: "protagonist",
            order: 1,
            aliases: []
          }
        ],
        characterFiles: [],
        plot: {
          volumes: [
            {
              id: "volume_1",
              title: "第一卷",
              order: 1,
              summary: "开篇局"
            }
          ],
          arcs: [
            {
              id: "arc_1",
              volumeId: "volume_1",
              title: "禁库夜探",
              order: 1,
              outline: "拾获残印"
            },
            {
              id: "arc_2",
              volumeId: "volume_1",
              title: "朝堂对质",
              order: 2,
              outline: "当庭翻案"
            }
          ],
          chapterCards: [
            {
              id: "card_1",
              volumeId: "volume_1",
              primaryArcId: "arc_1",
              title: "第一章",
              narrativeOrder: 1
            },
            {
              id: "card_2",
              volumeId: "volume_1",
              primaryArcId: "arc_2",
              title: "第二章",
              narrativeOrder: 2
            }
          ],
          storyEvents: [],
          storyPlots: [],
          eventConnections: [],
          narrativePlacements: [],
          foreshadowing: []
        },
        chapters: [],
        ledger: EMPTY_LEDGER
      },
      bookLineContent: "一句话核心主线",
      characterProfiles: new Map([["character_a", "核心暗桩"]]),
      chapterCardSummaries: new Map([
        ["card_1", "夜探细纲"],
        ["card_2", "对质细纲"]
      ])
    });
    const l4Nodes = multiArcSnow.filter((n) => n.layer === 4);
    expect(l4Nodes).toHaveLength(2);
    expect(l4Nodes.map((n) => n.title)).toEqual([
      "第一卷 · 禁库夜探",
      "第一卷 · 朝堂对质"
    ]);
    const l5Card2 = multiArcSnow.find((n) => n.id === "snow-l5-card_2");
    expect(l5Card2?.parentId).toBe("snow-l4-arc_2");
  });
});
