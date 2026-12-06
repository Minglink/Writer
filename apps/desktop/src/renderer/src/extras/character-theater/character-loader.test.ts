import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CatalogSnapshot,
  LongWorkspaceIndexSnapshot,
  ModelConfig,
  WriterApi
} from "@writer/contracts/renderer";
import { loadCharactersFromBook } from "./character-loader";
import { useCharacterTheaterStore } from "./store";

const now = "2026-06-01T00:00:00.000Z";

describe("character-loader & useCharacterTheaterStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads long-book worldbuilding + bookLine (ignoring default AGENTS.md), 6000-char profiles + relationships + currentState, up to 30 characters, and ordered latest written chapter", async () => {
    const longProfile = "人设详述。".repeat(1200); // Full 6000 chars!
    const longRelations = "关系细节。".repeat(200); // 1000 chars
    const docs = new Map<string, string>([
      ["file_long-book-line", "全书主线：灰雾蒸汽纪元，学徒林恩掀翻议会垄断。"],
      ["file_world_rules:overview", "以太铁律：过载必引发齿轮污染。"],
      ["file_worlditem_1:content", "禁律一：外城区严禁私藏三阶以上母机。"],
      ["file_character_1:core-profile", longProfile],
      ["file_character_1:relationships", longRelations],
      [
        "file_chapter_1:continuity:character:character_1:current-state",
        "刚在黑市拍碎三阶法阵，左腕留有灼痕。"
      ],
      ["file_chapter_2:continuity:character:character_1:current-state", ""], // Empty placeholder on latest chapter!
      ["file_chapter_1:body", "第一章正文：初入学院。"],
      ["file_chapter_2:body", "第二章正文末尾：林恩在暴雨中推开了书房暗门。"],
      ["file_chapter_2:handoff", "芙蕾雅已察觉禁地石碑碎裂，正赶往书房。"],
      ["file_chapter_3:body", ""] // Empty trailing chapter card!
    ]);

    const characters = Array.from({ length: 32 }, (_, idx) => ({
      id: `character_${idx + 1}`,
      name: `角色${idx + 1}`,
      group: idx === 0 ? "protagonist" : "major_supporting",
      order: idx + 1,
      aliases: []
    }));

    const characterFiles = characters.map((c) => ({
      characterId: c.id,
      coreProfile: {
        id: `file_${c.id}:core-profile`,
        path: `long/characters/${c.id}/core-profile.md`,
        updatedAt: now
      },
      relationships: {
        id: `file_${c.id}:relationships`,
        path: `long/characters/${c.id}/relationships.md`,
        updatedAt: now
      }
    }));

    const workspaceIndex = {
      bookLine: {
        id: "file_long-book-line",
        path: "long/plot/book-line.md",
        updatedAt: now
      },
      worldbuilding: [
        {
          id: "world_rules",
          title: "世界规则",
          order: 1,
          format: "list",
          contentAuthority: "files",
          overview: {
            id: "file_world_rules:overview",
            path: "long/worldbuilding/world_rules/overview.md",
            updatedAt: now
          },
          items: [
            {
              id: "worlditem_1",
              title: "外城禁律",
              order: 1,
              file: {
                id: "file_worlditem_1:content",
                path: "long/worldbuilding/world_rules/items/worlditem_1.md",
                updatedAt: now
              }
            }
          ]
        }
      ],
      characterTypes: [
        { id: "protagonist", title: "主角", order: 1 },
        { id: "major_supporting", title: "主要配角", order: 2 }
      ],
      characters,
      characterFiles,
      plot: {
        volumes: [
          { id: "volume_2", title: "第二卷", order: 2 },
          { id: "volume_1", title: "第一卷", order: 1 }
        ],
        // Intentionally unsorted: empty Ch3 is at the end of array!
        chapterCards: [
          {
            id: "chapter_3",
            volumeId: "volume_2",
            narrativeOrder: 1,
            title: "第3章 尚未动笔空章"
          },
          {
            id: "chapter_2",
            volumeId: "volume_1",
            narrativeOrder: 2,
            title: "第2章 暴雨暗门"
          },
          {
            id: "chapter_1",
            volumeId: "volume_1",
            narrativeOrder: 1,
            title: "第1章 初入学院"
          }
        ],
        foreshadowing: [
          {
            id: "foreshadow_1",
            title: "断剑密令",
            status: "planted",
            coreQuestion: "谁篡改了当年名册？"
          }
        ]
      },
      chapters: [
        {
          chapterCardId: "chapter_1",
          bodyStatus: "written",
          body: { id: "file_chapter_1:body", path: "a.md", updatedAt: now },
          card: { id: "file_chapter_1:card", path: "b.md", updatedAt: now },
          handoff: {
            id: "file_chapter_1:handoff",
            path: "c.md",
            updatedAt: now
          },
          characterContinuity: [
            {
              characterId: "character_1",
              currentState: {
                id: "file_chapter_1:continuity:character:character_1:current-state",
                path: "cs1.md",
                updatedAt: now
              },
              history: {
                id: "file_chapter_1:continuity:character:character_1:history",
                path: "ch1.md",
                updatedAt: now
              }
            }
          ],
          commitId: null
        },
        {
          chapterCardId: "chapter_2",
          bodyStatus: "written",
          body: { id: "file_chapter_2:body", path: "a2.md", updatedAt: now },
          card: { id: "file_chapter_2:card", path: "b2.md", updatedAt: now },
          handoff: {
            id: "file_chapter_2:handoff",
            path: "c2.md",
            updatedAt: now
          },
          characterContinuity: [
            {
              characterId: "character_1",
              currentState: {
                id: "file_chapter_2:continuity:character:character_1:current-state",
                path: "cs.md",
                updatedAt: now
              },
              history: {
                id: "file_chapter_2:continuity:character:character_1:history",
                path: "ch.md",
                updatedAt: now
              }
            }
          ],
          commitId: "commit_1"
        },
        {
          chapterCardId: "chapter_3",
          bodyStatus: "empty",
          body: { id: "file_chapter_3:body", path: "a3.md", updatedAt: now },
          card: { id: "file_chapter_3:card", path: "b3.md", updatedAt: now },
          handoff: {
            id: "file_chapter_3:handoff",
            path: "c3.md",
            updatedAt: now
          },
          characterContinuity: [],
          commitId: null
        }
      ],
      ledger: {
        committedThroughChapterId: "chapter_2",
        commits: [
          {
            id: "commit_1",
            sequence: 1,
            chapterCardId: "chapter_2",
            chapterCardIds: ["chapter_1", "chapter_2"]
          }
        ]
      }
    } as unknown as LongWorkspaceIndexSnapshot;

    const api = {
      long: {
        getWorkspaceIndex: vi.fn(async () => ({ workspaceIndex })),
        readAgentsMd: vi.fn(async () => ({
          content:
            "# 长篇上下文\n\n本文说明五个阶段各自写什么、根据什么来写。\n\n## 持续性账本阶段\n..."
        })),
        readDocument: vi.fn(
          async ({ fileId, offset = 0, maxCharacters = 2000 }) => {
            const text = docs.get(fileId) ?? "";
            const slice = text.slice(offset, offset + maxCharacters);
            return {
              bookId: "longbook_1",
              file: { id: fileId, path: "f.md", updatedAt: now },
              content: slice,
              offset,
              nextOffset:
                offset + maxCharacters < text.length
                  ? offset + maxCharacters
                  : null,
              totalCharacters: text.length
            };
          }
        )
      },
      catalog: {
        snapshot: vi.fn()
      }
    } as unknown as Pick<WriterApi, "long" | "catalog">;

    const loaded = await loadCharactersFromBook(api, {
      id: "longbook_1",
      kind: "long",
      projectType: "long",
      title: "[长篇] 灰雾学徒"
    });

    expect(loaded.projectRef).toEqual({
      projectType: "long",
      projectId: "longbook_1"
    });
    expect(loaded.worldContext).toContain("灰雾蒸汽纪元");
    expect(loaded.worldContext).toContain("以太铁律");
    expect(loaded.worldContext).toContain("外城区严禁私藏");
    expect(loaded.worldContext).not.toContain("本文说明五个阶段各自写什么");

    expect(loaded.characters).toHaveLength(30);
    expect(loaded.characters[0]?.persona.length).toBeGreaterThan(4_500);
    expect(loaded.characters[0]?.persona).toContain("【人物关系】");
    expect(loaded.characters[0]?.persona).toContain("【当前状态】");
    expect(loaded.characters[0]?.persona).toContain("左腕留有灼痕");

    expect(loaded.latestChapterContext).toContain("第2章 暴雨暗门");
    expect(loaded.latestChapterContext).toContain("推开了书房暗门");
    expect(loaded.latestChapterContext).toContain("芙蕾雅已察觉禁地石碑碎裂");
    expect(loaded.latestChapterContext).not.toContain("尚未动笔空章");
  });

  it("falls back to Chapter 1 card when a long book has zero written chapters", async () => {
    const workspaceIndex = {
      bookLine: { id: "file_line", path: "l.md", updatedAt: now },
      worldbuilding: [],
      characterTypes: [],
      characters: [],
      characterFiles: [],
      plot: {
        volumes: [{ id: "volume_1", title: "第一卷", order: 1 }],
        chapterCards: [
          {
            id: "chapter_1",
            volumeId: "volume_1",
            narrativeOrder: 1,
            title: "第1章 雨夜开局"
          }
        ],
        foreshadowing: []
      },
      chapters: [
        {
          chapterCardId: "chapter_1",
          bodyStatus: "empty",
          body: { id: "file_ch1_body", path: "b.md", updatedAt: now },
          card: { id: "file_ch1_card", path: "c.md", updatedAt: now },
          handoff: { id: "file_ch1_handoff", path: "h.md", updatedAt: now },
          characterContinuity: [],
          commitId: null
        }
      ],
      ledger: { committedThroughChapterId: null, commits: [] }
    } as unknown as LongWorkspaceIndexSnapshot;

    const api = {
      long: {
        getWorkspaceIndex: vi.fn(async () => ({ workspaceIndex })),
        readAgentsMd: vi.fn(async () => ({
          content: "作者手写补充：暗黑哥特基调。"
        })),
        readDocument: vi.fn(async ({ fileId }) => ({
          bookId: "longbook_empty",
          file: { id: fileId, path: "f.md", updatedAt: now },
          content:
            fileId === "file_ch1_card"
              ? "本章任务：主角在钟楼捡到染血怀表。"
              : "",
          offset: 0,
          nextOffset: null,
          totalCharacters: 20
        }))
      },
      catalog: { snapshot: vi.fn() }
    } as unknown as Pick<WriterApi, "long" | "catalog">;

    const loaded = await loadCharactersFromBook(api, {
      id: "longbook_empty",
      kind: "long",
      title: "[长篇] 钟楼怀表"
    });
    expect(loaded.latestChapterContext).toContain(
      "首章章卡规划：第1章 雨夜开局"
    );
    expect(loaded.latestChapterContext).toContain("染血怀表");
    expect(loaded.worldContext).toContain("暗黑哥特基调");
  });

  it("loads short/script text-format character_design by ##/### headings, falls back to 1 core character if unsplit, and forwards projectRef in store.perform", async () => {
    const snapshot = {
      books: [
        {
          id: "short_1",
          title: "离婚当天继承财阀",
          bookType: "short",
          genre: "都市",
          characterStructure: { format: "text" },
          plotStages: [],
          documents: [
            {
              id: "character_design",
              title: "人物设计",
              content: [
                "# 人物设计",
                "## 沈知意（女主 / 隐名遗嘱继承人）",
                "冷静果断，入狱三年实则替老财阀完成信托交接。",
                "## 顾言深（前夫 / 集团总裁）",
                "自负傲慢，误以为沈知意离了自己寸步难行。"
              ].join("\n"),
              createdAt: now,
              updatedAt: now
            },
            {
              id: "intro_design",
              title: "导语设计",
              content: "出狱那天，顾言深让人递来二十万封口费。",
              createdAt: now,
              updatedAt: now
            },
            {
              id: "plot_design",
              title: "剧情设计",
              content: "董事会逼宫日当众揭晓最大债权人身份。",
              createdAt: now,
              updatedAt: now
            }
          ],
          draft: { sections: [] }
        },
        {
          id: "short_unsplit",
          title: "无标题人设短篇",
          bookType: "script",
          genre: "悬疑",
          characterStructure: { format: "text" },
          plotStages: [],
          documents: [
            {
              id: "character_design",
              title: "人物设计",
              content: "全剧围绕老刑警陈默与神秘证人林夏的审讯室博弈展开。",
              createdAt: now,
              updatedAt: now
            }
          ],
          draft: { sections: [] }
        }
      ]
    } as unknown as CatalogSnapshot;

    const runSpy = vi.fn(
      async (_req: {
        sessionId: string;
        task: { input: { jobId: string; project?: unknown } };
      }) => ({
        sessionId: "s1",
        runId: "r1",
        runtime: { mode: "local-faux", provider: "faux", model: "faux" }
      })
    );
    const api = {
      long: { list: vi.fn() },
      catalog: { snapshot: vi.fn(async () => snapshot) },
      extrasAgents: { run: runSpy },
      session: { abort: vi.fn() },
      events: {
        subscribe: vi.fn((cb: (ev: unknown) => void) => {
          queueMicrotask(() => {
            cb({
              type: "extras_agent.output_updated",
              payload: {
                sessionId: runSpy.mock.calls[0]?.[0]?.sessionId,
                runId: "r1",
                agentId: "character-theater",
                jobId: runSpy.mock.calls[0]?.[0]?.task?.input?.jobId,
                output: {
                  kind: "character-theater-result",
                  result: {
                    mode: "roleplay",
                    turns: [
                      { speaker: "沈知意", dialogue: "支票留着你自己救急吧。" }
                    ]
                  }
                }
              }
            });
            cb({
              type: "agent.message_completed",
              payload: {
                sessionId: runSpy.mock.calls[0]?.[0]?.sessionId,
                runId: "r1",
                content: "完成"
              }
            });
          });
          return () => undefined;
        })
      }
    } as unknown as WriterApi;

    vi.stubGlobal("window", { writer: api });

    const loadedSplit = await loadCharactersFromBook(api, {
      id: "short_1",
      kind: "short",
      projectType: "short",
      title: "[短篇] 离婚当天继承财阀"
    });
    expect(loadedSplit.projectRef).toEqual({
      projectType: "short",
      projectId: "short_1"
    });
    expect(loadedSplit.characters).toHaveLength(2);
    expect(loadedSplit.characters[0]?.name).toBe("沈知意");
    expect(loadedSplit.characters[1]?.name).toBe("顾言深");
    expect(loadedSplit.worldContext).toContain("【导语设计】");
    expect(loadedSplit.worldContext).toContain("【剧情设计】");

    const loadedUnsplit = await loadCharactersFromBook(api, {
      id: "short_unsplit",
      kind: "short",
      projectType: "script",
      title: "[剧本] 无标题人设短篇"
    });
    expect(loadedUnsplit.projectRef).toEqual({
      projectType: "script",
      projectId: "short_unsplit"
    });
    expect(loadedUnsplit.characters).toHaveLength(1);
    expect(loadedUnsplit.characters[0]?.persona).toContain(
      "陈默与神秘证人林夏"
    );

    const store = useCharacterTheaterStore();
    store.switchBookStage("short_1");
    store.applyLoadedCast(loadedSplit);
    store.mode = "roleplay";
    store.directorMessage = "两人在监狱门口正面对上。";
    await store.perform(
      { id: "m1", enabled: true } as ModelConfig,
      "short_1",
      store.projectRef
    );

    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(runSpy.mock.calls[0]?.[0]?.task?.input?.project).toEqual({
      projectType: "short",
      projectId: "short_1"
    });
    expect(store.stageMessages.at(-1)?.dialogue).toBe("支票留着你自己救急吧。");

    // Failed run rolls back unanswered director bubble and restores directorMessage for retry
    runSpy.mockRejectedValueOnce(new Error("模型网关超时"));
    const prevStageLen = store.stageMessages.length;
    store.directorMessage = "追问第二句关键冲突指令";
    await store.perform(
      { id: "m1", enabled: true } as ModelConfig,
      "short_1",
      store.projectRef
    );
    expect(store.status).toBe("error");
    expect(store.stageMessages).toHaveLength(prevStageLen);
    expect(store.directorMessage).toBe("追问第二句关键冲突指令");
  });
});
