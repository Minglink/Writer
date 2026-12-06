import { createId } from "@writer/shared";
import {
  PROMPT_TEXT_ATTACHMENT_DEFAULT_CONTENT_LENGTH,
  PromptTextAttachmentSchema,
  type LongWorkspaceIndexSnapshot,
  type UserPromptAttachment
} from "@writer/contracts/renderer";

export type SnowflakeLayer = 1 | 2 | 3 | 4 | 5;

export interface SnowflakeNodeSnapshot {
  title: string;
  summary: string;
}

export interface SnowflakeNode {
  id: string;
  parentId: string | null;
  layer: SnowflakeLayer;
  title: string;
  summary: string;
  collapsed?: boolean;
  modified?: boolean;
  isCustom?: boolean;
  originalSnapshot?: SnowflakeNodeSnapshot;
}

export interface DeletedSnowflakeItem {
  id: string;
  layer: SnowflakeLayer;
  title: string;
  summary: string;
}

export interface SnowflakeLayoutNode {
  node: SnowflakeNode;
  x: number;
  y: number;
  width: number;
  height: number;
  childCount: number;
}

export interface SnowflakeLayoutLink {
  id: string;
  fromId: string;
  toId: string;
  path: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  modified: boolean;
}

export const SNOWFLAKE_CARD_WIDTH = 224;
export const SNOWFLAKE_CARD_HEIGHT = 104;
const SNOWFLAKE_COL_GAP = 286;
const SNOWFLAKE_ROW_GAP = 142;
const SNOWFLAKE_PAD_X = 36;
const SNOWFLAKE_PAD_Y = 36;

export const SNOWFLAKE_LAYER_BADGES: Readonly<Record<SnowflakeLayer, string>> =
  {
    1: "L1 核心晶核",
    2: "L2 主线转折",
    3: "L3 人物驱动",
    4: "L4 分卷故事弧",
    5: "L5 章卡末梢"
  };

/**
 * Detects built-in `DEFAULT_LONG_AGENTS_MD` instructional boilerplate so it is
 * never mistaken for actual story outline content in Snowflake L1/L2.
 */
export function isDefaultLongAgentsBoilerplate(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) return true;
  return (
    trimmed.includes("# 长篇上下文") &&
    (trimmed.includes("本文说明五个阶段各自写什么") ||
      (trimmed.includes("## 写作思路") && trimmed.includes("## 世界观阶段")))
  );
}

export function stripDefaultLongAgentsBoilerplate(content: string): string {
  if (isDefaultLongAgentsBoilerplate(content)) {
    return "";
  }
  return content.trim();
}

export function cleanMarkdownExcerpt(raw: string, maxChars = 300): string {
  const text = raw
    .replace(/^---[\s\S]*?---\s*/u, "")
    .replace(/```[\s\S]*?```/gu, " ")
    .replace(/^#{1,6}\s+/gmu, "")
    .replace(/\*\*([^*]+)\*\*/gu, "$1")
    .replace(/`([^`]+)`/gu, "$1")
    .replace(/\r?\n+/gu, " ")
    .replace(/\s{2,}/gu, " ")
    .trim();
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

function makeInitialSnowflakeNode(input: {
  id: string;
  parentId: string | null;
  layer: SnowflakeLayer;
  title: string;
  summary: string;
}): SnowflakeNode {
  const title = input.title.trim() || `L${input.layer} 节点`;
  const summary = input.summary.trim();
  return {
    id: input.id,
    parentId: input.parentId,
    layer: input.layer,
    title,
    summary,
    originalSnapshot: { title, summary }
  };
}

export function createSampleSnowflakeNodes(): SnowflakeNode[] {
  return [
    makeInitialSnowflakeNode({
      id: "snow-l1-root",
      parentId: null,
      layer: 1,
      title: "零魔力体修平推魔导学院",
      summary:
        "平民学徒测出零魔力，靠反差情绪加点纯肉身力量平推贵族法师，把全院高层忽悠成迪化狂热粉。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l2-act1",
      parentId: "snow-l1-root",
      layer: 2,
      title: "起 · 测魔破防与特招入核心班",
      summary:
        "新生大殿被迫吟唱自编禁咒收割情绪点数，徒手捏裂测魔水晶反被院长脑补大音希声。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l2-act2",
      parentId: "snow-l1-root",
      layer: 2,
      title: "承转 · 物理沉默与体修遗迹揭秘",
      summary:
        "魔药课煮火锅、贵族决斗一巴掌拍散三环火球，后山禁地掌印牵出失落纪元体修秘辛。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l3-lynn",
      parentId: "snow-l2-act1",
      layer: 3,
      title: "林恩 · 低调攒点 vs 社死危机",
      summary: "执念靠奇葩任务悄悄堆满力量自保，最怕被当成异端切片研究。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l3-freya",
      parentId: "snow-l2-act2",
      layer: 3,
      title: "芙蕾雅 · 秩序执念 vs 迪化脑补",
      summary:
        "公爵之女越追查林恩底细越自我攻略，将纯物理怪力脑补成上古无咏唱神术。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l4-vol1",
      parentId: "snow-l3-lynn",
      layer: 4,
      title: "第一卷 · 银月学院立威篇",
      summary: "完成新生特招、魔药课风波与首席决斗两条核心故事弧。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l4-vol2",
      parentId: "snow-l3-freya",
      layer: 4,
      title: "第二卷 · 后山禁地与王国大比",
      summary: "禁地石碑掌印共鸣，外部深渊魔潮初现端倪。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l5-ch1",
      parentId: "snow-l4-vol1",
      layer: 5,
      title: "第 1 章 · 测魔大殿与纯力量面板",
      summary: "啃黑面包候场解锁反差点数面板，触碰水晶引发全场哗然。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l5-ch2",
      parentId: "snow-l4-vol1",
      layer: 5,
      title: "第 2 章 · 大音希声特招令",
      summary: "院长巴尔德力排众议特招入核心班，林恩捏扁精钢门把留钩子。"
    }),
    makeInitialSnowflakeNode({
      id: "snow-l5-ch3",
      parentId: "snow-l4-vol2",
      layer: 5,
      title: "第 41 章 · 禁地断碑铁山靠",
      summary: "芙蕾雅夜探禁地比对掌印，撞见林恩夜间练拳震散魔雾。"
    })
  ];
}

function parseBookLineBeats(bookLineMarkdown: string): {
  hook: string;
  beats: Array<{ title: string; summary: string }>;
} {
  const clean = stripDefaultLongAgentsBoilerplate(bookLineMarkdown);
  if (!clean) {
    return { hook: "", beats: [] };
  }

  const lines = clean.split(/\r?\n/u);
  const sections: Array<{ title: string; bodyLines: string[] }> = [];
  const introLines: string[] = [];
  let current: { title: string; bodyLines: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const hMatch = /^(#{2,4})\s+(.+)$/u.exec(line);
    if (hMatch) {
      if (current) sections.push(current);
      current = { title: hMatch[2]!.trim(), bodyLines: [] };
      continue;
    }
    if (/^#\s+/u.test(line)) {
      continue;
    }
    if (current) {
      current.bodyLines.push(line.replace(/^[-*•]\s+/u, ""));
    } else {
      introLines.push(line.replace(/^[-*•]\s+/u, ""));
    }
  }
  if (current) sections.push(current);

  const hookSource =
    introLines.join(" ").trim() ||
    sections[0]?.bodyLines.join(" ").trim() ||
    clean;
  const hook = cleanMarkdownExcerpt(hookSource, 220);

  if (sections.length >= 2) {
    const beats = sections.slice(0, 6).map((sec) => ({
      title: sec.title.slice(0, 60),
      summary:
        cleanMarkdownExcerpt(sec.bodyLines.join(" "), 220) || "待补充转折细节。"
    }));
    return { hook, beats };
  }

  const numbered = lines
    .map((l) => l.trim())
    .filter((l) => /^(?:\d+[.、）)]|[-*•])\s*\S+/u.test(l));
  if (numbered.length >= 2) {
    const beats = numbered.slice(0, 6).map((item, idx) => {
      const text = item.replace(/^(?:\d+[.、）)]|[-*•])\s*/u, "").trim();
      const colonIdx = text.search(/[：:]/u);
      if (colonIdx > 0 && colonIdx < 28) {
        return {
          title: text.slice(0, colonIdx).trim(),
          summary: cleanMarkdownExcerpt(text.slice(colonIdx + 1), 220)
        };
      }
      return {
        title: `主线转折 ${idx + 1}`,
        summary: cleanMarkdownExcerpt(text, 220)
      };
    });
    return { hook, beats };
  }

  const paragraphs = clean
    .split(/\r?\n\s*\r?\n/u)
    .map((p) => cleanMarkdownExcerpt(p, 220))
    .filter(Boolean);
  if (paragraphs.length >= 2) {
    return {
      hook: paragraphs[0]!,
      beats: paragraphs.slice(1, 6).map((p, idx) => ({
        title: `主线推进阶段 ${idx + 1}`,
        summary: p
      }))
    };
  }

  return { hook, beats: [] };
}

export interface BuildLongSnowflakeInput {
  bookTitle: string;
  workspaceIndex: LongWorkspaceIndexSnapshot;
  bookLineContent: string;
  agentsContent?: string;
  characterProfiles: ReadonlyMap<string, string>;
  chapterCardSummaries: ReadonlyMap<string, string>;
}

export function buildLongBookSnowflakeTree(
  input: BuildLongSnowflakeInput
): SnowflakeNode[] {
  const {
    bookTitle,
    workspaceIndex,
    bookLineContent,
    agentsContent = "",
    characterProfiles,
    chapterCardSummaries
  } = input;

  const nodes: SnowflakeNode[] = [];
  const rootId = "snow-l1-root";

  const parsedBookLine = parseBookLineBeats(bookLineContent);
  const customAgents = stripDefaultLongAgentsBoilerplate(agentsContent);
  const fallbackHook = customAgents
    ? cleanMarkdownExcerpt(customAgents, 200)
    : "";

  nodes.push(
    makeInitialSnowflakeNode({
      id: rootId,
      parentId: null,
      layer: 1,
      title: `《${bookTitle}》核心立意`,
      summary:
        parsedBookLine.hook ||
        fallbackHook ||
        `《${bookTitle}》核心一句话立意待补充（可点击此晶核在右侧编辑，或由主智能体梳理全书故事线）。`
    })
  );

  // L2: Mainline turning synapses from bookLine or storyEvents (never DEFAULT_LONG_AGENTS_MD)
  const l2Ids: string[] = [];
  if (parsedBookLine.beats.length > 0) {
    parsedBookLine.beats.forEach((beat, idx) => {
      const id = `snow-l2-${idx + 1}`;
      l2Ids.push(id);
      nodes.push(
        makeInitialSnowflakeNode({
          id,
          parentId: rootId,
          layer: 2,
          title: beat.title,
          summary: beat.summary
        })
      );
    });
  } else if (workspaceIndex.plot.storyEvents.length > 0) {
    const sortedEvents = [...workspaceIndex.plot.storyEvents]
      .sort((a, b) => a.storyOrder - b.storyOrder)
      .slice(0, 5);
    sortedEvents.forEach((ev) => {
      const id = `snow-l2-${ev.id}`;
      l2Ids.push(id);
      nodes.push(
        makeInitialSnowflakeNode({
          id,
          parentId: rootId,
          layer: 2,
          title: ev.title,
          summary: cleanMarkdownExcerpt(ev.summary, 220) || "关键主线转折事件。"
        })
      );
    });
  } else {
    const defaults = [
      {
        id: "snow-l2-1",
        title: "起 · 开篇破局与初始困境",
        summary: "引出主角核心处境、底层规则约束与首个强悬念钩子（待补充）。"
      },
      {
        id: "snow-l2-2",
        title: "承转 · 冲突升级与中点反转",
        summary: "各方利益交锋加码，揭开表层伏笔并触发局势逆转（待补充）。"
      },
      {
        id: "snow-l2-3",
        title: "合 · 终局高潮与真相闭环",
        summary: "核心执念终极抉择，跨卷伏笔集中回收兑现（待补充）。"
      }
    ];
    for (const item of defaults) {
      l2Ids.push(item.id);
      nodes.push(
        makeInitialSnowflakeNode({
          id: item.id,
          parentId: rootId,
          layer: 2,
          title: item.title,
          summary: item.summary
        })
      );
    }
  }

  // L3: Character drive synapses
  const typeTitleById = new Map(
    workspaceIndex.characterTypes.map((t) => [t.id, t.title])
  );
  const sortedChars = [...workspaceIndex.characters]
    .sort((a, b) => a.order - b.order)
    .slice(0, 8);
  const l3Ids: string[] = [];

  if (sortedChars.length > 0) {
    sortedChars.forEach((ch, idx) => {
      const parentL2 = l2Ids[idx % l2Ids.length]!;
      const id = `snow-l3-${ch.id}`;
      l3Ids.push(id);
      const profileSummary = cleanMarkdownExcerpt(
        characterProfiles.get(ch.id) ?? "",
        200
      );
      const groupTitle = typeTitleById.get(ch.group) ?? ch.group;
      nodes.push(
        makeInitialSnowflakeNode({
          id,
          parentId: parentL2,
          layer: 3,
          title: `${ch.name}（${groupTitle}）`,
          summary:
            profileSummary ||
            `${ch.name}的核心执念目标、内在恐惧与冲突驱动待补充。`
        })
      );
    });
  } else {
    const fallbackL3Id = "snow-l3-placeholder";
    l3Ids.push(fallbackL3Id);
    nodes.push(
      makeInitialSnowflakeNode({
        id: fallbackL3Id,
        parentId: l2Ids[0]!,
        layer: 3,
        title: "核心人物冲突驱动（待建档）",
        summary: "尚未创建角色档案，可在此梳理主角执念目标与对手冲突关系。"
      })
    );
  }

  // L4: Volumes & Arcs
  const sortedVolumes = [...workspaceIndex.plot.volumes].sort(
    (a, b) => a.order - b.order
  );
  const sortedArcs = [...workspaceIndex.plot.arcs].sort(
    (a, b) => a.order - b.order
  );
  const volumeL4IdMap = new Map<string, string>();
  const arcL4IdMap = new Map<string, string>();
  const l4Ids: string[] = [];

  if (sortedVolumes.length > 0) {
    let l4AssignIndex = 0;
    for (const vol of sortedVolumes) {
      const volArcs = sortedArcs.filter((arc) => arc.volumeId === vol.id);
      if (volArcs.length >= 2) {
        volArcs.forEach((arc, arcIdx) => {
          const parentL3 = l3Ids[l4AssignIndex % l3Ids.length]!;
          l4AssignIndex += 1;
          const arcNodeId = `snow-l4-${arc.id}`;
          if (arcIdx === 0) {
            volumeL4IdMap.set(vol.id, arcNodeId);
          }
          arcL4IdMap.set(arc.id, arcNodeId);
          l4Ids.push(arcNodeId);
          const arcDesc = cleanMarkdownExcerpt(
            arc.summary || arc.outline || vol.summary,
            180
          );
          nodes.push(
            makeInitialSnowflakeNode({
              id: arcNodeId,
              parentId: parentL3,
              layer: 4,
              title: `${vol.title} · ${arc.title}`,
              summary: arcDesc || "本故事弧起止冲突与阶段目标待补充。"
            })
          );
        });
      } else {
        const parentL3 = l3Ids[l4AssignIndex % l3Ids.length]!;
        l4AssignIndex += 1;
        const volNodeId = `snow-l4-${vol.id}`;
        volumeL4IdMap.set(vol.id, volNodeId);
        l4Ids.push(volNodeId);
        const singleArc = volArcs[0];
        if (singleArc) {
          arcL4IdMap.set(singleArc.id, volNodeId);
        }
        const arcHint = singleArc ? `剧情弧：${singleArc.title}` : "";
        const summaryParts = [
          cleanMarkdownExcerpt(
            vol.summary || singleArc?.summary || singleArc?.outline || "",
            180
          ),
          arcHint
        ].filter(Boolean);

        nodes.push(
          makeInitialSnowflakeNode({
            id: volNodeId,
            parentId: parentL3,
            layer: 4,
            title: singleArc ? `${vol.title} · ${singleArc.title}` : vol.title,
            summary:
              summaryParts.join(" · ") || "本卷起止冲突与阶段目标待补充。"
          })
        );
      }
    }
  } else if (sortedArcs.length > 0) {
    sortedArcs.forEach((arc, idx) => {
      const parentL3 = l3Ids[idx % l3Ids.length]!;
      const arcNodeId = `snow-l4-${arc.id}`;
      arcL4IdMap.set(arc.id, arcNodeId);
      l4Ids.push(arcNodeId);
      nodes.push(
        makeInitialSnowflakeNode({
          id: arcNodeId,
          parentId: parentL3,
          layer: 4,
          title: arc.title,
          summary:
            cleanMarkdownExcerpt(arc.summary || arc.outline, 180) ||
            "本故事弧阶段冲突待补充。"
        })
      );
    });
  } else {
    const fallbackL4Id = "snow-l4-placeholder";
    l4Ids.push(fallbackL4Id);
    nodes.push(
      makeInitialSnowflakeNode({
        id: fallbackL4Id,
        parentId: l3Ids[0]!,
        layer: 4,
        title: "第一卷 · 开篇卷纲（待规划）",
        summary: "尚未建立分卷结构，可在此先行推演分卷起止状态与核心剧情弧。"
      })
    );
  }

  // L5: Chapter cards
  const sortedCards = [...workspaceIndex.plot.chapterCards]
    .sort((a, b) => a.narrativeOrder - b.narrativeOrder)
    .slice(0, 40);

  if (sortedCards.length > 0) {
    sortedCards.forEach((card) => {
      const parentL4 =
        (card.primaryArcId ? arcL4IdMap.get(card.primaryArcId) : undefined) ??
        volumeL4IdMap.get(card.volumeId) ??
        l4Ids[0]!;
      const cardText = cleanMarkdownExcerpt(
        chapterCardSummaries.get(card.id) ?? "",
        200
      );
      nodes.push(
        makeInitialSnowflakeNode({
          id: `snow-l5-${card.id}`,
          parentId: parentL4,
          layer: 5,
          title: `第 ${card.narrativeOrder} 章 · ${card.title}`,
          summary: cardText || "本章核心事件、视角边界与章末钩子待补充。"
        })
      );
    });
  } else {
    nodes.push(
      makeInitialSnowflakeNode({
        id: "snow-l5-placeholder",
        parentId: l4Ids[0]!,
        layer: 5,
        title: "第 1 章 · 开篇章卡细纲（待拆解）",
        summary: "可在此添加分章细纲末梢，完成后一键同步给主智能体创建章卡。"
      })
    );
  }

  return nodes;
}

export function computeSnowflakeTreeLayout(nodes: readonly SnowflakeNode[]): {
  width: number;
  height: number;
  nodes: SnowflakeLayoutNode[];
  links: SnowflakeLayoutLink[];
} {
  if (!nodes.length) {
    return { width: 960, height: 360, nodes: [], links: [] };
  }

  const childrenMap = new Map<string | null, SnowflakeNode[]>();
  const allChildCount = new Map<string, number>();

  for (const node of nodes) {
    const siblings = childrenMap.get(node.parentId) ?? [];
    siblings.push(node);
    childrenMap.set(node.parentId, siblings);
    if (node.parentId) {
      allChildCount.set(
        node.parentId,
        (allChildCount.get(node.parentId) ?? 0) + 1
      );
    }
  }

  const roots = childrenMap.get(null) ?? [nodes[0]!];
  const yByNodeId = new Map<string, number>();
  const visibleOrdered: SnowflakeNode[] = [];
  const visited = new Set<string>();
  let nextLeafIndex = 0;

  function placeSubtree(node: SnowflakeNode): number {
    if (visited.has(node.id)) {
      return yByNodeId.get(node.id) ?? SNOWFLAKE_PAD_Y;
    }
    visited.add(node.id);
    visibleOrdered.push(node);

    const directChildren = node.collapsed
      ? []
      : (childrenMap.get(node.id) ?? []);

    if (directChildren.length === 0) {
      const y = SNOWFLAKE_PAD_Y + nextLeafIndex * SNOWFLAKE_ROW_GAP;
      nextLeafIndex += 1;
      yByNodeId.set(node.id, y);
      return y;
    }

    const childYs = directChildren.map((child) => placeSubtree(child));
    const midY = Math.round((childYs[0]! + childYs[childYs.length - 1]!) / 2);
    yByNodeId.set(node.id, midY);
    return midY;
  }

  for (const root of roots) {
    placeSubtree(root);
  }

  const layoutNodes: SnowflakeLayoutNode[] = visibleOrdered.map((node) => ({
    node,
    x: SNOWFLAKE_PAD_X + (node.layer - 1) * SNOWFLAKE_COL_GAP,
    y: yByNodeId.get(node.id) ?? SNOWFLAKE_PAD_Y,
    width: SNOWFLAKE_CARD_WIDTH,
    height: SNOWFLAKE_CARD_HEIGHT,
    childCount: allChildCount.get(node.id) ?? 0
  }));

  const layoutById = new Map(layoutNodes.map((item) => [item.node.id, item]));
  const links: SnowflakeLayoutLink[] = [];

  for (const item of layoutNodes) {
    if (!item.node.parentId) continue;
    const parent = layoutById.get(item.node.parentId);
    if (!parent) continue;
    const x1 = parent.x + parent.width;
    const y1 = Math.round(parent.y + parent.height / 2);
    const x2 = item.x;
    const y2 = Math.round(item.y + item.height / 2);
    const dx = Math.max(32, Math.round((x2 - x1) * 0.52));
    const path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    links.push({
      id: `link-${parent.node.id}-${item.node.id}`,
      fromId: parent.node.id,
      toId: item.node.id,
      path,
      x1,
      y1,
      x2,
      y2,
      modified: Boolean(item.node.modified || parent.node.modified)
    });
  }

  const maxRight = layoutNodes.reduce(
    (acc, item) => Math.max(acc, item.x + item.width),
    900
  );
  const maxBottom = layoutNodes.reduce(
    (acc, item) => Math.max(acc, item.y + item.height),
    320
  );

  return {
    width: maxRight + SNOWFLAKE_PAD_X,
    height: maxBottom + SNOWFLAKE_PAD_Y,
    nodes: layoutNodes,
    links
  };
}

export function updateSnowflakeNode(
  nodes: SnowflakeNode[],
  nodeId: string,
  patch: Partial<Pick<SnowflakeNode, "title" | "summary">>
): SnowflakeNode | null {
  const target = nodes.find((n) => n.id === nodeId);
  if (!target) return null;
  if (!target.originalSnapshot && !target.isCustom) {
    target.originalSnapshot = {
      title: target.title,
      summary: target.summary
    };
  }
  if (patch.title !== undefined) target.title = patch.title;
  if (patch.summary !== undefined) target.summary = patch.summary;

  if (target.isCustom) {
    target.modified = true;
  } else if (target.originalSnapshot) {
    target.modified =
      target.title.trim() !== target.originalSnapshot.title.trim() ||
      target.summary.trim() !== target.originalSnapshot.summary.trim();
  }
  return target;
}

export function addChildSnowflakeNode(
  nodes: SnowflakeNode[],
  parentId: string,
  draft?: { title?: string; summary?: string }
): SnowflakeNode | null {
  const parent = nodes.find((n) => n.id === parentId);
  if (!parent || parent.layer >= 5) return null;
  parent.collapsed = false;
  const childLayer = (parent.layer + 1) as SnowflakeLayer;
  const created: SnowflakeNode = {
    id: createId(`snow_l${childLayer}`),
    parentId: parent.id,
    layer: childLayer,
    title: draft?.title?.trim() || `新 ${SNOWFLAKE_LAYER_BADGES[childLayer]}`,
    summary: draft?.summary?.trim() || "请在此填写本层突触细纲与冲突推进要点。",
    modified: true,
    isCustom: true
  };
  nodes.push(created);
  return created;
}

export function revertSnowflakeNode(
  nodes: SnowflakeNode[],
  nodeId: string
): void {
  const idx = nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0) return;
  const node = nodes[idx]!;
  if (node.isCustom) {
    deleteSnowflakeSubtree(nodes, nodeId);
    return;
  }
  if (node.originalSnapshot) {
    node.title = node.originalSnapshot.title;
    node.summary = node.originalSnapshot.summary;
    node.modified = false;
  }
}

export function deleteSnowflakeSubtree(
  nodes: SnowflakeNode[],
  nodeId: string,
  deletedLog?: DeletedSnowflakeItem[]
): void {
  const target = nodes.find((n) => n.id === nodeId);
  if (!target || target.layer === 1) return;
  const toRemove = new Set<string>([nodeId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of nodes) {
      if (
        candidate.parentId &&
        toRemove.has(candidate.parentId) &&
        !toRemove.has(candidate.id)
      ) {
        toRemove.add(candidate.id);
        changed = true;
      }
    }
  }
  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const item = nodes[i]!;
    if (toRemove.has(item.id)) {
      if (!item.isCustom && deletedLog) {
        deletedLog.push({
          id: item.id,
          layer: item.layer,
          title: item.originalSnapshot?.title ?? item.title,
          summary: item.originalSnapshot?.summary ?? item.summary
        });
      }
      nodes.splice(i, 1);
    }
  }
}

export function toggleSnowflakeCollapse(
  nodes: SnowflakeNode[],
  nodeId: string
): void {
  const target = nodes.find((n) => n.id === nodeId);
  if (target) {
    target.collapsed = !target.collapsed;
  }
}

export function countSnowflakeModifications(
  nodes: readonly SnowflakeNode[],
  deleted: readonly DeletedSnowflakeItem[] = []
): number {
  return nodes.filter((n) => n.modified).length + deleted.length;
}

export function exportSnowflakeTreeMarkdown(
  bookTitle: string,
  nodes: readonly SnowflakeNode[]
): string {
  const childrenMap = new Map<string | null, SnowflakeNode[]>();
  for (const node of nodes) {
    const list = childrenMap.get(node.parentId) ?? [];
    list.push(node);
    childrenMap.set(node.parentId, list);
  }

  const lines: string[] = [`# ${bookTitle} · 五层雪花突触大纲`, ""];

  function render(node: SnowflakeNode): void {
    const tag = node.modified ? " [已修改]" : "";
    const badge = SNOWFLAKE_LAYER_BADGES[node.layer];
    if (node.layer <= 4) {
      const hashes = "#".repeat(node.layer + 1);
      lines.push(`${hashes} [${badge}] ${node.title}${tag}`);
      if (node.summary.trim()) {
        lines.push(node.summary.trim());
      }
      lines.push("");
    } else {
      lines.push(
        `- **[${badge}] ${node.title}${tag}**：${node.summary.trim()}`
      );
    }
    const kids = childrenMap.get(node.id) ?? [];
    for (const kid of kids) {
      render(kid);
    }
    if (node.layer === 4 && kids.length > 0) {
      lines.push("");
    }
  }

  for (const root of childrenMap.get(null) ?? []) {
    render(root);
  }
  return lines.join("\n").trim();
}

export function buildSnowflakeModificationMarkdown(
  bookTitle: string,
  nodes: readonly SnowflakeNode[],
  deleted: readonly DeletedSnowflakeItem[] = []
): string {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const modifiedNodes = nodes.filter((n) => n.modified);
  const lines: string[] = [
    `# 《${bookTitle}》五层雪花大纲修改清单`,
    "",
    `共标记 **${modifiedNodes.length + deleted.length}** 处大纲突触调整：`,
    ""
  ];

  modifiedNodes.forEach((node, idx) => {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    const badge = SNOWFLAKE_LAYER_BADGES[node.layer];
    const parentHint = parent ? `（上级突触：${parent.title}）` : "";
    if (node.isCustom || !node.originalSnapshot) {
      lines.push(
        `### ${idx + 1}. 【新增突触 · ${badge}】${node.title}${parentHint}`
      );
      lines.push(`- **最新细纲内容**：${node.summary || "（无）"}`);
      lines.push("");
    } else {
      lines.push(
        `### ${idx + 1}. 【修改突触 · ${badge}】${node.title}${parentHint}`
      );
      lines.push(
        `- **原大纲设定**：${node.originalSnapshot.title} —— ${node.originalSnapshot.summary || "（空）"}`
      );
      lines.push(
        `- **作者最新修改**：${node.title} —— ${node.summary || "（空）"}`
      );
      lines.push("");
    }
  });

  deleted.forEach((item, idx) => {
    const badge = SNOWFLAKE_LAYER_BADGES[item.layer];
    lines.push(
      `### ${modifiedNodes.length + idx + 1}. 【删除突触 · ${badge}】${item.title}`
    );
    lines.push(`- **原内容备份**：${item.summary || "（空）"}`);
    lines.push("");
  });

  return lines.join("\n").trim();
}

export function buildSnowflakeModificationAttachment(
  bookTitle: string,
  nodes: readonly SnowflakeNode[],
  deleted: readonly DeletedSnowflakeItem[] = []
): UserPromptAttachment {
  const fullContent = buildSnowflakeModificationMarkdown(
    bookTitle,
    nodes,
    deleted
  );
  const isTruncated =
    fullContent.length > PROMPT_TEXT_ATTACHMENT_DEFAULT_CONTENT_LENGTH;
  const content = isTruncated
    ? fullContent.slice(0, PROMPT_TEXT_ATTACHMENT_DEFAULT_CONTENT_LENGTH)
    : fullContent;
  return PromptTextAttachmentSchema.parse({
    id: createId("snowflake_diff"),
    kind: "text",
    name: "五层雪花大纲修改与章卡同步清单.md",
    mediaType: "text/markdown",
    size: new TextEncoder().encode(content).byteLength,
    content,
    ...(isTruncated
      ? { truncated: true, originalLength: fullContent.length }
      : {})
  });
}
