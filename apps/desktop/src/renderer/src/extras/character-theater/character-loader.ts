import {
  createDefaultCreativePlotStages,
  latestCommittedContinuityChapter,
  type ChatAssistantProjectRef,
  type LongWorkspaceIndexSnapshot,
  type TheaterCharacter,
  type WriterApi
} from "@writer/contracts/renderer";

export interface TheaterBookOption {
  id: string;
  kind: "long" | "short";
  projectType?: "long" | "short" | "script";
  title: string;
}

export interface LoadedTheaterBookCast {
  projectRef: ChatAssistantProjectRef;
  bookTitle: string;
  worldContext: string;
  foreshadowingContext: string;
  latestChapterContext: string;
  characters: TheaterCharacter[];
  warnings: string[];
}

const MAX_LOADED_CHARACTERS = 30;
const CORE_PROFILE_MAX_CHARS = 6_000;
const PERSONA_TOTAL_MAX_CHARS = 7_900;
const WORLD_CONTEXT_MAX_CHARS = 5_800;
const LATEST_CHAPTER_MAX_CHARS = 3_900;

const STAGE_BOILERPLATE_DESCRIPTIONS = new Set<string>(
  createDefaultCreativePlotStages().map((stage) => stage.description.trim())
);

export function isDefaultLongAgentsTemplate(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith("# 长篇上下文") &&
    trimmed.includes("本文说明五个阶段各自写什么")
  ) {
    return true;
  }
  return (
    trimmed.includes("本文说明五个阶段各自写什么") &&
    trimmed.includes("## 持续性账本阶段")
  );
}

function isBoilerplateStageDocument(
  content: string,
  stageTitle?: string
): boolean {
  const trimmed = content.trim();
  if (!trimmed) return true;
  if (STAGE_BOILERPLATE_DESCRIPTIONS.has(trimmed)) return true;
  if (
    (trimmed.startsWith("# 短篇上下文") ||
      trimmed.startsWith("# 剧本上下文")) &&
    trimmed.includes("## 建设思路")
  ) {
    return true;
  }
  if (stageTitle && trimmed === `# ${stageTitle}`) return true;
  return false;
}

export function orderLongChapterCards(
  workspaceIndex: Pick<LongWorkspaceIndexSnapshot, "plot">
) {
  const volumeOrder = new Map(
    workspaceIndex.plot.volumes.map((vol, idx) => [
      vol.id,
      vol.order ?? idx + 1
    ])
  );
  return [...workspaceIndex.plot.chapterCards].sort((a, b) => {
    const va = volumeOrder.get(a.volumeId) ?? Number.MAX_SAFE_INTEGER;
    const vb = volumeOrder.get(b.volumeId) ?? Number.MAX_SAFE_INTEGER;
    if (va !== vb) return va - vb;
    return a.narrativeOrder - b.narrativeOrder;
  });
}

const GENERIC_SECTION_TITLES = new Set([
  "人物设计",
  "人物设定",
  "角色设计",
  "角色设定",
  "人物概览",
  "概览",
  "核心人物",
  "出场人物",
  "主要人物",
  "人物列表",
  "角色列表",
  "人物小传"
]);

function parseHeadingNameAndRole(rawHeading: string): {
  name: string;
  role?: string;
} {
  const cleaned = rawHeading
    .replace(/^\d+[.、)\s]+/u, "")
    .replace(/^[*_`~\s]+|[*_`~\s]+$/gu, "")
    .trim();
  const parenMatch =
    /^([^（(：:—-]{1,40})\s*[（(]([^）)]{1,40})[）)]\s*$/u.exec(cleaned);
  if (parenMatch) {
    return {
      name: parenMatch[1]!.trim().slice(0, 80),
      role: parenMatch[2]!.trim().slice(0, 80)
    };
  }
  const sepMatch =
    /^([^：:—\-|｜]{1,36})\s*(?:[：:|｜]|——|--)\s*(.{1,40})$/u.exec(cleaned);
  if (sepMatch) {
    return {
      name: sepMatch[1]!.trim().slice(0, 80),
      role: sepMatch[2]!.trim().slice(0, 80)
    };
  }
  return { name: cleaned.slice(0, 80) };
}

const ATTRIBUTE_FIELD_LABELS = new Set([
  "姓名",
  "名字",
  "年龄",
  "性别",
  "身份",
  "定位",
  "性格",
  "外貌",
  "背景",
  "欲望",
  "核心欲望",
  "恐惧",
  "缺陷",
  "秘密",
  "底线",
  "动机",
  "口癖",
  "语言风格",
  "人物关系",
  "关系",
  "人物弧"
]);

export function extractShortTextCharacters(
  markdown: string,
  bookTitle: string,
  fallbackWorldContext: string
): TheaterCharacter[] {
  const trimmed = markdown.trim();
  if (trimmed) {
    for (const headingPattern of [
      /^(#{2,4})\s+(.+)$/gmu,
      /^(#)\s+(.+)$/gmu
    ] as const) {
      const matches: Array<{
        level: number;
        heading: string;
        headerStart: number;
        bodyStart: number;
      }> = [];
      let m: RegExpExecArray | null;
      while ((m = headingPattern.exec(trimmed)) !== null) {
        matches.push({
          level: m[1]!.length,
          heading: m[2]!.trim(),
          headerStart: m.index,
          bodyStart: m.index + m[0].length
        });
      }

      const headingCards: TheaterCharacter[] = [];
      for (let i = 0; i < matches.length; i++) {
        const cur = matches[i]!;
        const next = matches[i + 1];
        const sectionBody = trimmed
          .slice(cur.bodyStart, next ? next.headerStart : trimmed.length)
          .trim();
        if (!sectionBody) continue;
        const { name, role } = parseHeadingNameAndRole(cur.heading);
        if (
          !name ||
          ATTRIBUTE_FIELD_LABELS.has(name) ||
          (GENERIC_SECTION_TITLES.has(name) && matches.length > 1)
        ) {
          continue;
        }
        if (GENERIC_SECTION_TITLES.has(name) && matches.length === 1) {
          break;
        }
        headingCards.push({
          id: `char-sec-${headingCards.length + 1}`,
          name,
          ...(role ? { role } : { role: "书内人物" }),
          persona: sectionBody.slice(0, CORE_PROFILE_MAX_CHARS)
        });
        if (headingCards.length >= MAX_LOADED_CHARACTERS) break;
      }
      if (headingCards.length > 0) {
        return headingCards;
      }
    }

    // Try bullet/numbered/bold character items: `- **角色名**（身份）：设定...` or `**角色名**：设定...`
    const bulletRegex =
      /^(?:(?:[-*+]|\d+[.、])\s*)?\*\*([^*\n：:（(]{1,32})\*\*\s*(?:[（(]([^）)\n]{1,32})[）)])?\s*[：:]\s*(.+)$/gmu;
    const bulletCards: TheaterCharacter[] = [];
    let bm: RegExpExecArray | null;
    while ((bm = bulletRegex.exec(trimmed)) !== null) {
      const name = bm[1]!.trim().slice(0, 80);
      const role = bm[2]?.trim().slice(0, 80);
      const persona = bm[3]!.trim().slice(0, CORE_PROFILE_MAX_CHARS);
      if (
        name &&
        persona &&
        !GENERIC_SECTION_TITLES.has(name) &&
        !ATTRIBUTE_FIELD_LABELS.has(name)
      ) {
        bulletCards.push({
          id: `char-item-${bulletCards.length + 1}`,
          name,
          ...(role ? { role } : { role: "书内人物" }),
          persona
        });
      }
      if (bulletCards.length >= MAX_LOADED_CHARACTERS) break;
    }
    if (bulletCards.length > 0) {
      return bulletCards;
    }

    return [
      {
        id: "char-overview-1",
        name: "核心角色",
        role: "书内人物设定",
        persona: trimmed.slice(0, CORE_PROFILE_MAX_CHARS)
      }
    ];
  }

  return [
    {
      id: "char-fallback-1",
      name: "主角",
      role: `《${bookTitle}》核心人物`,
      persona:
        fallbackWorldContext.trim().slice(0, 2_400) ||
        `《${bookTitle}》的核心视角主角，请结合下方剧情背景展开第一人称访谈或互动。`
    }
  ];
}

export async function listTheaterBookOptions(
  api: Pick<WriterApi, "long" | "catalog">
): Promise<TheaterBookOption[]> {
  const options: TheaterBookOption[] = [];
  try {
    const longList = await api.long.list();
    for (const book of longList.books) {
      options.push({
        id: book.id,
        kind: "long",
        projectType: "long",
        title: `[长篇] ${book.title}`
      });
    }
  } catch {
    // Ignore if long books cannot be listed.
  }

  try {
    const snapshot = await api.catalog.snapshot();
    for (const book of snapshot.books) {
      if (book.bookType === "short" || book.bookType === "script") {
        options.push({
          id: book.id,
          kind: "short",
          projectType: book.bookType,
          title: `[${book.bookType === "script" ? "剧本" : "短篇"}] ${book.title}`
        });
      }
    }
  } catch {
    // Ignore if catalog snapshot is unavailable.
  }
  return options;
}

async function readLongDocSafe(
  api: Pick<WriterApi, "long">,
  bookId: string,
  fileId: string | undefined,
  maxCharacters: number
): Promise<string> {
  if (!fileId) return "";
  try {
    const res = await api.long.readDocument({
      bookId,
      fileId,
      offset: 0,
      maxCharacters
    });
    return res.content.trim();
  } catch {
    return "";
  }
}

async function readLongDocTailSafe(
  api: Pick<WriterApi, "long">,
  bookId: string,
  fileId: string,
  tailCharacters: number
): Promise<string> {
  try {
    const head = await api.long.readDocument({
      bookId,
      fileId,
      offset: 0,
      maxCharacters: tailCharacters
    });
    if (head.nextOffset === null || head.totalCharacters <= tailCharacters) {
      return head.content.trim();
    }
    const tail = await api.long.readDocument({
      bookId,
      fileId,
      offset: Math.max(0, head.totalCharacters - tailCharacters),
      maxCharacters: tailCharacters
    });
    return tail.content.trim();
  } catch {
    return "";
  }
}

export async function loadCharactersFromBook(
  api: Pick<WriterApi, "long" | "catalog">,
  option: TheaterBookOption
): Promise<LoadedTheaterBookCast> {
  const warnings: string[] = [];

  if (option.kind === "long") {
    const [{ workspaceIndex }, agents] = await Promise.all([
      api.long.getWorkspaceIndex({ bookId: option.id }),
      api.long
        .readAgentsMd({ bookId: option.id })
        .catch(() => ({ content: "" }))
    ]);

    const orderedCards = orderLongChapterCards(workspaceIndex);
    const chapterByCardId = new Map(
      workspaceIndex.chapters.map((entry) => [entry.chapterCardId, entry])
    );
    const orderedChapterEntries = orderedCards
      .map((card) => chapterByCardId.get(card.id))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

    // 1. Build real worldContext from bookLine + worldbuilding categories (+ custom AGENTS.md only if customized)
    const worldParts: string[] = [];
    const bookLineText = await readLongDocSafe(
      api,
      option.id,
      workspaceIndex.bookLine?.id,
      2_200
    );
    if (bookLineText) {
      worldParts.push(`【全书故事线】\n${bookLineText}`);
    }

    const sortedWorldCats = [...(workspaceIndex.worldbuilding ?? [])].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );
    let worldCharsSoFar = worldParts.join("\n\n").length;
    for (const category of sortedWorldCats) {
      if (worldCharsSoFar >= 4_600) break;
      if (category.format === "text") {
        const catText = await readLongDocSafe(
          api,
          option.id,
          category.file.id,
          1_400
        );
        if (catText) {
          const block = `【${category.title}】\n${catText}`;
          worldParts.push(block);
          worldCharsSoFar += block.length;
        }
      } else if (category.format === "list") {
        const subParts: string[] = [];
        const overviewText = await readLongDocSafe(
          api,
          option.id,
          category.overview?.id,
          1_000
        );
        if (overviewText) subParts.push(overviewText);
        const sortedItems = [...category.items]
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          .slice(0, 6);
        for (const item of sortedItems) {
          if (worldCharsSoFar >= 4_600) break;
          const itemText = await readLongDocSafe(
            api,
            option.id,
            item.file.id,
            700
          );
          if (itemText) {
            subParts.push(`- ${item.title}：${itemText}`);
            worldCharsSoFar += itemText.length;
          }
        }
        if (subParts.length > 0) {
          const block = `【${category.title}】\n${subParts.join("\n")}`;
          worldParts.push(block);
          worldCharsSoFar += block.length;
        }
      }
    }

    if (agents.content.trim() && !isDefaultLongAgentsTemplate(agents.content)) {
      worldParts.push(
        `【作者补充总纲】\n${agents.content.trim().slice(0, 1_600)}`
      );
    }
    const worldContext = worldParts
      .join("\n\n")
      .slice(0, WORLD_CONTEXT_MAX_CHARS);

    // 2. Load up to 30 characters with coreProfile (6000) + relationships + currentState
    const fileByCharId = new Map(
      (workspaceIndex.characterFiles ?? []).map((entry) => [
        entry.characterId,
        entry
      ])
    );
    const typeTitleById = new Map(
      (workspaceIndex.characterTypes ?? []).map((type) => [type.id, type.title])
    );
    const sortedCharacters = [...(workspaceIndex.characters ?? [])]
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .slice(0, MAX_LOADED_CHARACTERS);

    async function readCharacterCurrentStateText(
      characterId: string
    ): Promise<string> {
      const candidateFileIds: string[] = [];
      if (workspaceIndex.ledger?.commits?.length) {
        const committed = latestCommittedContinuityChapter(
          workspaceIndex,
          (ch) =>
            (ch.characterContinuity ?? []).some(
              (cc) => cc.characterId === characterId
            )
        );
        const found = committed?.characterContinuity?.find(
          (cc) => cc.characterId === characterId
        );
        if (found?.currentState?.id) {
          candidateFileIds.push(found.currentState.id);
        }
      }
      for (let i = orderedChapterEntries.length - 1; i >= 0; i--) {
        const found = orderedChapterEntries[i]?.characterContinuity?.find(
          (cc) => cc.characterId === characterId
        );
        const id = found?.currentState?.id;
        if (id && !candidateFileIds.includes(id)) {
          candidateFileIds.push(id);
        }
      }
      for (const fileId of candidateFileIds) {
        const text = await readLongDocSafe(api, option.id, fileId, 850);
        if (text) return text;
      }
      const projectedFacts = (
        workspaceIndex.ledger?.projection?.facts ?? []
      ).filter(
        (fact) => fact.domain === "character" && fact.subjectId === characterId
      );
      if (projectedFacts.length > 0) {
        return projectedFacts
          .map((fact) => `- ${fact.field}：${fact.value}`)
          .join("\n")
          .slice(0, 850);
      }
      return "";
    }

    const characters: TheaterCharacter[] = [];
    for (const entry of sortedCharacters) {
      const files = fileByCharId.get(entry.id);
      let coreText = "";
      if (files?.coreProfile?.id) {
        try {
          const doc = await api.long.readDocument({
            bookId: option.id,
            fileId: files.coreProfile.id,
            offset: 0,
            maxCharacters: CORE_PROFILE_MAX_CHARS
          });
          coreText = doc.content.trim();
        } catch {
          warnings.push(
            `角色「${entry.name}」的核心档案读取失败，已回退为基础信息。`
          );
        }
      }
      const [relText, stateText] = await Promise.all([
        readLongDocSafe(api, option.id, files?.relationships?.id, 950),
        readCharacterCurrentStateText(entry.id)
      ]);

      const suffixBlocks = [
        relText ? `【人物关系】\n${relText}` : "",
        stateText ? `【当前状态】\n${stateText}` : ""
      ].filter(Boolean);
      const suffixText = suffixBlocks.join("\n\n");
      const coreBudget = Math.min(
        CORE_PROFILE_MAX_CHARS,
        Math.max(
          800,
          PERSONA_TOTAL_MAX_CHARS - (suffixText ? suffixText.length + 2 : 0)
        )
      );
      const fittedCore = (coreText || entry.name).slice(0, coreBudget);
      const persona = suffixText
        ? `${fittedCore}\n\n${suffixText}`
        : fittedCore;
      const roleTitle = typeTitleById.get(entry.group);
      characters.push({
        id: entry.id,
        name: entry.name,
        ...(roleTitle ? { role: roleTitle } : {}),
        persona: persona.slice(0, PERSONA_TOTAL_MAX_CHARS)
      });
    }

    // 3. Unresolved foreshadowing
    const unresolved = (workspaceIndex.plot?.foreshadowing ?? [])
      .filter((f) => f.status !== "resolved" && f.status !== "abandoned")
      .slice(0, 20)
      .map(
        (f, idx) => `${idx + 1}. 【${f.title}】(${f.status})：${f.coreQuestion}`
      );
    const foreshadowingContext = unresolved.join("\n").slice(0, 3_800);

    // 4. Latest written chapter tail + handoff (sorted by volume + narrativeOrder; fallback to Ch1 card)
    let latestChapterContext = "";
    const writtenCards = orderedCards.filter((card) => {
      const ch = chapterByCardId.get(card.id);
      if (!ch) return false;
      const sizeBytes = (ch.body as { sizeBytes?: number } | undefined)
        ?.sizeBytes;
      return ch.bodyStatus === "written" || (sizeBytes ?? 0) > 0;
    });

    for (let i = writtenCards.length - 1; i >= 0; i--) {
      const card = writtenCards[i]!;
      const ch = chapterByCardId.get(card.id)!;
      const [bodyTail, handoffText] = await Promise.all([
        readLongDocTailSafe(api, option.id, ch.body.id, 2_500),
        readLongDocSafe(api, option.id, ch.handoff?.id, 1_100)
      ]);
      if (bodyTail || handoffText) {
        latestChapterContext = [
          `【最新已写章：${card.title}】`,
          bodyTail,
          handoffText ? `【章末交接（Handoff）】\n${handoffText}` : ""
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, LATEST_CHAPTER_MAX_CHARS);
        break;
      }
    }

    if (!latestChapterContext && orderedCards.length > 0) {
      const firstCard = orderedCards[0]!;
      const firstFiles = chapterByCardId.get(firstCard.id);
      const cardText = await readLongDocSafe(
        api,
        option.id,
        firstFiles?.card?.id,
        2_500
      );
      if (cardText) {
        latestChapterContext =
          `【首章章卡规划：${firstCard.title}】\n${cardText}`.slice(
            0,
            LATEST_CHAPTER_MAX_CHARS
          );
      }
    }

    return {
      projectRef: { projectType: "long", projectId: option.id },
      bookTitle: option.title.replace(/^\[[^\]]+\]\s*/u, ""),
      worldContext,
      foreshadowingContext,
      latestChapterContext,
      characters,
      warnings
    };
  }

  // Short / Script books
  const snapshot = await api.catalog.snapshot();
  const book = snapshot.books.find((b) => b.id === option.id);
  const resolvedProjectType: "short" | "script" =
    book?.bookType === "script" || option.projectType === "script"
      ? "script"
      : "short";
  const cleanBookTitle =
    book?.title ?? option.title.replace(/^\[[^\]]+\]\s*/u, "");

  let worldContext = "";
  let latestChapterContext = "";
  let characters: TheaterCharacter[] = [];

  if (book && book.bookType !== "academic") {
    const stageLabels: ReadonlyArray<[string, string]> = [
      ["worldbuilding", "世界观"],
      ["intro_design", "导语设计"],
      ["plot_design", "剧情设计"]
    ];
    const worldParts: string[] = [];
    for (const [docId, label] of stageLabels) {
      const doc = book.documents.find((d) => d.id === docId);
      const raw = doc?.content?.trim() ?? "";
      if (raw && !isBoilerplateStageDocument(raw, label)) {
        worldParts.push(`【${label}】\n${raw.slice(0, 2_200)}`);
      }
    }
    worldContext = worldParts.join("\n\n").slice(0, WORLD_CONTEXT_MAX_CHARS);

    for (let i = book.draft.sections.length - 1; i >= 0; i--) {
      const sec = book.draft.sections[i]!;
      const bodyText = sec.body.content.trim();
      const stateText = sec.characterState.content.trim();
      if (bodyText || stateText) {
        latestChapterContext = [
          `【最新正文小节：${sec.title}】`,
          bodyText ? bodyText.slice(-2_400) : "",
          stateText ? `【人物状态】\n${stateText.slice(0, 900)}` : ""
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, LATEST_CHAPTER_MAX_CHARS);
        break;
      }
    }

    if (
      book.characterStructure.format === "list" &&
      book.characterStructure.items.length > 0
    ) {
      const sortedItems = [...book.characterStructure.items]
        .sort((a, b) => a.order - b.order)
        .slice(0, MAX_LOADED_CHARACTERS);
      for (const item of sortedItems) {
        const doc = book.documents.find((d) => d.id === item.id);
        characters.push({
          id: item.id,
          name: item.title.slice(0, 80),
          role: "书内人物",
          persona:
            doc?.content?.trim().slice(0, CORE_PROFILE_MAX_CHARS) || item.title
        });
      }
    } else {
      const charOverviewDoc = book.documents.find(
        (d) => d.id === "character_design"
      );
      const rawCharText = charOverviewDoc?.content?.trim() ?? "";
      const effectiveCharText = isBoilerplateStageDocument(
        rawCharText,
        "人物设计"
      )
        ? ""
        : rawCharText;
      characters = extractShortTextCharacters(
        effectiveCharText,
        cleanBookTitle,
        worldContext
      );
    }
  }

  return {
    projectRef: { projectType: resolvedProjectType, projectId: option.id },
    bookTitle: cleanBookTitle,
    worldContext,
    foreshadowingContext: "",
    latestChapterContext,
    characters,
    warnings
  };
}
