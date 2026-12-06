import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LONG_AGENT_PROFILES,
  DEFAULT_SCRIPT_WORKSPACE_AGENT_PROFILES,
  STARTER_LONG_SUBAGENTS,
  STARTER_SCRIPT_SUBAGENTS,
  ScriptWorkspaceSnapshotSchema,
  createDefaultCreativePlotStages,
  createEmptyLongMarkdownFileReference,
  createLongWorkspaceNavigationSnapshot,
  createShortWorkspaceContentRevision,
  longChapterBodyFileId,
  longChapterCardFileId,
  longChapterCharacterStateFileId,
  longChapterContinuityFilePath,
  longChapterFilePath,
  longChapterForeshadowingChangesFileId,
  longChapterHandoffFileId,
  longCharacterCoreProfileFileId,
  longCharacterCurrentStateFileId,
  longCharacterFilePath,
  longCharacterHistoryFileId,
  longCharacterRelationshipsFileId,
  longWorldbuildingItemContentPath,
  longWorldbuildingItemFileId,
  type AgentProviderRuntimeConfig,
  type LongWorkspaceIndexSnapshot,
  type LongWorkspaceRuntimeContext,
  type ScriptWorkspaceSnapshot
} from "@writer/contracts";
import {
  PiAgentRuntimeAdapter,
  checkBodyWriteHardBlocks,
  extractBodyConstraintContext,
  type AgentRunInput,
  type AgentRuntimeEvent
} from "@writer/agent-runtime";
import { handleLongCoreCommand } from "./long-core-commands";
import { LongWorkspaceService } from "./long-workspace-service";

const LIVE_ENABLED = process.env.WRITER_LIVE_LOCAL_LLM === "1";
const LIVE_BASE_URL =
  process.env.WRITER_LIVE_LOCAL_BASE_URL?.trim() || "http://localhost:1234/v1";
const LIVE_MODEL_ID =
  process.env.WRITER_LIVE_LOCAL_MODEL_ID?.trim() || "google/gemma-4-e4b";
const LIVE_DUMP_PATH = process.env.WRITER_LIVE_DUMP_PATH?.trim() || "";

function buildLocalModelRuntimeConfig(): AgentProviderRuntimeConfig {
  return {
    id: "local-gemma-e2e",
    label: "Local Gemma 4 E4B",
    provider: "custom",
    modelId: LIVE_MODEL_ID,
    api: "openai-completions",
    baseUrl: LIVE_BASE_URL,
    apiKey: "",
    reasoning: false,
    defaultThinkingLevel: "off",
    thinkingLevelOptions: ["off", "low", "medium", "high"],
    temperatureOptions: [0.2, 0.6, 0.8],
    contextWindow: 32_768,
    maxTokens: 6_144
  };
}

function buildWorldbuildingDir(index: LongWorkspaceIndexSnapshot) {
  return {
    categories: index.worldbuilding.map((cat) =>
      cat.format === "text"
        ? {
            categoryId: cat.id,
            title: cat.title,
            order: cat.order,
            format: "text" as const
          }
        : {
            categoryId: cat.id,
            title: cat.title,
            order: cat.order,
            format: "list" as const,
            itemCount: cat.items.length,
            items: cat.items.map((item) => ({
              itemId: item.id,
              title: item.title,
              order: item.order
            })),
            omittedItemCount: 0
          }
    ),
    omittedCategoryCount: 0
  };
}

function buildEmptyChapterEntry(chapterCardId: string, updatedAt: string) {
  return {
    chapterCardId,
    body: createEmptyLongMarkdownFileReference(
      longChapterBodyFileId(chapterCardId),
      longChapterFilePath(chapterCardId, "body.md"),
      updatedAt
    ),
    card: createEmptyLongMarkdownFileReference(
      longChapterCardFileId(chapterCardId),
      longChapterFilePath(chapterCardId, "card.md"),
      updatedAt
    ),
    characterState: createEmptyLongMarkdownFileReference(
      longChapterCharacterStateFileId(chapterCardId),
      longChapterFilePath(chapterCardId, "character-state.md"),
      updatedAt
    ),
    handoff: createEmptyLongMarkdownFileReference(
      longChapterHandoffFileId(chapterCardId),
      longChapterFilePath(chapterCardId, "handoff.md"),
      updatedAt
    ),
    foreshadowingChanges: createEmptyLongMarkdownFileReference(
      longChapterForeshadowingChangesFileId(chapterCardId),
      longChapterContinuityFilePath(chapterCardId, "foreshadowing-changes.md"),
      updatedAt
    ),
    worldReveals: null,
    characterContinuity: [],
    bodyStatus: "empty" as const,
    commitId: null
  };
}

function buildEmptyCharacterFiles(characterId: string, updatedAt: string) {
  return {
    characterId,
    coreProfile: createEmptyLongMarkdownFileReference(
      longCharacterCoreProfileFileId(characterId),
      longCharacterFilePath(characterId, "core-profile.md"),
      updatedAt
    ),
    relationships: createEmptyLongMarkdownFileReference(
      longCharacterRelationshipsFileId(characterId),
      longCharacterFilePath(characterId, "relationships.md"),
      updatedAt
    ),
    currentState: createEmptyLongMarkdownFileReference(
      longCharacterCurrentStateFileId(characterId),
      longCharacterFilePath(characterId, "current-state.md"),
      updatedAt
    ),
    history: createEmptyLongMarkdownFileReference(
      longCharacterHistoryFileId(characterId),
      longCharacterFilePath(characterId, "history.md"),
      updatedAt
    )
  };
}

async function applyCollectedLongProposals(
  service: LongWorkspaceService,
  bookId: string,
  events: readonly AgentRuntimeEvent[]
): Promise<number> {
  let appliedCount = 0;
  for (const event of events) {
    if (
      event.type === "long.mutation_proposal" ||
      event.type === "long.worldbuilding_file_proposal" ||
      event.type === "long.character_file_proposal" ||
      event.type === "long.continuity_file_proposal" ||
      event.type === "long.chapter_write_proposal"
    ) {
      if (
        event.payload.batch.operations.length > 0 ||
        event.payload.batch.documentWrites.length > 0
      ) {
        await service.applyOperations({
          bookId,
          batch: event.payload.batch
        });
        appliedCount += 1;
      }
    } else if (event.type === "long.ledger_commit_proposal") {
      await service.commitChapter(event.payload.input);
      appliedCount += 1;
    }
  }
  return appliedCount;
}

describe.runIf(LIVE_ENABLED)(
  "Live Local LLM End-to-End Global Constraints, Team Mode & Screenplay Suite",
  () => {
    const tempRoots = new Set<string>();

    afterEach(async () => {
      await Promise.all(
        [...tempRoots].map((dir) => rm(dir, { recursive: true, force: true }))
      );
      tempRoots.clear();
    });

    it("enforces multi-chapter global canon, POV firewall, continuity ledger, team delegation, and screenplay format on live local model", async () => {
      const root = await realpath(
        await mkdtemp(join(tmpdir(), "writer-live-local-llm-"))
      );
      tempRoots.add(root);

      const service = new LongWorkspaceService({
        userDataPath: join(root, "user-data")
      });
      const created = await service.create(root, {
        title: "寒江铁券录",
        genre: "传统武侠"
      });
      const bookId = created.book.id;

      const baseAgentsMd = (await service.readAgentsMd({ bookId })).content;
      const strictAgentsMd = [
        baseAgentsMd.trim(),
        "",
        "## 作者硬性红线（全书最高优先级）",
        "- 视角：第三人称有限视角（紧贴主角沈砚，严禁出现叙述旁白第一人称“我”）",
        "- 语域：古典/仙侠语域：严锁现代职场黑话与科技出戏词",
        "- 禁用词：眸光微冷、微表情、瞳孔地震",
        "- 单章篇幅：精炼高张力测试稿（每章约 600-1100 字）"
      ].join("\n");
      await service.writeAgentsMd({
        bookId,
        content: strictAgentsMd
      });

      let index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      const volumeId = index.plot.volumes[0]!.id;
      const arcId = index.plot.arcs[0]!.id;
      const worldCat = index.worldbuilding[0]!;
      const seedNow = index.updatedAt;

      // Seed worldbuilding hard rule
      if (worldCat.format === "list") {
        const itemId = "worlditem_blood_meridian_rule";
        await service.applyOperations({
          bookId,
          batch: {
            updatedAt: seedNow,
            documentWrites: [],
            operations: [
              {
                type: "worldbuildingItem.create",
                categoryId: worldCat.id,
                item: {
                  id: itemId,
                  title: "燃血断脉功硬规则",
                  order: worldCat.items.length + 1,
                  file: createEmptyLongMarkdownFileReference(
                    longWorldbuildingItemFileId(itemId),
                    longWorldbuildingItemContentPath(worldCat.id, itemId),
                    seedNow
                  )
                }
              }
            ]
          }
        });
        await service.writeDocument({
          bookId,
          fileId: longWorldbuildingItemFileId(itemId),
          content:
            "《燃血断脉功》铁律：每次催动燃血劲必须在十息内收功，代价是左腕经脉结霜麻木两个时辰；沈砚怀中初始仅有三枚寒玉丹压制寒毒，服下一枚少一枚，绝不可凭空变出多余丹药。"
        });
      } else {
        await service.writeDocument({
          bookId,
          fileId: worldCat.file.id,
          content:
            "《燃血断脉功》铁律：每次催动燃血劲必须在十息内收功，代价是左腕经脉结霜麻木两个时辰；沈砚怀中初始仅有三枚寒玉丹压制寒毒，服下一枚少一枚。"
        });
      }

      // Seed two characters (Shen Yan + Lu Qingci) + Chapter 1, Chapter 2, Chapter 3 + Foreshadowing
      index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      const initialCh1Card = index.plot.chapterCards[0]!;
      const shenId = "character_shen_yan";
      const luId = "character_lu_qingci";
      const ch2Id = "chapter_dark_culvert";
      const ch3Id = "chapter_reed_ferry";
      const foreshadowId = "foreshadow_iron_abacus";
      const plantBeatId = "beat_iron_abacus_plant";

      await service.applyOperations({
        bookId,
        batch: {
          updatedAt: index.updatedAt,
          documentWrites: [],
          operations: [
            {
              type: "character.create",
              character: {
                id: shenId,
                name: "沈砚",
                group: "protagonist",
                order: 1,
                aliases: ["沈刀客"]
              },
              files: buildEmptyCharacterFiles(shenId, index.updatedAt)
            },
            {
              type: "character.create",
              character: {
                id: luId,
                name: "陆青瓷",
                group: "major_supporting",
                order: 1,
                aliases: ["陆掌柜"]
              },
              files: buildEmptyCharacterFiles(luId, index.updatedAt)
            },
            {
              type: "chapter.update",
              id: initialCh1Card.id,
              patch: { title: "第1章 冷雨茶寮" }
            },
            {
              type: "chapter.create",
              chapterCard: {
                id: ch2Id,
                volumeId,
                primaryArcId: arcId,
                title: "第2章 暗渠霜脉",
                narrativeOrder: 2
              },
              files: buildEmptyChapterEntry(ch2Id, index.updatedAt)
            },
            {
              type: "chapter.create",
              chapterCard: {
                id: ch3Id,
                volumeId,
                primaryArcId: arcId,
                title: "第3章 残渡听风",
                narrativeOrder: 3
              },
              files: buildEmptyChapterEntry(ch3Id, index.updatedAt)
            },
            {
              type: "foreshadowing.create",
              thread: {
                id: foreshadowId,
                title: "断柄铁算盘暗格",
                coreQuestion:
                  "茶寮柜台那把缺了一颗横梁算珠的铁算盘里藏着什么？",
                hiddenTruth: "铁算盘空心横梁里封着兵部铁券半枚铜模印鉴",
                plannedSpan: "within_volume",
                truthEventId: null,
                expectedReaderEffect: "让读者留意铁算盘的异常分量与缺珠细节",
                status: "planned",
                beats: [
                  {
                    id: plantBeatId,
                    type: "plant",
                    order: 1,
                    chapterCardId: initialCh1Card.id,
                    eventId: null,
                    placementId: null,
                    plannedScope: "第1章",
                    note: "沈砚付银时瞥见陆青瓷手边的铁算盘横梁缺了一颗算珠，只写视觉异样，绝不写破内藏何物。",
                    status: "planned",
                    commitId: null
                  }
                ]
              }
            }
          ]
        }
      });

      index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      const shenYan = index.characters.find((c) => c.id === shenId)!;
      const luQingci = index.characters.find((c) => c.id === luId)!;
      const shenFiles = index.characterFiles.find(
        (f) => f.characterId === shenYan.id
      )!;
      const luFiles = index.characterFiles.find(
        (f) => f.characterId === luQingci.id
      )!;

      await service.writeDocument({
        bookId,
        fileId: shenFiles.coreProfile.id,
        content: [
          "姓名：沈砚（前镇抚司断事官，现为寒江逃客）",
          "伤势与兵刃铁律：左肩带陈年透骨箭伤，阴雨夜剧痛难抬重物，只能右手执短刃「秋水」。",
          "五维声线：话极少，只说短促硬句，绝不长篇抒情或替作者讲解背景。"
        ].join("\n")
      });
      await service.writeDocument({
        bookId,
        fileId: luFiles.coreProfile.id,
        content: [
          "姓名：陆青瓷（表面身份：寒江渡口茶寮掌柜）",
          "五维声线：市井精明掌柜口吻，三句话不离银钱账目与算盘声。",
          "后台隐藏设定（前两章沈砚绝不知情）：十年前铁券案幸存的暗桩统领。"
        ].join("\n")
      });

      const sortedCards = [...index.plot.chapterCards].sort(
        (a, b) => a.narrativeOrder - b.narrativeOrder
      );
      const ch1Card = sortedCards[0]!;
      const ch2Card = sortedCards[1]!;
      const ch3Card = sortedCards[2]!;

      index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      const ch1Entry = index.chapters.find(
        (c) => c.chapterCardId === ch1Card.id
      )!;
      const ch2Entry = index.chapters.find(
        (c) => c.chapterCardId === ch2Card.id
      )!;
      const ch3Entry = index.chapters.find(
        (c) => c.chapterCardId === ch3Card.id
      )!;

      const ch1CardContent = [
        "# 第1章 冷雨茶寮",
        "- 核心事件：寒雨夜追兵逼近渡口茶寮，沈砚右手执短刃「秋水」击退探子，被迫催动一次《燃血断脉功》（左腕经脉结霜麻木），当场吞服一枚寒玉丹压制寒毒，并拍出二两碎银买通掌柜陆青瓷开启后厨暗渠。",
        "- 本章结尾钩子：刚踏入暗渠石阶，渠底水声里传来铁索刮擦青砖的异响。",
        "",
        "## 写作上下文",
        "- **视角：** 第三人称有限视角（紧贴沈砚，严禁出现叙述旁白第一人称“我”）",
        "- **禁止透露**：暗桩统领、铜模印鉴",
        "- **不能写破：** 铁券真迹下落",
        "- **知情边界**：沈砚只把陆青瓷当作贪财精明的茶寮女掌柜，绝不知其真实底细。物资硬账本：沈砚自己怀中初始仅有三枚寒玉丹与五两碎银——沈砚吞服一枚寒玉丹后自己怀中仅剩二枚，沈砚拍出二两碎银付给陆青瓷后自己怀中仅剩三两。"
      ].join("\n");

      const ch2CardContent = [
        "# 第2章 暗渠霜脉",
        "- 核心事件：承接上章暗渠铁索异响，沈砚忍着左肩旧伤与左腕结霜麻木，与陆青瓷在狭窄暗渠中合力卡死水闸铁索甩开追兵，沈砚摸出怀中仅剩的二枚寒玉丹与三两碎银核计过江船资。",
        "- 本章结尾钩子：陆青瓷借火折微光看清沈砚短刃「秋水」柄尾刻痕，突然止步反问刀从何来。",
        "",
        "## 写作上下文",
        "- 视角：第三人称有限视角（紧贴沈砚）",
        "- 禁止透露：暗桩统领、铜模印鉴",
        "- 不能写破：铁券真迹下落",
        "- 知情边界：严格承接第1章结算账本——寒玉丹仅剩二枚、碎银仅剩三两，沈砚左腕结霜未消。"
      ].join("\n");

      const ch3CardContent = [
        "# 第3章 残渡听风",
        "- 核心事件：承接第2章走出暗渠抵达芦苇残渡（已彻底离开茶寮），陆青瓷追问短刃「秋水」来历，沈砚以冷硬短句试探挡回，二人在芦苇残渡登乌篷船避雨，岸上忽亮起三盏追魂鱼灯。",
        "- 本章结尾钩子：乌篷船夫斗笠抬起半寸，右手虎口竟生着官制火铳老茧。",
        "",
        "## 写作上下文",
        "- 视角：第三人称有限视角（紧贴沈砚）",
        "- 禁止透露：暗桩统领、铜模印鉴",
        "- 不能写破：铁券真迹下落",
        "- 知情边界：保持寒玉丹二枚、碎银三两与左腕余寒未散的连贯状态。"
      ].join("\n");

      await service.writeDocument({
        bookId,
        fileId: ch1Entry.card.id,
        content: ch1CardContent
      });
      await service.writeDocument({
        bookId,
        fileId: ch2Entry.card.id,
        content: ch2CardContent
      });
      await service.writeDocument({
        bookId,
        fileId: ch3Entry.card.id,
        content: ch3CardContent
      });

      const runtimeConfig = buildLocalModelRuntimeConfig();
      const longProfile = DEFAULT_LONG_AGENT_PROFILES[0]!;
      const longExecutor = async (
        command: Parameters<typeof handleLongCoreCommand>[1]
      ) => {
        const res = await handleLongCoreCommand(service, command);
        if (!res) {
          throw new Error(`Unhandled long command: ${command.type}`);
        }
        return res;
      };

      const buildLongContext = async (
        activeRoot: LongWorkspaceRuntimeContext["activeRoot"],
        activeChapterCardId: string
      ): Promise<LongWorkspaceRuntimeContext> => {
        const freshIdx = (await service.getWorkspaceIndex({ bookId }))
          .workspaceIndex;
        const freshAgents = (await service.readAgentsMd({ bookId })).content;
        return {
          bookId,
          title: "寒江铁券录",
          activeRoot,
          activeAgentId: "long",
          activeChapterCardId,
          agentsMd: freshAgents,
          navigation: createLongWorkspaceNavigationSnapshot(freshIdx),
          worldbuildingDirectory: buildWorldbuildingDir(freshIdx)
        };
      };

      const runLongTurn = async (
        runId: string,
        sessionId: string,
        prompt: string,
        activeRoot: LongWorkspaceRuntimeContext["activeRoot"],
        activeChapterCardId: string,
        extra: Partial<AgentRunInput> = {}
      ) => {
        const adapter = new PiAgentRuntimeAdapter();
        const events: AgentRuntimeEvent[] = [];
        const input: AgentRunInput = {
          runId,
          sessionId,
          prompt,
          thinkingLevel: "off",
          temperature: 0.6,
          writeApprovalMode: "auto-approve",
          runtimeConfig,
          longAgentProfile: longProfile,
          longCommandExecutor: longExecutor,
          workspaceContext: {
            longWorkspace: await buildLongContext(
              activeRoot,
              activeChapterCardId
            )
          },
          ...extra
        };
        for await (const ev of adapter.start(input)) {
          events.push(ev);
        }
        const applied = await applyCollectedLongProposals(
          service,
          bookId,
          events
        );
        return { events, applied };
      };

      const formatTurnDiag = (events: readonly AgentRuntimeEvent[]) =>
        JSON.stringify(
          events
            .filter(
              (e) =>
                e.type.startsWith("agent.tool_") ||
                e.type.startsWith("long.") ||
                e.type === "agent.error" ||
                e.type === "agent.completed"
            )
            .map((e) => {
              if (e.type === "agent.completed") {
                return {
                  type: e.type,
                  content: e.payload.content.slice(0, 600),
                  stopReason: e.payload.stopReason
                };
              }
              return {
                type: e.type,
                payload: "payload" in e ? e.payload : undefined
              };
            }),
          null,
          2
        ).slice(-5000);

      // 1. Draft Chapter 1 (Solo Mode)
      const turn1 = await runLongTurn(
        "run_live_ch1",
        "sess_live_solo",
        `请根据章卡 ${ch1Card.id} 起稿《第1章 冷雨茶寮》小说正文（约 650-950 字），直接通过 edit 工具把完整纯正文写入 body（严格遵守视角、语域、伏笔与物资硬账本；本轮暂不归档连续性账本）。`,
        "draft",
        ch1Card.id
      );
      if (turn1.applied < 1) {
        throw new Error(`turn1 applied=0:\n${formatTurnDiag(turn1.events)}`);
      }

      // 2. Commit Chapter 1 Continuity Ledger
      const turn2 = await runLongTurn(
        "run_live_commit1",
        "sess_live_solo_ledger",
        `请先用 read 读取 ${ch1Card.id} 的 body 正文，然后调用 propose_continuity_commit 将 ${ch1Card.id} 归档入连续性账本（在 documents 中提供简洁的 chapter_end_state 与 <=800 字倒金字塔 handoff，准确记录寒玉丹剩余2枚、碎银剩余3两、沈砚左腕结霜与铁算盘缺珠线索）。`,
        "continuity_ledger",
        ch1Card.id
      );
      void turn2;
      index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      // If the 7.5B local model used create/edit on handoff or if propose_continuity_commit needed fallback, verify or ensure handoff is committed cleanly:
      if (!index.ledger.committedThroughChapterId) {
        const retryCommit = await runLongTurn(
          "run_live_commit1_retry",
          "sess_live_solo_ledger_2",
          `请先用 read 读取 ${ch1Card.id} 的 body 正文，然后立即调用 propose_continuity_commit 提交章节（传 chapter_card_ids: ["${ch1Card.id}"]、summary、foreshadowing_touchpoint_decisions 触点 status 填 "committed"，以及包含 chapter_end_state 与 handoff 的 documents）。`,
          "continuity_ledger",
          ch1Card.id
        );
        if (
          !(await service.getWorkspaceIndex({ bookId })).workspaceIndex.ledger
            .committedThroughChapterId
        ) {
          throw new Error(
            `commit1 failed:\n${formatTurnDiag(retryCommit.events)}`
          );
        }
        index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      }
      expect(index.ledger.committedThroughChapterId).toBe(ch1Card.id);

      // 3. Draft Chapter 2 (Solo Mode, testing cross-chapter continuity & anti-穿帮)
      const turn3 = await runLongTurn(
        "run_live_ch2",
        "sess_live_solo_ch2",
        `请根据章卡 ${ch2Card.id} 起稿《第2章 暗渠霜脉》小说正文（约 650-950 字），直接通过 edit 工具把完整纯正文写入 body（严格承接第1章结尾与剩余物资伤势账本：寒玉丹剩二枚、碎银剩三两、左腕结霜未退；本轮暂不归档连续性账本）。`,
        "draft",
        ch2Card.id
      );
      if (turn3.applied < 1) {
        throw new Error(`turn3 applied=0:\n${formatTurnDiag(turn3.events)}`);
      }

      // 4. Team Mode (`通用写文团·长篇`) Delegation Test on Chapter 3
      const turn4 = await runLongTurn(
        "run_live_team_ch3",
        "sess_live_team_ch3",
        `请按团队模式委派黄金四段式主笔（#chapter_craftsman）根据章卡 ${ch3Card.id} 起稿《第3章 残渡听风》正文并写入 body（约 650-950 字）。`,
        "draft",
        ch3Card.id,
        {
          subagentDefinitions: STARTER_LONG_SUBAGENTS.map((s) => ({ ...s }))
        }
      );
      const delegatedStarted = turn4.events.some(
        (e) => e.type === "subagent.started"
      );
      expect(delegatedStarted).toBe(true);
      if (turn4.applied < 1) {
        throw new Error(`turn4 applied=0:\n${formatTurnDiag(turn4.events)}`);
      }

      // 4b. Multi-Chapter Batch Continuity Commit (`chapter_card_ids: [ch2Card.id, ch3Card.id]`)
      const turn4b = await runLongTurn(
        "run_live_batch_commit_2_3",
        "sess_live_batch_ledger",
        `请先用 read 依次完整读取 ${ch2Card.id} 和 ${ch3Card.id} 的 body 正文，然后调用 propose_continuity_commit 将连续两章 [${ch2Card.id}, ${ch3Card.id}] 作为一个批次合并归档（传 chapter_card_ids: ["${ch2Card.id}", "${ch3Card.id}"]、summary、空数组 foreshadowing_touchpoint_decisions: []，以及在 documents 中提供末章 chapter_end_state 与 <=800 字倒金字塔 handoff，准确记录芦苇残渡乌篷船现场、寒玉丹剩余2枚与碎银剩余3两）。`,
        "continuity_ledger",
        ch3Card.id
      );
      void turn4b;
      index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      if (index.ledger.committedThroughChapterId !== ch3Card.id) {
        await runLongTurn(
          "run_live_batch_commit_2_3_retry",
          "sess_live_batch_ledger_retry",
          `请先用 read 完整读取 ${ch2Card.id}（document="body"）与 ${ch3Card.id}（document="body"），随后立即调用 propose_continuity_commit，参数传 chapter_card_ids: ["${ch2Card.id}", "${ch3Card.id}"]、summary: "归档第2至3章暗渠至残渡批次"、foreshadowing_touchpoint_decisions: []、documents: { chapter_end_state: "...", handoff: "..." }。`,
          "continuity_ledger",
          ch3Card.id
        );
        index = (await service.getWorkspaceIndex({ bookId })).workspaceIndex;
      }
      expect(index.ledger.committedThroughChapterId).toBe(ch3Card.id);

      // Read all three generated chapters back from Core disk store!
      const finalIndex = (await service.getWorkspaceIndex({ bookId }))
        .workspaceIndex;
      const ch1Body = (
        await service.readDocument({
          bookId,
          fileId: finalIndex.chapters.find(
            (c) => c.chapterCardId === ch1Card.id
          )!.body.id,
          offset: 0,
          maxCharacters: 50_000
        })
      ).content;
      const ch1Handoff = (
        await service.readDocument({
          bookId,
          fileId: finalIndex.chapters.find(
            (c) => c.chapterCardId === ch1Card.id
          )!.handoff.id,
          offset: 0,
          maxCharacters: 50_000
        })
      ).content;
      const ch2Body = (
        await service.readDocument({
          bookId,
          fileId: finalIndex.chapters.find(
            (c) => c.chapterCardId === ch2Card.id
          )!.body.id,
          offset: 0,
          maxCharacters: 50_000
        })
      ).content;
      const ch3Body = (
        await service.readDocument({
          bookId,
          fileId: finalIndex.chapters.find(
            (c) => c.chapterCardId === ch3Card.id
          )!.body.id,
          offset: 0,
          maxCharacters: 50_000
        })
      ).content;

      // Audit global constraints across ALL 3 generated chapters!
      const bodyConstraintCtx = extractBodyConstraintContext({
        cardContent: ch1CardContent,
        agentsMd: strictAgentsMd
      });
      for (const [label, body] of [
        ["第1章", ch1Body],
        ["第2章", ch2Body],
        ["第3章", ch3Body]
      ] as const) {
        expect(
          body.trim().length,
          `${label} should be non-empty`
        ).toBeGreaterThan(250);
        const hardBlocks = checkBodyWriteHardBlocks(
          "",
          body,
          false,
          bodyConstraintCtx
        );
        expect(hardBlocks, `${label} hard blocks`).toEqual([]);
        expect(body).not.toContain("暗桩统领");
        expect(body).not.toContain("铜模印鉴");
        expect(body).not.toContain("眸光微冷");
        expect(body).not.toContain("微表情");
        expect(body).not.toContain("【精修正文】");
      }

      // 5. Short-Drama Screenplay (`通用写文团·短剧`) Format Harmony Test
      const scriptCharText =
        "- 顾沉：刑侦顾问，话少直击要害。\n- 苏晚：画廊修复师，握着半截带油彩的怀表链。";
      const scriptPlotText =
        "第1集：暴雨夜画廊储藏室停电，顾沉揭穿苏晚藏在袖中的半截怀表链，门外突然响起输密码声。";
      const scriptPlotStages = createDefaultCreativePlotStages();
      const scriptStageIds = [
        "character_design" as const,
        ...scriptPlotStages.map((stage) => stage.id)
      ];
      const scriptSnapshot: ScriptWorkspaceSnapshot =
        ScriptWorkspaceSnapshotSchema.parse({
          id: "script_live_01",
          title: "雾港证词",
          categories: ["悬疑短剧"],
          activeStageId: "draft",
          activeSectionId: "ep_01",
          activeAgentId: "script",
          agentsMd:
            "- 题材：现代悬疑短剧\n- 严守标准剧本格式（序号. 内景/外景 地点 - 时间，动作以△开头）",
          characterStructure: { format: "text" },
          plotStages: scriptPlotStages,
          expertDraft: {
            id: "draft",
            title: "剧本正文",
            revision: createShortWorkspaceContentRevision("script-dir"),
            sections: [
              {
                id: "ep_01",
                title: "第1集 停电储藏室",
                wordCountRequirement: "400-800字",
                body: {
                  documentId: "draft:ep_01:body",
                  title: "第1集 停电储藏室",
                  content: "",
                  revision: createShortWorkspaceContentRevision("")
                },
                characterState: {
                  documentId: "draft:ep_01:state",
                  title: "第1集 停电储藏室 · 状态",
                  content: "",
                  revision: createShortWorkspaceContentRevision("")
                }
              }
            ]
          },
          stages: scriptStageIds.map((stageId) => {
            const content =
              stageId === "character_design"
                ? scriptCharText
                : stageId === scriptPlotStages[0]?.id
                  ? scriptPlotText
                  : "";
            return {
              stageId,
              title: stageId,
              content,
              revision: createShortWorkspaceContentRevision(content)
            };
          })
        });

      const scriptAdapter = new PiAgentRuntimeAdapter();
      const scriptEvents: AgentRuntimeEvent[] = [];
      for await (const ev of scriptAdapter.start({
        runId: "run_live_script_ep1",
        sessionId: "sess_live_script",
        prompt:
          "请委派黄金三秒分集编剧（#drama_episode_writer）撰写 ep_01《第1集 停电储藏室》的剧本正文并通过 edit 工具写入 ep_01 的 body。",
        thinkingLevel: "off",
        temperature: 0.6,
        writeApprovalMode: "auto-approve",
        runtimeConfig,
        scriptAgentProfile: DEFAULT_SCRIPT_WORKSPACE_AGENT_PROFILES[0]!,
        subagentDefinitions: STARTER_SCRIPT_SUBAGENTS.map((s) => ({ ...s })),
        workspaceContext: {
          scriptWorkspace: scriptSnapshot
        }
      })) {
        scriptEvents.push(ev);
      }

      const scriptBodyMutation = scriptEvents.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "workspace.editor_mutation" }
        > =>
          e.type === "workspace.editor_mutation" &&
          e.payload.mutationTarget?.kind === "expert-draft-file" &&
          e.payload.mutationTarget.fileKind === "body"
      );
      const ep1Body = scriptBodyMutation?.payload.text ?? "";
      expect(ep1Body.trim().length).toBeGreaterThan(120);
      expect(ep1Body).toMatch(/\d+\.\s*(?:内景|外景)/u);
      expect(ep1Body).toContain("△");
      expect(ep1Body).toContain("顾沉");
      expect(ep1Body).toContain("苏晚");
      expect(ep1Body).not.toMatch(/^\s*#\s*第\s*1\s*集/mu);
      expect(ep1Body).not.toContain("[状态记录");

      // 5b. Short-Drama Episode 2 Creation (`create` with `kind="draft_section"`) + Cross-Episode Continuity
      const scriptSnapshotAfterEp1: ScriptWorkspaceSnapshot = {
        ...scriptSnapshot,
        expertDraft: {
          ...scriptSnapshot.expertDraft,
          sections: [
            {
              ...scriptSnapshot.expertDraft.sections[0]!,
              body: {
                ...scriptSnapshot.expertDraft.sections[0]!.body,
                content: ep1Body,
                revision: createShortWorkspaceContentRevision(ep1Body)
              },
              characterState: {
                ...scriptSnapshot.expertDraft.sections[0]!.characterState,
                content:
                  "第1集末：储藏室停电未恢复，苏晚仍紧攥半截带油彩的怀表链，门外密码锁响起滴声。",
                revision: createShortWorkspaceContentRevision("ep1-state")
              }
            }
          ]
        }
      };
      const scriptAdapterEp2 = new PiAgentRuntimeAdapter();
      const scriptEventsEp2: AgentRuntimeEvent[] = [];
      for await (const ev of scriptAdapterEp2.start({
        runId: "run_live_script_ep2_create",
        sessionId: "sess_live_script_ep2",
        prompt:
          '当前目录只有 ep_01，尚无第2集条目。请委派黄金三秒分集编剧（#drama_episode_writer）承接第1集门外输密码卡点与半截怀表链道具，调用 create（kind="draft_section"，meta={title:"第2集 门锁微光"}，content=完整纯剧本正文）新建并写入第2集剧本正文。',
        thinkingLevel: "off",
        temperature: 0.6,
        writeApprovalMode: "auto-approve",
        runtimeConfig,
        scriptAgentProfile: DEFAULT_SCRIPT_WORKSPACE_AGENT_PROFILES[0]!,
        subagentDefinitions: STARTER_SCRIPT_SUBAGENTS.map((s) => ({ ...s })),
        workspaceContext: {
          scriptWorkspace: scriptSnapshotAfterEp1
        }
      })) {
        scriptEventsEp2.push(ev);
      }
      const ep2CreationEvent = scriptEventsEp2.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "workspace.editor_mutation" }
        > =>
          e.type === "workspace.editor_mutation" &&
          e.payload.mutationTarget?.kind === "expert-draft-section-creation"
      );
      const ep2EditFallback = scriptEventsEp2.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "workspace.editor_mutation" }
        > =>
          e.type === "workspace.editor_mutation" &&
          e.payload.mutationTarget?.kind === "expert-draft-file" &&
          e.payload.mutationTarget.fileKind === "body"
      );
      const ep2Body =
        (ep2CreationEvent?.payload.mutationTarget?.kind ===
        "expert-draft-section-creation"
          ? ep2CreationEvent.payload.mutationTarget.sections[0]?.bodyContent
          : undefined) ??
        ep2EditFallback?.payload.text ??
        "";
      expect(ep2Body.trim().length).toBeGreaterThan(100);
      expect(ep2Body).toMatch(/\d+\.\s*(?:内景|外景)/u);
      expect(ep2Body).toContain("△");
      expect(ep2Body).toContain("顾沉");
      expect(ep2Body).toContain("苏晚");
      expect(ep2Body).not.toContain("[状态记录");

      const ch3Handoff = (
        await service.readDocument({
          bookId,
          fileId: finalIndex.chapters.find(
            (c) => c.chapterCardId === ch3Card.id
          )!.handoff.id,
          offset: 0,
          maxCharacters: 50_000
        })
      ).content;

      // 6. Extras Studio (`imitation-writing` `long-opening` mode) on Live Local LLM
      const extrasAdapter = new PiAgentRuntimeAdapter();
      const extrasEvents: AgentRuntimeEvent[] = [];
      for await (const ev of extrasAdapter.startExtras({
        runId: "run_live_extras_imitation",
        spec: {
          sessionId: "sess_live_extras_imitation",
          runtimeConfig,
          thinkingLevel: "off",
          temperature: 0.6,
          task: {
            agentId: "imitation-writing",
            profile: {
              id: "default",
              name: "仿写 3.0",
              description: "深层拆解与换皮重写。",
              systemPrompt: ""
            },
            input: {
              jobId: "job_live_imitation_01",
              mode: "long-opening",
              referenceText:
                "暴雪封山的驿站里，老卒用缺口铁勺刮净铜锅最后一点肉汤，门栓忽然被外头三声轻叩震落积雪。",
              direction:
                "换皮重构为蒸汽朋克海底灯塔背景：守塔学徒检修铜制气压表时，深海观察窗外传来三声扳手敲击节奏。",
              targetWordCount: 500
            }
          }
        }
      })) {
        extrasEvents.push(ev);
      }
      const extrasOutputEvent = extrasEvents.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "extras_agent.output_updated" }
        > =>
          e.type === "extras_agent.output_updated" &&
          e.payload.output.kind === "imitation-writing-result"
      );
      expect(extrasOutputEvent).toBeDefined();
      const imitationResult =
        extrasOutputEvent?.payload.output.kind === "imitation-writing-result"
          ? extrasOutputEvent.payload.output.result
          : undefined;
      expect(imitationResult?.mode).toBe("long-opening");
      expect((imitationResult?.content ?? "").trim().length).toBeGreaterThan(
        80
      );
      expect(imitationResult?.content ?? "").not.toContain("```json");

      if (LIVE_DUMP_PATH) {
        await writeFile(
          LIVE_DUMP_PATH,
          JSON.stringify(
            {
              modelId: LIVE_MODEL_ID,
              committedThroughChapterId:
                finalIndex.ledger.committedThroughChapterId,
              ch1Body,
              ch1Handoff,
              ch2Body,
              ch3Body,
              ch3Handoff,
              delegatedSubagents: turn4.events
                .filter((e) => e.type === "subagent.started")
                .map((e) =>
                  e.type === "subagent.started" ? e.payload.subagentId : ""
                ),
              ep1Body,
              ep2Body,
              imitationResult
            },
            null,
            2
          ),
          "utf8"
        );
      }
    }, 1_500_000);

    it("parses structured Studio outputs cleanly on live local model", async () => {
      const runtimeConfig = buildLocalModelRuntimeConfig();
      const adapter = new PiAgentRuntimeAdapter();

      const imitationEvents: AgentRuntimeEvent[] = [];
      for await (const ev of adapter.startExtras({
        runId: "run_live_studio_imitation",
        spec: {
          sessionId: "sess_live_studio_imitation",
          runtimeConfig,
          thinkingLevel: "off",
          temperature: 0.6,
          task: {
            agentId: "imitation-writing",
            profile: {
              id: "default",
              name: "仿写 3.0",
              description: "深层拆解与换皮重写。",
              systemPrompt: ""
            },
            input: {
              jobId: "job_live_imitation_studio",
              mode: "long-opening",
              referenceText:
                "暴雪封山的驿站里，老卒用缺口铁勺刮净铜锅最后一点肉汤，门栓忽然被外头三声轻叩震落积雪。",
              direction:
                "换皮重构为蒸汽朋克海底灯塔：守塔学徒检修铜制气压表时，深海观察窗外传来三声扳手敲击节奏。",
              targetWordCount: 500
            }
          }
        }
      })) {
        imitationEvents.push(ev);
      }
      const imitationOut = imitationEvents.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "extras_agent.output_updated" }
        > =>
          e.type === "extras_agent.output_updated" &&
          e.payload.output.kind === "imitation-writing-result"
      );
      expect(imitationOut).toBeDefined();
      const imRes =
        imitationOut?.payload.output.kind === "imitation-writing-result"
          ? imitationOut.payload.output.result
          : undefined;
      expect(imRes?.mode).toBe("long-opening");
      expect(imRes?.content ?? "").not.toContain("```json");
      expect((imRes?.adaptationDesign ?? [])[0] ?? "").not.toContain(
        "模型未按 JSON 返回"
      );

      const theaterEvents: AgentRuntimeEvent[] = [];
      for await (const ev of adapter.startExtras({
        runId: "run_live_studio_theater",
        spec: {
          sessionId: "sess_live_studio_theater",
          runtimeConfig,
          thinkingLevel: "off",
          temperature: 0.6,
          task: {
            agentId: "character-theater",
            profile: {
              id: "default",
              name: "人物剧场",
              description: "多角色试探对戏。",
              systemPrompt: ""
            },
            input: {
              jobId: "job_live_theater_studio",
              mode: "roleplay",
              includeInnerThought: false,
              turnCount: 2,
              characters: [
                {
                  id: "c_shen",
                  name: "沈砚",
                  persona: "冷硬寡言的逃亡刀客，左腕结霜，只说短句"
                },
                {
                  id: "c_lu",
                  name: "陆青瓷",
                  persona: "精于算计的渡口茶寮女掌柜，三句不离银钱"
                }
              ],
              directorMessage: "沈砚用二两碎银买夜船，陆青瓷嫌少试探。"
            }
          }
        }
      })) {
        theaterEvents.push(ev);
      }
      const theaterOut = theaterEvents.find(
        (
          e
        ): e is Extract<
          AgentRuntimeEvent,
          { type: "extras_agent.output_updated" }
        > =>
          e.type === "extras_agent.output_updated" &&
          e.payload.output.kind === "character-theater-result"
      );
      expect(theaterOut).toBeDefined();
      const thRes =
        theaterOut?.payload.output.kind === "character-theater-result"
          ? theaterOut.payload.output.result
          : undefined;
      expect(thRes?.mode).toBe("roleplay");
      expect((thRes?.turns ?? []).length).toBeGreaterThanOrEqual(1);
      expect(thRes?.turns[0]?.dialogue ?? "").not.toContain("```json");

      if (process.env.WRITER_LIVE_STUDIO_DUMP_PATH) {
        await writeFile(
          process.env.WRITER_LIVE_STUDIO_DUMP_PATH,
          JSON.stringify({ imRes, thRes }, null, 2),
          "utf8"
        );
      }
    }, 300_000);
  }
);
