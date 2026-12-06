import {
  longChapterCardFileId,
  type Book,
  type LongEventConnectionType,
  type LongForeshadowingBeatType,
  type StoryGraphNodeKind,
  type WriterApi
} from "@writer/contracts/renderer";
import {
  buildLongBookSnowflakeTree,
  cleanMarkdownExcerpt,
  createSampleSnowflakeNodes,
  type DeletedSnowflakeItem,
  type SnowflakeNode
} from "./snowflake-builder";

export * from "./snowflake-builder";
export * from "./graph-mutations";

export type StoryNodeKind = StoryGraphNodeKind;

export interface StoryNodeSnapshot {
  label: string;
  kind: StoryNodeKind;
  subtitle: string;
  detail: string;
}

export interface StoryGraphNode {
  id: string;
  label: string;
  kind: StoryNodeKind;
  subtitle: string;
  detail: string;
  status?: string;
  x: number;
  y: number;
  modified?: boolean;
  isCustom?: boolean;
  originalSnapshot?: StoryNodeSnapshot;
}

export interface StoryEdgeSnapshot {
  from: string;
  to: string;
  label: string;
  detail?: string | undefined;
}

export interface StoryGraphEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  detail?: string | undefined;
  modified?: boolean;
  isCustom?: boolean;
  originalSnapshot?: StoryEdgeSnapshot;
}

export interface DeletedStoryGraphItem {
  kind: "node" | "edge";
  id: string;
  label: string;
  summary: string;
}

export interface StoryGraphDataset {
  bookTitle: string;
  aiSummary?: string | undefined;
  nodes: StoryGraphNode[];
  edges: StoryGraphEdge[];
  deletedGraphItems: DeletedStoryGraphItem[];
  snowflakeNodes: SnowflakeNode[];
  deletedSnowflakeItems: DeletedSnowflakeItem[];
}

export const GRAPH_CANVAS_WIDTH = 860;
export const GRAPH_CANVAS_HEIGHT = 480;

const EVENT_CONNECTION_LABELS: Readonly<
  Record<LongEventConnectionType, string>
> = {
  causes: "导致",
  enables: "促成",
  conceals: "掩盖",
  before: "先于",
  same_time: "同时发生",
  overlaps: "交织"
};

const FORESHADOW_BEAT_LABELS: Readonly<
  Record<LongForeshadowingBeatType, string>
> = {
  source: "真相源头",
  plant: "埋设伏笔",
  reinforce: "线索强化",
  misdirect: "误导障眼",
  partial_reveal: "局部揭露",
  reveal: "揭晓真相",
  payoff: "回收兑现",
  aftermath: "回收余波"
};

const FORESHADOW_STATUS_LABELS: Readonly<Record<string, string>> = {
  planned: "待埋设",
  open: "已埋设未回收",
  progressing: "推进中",
  resolved: "已回收",
  abandoned: "已搁置"
};

function makeNodeWithSnapshot(input: {
  id: string;
  label: string;
  kind: StoryNodeKind;
  subtitle?: string;
  detail: string;
  status?: string;
  x?: number;
  y?: number;
}): StoryGraphNode {
  const subtitle = (input.subtitle ?? "").trim();
  const detail = input.detail.trim();
  const label = input.label.trim();
  return {
    id: input.id,
    label,
    kind: input.kind,
    subtitle,
    detail,
    ...(input.status ? { status: input.status } : {}),
    x: input.x ?? 430,
    y: input.y ?? 240,
    originalSnapshot: { label, kind: input.kind, subtitle, detail }
  };
}

function makeEdgeWithSnapshot(input: {
  id: string;
  from: string;
  to: string;
  label: string;
  detail?: string | undefined;
}): StoryGraphEdge {
  const label = input.label.trim();
  const detail = input.detail?.trim() || undefined;
  return {
    id: input.id,
    from: input.from,
    to: input.to,
    label,
    ...(detail ? { detail } : {}),
    originalSnapshot: {
      from: input.from,
      to: input.to,
      label,
      ...(detail ? { detail } : {})
    }
  };
}

/**
 * Hybrid stratified concentric + Fruchterman-Reingold repulsive/spring layout.
 * Completely deterministic so identical topologies always render identically
 * without node clustering around a single hub.
 */
export function layoutStoryGraphNodes(
  nodes: StoryGraphNode[],
  edges: readonly StoryGraphEdge[],
  width = GRAPH_CANVAS_WIDTH,
  height = GRAPH_CANVAS_HEIGHT
): StoryGraphNode[] {
  if (nodes.length === 0) return nodes;
  const cx = width / 2;
  const cy = height / 2;

  if (nodes.length === 1) {
    nodes[0]!.x = Math.round(cx);
    nodes[0]!.y = Math.round(cy);
    return nodes;
  }

  const degree = new Map<string, number>();
  for (const n of nodes) degree.set(n.id, 0);
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }

  const groups: Record<StoryNodeKind, StoryGraphNode[]> = {
    character: [],
    event: [],
    faction: [],
    foreshadowing: [],
    volume: []
  };
  for (const node of nodes) {
    const kind: StoryNodeKind = groups[node.kind] ? node.kind : "faction";
    groups[kind].push(node);
  }

  // Place characters sorted by degree on inner/mid dual ring
  const sortedChars = [...groups.character].sort(
    (a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0)
  );
  sortedChars.forEach((node, idx) => {
    const ring = idx < 5 ? 0 : 1;
    const countInRing =
      ring === 0 ? Math.min(5, sortedChars.length) : sortedChars.length - 5;
    const posInRing = ring === 0 ? idx : idx - 5;
    const angle =
      (Math.PI * 2 * posInRing) / Math.max(1, countInRing) -
      Math.PI / 2 +
      ring * 0.38;
    const rx = sortedChars.length === 1 ? 0 : ring === 0 ? 125 : 210;
    const ry = sortedChars.length === 1 ? 0 : ring === 0 ? 88 : 145;
    node.x = cx + Math.cos(angle) * rx;
    node.y = cy + Math.sin(angle) * ry;
  });

  // Events on upper-right / mid arc
  groups.event.forEach((node, idx) => {
    const angle =
      -Math.PI * 0.55 +
      (Math.PI * 0.95 * (idx + 0.5)) / Math.max(1, groups.event.length);
    node.x = cx + Math.cos(angle) * 265;
    node.y = cy + Math.sin(angle) * 165;
  });

  // Factions on top-left arc
  groups.faction.forEach((node, idx) => {
    const angle =
      -Math.PI * 0.92 +
      (Math.PI * 0.45 * (idx + 0.5)) / Math.max(1, groups.faction.length);
    node.x = cx + Math.cos(angle) * 305;
    node.y = cy + Math.sin(angle) * 180;
  });

  // Foreshadowing on left / lower-left arc
  groups.foreshadowing.forEach((node, idx) => {
    const angle =
      Math.PI * 0.62 +
      (Math.PI * 0.72 * (idx + 0.5)) / Math.max(1, groups.foreshadowing.length);
    node.x = cx + Math.cos(angle) * 320;
    node.y = cy + Math.sin(angle) * 175;
  });

  // Volumes along bottom arc
  groups.volume.forEach((node, idx) => {
    const angle =
      Math.PI * 0.18 +
      (Math.PI * 0.55 * (idx + 0.5)) / Math.max(1, groups.volume.length);
    node.x = cx + Math.cos(angle) * 310;
    node.y = cy + Math.sin(angle) * 185;
  });

  const pos = nodes.map((n) => ({ x: n.x, y: n.y }));
  const indexById = new Map(nodes.map((n, i) => [n.id, i]));
  const idealDist = Math.max(
    96,
    Math.min(
      155,
      Math.sqrt((width * height) / Math.max(4, nodes.length)) * 0.68
    )
  );

  const iterations = 48;
  for (let iter = 0; iter < iterations; iter += 1) {
    const disp = nodes.map(() => ({ x: 0, y: 0 }));
    const temp = (1 - iter / iterations) * 26 + 2;

    // Pairwise repulsion with anisotropic horizontal spread for text labels
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        let dx = pos[i]!.x - pos[j]!.x;
        let dy = (pos[i]!.y - pos[j]!.y) * 1.25;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
          dx = ((i * 17 + j * 31) % 7) - 3 || 1.5;
          dy = ((i * 23 + j * 13) % 5) - 2 || 1.2;
        }
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < idealDist * 1.85) {
          const force = ((idealDist * idealDist) / dist) * 0.65;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force * 0.85;
          disp[i]!.x += fx;
          disp[i]!.y += fy;
          disp[j]!.x -= fx;
          disp[j]!.y -= fy;
        }
      }
    }

    // Gentle edge attraction
    for (const edge of edges) {
      const u = indexById.get(edge.from);
      const v = indexById.get(edge.to);
      if (u === undefined || v === undefined || u === v) continue;
      const dx = pos[v]!.x - pos[u]!.x;
      const dy = pos[v]!.y - pos[u]!.y;
      const dist = Math.hypot(dx, dy) || 1;
      const diff = dist - idealDist * 1.15;
      const pull = diff * 0.09;
      const fx = (dx / dist) * pull;
      const fy = (dy / dist) * pull;
      disp[u]!.x += fx;
      disp[u]!.y += fy;
      disp[v]!.x -= fx;
      disp[v]!.y -= fy;
    }

    // Mild gravity toward center so unanchored nodes do not drift to corners
    for (let i = 0; i < nodes.length; i += 1) {
      disp[i]!.x += (cx - pos[i]!.x) * 0.025;
      disp[i]!.y += (cy - pos[i]!.y) * 0.025;
    }

    const padX = 72;
    const padY = 52;
    for (let i = 0; i < nodes.length; i += 1) {
      const mag = Math.hypot(disp[i]!.x, disp[i]!.y) || 1;
      const step = Math.min(mag, temp);
      pos[i]!.x = Math.max(
        padX,
        Math.min(width - padX, pos[i]!.x + (disp[i]!.x / mag) * step)
      );
      pos[i]!.y = Math.max(
        padY,
        Math.min(height - padY, pos[i]!.y + (disp[i]!.y / mag) * step)
      );
    }
  }

  nodes.forEach((n, idx) => {
    n.x = Math.round(pos[idx]!.x);
    n.y = Math.round(pos[idx]!.y);
  });

  return nodes;
}

export function createSampleStoryDataset(): StoryGraphDataset {
  const nodes: StoryGraphNode[] = [
    makeNodeWithSnapshot({
      id: "char-1",
      label: "林恩",
      kind: "character",
      subtitle: "主角 · 零魔力体修学徒",
      detail: "外城药剂铺出身的平民学徒，魔力为零，靠反差情绪加点纯物理力量。"
    }),
    makeNodeWithSnapshot({
      id: "char-2",
      label: "芙蕾雅",
      kind: "character",
      subtitle: "公爵之女 · 风纪执事",
      detail:
        "银月魔导学院风纪执事，高傲理性，极易把林恩的纯肉身力量脑补成失落神术。"
    }),
    makeNodeWithSnapshot({
      id: "char-3",
      label: "院长巴尔德",
      kind: "character",
      subtitle: "六阶大魔导师",
      detail: "执掌银月魔导学院，坚信“大音希声、零魔力即返璞归真无上境界”。"
    }),
    makeNodeWithSnapshot({
      id: "faction-1",
      label: "银月魔导学院",
      kind: "faction",
      subtitle: "帝国最高魔法学府",
      detail: "奥斯兰帝国一至九阶魔导师圣地，贵族派系与院长特招派暗流涌动。"
    }),
    makeNodeWithSnapshot({
      id: "event-1",
      label: "新生测魔水晶碎裂",
      kind: "event",
      subtitle: "第 1 章核心引爆事件",
      detail: "林恩当众吟唱自编禁咒收割反差情绪，力量暴涨徒手捏裂测魔水晶。"
    }),
    makeNodeWithSnapshot({
      id: "fs-1",
      label: "伏笔：禁地石碑掌印",
      kind: "foreshadowing",
      subtitle: "推进中",
      status: "progressing",
      detail: "后山禁地石碑上的远古掌印为何与林恩 100 点力量铁山靠完全吻合？"
    }),
    makeNodeWithSnapshot({
      id: "vol-1",
      label: "第一卷：银月学院篇",
      kind: "volume",
      subtitle: "第 1 卷 · 40 章",
      detail: "测魔破防 → 魔药课煮火锅 → 贵族决斗一巴掌拍碎三环火球。"
    })
  ];

  const edges: StoryGraphEdge[] = [
    makeEdgeWithSnapshot({
      id: "e1",
      from: "char-1",
      to: "char-2",
      label: "执事追查·迪化脑补",
      detail: "芙蕾雅暗中盯防林恩，却屡次将物理怪力误判为无咏唱禁咒。"
    }),
    makeEdgeWithSnapshot({
      id: "e2",
      from: "char-3",
      to: "char-1",
      label: "力排众议特招",
      detail: "院长认定林恩返璞归真，破格收入核心特训班。"
    }),
    makeEdgeWithSnapshot({
      id: "e3",
      from: "char-2",
      to: "faction-1",
      label: "维护风纪秩序"
    }),
    makeEdgeWithSnapshot({
      id: "e4",
      from: "char-3",
      to: "faction-1",
      label: "执掌学院"
    }),
    makeEdgeWithSnapshot({
      id: "e5",
      from: "char-1",
      to: "event-1",
      label: "徒手捏裂水晶"
    }),
    makeEdgeWithSnapshot({
      id: "e6",
      from: "fs-1",
      to: "event-1",
      label: "埋设伏笔",
      detail: "水晶裂纹纹路与后山禁地掌印同源。"
    }),
    makeEdgeWithSnapshot({
      id: "e7",
      from: "event-1",
      to: "vol-1",
      label: "开篇爆点"
    })
  ];

  layoutStoryGraphNodes(nodes, edges);

  return {
    bookTitle: "示例图谱 · 魔力为零的我，在魔法学院当力王",
    nodes,
    edges,
    deletedGraphItems: [],
    snowflakeNodes: createSampleSnowflakeNodes(),
    deletedSnowflakeItems: []
  };
}

function lineMentionsCharacterTerm(
  line: string,
  term: string,
  requireStructuredPrefixForSingleChar = true
): boolean {
  const cleanTerm = term.trim();
  if (!cleanTerm) return false;
  if (cleanTerm.length >= 2) {
    return line.includes(cleanTerm);
  }
  if (!requireStructuredPrefixForSingleChar) {
    return line.includes(cleanTerm);
  }
  const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const singleCharRegex = new RegExp(
    `^(?:[-*•\\d.)、\\s]*)(?:与|对|和|跟)?\\s*${escaped}\\s*[（(：:—–\\-｜|]`,
    "u"
  );
  return singleCharRegex.test(line);
}

function extractRelationshipLabelFromLine(
  line: string,
  targetNames: readonly string[]
): { label: string; detail: string } {
  const cleanedLine = line
    .replace(/^[-*•\d.)、#\s]+/u, "")
    .replace(/\*\*([^*]+)\*\*/gu, "$1")
    .trim();
  let remainder = cleanedLine;
  for (const name of targetNames) {
    if (!name) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const prefixRegex = new RegExp(
      `^(?:与|对|和|跟)?\\s*${escaped}(?:\\s*[（(][^）)]{0,24}[)）])?\\s*[：:—–\\-｜|，,]\\s*`,
      "u"
    );
    if (prefixRegex.test(remainder)) {
      remainder = remainder.replace(prefixRegex, "").trim();
      break;
    }
  }
  const firstClause =
    remainder
      .split(/[。！？；\n]/u)[0]
      ?.split(/[，,]/u)
      .slice(0, 2)
      .join("，")
      .trim() || cleanedLine;
  const label =
    firstClause.length > 22
      ? `${firstClause.slice(0, 21).trimEnd()}…`
      : firstClause || "互动羁绊";
  return {
    label,
    detail: cleanMarkdownExcerpt(cleanedLine, 260)
  };
}

async function safeReadLongDoc(
  api: Pick<WriterApi, "long">,
  bookId: string,
  fileId: string | undefined,
  maxCharacters = 2_400
): Promise<string> {
  if (!fileId) return "";
  try {
    const res = await api.long.readDocument({
      bookId,
      fileId,
      offset: 0,
      maxCharacters
    });
    return res.content ?? "";
  } catch {
    return "";
  }
}

export async function loadLongBookStoryDataset(
  api: Pick<WriterApi, "long">,
  bookId: string,
  bookTitle: string
): Promise<StoryGraphDataset> {
  const [{ workspaceIndex }, agentsRes] = await Promise.all([
    api.long.getWorkspaceIndex({ bookId }),
    api.long.readAgentsMd({ bookId }).catch(() => ({ content: "" }))
  ]);

  const bookLineContent = await safeReadLongDoc(
    api,
    bookId,
    workspaceIndex.bookLine.id,
    8_000
  );

  const fileByCharId = new Map(
    workspaceIndex.characterFiles.map((entry) => [entry.characterId, entry])
  );
  const typeTitleById = new Map(
    workspaceIndex.characterTypes.map((type) => [type.id, type.title])
  );

  const chars = [...workspaceIndex.characters]
    .sort((a, b) => a.order - b.order)
    .slice(0, 24);

  const charDocs = await Promise.all(
    chars.map(async (ch) => {
      const files = fileByCharId.get(ch.id);
      const [coreProfile, relationships] = await Promise.all([
        safeReadLongDoc(api, bookId, files?.coreProfile.id, 2_000),
        safeReadLongDoc(api, bookId, files?.relationships.id, 3_600)
      ]);
      return { ch, coreProfile, relationships };
    })
  );

  // Read up to 24 chapter cards for Snowflake L5
  const sortedCards = [...workspaceIndex.plot.chapterCards]
    .sort((a, b) => a.narrativeOrder - b.narrativeOrder)
    .slice(0, 24);
  const cardEntries = await Promise.all(
    sortedCards.map(async (card) => {
      const content = await safeReadLongDoc(
        api,
        bookId,
        longChapterCardFileId(card.id),
        1_200
      );
      return [card.id, content] as const;
    })
  );
  const chapterCardSummaries = new Map(cardEntries);

  const nodes: StoryGraphNode[] = [];
  const edges: StoryGraphEdge[] = [];
  const seenEdgeKeys = new Set<string>();

  function pushUniqueEdge(
    from: string,
    to: string,
    label: string,
    detail?: string
  ): void {
    if (!from || !to || from === to) return;
    const pairKey = [from, to].sort().join("::");
    const typedKey = `${pairKey}::${label}`;
    if (seenEdgeKeys.has(typedKey)) return;
    seenEdgeKeys.add(typedKey);
    edges.push(
      makeEdgeWithSnapshot({
        id: `e_${edges.length + 1}_${from}_${to}`.slice(0, 150),
        from,
        to,
        label,
        detail
      })
    );
  }

  const characterProfiles = new Map<string, string>();
  const charPairConnected = new Set<string>();

  // 1. Character nodes (coreProfile summary up to 300 chars, NEVER file paths!)
  for (const { ch, coreProfile } of charDocs) {
    characterProfiles.set(ch.id, coreProfile);
    const groupLabel = typeTitleById.get(ch.group) ?? ch.group;
    const summary = cleanMarkdownExcerpt(coreProfile, 300);
    const aliasText = ch.aliases.length
      ? `别名：${ch.aliases.join("、")}。`
      : "";
    nodes.push(
      makeNodeWithSnapshot({
        id: ch.id,
        label: ch.name,
        kind: "character",
        subtitle: groupLabel,
        detail: summary || `${groupLabel}。${aliasText}暂无核心人设小传。`
      })
    );
  }

  // 2. Real character-to-character edges extracted from `relationships` Markdown
  for (const { ch: sourceChar, relationships } of charDocs) {
    if (!relationships.trim()) continue;
    const lines = relationships
      .split(/\r?\n/u)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^#{1,6}\s/u.test(l));

    for (const { ch: targetChar } of charDocs) {
      if (targetChar.id === sourceChar.id) continue;
      const searchTerms = [targetChar.name, ...targetChar.aliases].filter(
        (term) => term.trim().length >= 1
      );
      const matchedLine = lines.find((line) =>
        searchTerms.some((term) => lineMentionsCharacterTerm(line, term, true))
      );
      if (!matchedLine) continue;

      const pairKey = [sourceChar.id, targetChar.id].sort().join("<->");
      if (charPairConnected.has(pairKey)) continue;
      charPairConnected.add(pairKey);

      const extracted = extractRelationshipLabelFromLine(
        matchedLine,
        searchTerms
      );
      pushUniqueEdge(
        sourceChar.id,
        targetChar.id,
        extracted.label,
        extracted.detail
      );
    }
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const arcById = new Map(workspaceIndex.plot.arcs.map((a) => [a.id, a]));
  const cardById = new Map(
    workspaceIndex.plot.chapterCards.map((c) => [c.id, c])
  );

  // 3. Volumes (sequential volume chain, NOT connected to chars[0]!)
  const vols = [...workspaceIndex.plot.volumes]
    .sort((a, b) => a.order - b.order)
    .slice(0, 10);
  vols.forEach((v, idx) => {
    const chCount = workspaceIndex.plot.chapterCards.filter(
      (c) => c.volumeId === v.id
    ).length;
    const volSummary = cleanMarkdownExcerpt(v.summary, 280);
    nodes.push(
      makeNodeWithSnapshot({
        id: v.id,
        label: v.title,
        kind: "volume",
        subtitle: `第 ${v.order} 卷 · ${chCount} 章`,
        detail: volSummary || `本卷规划 ${chCount} 个章节卡片。`
      })
    );
    nodeIds.add(v.id);
    if (idx > 0) {
      pushUniqueEdge(vols[idx - 1]!.id, v.id, "卷次递进");
    }
  });

  // 4. Story Events & Event Connections & Character Co-occurrence
  const events = [...workspaceIndex.plot.storyEvents]
    .sort((a, b) => a.storyOrder - b.storyOrder)
    .slice(0, 14);
  for (const ev of events) {
    const subtitleParts = [ev.timeLabel.trim(), ev.location.trim()].filter(
      Boolean
    );
    nodes.push(
      makeNodeWithSnapshot({
        id: ev.id,
        label: ev.title,
        kind: "event",
        subtitle: subtitleParts.join(" · ") || "关键故事事件",
        detail: cleanMarkdownExcerpt(ev.summary, 280) || ev.title
      })
    );
    nodeIds.add(ev.id);

    const presentChars = ev.characterIds.filter((cid) => nodeIds.has(cid));
    for (const cid of presentChars) {
      pushUniqueEdge(cid, ev.id, "涉事角色");
    }
    // Co-occurring characters in the same event get a real co-presence edge if not already linked
    for (let i = 0; i < presentChars.length; i += 1) {
      for (let j = i + 1; j < presentChars.length; j += 1) {
        const pairKey = [presentChars[i]!, presentChars[j]!].sort().join("<->");
        if (!charPairConnected.has(pairKey)) {
          charPairConnected.add(pairKey);
          const shortEv =
            ev.title.length > 10 ? `${ev.title.slice(0, 9)}…` : ev.title;
          pushUniqueEdge(
            presentChars[i]!,
            presentChars[j]!,
            `共历「${shortEv}」`,
            cleanMarkdownExcerpt(ev.summary, 200)
          );
        }
      }
    }

    // Link event to its parent volume via arcIds
    for (const arcId of ev.arcIds) {
      const volId = arcById.get(arcId)?.volumeId;
      if (volId && nodeIds.has(volId)) {
        pushUniqueEdge(ev.id, volId, "所属分卷");
        break;
      }
    }
  }

  for (const conn of workspaceIndex.plot.eventConnections) {
    if (nodeIds.has(conn.sourceEventId) && nodeIds.has(conn.targetEventId)) {
      const typeLabel = EVENT_CONNECTION_LABELS[conn.type] ?? conn.type;
      const note = conn.note.trim();
      pushUniqueEdge(
        conn.sourceEventId,
        conn.targetEventId,
        note && note.length <= 16 ? `${typeLabel}：${note}` : typeLabel,
        note || undefined
      );
    }
  }

  // 5. Foreshadowing & real beat/truth anchors (NEVER fallback to chars[0]!)
  const clues = workspaceIndex.plot.foreshadowing.slice(0, 14);
  for (const f of clues) {
    const statusText = FORESHADOW_STATUS_LABELS[f.status] ?? f.status;
    const detailLines = [
      `核心悬念：${f.coreQuestion}`,
      ...(f.hiddenTruth?.trim() ? [`隐藏真相：${f.hiddenTruth.trim()}`] : []),
      ...(f.expectedReaderEffect.trim()
        ? [`预期效果：${f.expectedReaderEffect.trim()}`]
        : [])
    ];
    nodes.push(
      makeNodeWithSnapshot({
        id: f.id,
        label: f.title,
        kind: "foreshadowing",
        subtitle: statusText,
        status: f.status,
        detail: cleanMarkdownExcerpt(detailLines.join(" "), 320)
      })
    );
    nodeIds.add(f.id);

    if (f.truthEventId && nodeIds.has(f.truthEventId)) {
      pushUniqueEdge(f.id, f.truthEventId, "真相源头");
    }

    for (const beat of f.beats) {
      const targetId =
        (beat.eventId && nodeIds.has(beat.eventId) ? beat.eventId : null) ??
        (beat.arcId
          ? (() => {
              const vId = arcById.get(beat.arcId)?.volumeId;
              return vId && nodeIds.has(vId) ? vId : null;
            })()
          : null) ??
        (beat.chapterCardId
          ? (() => {
              const vId = cardById.get(beat.chapterCardId)?.volumeId;
              return vId && nodeIds.has(vId) ? vId : null;
            })()
          : null) ??
        (beat.volumeId && nodeIds.has(beat.volumeId) ? beat.volumeId : null);

      if (targetId) {
        const beatLabel = FORESHADOW_BEAT_LABELS[beat.type] ?? beat.type;
        pushUniqueEdge(
          f.id,
          targetId,
          beatLabel,
          beat.note.trim() || undefined
        );
      }
    }

    // Match explicit character mentions in coreQuestion / hiddenTruth
    const clueText = `${f.title} ${f.coreQuestion} ${f.hiddenTruth ?? ""}`;
    for (const { ch } of charDocs) {
      const terms = [ch.name, ...ch.aliases].filter(
        (t) => t.trim().length >= 2
      );
      if (terms.some((term) => clueText.includes(term.trim()))) {
        pushUniqueEdge(f.id, ch.id, "线索牵涉");
      }
    }
  }

  // 6. Worldbuilding factions & core rules as "faction" nodes
  const prioritizedWorld = [...workspaceIndex.worldbuilding].sort((a, b) => {
    const score = (title: string) =>
      /势力|阵营|宗门|组织|家族|帝国|门派|规则|体系/u.test(title) ? 0 : 1;
    return score(a.title) - score(b.title) || a.order - b.order;
  });

  const factionQueue: Array<{
    id: string;
    label: string;
    subtitle: string;
    fileId: string;
  }> = [];

  for (const category of prioritizedWorld) {
    if (factionQueue.length >= 8) break;
    if (category.format === "list") {
      for (const item of category.items.slice(0, 4)) {
        if (factionQueue.length >= 8) break;
        factionQueue.push({
          id: item.id,
          label: item.title,
          subtitle: category.title,
          fileId: item.file.id
        });
      }
    } else {
      factionQueue.push({
        id: category.id,
        label: category.title,
        subtitle: "世界观设定",
        fileId: category.file.id
      });
    }
  }

  const factionDocs = await Promise.all(
    factionQueue.map(async (item) => ({
      ...item,
      content: await safeReadLongDoc(api, bookId, item.fileId, 1_200)
    }))
  );

  for (const fac of factionDocs) {
    const summary = cleanMarkdownExcerpt(fac.content, 280);
    if (!summary && factionQueue.length > 3) continue;
    nodes.push(
      makeNodeWithSnapshot({
        id: fac.id,
        label: fac.label,
        kind: "faction",
        subtitle: fac.subtitle,
        detail: summary || `${fac.subtitle}核心设定条目。`
      })
    );
    nodeIds.add(fac.id);

    // Connect characters explicitly mentioned in faction doc or whose profile mentions faction
    for (const { ch, coreProfile, relationships } of charDocs) {
      const charMentionedInFaction = [ch.name, ...ch.aliases].some(
        (term) => term.length >= 2 && fac.content.includes(term)
      );
      const factionMentionedInChar =
        fac.label.length >= 2 &&
        (coreProfile.includes(fac.label) || relationships.includes(fac.label));
      if (charMentionedInFaction || factionMentionedInChar) {
        pushUniqueEdge(ch.id, fac.id, "阵营/规则牵涉");
      }
    }
  }

  layoutStoryGraphNodes(nodes, edges);

  const snowflakeNodes = buildLongBookSnowflakeTree({
    bookTitle,
    workspaceIndex,
    bookLineContent,
    agentsContent: agentsRes.content,
    characterProfiles,
    chapterCardSummaries
  });

  return {
    bookTitle,
    nodes,
    edges,
    deletedGraphItems: [],
    snowflakeNodes,
    deletedSnowflakeItems: []
  };
}

export function loadShortBookStoryDataset(book: Book): StoryGraphDataset {
  const nodes: StoryGraphNode[] = [];
  const edges: StoryGraphEdge[] = [];
  const seenEdges = new Set<string>();

  const pushEdge = (
    from: string,
    to: string,
    label: string,
    detail?: string
  ) => {
    if (!from || !to || from === to) return;
    const key = `${[from, to].sort().join("::")}::${label}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    edges.push(
      makeEdgeWithSnapshot({
        id: `se_${edges.length + 1}`,
        from,
        to,
        label,
        detail
      })
    );
  };

  if (book.bookType !== "academic") {
    const docById = new Map(book.documents.map((d) => [d.id, d]));
    const charItems =
      book.characterStructure.format === "list"
        ? book.characterStructure.items
        : [{ id: "character_design", title: "核心人物设定", order: 1 }];

    const charDocs = charItems.map((item) => ({
      id: item.id,
      name: item.title,
      content: docById.get(item.id)?.content ?? ""
    }));

    for (const ch of charDocs) {
      nodes.push(
        makeNodeWithSnapshot({
          id: ch.id,
          label: ch.name,
          kind: "character",
          subtitle: book.bookType === "script" ? "剧本角色" : "短篇角色",
          detail:
            cleanMarkdownExcerpt(ch.content, 300) || `${ch.name}角色档案。`
        })
      );
    }

    for (const source of charDocs) {
      for (const target of charDocs) {
        if (source.id === target.id || target.name.length < 2) continue;
        const matchedLine = source.content
          .split(/\r?\n/u)
          .find((l) => l.includes(target.name));
        if (matchedLine) {
          const rel = extractRelationshipLabelFromLine(matchedLine, [
            target.name
          ]);
          pushEdge(source.id, target.id, rel.label, rel.detail);
        }
      }
    }

    book.draft.sections.slice(0, 10).forEach((sec, idx) => {
      nodes.push(
        makeNodeWithSnapshot({
          id: sec.id,
          label: sec.title,
          kind: "event",
          subtitle: `第 ${idx + 1} 节`,
          detail:
            cleanMarkdownExcerpt(sec.body.content, 260) ||
            `${sec.title}正文小节。`
        })
      );
      for (const ch of charDocs) {
        if (ch.name.length >= 2 && sec.body.content.includes(ch.name)) {
          pushEdge(ch.id, sec.id, "登场推进");
        }
      }
      if (idx > 0) {
        pushEdge(book.draft.sections[idx - 1]!.id, sec.id, "情节递进");
      }
    });
  }

  layoutStoryGraphNodes(nodes, edges);

  const rootId = "snow-l1-root";
  const stageDocs =
    book.bookType === "academic"
      ? book.documents
      : book.documents.filter((d) => d.content.trim().length > 0);
  const hookText = cleanMarkdownExcerpt(stageDocs[0]?.content ?? "", 220);

  const snowNodes: SnowflakeNode[] = [
    {
      id: rootId,
      parentId: null,
      layer: 1,
      title: `《${book.title}》核心立意`,
      summary: hookText || `《${book.title}》一句话冲突梗待精炼。`,
      originalSnapshot: {
        title: `《${book.title}》核心立意`,
        summary: hookText || `《${book.title}》一句话冲突梗待精炼。`
      }
    }
  ];

  const l2Id = "snow-l2-1";
  snowNodes.push({
    id: l2Id,
    parentId: rootId,
    layer: 2,
    title: stageDocs[1]?.title ?? "核心结构骨架",
    summary:
      cleanMarkdownExcerpt(stageDocs[1]?.content ?? "", 200) ||
      "起承转合核心转折骨架。",
    originalSnapshot: {
      title: stageDocs[1]?.title ?? "核心结构骨架",
      summary:
        cleanMarkdownExcerpt(stageDocs[1]?.content ?? "", 200) ||
        "起承转合核心转折骨架。"
    }
  });

  const l3Id = "snow-l3-1";
  const firstChar = nodes.find((n) => n.kind === "character");
  snowNodes.push({
    id: l3Id,
    parentId: l2Id,
    layer: 3,
    title: firstChar?.label ?? "人物冲突驱动",
    summary: firstChar?.detail ?? "核心人物欲望与反差驱动。",
    originalSnapshot: {
      title: firstChar?.label ?? "人物冲突驱动",
      summary: firstChar?.detail ?? "核心人物欲望与反差驱动。"
    }
  });

  const l4Id = "snow-l4-1";
  snowNodes.push({
    id: l4Id,
    parentId: l3Id,
    layer: 4,
    title: "全篇节奏弧线",
    summary: `共 ${book.bookType === "academic" ? book.manuscript.sections.length : book.draft.sections.length} 个正文章节/小节。`,
    originalSnapshot: {
      title: "全篇节奏弧线",
      summary: `共 ${book.bookType === "academic" ? book.manuscript.sections.length : book.draft.sections.length} 个正文章节/小节。`
    }
  });

  const sections =
    book.bookType === "academic"
      ? book.manuscript.sections.map((s) => ({
          id: s.id,
          title: s.title,
          text: s.brief.content || s.body.content
        }))
      : book.draft.sections.map((s) => ({
          id: s.id,
          title: s.title,
          text: s.body.content
        }));

  if (sections.length > 0) {
    sections.slice(0, 20).forEach((sec, idx) => {
      const t = `第 ${idx + 1} 节 · ${sec.title}`;
      const s = cleanMarkdownExcerpt(sec.text, 180) || "本节细纲待补充。";
      snowNodes.push({
        id: `snow-l5-${sec.id}`,
        parentId: l4Id,
        layer: 5,
        title: t,
        summary: s,
        originalSnapshot: { title: t, summary: s }
      });
    });
  } else {
    snowNodes.push({
      id: "snow-l5-1",
      parentId: l4Id,
      layer: 5,
      title: "第 1 节 · 开篇冲突",
      summary: "开篇黄金三段强钩子细纲。",
      originalSnapshot: {
        title: "第 1 节 · 开篇冲突",
        summary: "开篇黄金三段强钩子细纲。"
      }
    });
  }

  return {
    bookTitle: book.title,
    nodes,
    edges,
    deletedGraphItems: [],
    snowflakeNodes: snowNodes,
    deletedSnowflakeItems: []
  };
}
