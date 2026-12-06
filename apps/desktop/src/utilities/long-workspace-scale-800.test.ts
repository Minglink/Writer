import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { afterEach, describe, expect, it } from "vitest";
import {
  createEmptyLongMarkdownFileReference,
  longCharacterCoreProfileFileId,
  longCharacterFilePath,
  longCharacterRelationshipsFileId,
  longWorldbuildingItemContentPath,
  longWorldbuildingItemFileId,
  type CommandResult
} from "@writer/contracts";
import { assembleLongChapterEvidence } from "../../../../packages/agent-runtime/src/long-chapter-evidence-assembler";
import type { LongQueryCommandEnvelope } from "@writer/agent-runtime";
import { LongWorkspaceService } from "./long-workspace-service";

const temporaryRoots: string[] = [];

async function temporaryRoot(prefix: string): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), prefix)));
  temporaryRoots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) =>
      rm(root, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100
      })
    )
  );
});

describe("LongWorkspaceService 805-chapter scale, search, and Lorebook recall", () => {
  it("imports an 805-chapter single TXT novel into 100-chapter volumes, searches across all chapters with warm cache, and recalls Lorebook entities & multi-volume foreshadowing at Chapter 805", async () => {
    const root = await temporaryRoot("writer-scale-805-");
    const novelTxtPath = join(root, "九霄长卷八百章.txt");

    const chapters: string[] = [];
    const filler =
      "山风掠过青石断崖，远处云海翻涌如墨，夜色下的山门灯火摇曳不定，众人屏息凝神等待变局。";
    for (let i = 1; i <= 805; i += 1) {
      const marker =
        i === 15
          ? "韩绝尘左袖残破，腕间系着一枚暗哑青铜古铃。"
          : i === 803
            ? "石碑裂缝里露出一卷玄冰断魂契_803，寒意逼人。"
            : "";
      chapters.push(
        `第${i}章 风起第${i}重关\n\n${marker}${filler.repeat(18)}\n`
      );
    }
    await writeFile(novelTxtPath, chapters.join("\n"), "utf8");

    const service = new LongWorkspaceService({
      userDataPath: join(root, "user-data")
    });

    // 1. Preview & import single 805-chapter TXT file
    const booksDir = join(root, "books");
    await mkdir(booksDir, { recursive: true });
    const preview = await service.previewContinuationImport(novelTxtPath);
    const totalScannedChapters = preview.volumes.reduce(
      (sum, vol) => sum + vol.chapters.length,
      0
    );
    expect(totalScannedChapters).toBe(805);
    expect(preview.volumes).toHaveLength(9);

    const imported = await service.importContinuationBook({
      parentDirectory: booksDir,
      sourcePath: novelTxtPath,
      expectedFingerprint: preview.sourceFingerprint,
      title: "九霄长卷八百章",
      genre: "东方玄幻"
    });
    const bookId = imported.book.id;

    // 2. Measure open() latency on 805-chapter book
    const tOpenStart = performance.now();
    const opened = await service.open({ bookId });
    const openMs = performance.now() - tOpenStart;
    expect(opened.summary.navigation.counts.chapterCards).toBe(805);
    expect(opened.summary.navigation.counts.volumes).toBe(9);
    expect(openMs).toBeLessThan(2500);

    // 3. Whole-book cursor-paginated search for Chapter 803 token (cold vs warm cache)
    const runWholeBookSearch = async (query: string) => {
      const hits = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = await service.search({
          bookId,
          query,
          scope: "draft",
          limit: 20,
          maxSnippetCharacters: 160,
          ...(cursor ? { cursor } : {})
        });
        pages += 1;
        hits.push(...page.hits);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return { hits, pages };
    };

    const tColdSearch = performance.now();
    const coldHits = await runWholeBookSearch("玄冰断魂契_803");
    const coldSearchMs = performance.now() - tColdSearch;
    expect(coldHits.pages).toBeGreaterThan(8);
    expect(coldHits.hits).toHaveLength(1);

    const tWarmSearch = performance.now();
    const warmHits = await runWholeBookSearch("玄冰断魂契_803");
    const warmSearchMs = performance.now() - tWarmSearch;
    expect(warmHits.hits).toHaveLength(1);
    expect(warmSearchMs).toBeLessThan(Math.max(400, coldSearchMs));

    // 4. Add Worldbuilding rule, returning Character, and Chapter-805 Foreshadowing thread
    const nowIso = new Date().toISOString();
    let { workspaceIndex } = await service.getWorkspaceIndex({ bookId });
    const rulesCat = workspaceIndex.worldbuilding.find(
      (c) => c.format === "list"
    )!;
    const worldItemId = "worlditem_jiuxiao_805";
    const charId = "character_hanjuechen_15";
    const threadId = "foreshadow_bell_805";
    const targetCard = workspaceIndex.plot.chapterCards.at(-1)!;

    const setupRes = await service.applyOperations({
      bookId,
      batch: {
        updatedAt: nowIso,
        operations: [
          {
            type: "worldbuildingItem.create",
            categoryId: rulesCat.id,
            item: {
              id: worldItemId,
              title: "九霄锁灵阵",
              order:
                (rulesCat.format === "list" ? rulesCat.items.length : 0) + 1,
              file: createEmptyLongMarkdownFileReference(
                longWorldbuildingItemFileId(worldItemId),
                longWorldbuildingItemContentPath(rulesCat.id, worldItemId),
                nowIso
              )
            }
          },
          {
            type: "character.create",
            character: {
              id: charId,
              name: "韩绝尘",
              group: "major_supporting",
              order: workspaceIndex.characters.length + 1,
              aliases: ["古铃客"]
            },
            files: {
              characterId: charId,
              coreProfile: createEmptyLongMarkdownFileReference(
                longCharacterCoreProfileFileId(charId),
                longCharacterFilePath(charId, "core-profile.md"),
                nowIso
              ),
              relationships: createEmptyLongMarkdownFileReference(
                longCharacterRelationshipsFileId(charId),
                longCharacterFilePath(charId, "relationships.md"),
                nowIso
              )
            }
          },
          {
            type: "foreshadowing.create",
            thread: {
              id: threadId,
              title: "青铜古铃开启锁灵阵眼",
              coreQuestion: "韩绝尘腕间青铜古铃究竟有何来历？",
              hiddenTruth: "青铜古铃实为九霄锁灵阵阵枢钥匙。",
              plannedSpan: "cross_volume",
              truthEventId: null,
              expectedReaderEffect: "跨八百章重逢揭晓伏笔",
              status: "planned",
              beats: []
            }
          },
          {
            type: "foreshadowingBeat.create",
            threadId,
            beat: {
              id: "beat_payoff_805",
              type: "payoff",
              order: 1,
              volumeId: targetCard.volumeId,
              arcId: null,
              eventId: null,
              placementId: null,
              chapterCardId: targetCard.id,
              plannedScope: "第805章回收",
              note: "破开锁灵阵中枢",
              status: "planned",
              commitId: null
            }
          }
        ],
        documentWrites: []
      }
    });
    workspaceIndex = setupRes.operationResult.snapshot;

    await service.writeDocument({
      bookId,
      fileId: longWorldbuildingItemFileId(worldItemId),
      content:
        "# 九霄锁灵阵\n\n阵内压制一切御空灵力，唯有佩戴青铜古铃者可免疫阵纹反噬。"
    });
    await service.writeDocument({
      bookId,
      fileId: longCharacterCoreProfileFileId(charId),
      content:
        "# 韩绝尘\n\n第十五章断崖旧友，左袖残缺，精通古阵破法，性格冷峻重诺。"
    });

    // Active continuation chapter card is chapter 805 (index 804)
    const targetChapter = workspaceIndex.chapters.find(
      (c) => c.chapterCardId === targetCard.id
    )!;
    await service.writeDocument({
      bookId,
      fileId: targetChapter.card.id,
      content:
        "# 第805章 终局破阵\n\n视角：第三人称限知（林渊）\n\n本章细纲：林渊踏入九霄锁灵阵核心，阔别数百章的韩绝尘再度现身助阵。"
    });

    // 5. Assemble evidence for Chapter 805 via LongCommandExecutor
    const executor = async (
      envelope: LongQueryCommandEnvelope
    ): Promise<CommandResult> => {
      if (envelope.type === "long.getWorkspaceIndex") {
        return {
          status: "accepted",
          requestId: envelope.id,
          payload: await service.getWorkspaceIndex(envelope.payload)
        };
      }
      if (envelope.type === "long.readDocument") {
        return {
          status: "accepted",
          requestId: envelope.id,
          payload: await service.readDocument(envelope.payload)
        };
      }
      if (envelope.type === "long.readAgentsMd") {
        return {
          status: "accepted",
          requestId: envelope.id,
          payload: await service.readAgentsMd(envelope.payload)
        };
      }
      throw new Error(`Unexpected command: ${envelope.type}`);
    };

    const tEvidenceStart = performance.now();
    const assembled = await assembleLongChapterEvidence(
      {
        runId: "run_scale_805",
        sessionId: "sess_scale_805",
        prompt: "请执笔写出第八百零五章正文",
        workspaceContext: {
          workspaceType: "long",
          longWorkspace: {
            bookId,
            title: "九霄长卷八百章"
          }
        } as never,
        longAgentProfile: {
          readAccess: {
            workspaceRoots: [
              "worldbuilding",
              "character_design",
              "plot_design",
              "draft",
              "continuity_ledger"
            ]
          }
        } as never,
        longCommandExecutor: executor
      },
      { overrideChapterCardId: targetCard.id }
    );
    const evidenceMs = performance.now() - tEvidenceStart;

    console.info(
      JSON.stringify({
        scale805Benchmark: {
          openMs: Math.round(openMs),
          coldSearchMs: Math.round(coldSearchMs),
          warmSearchMs: Math.round(warmSearchMs),
          evidenceMs: Math.round(evidenceMs)
        }
      })
    );

    expect(assembled).not.toBeNull();
    expect(assembled!.kind).toBe("evidence");
    expect(assembled!.text).toContain("青铜古铃开启锁灵阵眼");
    expect(assembled!.text).toContain("韩绝尘");
    expect(assembled!.text).toContain("九霄锁灵阵");
    expect(assembled!.text).not.toContain("开篇第 1 章铁律");
    expect(evidenceMs).toBeLessThan(1500);
  }, 90_000);
});
