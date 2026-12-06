import { createId } from "@writer/shared";
import {
  PROMPT_TEXT_ATTACHMENT_DEFAULT_CONTENT_LENGTH,
  PromptTextAttachmentSchema,
  type StoryGraphBuilderResult,
  type UserPromptAttachment
} from "@writer/contracts/renderer";
import {
  layoutStoryGraphNodes,
  type StoryGraphDataset,
  type StoryGraphEdge,
  type StoryGraphNode,
  type StoryNodeKind
} from "./graph-builder";

export function applyStoryGraphGeneratedResult(
  dataset: StoryGraphDataset,
  result: StoryGraphBuilderResult
): void {
  const nextNodes: StoryGraphNode[] = result.nodes.map((n) => ({
    id: n.id,
    label: n.label.trim(),
    kind: n.kind,
    subtitle: n.subtitle.trim(),
    detail: n.detail.trim(),
    x: 430,
    y: 240,
    originalSnapshot: {
      label: n.label.trim(),
      kind: n.kind,
      subtitle: n.subtitle.trim(),
      detail: n.detail.trim()
    }
  }));
  const validNodeIds = new Set(nextNodes.map((n) => n.id));
  const nextEdges: StoryGraphEdge[] = result.edges
    .filter(
      (e) =>
        validNodeIds.has(e.from) && validNodeIds.has(e.to) && e.from !== e.to
    )
    .map((e) => {
      const detail = e.detail?.trim() || undefined;
      return {
        id: e.id,
        from: e.from,
        to: e.to,
        label: e.label.trim(),
        ...(detail ? { detail } : {}),
        originalSnapshot: {
          from: e.from,
          to: e.to,
          label: e.label.trim(),
          ...(detail ? { detail } : {})
        }
      };
    });

  layoutStoryGraphNodes(nextNodes, nextEdges);
  dataset.nodes = nextNodes;
  dataset.edges = nextEdges;
  dataset.deletedGraphItems = [];
  if (result.summary !== undefined) {
    dataset.aiSummary = result.summary;
  } else {
    delete dataset.aiSummary;
  }
}

export function addGraphNode(
  dataset: StoryGraphDataset,
  input: {
    label: string;
    kind: StoryNodeKind;
    subtitle?: string;
    detail?: string;
  }
): StoryGraphNode {
  const offset = (dataset.nodes.length * 37) % 180;
  const created: StoryGraphNode = {
    id: createId("node_custom"),
    label: input.label.trim() || "新设定节点",
    kind: input.kind,
    subtitle: input.subtitle?.trim() ?? "",
    detail: input.detail?.trim() ?? "",
    x: 340 + offset,
    y: 160 + ((dataset.nodes.length * 29) % 160),
    modified: true,
    isCustom: true
  };
  dataset.nodes.push(created);
  return created;
}

export function updateGraphNode(
  dataset: StoryGraphDataset,
  nodeId: string,
  patch: Partial<Pick<StoryGraphNode, "label" | "kind" | "subtitle" | "detail">>
): StoryGraphNode | null {
  const node = dataset.nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  if (!node.originalSnapshot && !node.isCustom) {
    node.originalSnapshot = {
      label: node.label,
      kind: node.kind,
      subtitle: node.subtitle,
      detail: node.detail
    };
  }
  if (patch.label !== undefined) node.label = patch.label;
  if (patch.kind !== undefined) node.kind = patch.kind;
  if (patch.subtitle !== undefined) node.subtitle = patch.subtitle;
  if (patch.detail !== undefined) node.detail = patch.detail;

  if (node.isCustom) {
    node.modified = true;
  } else if (node.originalSnapshot) {
    const snap = node.originalSnapshot;
    node.modified =
      node.label.trim() !== snap.label.trim() ||
      node.kind !== snap.kind ||
      node.subtitle.trim() !== snap.subtitle.trim() ||
      node.detail.trim() !== snap.detail.trim();
  }
  return node;
}

export function revertGraphNode(
  dataset: StoryGraphDataset,
  nodeId: string
): void {
  const node = dataset.nodes.find((n) => n.id === nodeId);
  if (!node) return;
  if (node.isCustom) {
    deleteGraphNode(dataset, nodeId);
    return;
  }
  if (node.originalSnapshot) {
    node.label = node.originalSnapshot.label;
    node.kind = node.originalSnapshot.kind;
    node.subtitle = node.originalSnapshot.subtitle;
    node.detail = node.originalSnapshot.detail;
    node.modified = false;
  }
}

export function deleteGraphNode(
  dataset: StoryGraphDataset,
  nodeId: string
): void {
  const idx = dataset.nodes.findIndex((n) => n.id === nodeId);
  if (idx < 0) return;
  const node = dataset.nodes[idx]!;
  if (!node.isCustom) {
    const snap = node.originalSnapshot ?? node;
    dataset.deletedGraphItems.push({
      kind: "node",
      id: node.id,
      label: snap.label,
      summary: `${snap.subtitle ? `${snap.subtitle} · ` : ""}${snap.detail}`
    });
  }
  dataset.nodes.splice(idx, 1);
  for (let i = dataset.edges.length - 1; i >= 0; i -= 1) {
    const e = dataset.edges[i]!;
    if (e.from === nodeId || e.to === nodeId) {
      dataset.edges.splice(i, 1);
    }
  }
}

export function addGraphEdge(
  dataset: StoryGraphDataset,
  input: {
    from: string;
    to: string;
    label: string;
    detail?: string | undefined;
  }
): StoryGraphEdge | null {
  if (!input.from || !input.to || input.from === input.to) return null;
  const created: StoryGraphEdge = {
    id: createId("edge_custom"),
    from: input.from,
    to: input.to,
    label: input.label.trim() || "新增关系",
    ...(input.detail?.trim() ? { detail: input.detail.trim() } : {}),
    modified: true,
    isCustom: true
  };
  dataset.edges.push(created);
  return created;
}

export function updateGraphEdge(
  dataset: StoryGraphDataset,
  edgeId: string,
  patch: Partial<Pick<StoryGraphEdge, "from" | "to" | "label" | "detail">>
): StoryGraphEdge | null {
  const edge = dataset.edges.find((e) => e.id === edgeId);
  if (!edge) return null;
  if (!edge.originalSnapshot && !edge.isCustom) {
    edge.originalSnapshot = {
      from: edge.from,
      to: edge.to,
      label: edge.label,
      ...(edge.detail ? { detail: edge.detail } : {})
    };
  }
  const nextFrom = patch.from ?? edge.from;
  const nextTo = patch.to ?? edge.to;
  if (nextFrom && nextTo && nextFrom !== nextTo) {
    edge.from = nextFrom;
    edge.to = nextTo;
  }
  if (patch.label !== undefined) edge.label = patch.label;
  if (patch.detail !== undefined) {
    if (patch.detail.trim()) {
      edge.detail = patch.detail;
    } else {
      delete edge.detail;
    }
  }

  if (edge.isCustom) {
    edge.modified = true;
  } else if (edge.originalSnapshot) {
    const snap = edge.originalSnapshot;
    edge.modified =
      edge.from !== snap.from ||
      edge.to !== snap.to ||
      edge.label.trim() !== snap.label.trim() ||
      (edge.detail ?? "").trim() !== (snap.detail ?? "").trim();
  }
  return edge;
}

export function revertGraphEdge(
  dataset: StoryGraphDataset,
  edgeId: string
): void {
  const edge = dataset.edges.find((e) => e.id === edgeId);
  if (!edge) return;
  if (edge.isCustom) {
    deleteGraphEdge(dataset, edgeId);
    return;
  }
  if (edge.originalSnapshot) {
    edge.from = edge.originalSnapshot.from;
    edge.to = edge.originalSnapshot.to;
    edge.label = edge.originalSnapshot.label;
    if (edge.originalSnapshot.detail !== undefined) {
      edge.detail = edge.originalSnapshot.detail;
    } else {
      delete edge.detail;
    }
    edge.modified = false;
  }
}

export function deleteGraphEdge(
  dataset: StoryGraphDataset,
  edgeId: string
): void {
  const idx = dataset.edges.findIndex((e) => e.id === edgeId);
  if (idx < 0) return;
  const edge = dataset.edges[idx]!;
  if (!edge.isCustom) {
    const nodeName = (id: string) =>
      dataset.nodes.find((n) => n.id === id)?.label ?? id;
    const snap = edge.originalSnapshot ?? edge;
    dataset.deletedGraphItems.push({
      kind: "edge",
      id: edge.id,
      label: `${nodeName(snap.from)} → ${nodeName(snap.to)}（${snap.label}）`,
      summary: snap.detail ?? ""
    });
  }
  dataset.edges.splice(idx, 1);
}

export function countGraphModifications(dataset: StoryGraphDataset): number {
  return (
    dataset.nodes.filter((n) => n.modified).length +
    dataset.edges.filter((e) => e.modified).length +
    dataset.deletedGraphItems.length
  );
}

const NODE_KIND_TITLES: Readonly<Record<StoryNodeKind, string>> = {
  character: "人物角色",
  foreshadowing: "伏笔线索",
  event: "故事事件",
  faction: "势力/世界规则",
  volume: "分卷结构"
};

export function buildGraphModificationMarkdown(
  dataset: StoryGraphDataset
): string {
  const nodeName = (id: string) =>
    dataset.nodes.find((n) => n.id === id)?.label ?? id;
  const modifiedNodes = dataset.nodes.filter((n) => n.modified);
  const modifiedEdges = dataset.edges.filter((e) => e.modified);
  const total =
    modifiedNodes.length +
    modifiedEdges.length +
    dataset.deletedGraphItems.length;

  const lines: string[] = [
    `# 《${dataset.bookTitle}》图谱设定与剧情走向修改清单`,
    "",
    `共标记 **${total}** 处人物关系、伏笔或事件拓扑变更：`,
    ""
  ];

  if (modifiedNodes.length > 0) {
    lines.push("## 一、节点设定新增与修改");
    lines.push("");
    modifiedNodes.forEach((node, idx) => {
      const kindTitle = NODE_KIND_TITLES[node.kind] ?? node.kind;
      if (node.isCustom || !node.originalSnapshot) {
        lines.push(`### ${idx + 1}. 【新增节点 · ${kindTitle}】${node.label}`);
        if (node.subtitle) lines.push(`- **定位副标题**：${node.subtitle}`);
        lines.push(`- **最新设定说明**：${node.detail || "（无）"}`);
        lines.push("");
      } else {
        const snap = node.originalSnapshot;
        lines.push(`### ${idx + 1}. 【修改节点 · ${kindTitle}】${node.label}`);
        lines.push(
          `- **原图谱设定**：${snap.label}${snap.subtitle ? `（${snap.subtitle}）` : ""} —— ${snap.detail || "（无）"}`
        );
        lines.push(
          `- **作者最新修改**：${node.label}${node.subtitle ? `（${node.subtitle}）` : ""} —— ${node.detail || "（无）"}`
        );
        lines.push("");
      }
    });
  }

  if (modifiedEdges.length > 0) {
    lines.push("## 二、人物关系与伏笔连线变更");
    lines.push("");
    modifiedEdges.forEach((edge, idx) => {
      const route = `${nodeName(edge.from)} → ${nodeName(edge.to)}`;
      if (edge.isCustom || !edge.originalSnapshot) {
        lines.push(`### ${idx + 1}. 【新增连线】${route}：${edge.label}`);
        if (edge.detail) lines.push(`- **变动说明**：${edge.detail}`);
        lines.push("");
      } else {
        const snap = edge.originalSnapshot;
        const oldRoute = `${nodeName(snap.from)} → ${nodeName(snap.to)}`;
        lines.push(`### ${idx + 1}. 【修改连线】${route}`);
        lines.push(
          `- **原图谱设定**：${oldRoute}「${snap.label}」${snap.detail ? `（${snap.detail}）` : ""}`
        );
        lines.push(
          `- **作者最新修改**：${route}「${edge.label}」${edge.detail ? `（${edge.detail}）` : ""}`
        );
        lines.push("");
      }
    });
  }

  if (dataset.deletedGraphItems.length > 0) {
    lines.push("## 三、移除的原图谱节点/连线");
    lines.push("");
    dataset.deletedGraphItems.forEach((item, idx) => {
      lines.push(
        `- ${idx + 1}. 【已删除${item.kind === "node" ? "节点" : "连线"}】${item.label}${item.summary ? ` —— 原说明：${item.summary}` : ""}`
      );
    });
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function buildGraphModificationAttachment(
  dataset: StoryGraphDataset
): UserPromptAttachment {
  const fullContent = buildGraphModificationMarkdown(dataset);
  const isTruncated =
    fullContent.length > PROMPT_TEXT_ATTACHMENT_DEFAULT_CONTENT_LENGTH;
  const content = isTruncated
    ? fullContent.slice(0, PROMPT_TEXT_ATTACHMENT_DEFAULT_CONTENT_LENGTH)
    : fullContent;
  return PromptTextAttachmentSchema.parse({
    id: createId("story_graph_diff"),
    kind: "text",
    name: "图谱设定与剧情走向修改清单.md",
    mediaType: "text/markdown",
    size: new TextEncoder().encode(content).byteLength,
    content,
    ...(isTruncated
      ? { truncated: true, originalLength: fullContent.length }
      : {})
  });
}

const DRAFT_STORAGE_PREFIX = "writer.storyStudio.draft.v2:";

export function saveStoryStudioDraft(
  projectKey: string,
  dataset: StoryGraphDataset
): void {
  if (!projectKey || typeof localStorage === "undefined") return;
  try {
    const payload = JSON.stringify({
      bookTitle: dataset.bookTitle,
      aiSummary: dataset.aiSummary,
      nodes: dataset.nodes,
      edges: dataset.edges,
      deletedGraphItems: dataset.deletedGraphItems,
      snowflakeNodes: dataset.snowflakeNodes,
      deletedSnowflakeItems: dataset.deletedSnowflakeItems
    });
    localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${projectKey}`, payload);
  } catch {
    // Ignore storage quota errors safely
  }
}

export function loadStoryStudioDraft(
  projectKey: string
): StoryGraphDataset | null {
  if (!projectKey || typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${projectKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoryGraphDataset>;
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
      return null;
    }
    return {
      bookTitle: typeof parsed.bookTitle === "string" ? parsed.bookTitle : "",
      ...(typeof parsed.aiSummary === "string"
        ? { aiSummary: parsed.aiSummary }
        : {}),
      nodes: parsed.nodes,
      edges: parsed.edges,
      deletedGraphItems: Array.isArray(parsed.deletedGraphItems)
        ? parsed.deletedGraphItems
        : [],
      snowflakeNodes: Array.isArray(parsed.snowflakeNodes)
        ? parsed.snowflakeNodes
        : [],
      deletedSnowflakeItems: Array.isArray(parsed.deletedSnowflakeItems)
        ? parsed.deletedSnowflakeItems
        : []
    };
  } catch {
    return null;
  }
}

export function clearStoryStudioDraft(projectKey: string): void {
  if (!projectKey || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${projectKey}`);
  } catch {
    // Ignore safely
  }
}
