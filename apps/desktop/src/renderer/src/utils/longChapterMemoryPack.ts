import type { LongWorkspaceIndexSnapshot } from "@writer/contracts";

export interface LorebookRadarHit {
  id: string;
  kind: "character" | "worldbuilding";
  label: string;
  matchedTerm: string;
  fileId: string | null;
}

export interface LongChapterMemorySummary {
  currentChapterCardId: string | null;
  currentChapterTitle: string;
  currentCardFileId: string | null;
  currentBodyFileId: string | null;
  isPendingArchive: boolean;
  isCommitted: boolean;
  previousChapterTitle: string | null;
  previousHandoffFileId: string | null;
  openForeshadowings: Array<{
    id: string;
    title: string;
    status: string;
    scheduledHere?: boolean;
  }>;
  lorebookHits: LorebookRadarHit[];
  characterCount: number;
  worldbuildingCategoryCount: number;
}

export interface BookMemoryTemplateSnippet {
  id: string;
  labelZh: string;
  labelEn: string;
  contentZh: string;
  contentEn: string;
}

export const BOOK_MEMORY_SNIPPETS: readonly BookMemoryTemplateSnippet[] = [
  {
    id: "voice-and-banned-words",
    labelZh: "+ 文风与禁词",
    labelEn: "+ Voice & Avoid List",
    contentZh:
      "\n## 文风与禁词约定\n- 叙述基调：克制、有画面感，避免空泛总结句和过度解释人物心理。\n- 尽量少用/避免：不由得、赫然、嘴角勾起一抹弧度、眼神一凛。\n",
    contentEn:
      "\n## Voice & Avoid List\n- Tone: restrained, concrete imagery; avoid summarizing emotions the scene already shows.\n- Avoid overused filler phrases.\n"
  },
  {
    id: "character-voice-lines",
    labelZh: "+ 人物口癖与底线",
    labelEn: "+ Character Voice & Lines",
    contentZh:
      "\n## 人物口癖与行为红线\n- 主角说话简短，面对质疑先反问而不急于自证。\n- 任何角色不得在缺乏信息来源的情况下提前得知未揭露的秘密。\n",
    contentEn:
      "\n## Character Voice & Red Lines\n- Keep dialogue distinct per character.\n- Characters never act on secrets they have not yet learned in-story.\n"
  },
  {
    id: "pov-and-suspense",
    labelZh: "+ 视角与悬念边界",
    labelEn: "+ POV & Suspense Boundary",
    contentZh:
      "\n## 视角与悬念边界\n- 严格遵守当前章单一视角，不切全知上帝视角。\n- 允许读者先于主角察觉异常，但不要替主角提前说破真相。\n",
    contentEn:
      "\n## POV & Suspense Boundary\n- Stay strictly inside the active POV character.\n- Let the reader notice clues before the POV character states the answer aloud.\n"
  }
];

export function buildLongChapterMemorySummary(
  index: LongWorkspaceIndexSnapshot | null,
  activeChapterCardId: string | null,
  liveSearchCorpus = ""
): LongChapterMemorySummary {
  if (!index) {
    return {
      currentChapterCardId: null,
      currentChapterTitle: "",
      currentCardFileId: null,
      currentBodyFileId: null,
      isPendingArchive: false,
      isCommitted: false,
      previousChapterTitle: null,
      previousHandoffFileId: null,
      openForeshadowings: [],
      lorebookHits: [],
      characterCount: 0,
      worldbuildingCategoryCount: 0
    };
  }

  const volumeOrder = new Map(index.plot.volumes.map((v) => [v.id, v.order]));
  const orderedCards = [...index.plot.chapterCards].sort((a, b) => {
    const volA = volumeOrder.get(a.volumeId) ?? 0;
    const volB = volumeOrder.get(b.volumeId) ?? 0;
    if (volA !== volB) return volA - volB;
    return a.narrativeOrder - b.narrativeOrder;
  });
  const globalOrderByChapterId = new Map(
    orderedCards.map((c, idx) => [c.id, idx])
  );
  const placementById = new Map(
    (index.plot.narrativePlacements ?? []).map((p) => [p.id, p])
  );

  const activeIdx = activeChapterCardId
    ? orderedCards.findIndex((c) => c.id === activeChapterCardId)
    : -1;
  const activeCard = activeIdx >= 0 ? orderedCards[activeIdx] : undefined;
  const activeChapter = activeCard
    ? index.chapters.find((ch) => ch.chapterCardId === activeCard.id)
    : undefined;

  const prevCard = activeIdx > 0 ? orderedCards[activeIdx - 1] : undefined;
  const prevChapter = prevCard
    ? index.chapters.find((ch) => ch.chapterCardId === prevCard.id)
    : undefined;

  const rankedForeshadowing = (index.plot.foreshadowing ?? [])
    .filter((item) => item.status !== "resolved" && item.status !== "abandoned")
    .map((item) => {
      let scheduledHere = false;
      let latestBeatOrder = -1;
      for (const beat of item.beats ?? []) {
        const beatChId =
          beat.chapterCardId ??
          (beat.placementId
            ? placementById.get(beat.placementId)?.chapterCardId
            : undefined);
        if (!beatChId) continue;
        if (activeCard && beatChId === activeCard.id) scheduledHere = true;
        const ord = globalOrderByChapterId.get(beatChId) ?? -1;
        if (activeIdx < 0 || ord <= activeIdx) {
          if (ord > latestBeatOrder) latestBeatOrder = ord;
        }
      }
      return {
        id: item.id,
        title: item.title,
        status: item.status,
        scheduledHere,
        latestBeatOrder
      };
    })
    .sort(
      (a, b) =>
        Number(b.scheduledHere) - Number(a.scheduledHere) ||
        b.latestBeatOrder - a.latestBeatOrder
    )
    .slice(0, 10)
    .map(({ id, title, status, scheduledHere }) => ({
      id,
      title,
      status,
      ...(scheduledHere ? { scheduledHere: true } : {})
    }));

  const corpus = [activeCard?.title ?? "", liveSearchCorpus].join("\n");
  const lorebookHits: LorebookRadarHit[] = [];
  if (corpus.trim().length > 0) {
    for (const ch of index.characters ?? []) {
      if (lorebookHits.length >= 8) break;
      const charName = typeof ch.name === "string" ? ch.name : "";
      const matched =
        charName.length >= 1 && corpus.includes(charName)
          ? charName
          : (ch.aliases ?? []).find(
              (alias) =>
                typeof alias === "string" &&
                alias.length >= 2 &&
                corpus.includes(alias)
            );
      if (!matched) continue;
      const charFiles = (index.characterFiles ?? []).find(
        (entry) => entry.characterId === ch.id
      );
      lorebookHits.push({
        id: ch.id,
        kind: "character",
        label: charName || matched,
        matchedTerm: matched,
        fileId: charFiles?.coreProfile?.id ?? null
      });
    }
    for (const cat of index.worldbuilding ?? []) {
      if (lorebookHits.length >= 12) break;
      if (cat.format === "list") {
        for (const item of cat.items ?? []) {
          if (lorebookHits.length >= 12) break;
          const itemTitle = typeof item.title === "string" ? item.title : "";
          const tokens = itemTitle
            .split(/[（()）【[\]】·:：/｜|—\-\s]+/u)
            .map((t) => t.trim())
            .filter((t) => t.length >= 2);
          const candidates =
            itemTitle.trim().length >= 2
              ? [itemTitle.trim(), ...tokens]
              : tokens;
          const hitToken = candidates.find((tok) => corpus.includes(tok));
          if (!hitToken) continue;
          lorebookHits.push({
            id: item.id,
            kind: "worldbuilding",
            label: `${cat.title ?? ""}·${itemTitle}`,
            matchedTerm: hitToken,
            fileId: item.file?.id ?? null
          });
        }
      }
    }
  }

  const isCommitted = Boolean(activeChapter?.commitId);
  const isPendingArchive =
    Boolean(activeChapter) &&
    activeChapter?.bodyStatus === "written" &&
    !isCommitted;

  return {
    currentChapterCardId: activeCard?.id ?? null,
    currentChapterTitle: activeCard?.title ?? "",
    currentCardFileId: activeChapter?.card.id ?? null,
    currentBodyFileId: activeChapter?.body.id ?? null,
    isPendingArchive,
    isCommitted,
    previousChapterTitle: prevCard?.title ?? null,
    previousHandoffFileId: prevChapter?.handoff.id ?? null,
    openForeshadowings: rankedForeshadowing,
    lorebookHits,
    characterCount: index.characters.length,
    worldbuildingCategoryCount: index.worldbuilding.length
  };
}
