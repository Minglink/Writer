<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from "vue";
import PopupSelect, {
  type PopupSelectOption
} from "../../components/PopupSelect.vue";
import type { StoryStudioCopy } from "./messages";
import {
  GRAPH_CANVAS_HEIGHT,
  GRAPH_CANVAS_WIDTH,
  addGraphEdge,
  addGraphNode,
  deleteGraphEdge,
  deleteGraphNode,
  revertGraphEdge,
  revertGraphNode,
  updateGraphEdge,
  updateGraphNode,
  type StoryGraphDataset,
  type StoryGraphEdge,
  type StoryGraphNode,
  type StoryNodeKind
} from "./graph-builder";

const props = defineProps<{
  dataset: StoryGraphDataset;
  filterKind: "all" | StoryNodeKind;
  selectedNodeId: string | null;
  copy: StoryStudioCopy;
}>();

const emit = defineEmits<{
  "update:selectedNodeId": [id: string | null];
  mutated: [];
}>();

const markerUid = useId();
const svgRef = ref<SVGSVGElement | null>(null);
const draggingNodeId = ref<string | null>(null);
const nodeDragMoved = ref(false);
const panning = ref(false);
const panStart = reactive({ x: 0, y: 0, origX: 0, origY: 0 });
const zoom = ref(1);
const pan = reactive({ x: 0, y: 0 });

const showAddEdgeForm = ref(false);
const newEdgeFrom = ref("");
const newEdgeTo = ref("");
const newEdgeLabel = ref("");
const newEdgeDetail = ref("");

const visibleNodes = computed(() =>
  props.filterKind === "all"
    ? props.dataset.nodes
    : props.dataset.nodes.filter((n) => n.kind === props.filterKind)
);

const visibleNodeIds = computed(
  () => new Set(visibleNodes.value.map((n) => n.id))
);

const visibleEdges = computed(() =>
  props.dataset.edges.filter(
    (e) => visibleNodeIds.value.has(e.from) && visibleNodeIds.value.has(e.to)
  )
);

const nodeById = computed(
  () => new Map(props.dataset.nodes.map((n) => [n.id, n]))
);

const selectedNode = computed<StoryGraphNode | null>(
  () =>
    props.dataset.nodes.find((n) => n.id === props.selectedNodeId) ??
    visibleNodes.value[0] ??
    null
);

watch(
  selectedNode,
  (node) => {
    if (node) {
      newEdgeFrom.value = node.id;
      const other = props.dataset.nodes.find((n) => n.id !== node.id);
      if (!newEdgeTo.value || newEdgeTo.value === node.id) {
        newEdgeTo.value = other?.id ?? "";
      }
    }
  },
  { immediate: true }
);

const incidentEdges = computed<StoryGraphEdge[]>(() => {
  const current = selectedNode.value;
  if (!current) return [];
  return props.dataset.edges.filter(
    (e) => e.from === current.id || e.to === current.id
  );
});

const kindOptions: PopupSelectOption[] = [
  { value: "character", label: "人物角色" },
  { value: "foreshadowing", label: "伏笔线索" },
  { value: "event", label: "关键事件" },
  { value: "faction", label: "势力 / 世界规则" },
  { value: "volume", label: "分卷 / 故事弧" }
];

const nodeSelectOptions = computed<PopupSelectOption[]>(() =>
  props.dataset.nodes.map((n) => ({
    value: n.id,
    label: `${n.label}（${kindShortLabel(n.kind)}）`
  }))
);

function kindShortLabel(kind: StoryNodeKind): string {
  switch (kind) {
    case "character":
      return "人物";
    case "foreshadowing":
      return "伏笔";
    case "event":
      return "事件";
    case "faction":
      return "势力";
    case "volume":
      return "分卷";
  }
}

function nodeFill(kind: StoryNodeKind): string {
  switch (kind) {
    case "character":
      return "var(--accent)";
    case "foreshadowing":
      return "var(--warning, #c28b35)";
    case "event":
      return "color-mix(in srgb, var(--accent) 55%, var(--success, #40845a))";
    case "faction":
      return "var(--success, #40845a)";
    case "volume":
      return "var(--text-secondary)";
  }
}

function edgeCurve(
  edge: StoryGraphEdge,
  index: number
): {
  d: string;
  mx: number;
  my: number;
} {
  const source = nodeById.value.get(edge.from);
  const target = nodeById.value.get(edge.to);
  if (!source || !target) {
    return { d: "", mx: 0, my: 0 };
  }
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const dist = Math.hypot(dx, dy) || 1;
  // Shorten endpoint slightly so arrowhead sits cleanly outside node circle
  const trimEnd = 17;
  const trimStart = 14;
  const sx = source.x + (dx / dist) * trimStart;
  const sy = source.y + (dy / dist) * trimStart;
  const tx = target.x - (dx / dist) * trimEnd;
  const ty = target.y - (dy / dist) * trimEnd;

  // Offset parallel/reciprocal edges gently so labels never collide
  const hasReverse = visibleEdges.value.some(
    (other) =>
      other.id !== edge.id && other.from === edge.to && other.to === edge.from
  );
  const bend = hasReverse ? 24 : index % 2 === 0 ? 10 : -10;
  const nx = -dy / dist;
  const ny = dx / dist;
  const cx = (sx + tx) / 2 + nx * bend;
  const cy = (sy + ty) / 2 + ny * bend;

  return {
    d: `M ${Math.round(sx)} ${Math.round(sy)} Q ${Math.round(cx)} ${Math.round(cy)} ${Math.round(tx)} ${Math.round(ty)}`,
    mx: Math.round(0.25 * sx + 0.5 * cx + 0.25 * tx),
    my: Math.round(0.25 * sy + 0.5 * cy + 0.25 * ty)
  };
}

function clientToGraphCoords(event: PointerEvent): { x: number; y: number } {
  if (!svgRef.value) return { x: 0, y: 0 };
  const rect = svgRef.value.getBoundingClientRect();
  const rawX = ((event.clientX - rect.left) / rect.width) * GRAPH_CANVAS_WIDTH;
  const rawY = ((event.clientY - rect.top) / rect.height) * GRAPH_CANVAS_HEIGHT;
  return {
    x: (rawX - pan.x) / zoom.value,
    y: (rawY - pan.y) / zoom.value
  };
}

function truncateCanvasLabel(text: string, maxChars = 16): string {
  const trimmed = text.trim();
  return trimmed.length > maxChars
    ? `${trimmed.slice(0, maxChars - 1).trimEnd()}…`
    : trimmed;
}

function edgeDisplayText(edge: StoryGraphEdge): string {
  const shortLabel = truncateCanvasLabel(edge.label, 14);
  return edge.modified
    ? `${shortLabel} · ${props.copy.modifiedBadge}`
    : shortLabel;
}

function edgePillWidth(edge: StoryGraphEdge): number {
  const text = edgeDisplayText(edge);
  let units = 14;
  for (const ch of text) {
    units += ch.charCodeAt(0) > 0xff ? 10.5 : 6;
  }
  return Math.max(46, Math.round(units));
}

function startNodeDrag(nodeId: string, event: PointerEvent): void {
  event.stopPropagation();
  draggingNodeId.value = nodeId;
  nodeDragMoved.value = false;
  emit("update:selectedNodeId", nodeId);
}

function startCanvasPan(event: PointerEvent): void {
  if (draggingNodeId.value) return;
  panning.value = true;
  panStart.x = event.clientX;
  panStart.y = event.clientY;
  panStart.origX = pan.x;
  panStart.origY = pan.y;
}

function onSvgPointerMove(event: PointerEvent): void {
  if (draggingNodeId.value) {
    const pt = clientToGraphCoords(event);
    const node = props.dataset.nodes.find((n) => n.id === draggingNodeId.value);
    if (node) {
      const nextX = Math.round(
        Math.max(36, Math.min(GRAPH_CANVAS_WIDTH - 36, pt.x))
      );
      const nextY = Math.round(
        Math.max(32, Math.min(GRAPH_CANVAS_HEIGHT - 32, pt.y))
      );
      if (nextX !== node.x || nextY !== node.y) {
        node.x = nextX;
        node.y = nextY;
        nodeDragMoved.value = true;
      }
    }
    return;
  }
  if (panning.value && svgRef.value) {
    const rect = svgRef.value.getBoundingClientRect();
    const scaleX = GRAPH_CANVAS_WIDTH / Math.max(1, rect.width);
    const scaleY = GRAPH_CANVAS_HEIGHT / Math.max(1, rect.height);
    pan.x = Math.round(panStart.origX + (event.clientX - panStart.x) * scaleX);
    pan.y = Math.round(panStart.origY + (event.clientY - panStart.y) * scaleY);
  }
}

function stopPointer(): void {
  if (draggingNodeId.value) {
    const didMove = nodeDragMoved.value;
    draggingNodeId.value = null;
    nodeDragMoved.value = false;
    if (didMove) {
      emit("mutated");
    }
  }
  panning.value = false;
}

function onWheelZoom(event: WheelEvent): void {
  const delta = event.deltaY < 0 ? 0.1 : -0.1;
  zoom.value = Number(
    Math.min(1.8, Math.max(0.6, zoom.value + delta)).toFixed(2)
  );
}

function adjustZoom(delta: number): void {
  zoom.value = Number(
    Math.min(1.8, Math.max(0.6, zoom.value + delta)).toFixed(2)
  );
}

function resetViewport(): void {
  zoom.value = 1;
  pan.x = 0;
  pan.y = 0;
}

function handleAddNode(): void {
  const defaultKind: StoryNodeKind =
    props.filterKind === "all" ? "character" : props.filterKind;
  const created = addGraphNode(props.dataset, {
    label: "新设定节点",
    kind: defaultKind,
    subtitle: kindShortLabel(defaultKind),
    detail: ""
  });
  emit("update:selectedNodeId", created.id);
  emit("mutated");
}

function handleNodeFieldPatch(
  patch: Partial<Pick<StoryGraphNode, "label" | "kind" | "subtitle" | "detail">>
): void {
  const current = selectedNode.value;
  if (!current) return;
  updateGraphNode(props.dataset, current.id, patch);
  emit("mutated");
}

function handleRevertNode(): void {
  const current = selectedNode.value;
  if (!current) return;
  const wasCustom = Boolean(current.isCustom);
  revertGraphNode(props.dataset, current.id);
  if (wasCustom) {
    emit("update:selectedNodeId", props.dataset.nodes[0]?.id ?? null);
  }
  emit("mutated");
}

function handleDeleteNode(): void {
  const current = selectedNode.value;
  if (!current) return;
  deleteGraphNode(props.dataset, current.id);
  emit("update:selectedNodeId", props.dataset.nodes[0]?.id ?? null);
  emit("mutated");
}

function handleCreateEdge(): void {
  if (
    !newEdgeFrom.value ||
    !newEdgeTo.value ||
    newEdgeFrom.value === newEdgeTo.value
  ) {
    return;
  }
  const created = addGraphEdge(props.dataset, {
    from: newEdgeFrom.value,
    to: newEdgeTo.value,
    label: newEdgeLabel.value.trim() || "关键关联",
    detail: newEdgeDetail.value.trim() || undefined
  });
  if (created) {
    newEdgeLabel.value = "";
    newEdgeDetail.value = "";
    showAddEdgeForm.value = false;
    emit("mutated");
  }
}

function handleEdgePatch(
  edgeId: string,
  patch: Partial<Pick<StoryGraphEdge, "from" | "to" | "label" | "detail">>
): void {
  updateGraphEdge(props.dataset, edgeId, patch);
  emit("mutated");
}

function handleRevertEdge(edgeId: string): void {
  revertGraphEdge(props.dataset, edgeId);
  emit("mutated");
}

function handleDeleteEdge(edgeId: string): void {
  deleteGraphEdge(props.dataset, edgeId);
  emit("mutated");
}

function peerNodeLabel(edge: StoryGraphEdge): string {
  const current = selectedNode.value;
  if (!current) return "";
  if (edge.from === current.id) {
    return `→ ${nodeById.value.get(edge.to)?.label ?? edge.to}`;
  }
  return `← ${nodeById.value.get(edge.from)?.label ?? edge.from}`;
}
</script>

<template>
  <div class="ss-graph-layout">
    <div class="ss-canvas-wrap">
      <div class="ss-canvas-HUD">
        <button
          type="button"
          class="ss-hud-btn"
          :title="copy.zoomOut"
          :aria-label="copy.zoomOut"
          @click="adjustZoom(-0.15)"
        >
          −
        </button>
        <span class="ss-hud-zoom">{{ Math.round(zoom * 100) }}%</span>
        <button
          type="button"
          class="ss-hud-btn"
          :title="copy.zoomIn"
          :aria-label="copy.zoomIn"
          @click="adjustZoom(0.15)"
        >
          +
        </button>
        <button
          type="button"
          class="ss-hud-btn"
          :title="copy.resetViewport"
          @click="resetViewport"
        >
          {{ copy.resetViewport }}
        </button>
      </div>

      <svg
        ref="svgRef"
        class="ss-graph-svg"
        :viewBox="`0 0 ${GRAPH_CANVAS_WIDTH} ${GRAPH_CANVAS_HEIGHT}`"
        @pointerdown="startCanvasPan"
        @pointermove="onSvgPointerMove"
        @pointerup="stopPointer"
        @pointerleave="stopPointer"
        @wheel.prevent="onWheelZoom"
      >
        <defs>
          <marker
            :id="`${markerUid}-arrow`"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--text-tertiary)" />
          </marker>
          <marker
            :id="`${markerUid}-arrow-mod`"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6.5"
            markerHeight="6.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
          </marker>
        </defs>

        <g :transform="`translate(${pan.x}, ${pan.y}) scale(${zoom})`">
          <g
            v-for="(edge, idx) in visibleEdges"
            :key="edge.id"
            class="ss-edge-group"
          >
            <path
              v-if="edgeCurve(edge, idx).d"
              :d="edgeCurve(edge, idx).d"
              fill="none"
              :class="['ss-edge-path', { 'is-modified': edge.modified }]"
              :stroke-dasharray="
                nodeById.get(edge.from)?.kind === 'foreshadowing' ||
                nodeById.get(edge.to)?.kind === 'foreshadowing'
                  ? '5 3'
                  : undefined
              "
              :marker-end="
                edge.modified
                  ? `url(#${markerUid}-arrow-mod)`
                  : `url(#${markerUid}-arrow)`
              "
            />
            <g
              v-if="edgeCurve(edge, idx).d"
              :transform="`translate(${edgeCurve(edge, idx).mx}, ${edgeCurve(edge, idx).my})`"
            >
              <title>
                {{ edge.label }}{{ edge.detail ? ` — ${edge.detail}` : "" }}
              </title>
              <rect
                :x="-Math.round(edgePillWidth(edge) / 2)"
                y="-9"
                :width="edgePillWidth(edge)"
                height="18"
                rx="9"
                :class="['ss-edge-pill', { 'is-modified': edge.modified }]"
              />
              <text
                y="3.5"
                text-anchor="middle"
                class="ss-edge-text"
                :class="{ 'is-modified': edge.modified }"
              >
                {{ edgeDisplayText(edge) }}
              </text>
            </g>
          </g>

          <g
            v-for="node in visibleNodes"
            :key="node.id"
            class="ss-node"
            :class="{
              'is-selected': selectedNode?.id === node.id,
              'is-modified': node.modified
            }"
            :transform="`translate(${node.x}, ${node.y})`"
            @pointerdown.prevent="startNodeDrag(node.id, $event)"
          >
            <title>
              {{ node.label }}{{ node.subtitle ? `（${node.subtitle}）` : "" }}
            </title>
            <circle
              v-if="node.modified"
              r="21"
              fill="var(--accent-soft)"
              stroke="var(--accent)"
              stroke-width="1.8"
              stroke-dasharray="4 3"
            />
            <circle
              v-if="selectedNode?.id === node.id"
              r="17"
              fill="none"
              stroke="var(--text-primary)"
              stroke-width="2"
            />
            <circle
              :r="selectedNode?.id === node.id ? 13.5 : 11.5"
              :fill="nodeFill(node.kind)"
            />
            <text y="4" text-anchor="middle" class="ss-node-glyph">
              {{ kindShortLabel(node.kind).slice(0, 1) }}
            </text>

            <g v-if="node.modified" transform="translate(14, -18)">
              <rect
                x="0"
                y="-8"
                width="44"
                height="16"
                rx="8"
                fill="var(--accent)"
              />
              <text x="22" y="3" text-anchor="middle" class="ss-mod-tag-text">
                {{ copy.modifiedBadge }}
              </text>
            </g>

            <text y="28" text-anchor="middle" class="ss-node-label">
              {{ truncateCanvasLabel(node.label, 16) }}
            </text>
            <text
              v-if="node.subtitle"
              y="42"
              text-anchor="middle"
              class="ss-node-sub"
            >
              {{ truncateCanvasLabel(node.subtitle, 16) }}
            </text>
          </g>
        </g>
      </svg>
    </div>

    <aside class="ss-inspector">
      <div class="ss-inspector-head">
        <div class="ss-inline">
          <span
            v-if="selectedNode"
            class="ss-dot"
            :style="{ background: nodeFill(selectedNode.kind) }"
          />
          <strong>{{ copy.nodeDetail }}</strong>
          <span v-if="selectedNode?.modified" class="ss-badge-mod">
            {{ copy.modifiedBadge }}
          </span>
        </div>
        <button type="button" class="ss-mini-btn" @click="handleAddNode">
          {{ copy.addNode }}
        </button>
      </div>

      <template v-if="selectedNode">
        <label class="ss-field">
          <span>{{ copy.nodeNameLabel }}</span>
          <input
            :value="selectedNode.label"
            type="text"
            class="ss-ctrl"
            maxlength="120"
            @input="
              handleNodeFieldPatch({
                label: ($event.target as HTMLInputElement).value
              })
            "
          />
        </label>

        <div class="ss-field">
          <span>{{ copy.nodeKindLabel }}</span>
          <PopupSelect
            :model-value="selectedNode.kind"
            :options="kindOptions"
            :accessible-label="copy.nodeKindLabel"
            size="small"
            @update:model-value="
              handleNodeFieldPatch({ kind: $event as StoryNodeKind })
            "
          />
        </div>

        <label class="ss-field">
          <span>{{ copy.nodeSubtitleLabel }}</span>
          <input
            :value="selectedNode.subtitle"
            type="text"
            class="ss-ctrl"
            maxlength="160"
            @input="
              handleNodeFieldPatch({
                subtitle: ($event.target as HTMLInputElement).value
              })
            "
          />
        </label>

        <label class="ss-field">
          <span>{{ copy.nodeDetailFieldLabel }}</span>
          <textarea
            :value="selectedNode.detail"
            class="ss-ctrl ss-ctrl-area"
            maxlength="1600"
            @input="
              handleNodeFieldPatch({
                detail: ($event.target as HTMLTextAreaElement).value
              })
            "
          />
        </label>

        <div class="ss-node-actions">
          <button
            v-if="selectedNode.modified"
            type="button"
            class="ss-mini-btn"
            @click="handleRevertNode"
          >
            {{ copy.revertNode }}
          </button>
          <button
            type="button"
            class="ss-mini-btn is-danger-hover"
            @click="handleDeleteNode"
          >
            {{ copy.deleteNode }}
          </button>
        </div>

        <div class="ss-divider" />

        <div class="ss-inspector-head">
          <strong
            >{{ copy.edgeSectionTitle }} ({{ incidentEdges.length }})</strong
          >
          <button
            type="button"
            class="ss-mini-btn"
            :disabled="dataset.nodes.length < 2"
            @click="showAddEdgeForm = !showAddEdgeForm"
          >
            {{ copy.addEdge }}
          </button>
        </div>

        <div v-if="showAddEdgeForm" class="ss-edge-form">
          <div class="ss-field">
            <span>{{ copy.edgeFromLabel }}</span>
            <PopupSelect
              :model-value="newEdgeFrom"
              :options="nodeSelectOptions"
              :accessible-label="copy.edgeFromLabel"
              size="small"
              @update:model-value="newEdgeFrom = String($event)"
            />
          </div>
          <div class="ss-field">
            <span>{{ copy.edgeToLabel }}</span>
            <PopupSelect
              :model-value="newEdgeTo"
              :options="nodeSelectOptions"
              :accessible-label="copy.edgeToLabel"
              size="small"
              @update:model-value="newEdgeTo = String($event)"
            />
          </div>
          <label class="ss-field">
            <span>{{ copy.edgeRelationLabel }}</span>
            <input
              v-model="newEdgeLabel"
              type="text"
              class="ss-ctrl"
              maxlength="120"
              :placeholder="copy.edgeRelationPlaceholder"
            />
          </label>
          <input
            v-model="newEdgeDetail"
            type="text"
            class="ss-ctrl"
            maxlength="400"
            :placeholder="copy.edgeDetailPlaceholder"
          />
          <div class="ss-node-actions">
            <button
              type="button"
              class="ss-mini-btn is-primary"
              :disabled="
                !newEdgeFrom || !newEdgeTo || newEdgeFrom === newEdgeTo
              "
              @click="handleCreateEdge"
            >
              {{ copy.confirmAddEdge }}
            </button>
          </div>
        </div>

        <div v-if="incidentEdges.length" class="ss-edge-list">
          <div
            v-for="edge in incidentEdges"
            :key="edge.id"
            class="ss-edge-item"
            :class="{ 'is-modified': edge.modified }"
          >
            <div class="ss-edge-item-head">
              <span class="ss-edge-route">{{ peerNodeLabel(edge) }}</span>
              <div class="ss-inline">
                <span v-if="edge.modified" class="ss-badge-mod">
                  {{ copy.modifiedBadge }}
                </span>
                <button
                  v-if="edge.modified"
                  type="button"
                  class="ss-link-btn"
                  @click="handleRevertEdge(edge.id)"
                >
                  {{ copy.revertNode }}
                </button>
                <button
                  type="button"
                  class="ss-link-btn is-danger"
                  @click="handleDeleteEdge(edge.id)"
                >
                  {{ copy.deleteShort }}
                </button>
              </div>
            </div>
            <div class="ss-edge-endpoints">
              <PopupSelect
                :model-value="edge.from"
                :options="
                  nodeSelectOptions.filter((opt) => opt.value !== edge.to)
                "
                :accessible-label="copy.edgeFromLabel"
                size="small"
                @update:model-value="
                  handleEdgePatch(edge.id, { from: String($event) })
                "
              />
              <span class="ss-edge-arrow">→</span>
              <PopupSelect
                :model-value="edge.to"
                :options="
                  nodeSelectOptions.filter((opt) => opt.value !== edge.from)
                "
                :accessible-label="copy.edgeToLabel"
                size="small"
                @update:model-value="
                  handleEdgePatch(edge.id, { to: String($event) })
                "
              />
            </div>
            <input
              :value="edge.label"
              type="text"
              class="ss-ctrl"
              maxlength="120"
              :aria-label="copy.edgeRelationLabel"
              @input="
                handleEdgePatch(edge.id, {
                  label: ($event.target as HTMLInputElement).value
                })
              "
            />
            <input
              :value="edge.detail ?? ''"
              type="text"
              class="ss-ctrl"
              maxlength="400"
              :placeholder="copy.edgeDetailPlaceholder"
              @input="
                handleEdgePatch(edge.id, {
                  detail: ($event.target as HTMLInputElement).value
                })
              "
            />
          </div>
        </div>
      </template>

      <p v-else class="ss-empty-inspector">
        {{ copy.emptyGraphHint }}
      </p>
    </aside>
  </div>
</template>

<style scoped>
.ss-graph-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 16px;
  align-items: start;
}

@container (max-width: 780px) {
  .ss-graph-layout {
    grid-template-columns: 1fr;
  }
}

.ss-canvas-wrap {
  position: relative;
  min-width: 0;
}

.ss-canvas-HUD {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--surface-raised) 88%, transparent);
  border: 1px solid var(--theme-line-soft);
}

.ss-hud-btn {
  min-height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.785714rem;
  cursor: pointer;
}

.ss-hud-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.ss-hud-zoom {
  min-width: 38px;
  text-align: center;
  font-size: 0.785714rem;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.ss-graph-svg {
  display: block;
  width: 100%;
  height: clamp(540px, calc(100vh - 290px), 860px);
  min-height: 540px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  user-select: none;
  cursor: grab;
}

.ss-graph-svg:active {
  cursor: grabbing;
}

.ss-edge-path {
  stroke: var(--theme-line);
  stroke-width: 1.6;
}

.ss-edge-path.is-modified {
  stroke: var(--accent);
  stroke-width: 2.4;
}

.ss-edge-pill {
  fill: color-mix(in srgb, var(--surface-main) 90%, transparent);
  stroke: var(--theme-line-soft);
  stroke-width: 1;
}

.ss-edge-pill.is-modified {
  fill: var(--accent-soft);
  stroke: var(--accent);
}

/* SVG viewBox user-coordinate font sizes (scale with viewBox & canvas zoom) */
.ss-edge-text {
  font-size: 10px;
  fill: var(--text-secondary);
  pointer-events: none;
}

.ss-edge-text.is-modified {
  fill: var(--text-primary);
  font-weight: 600;
}

.ss-node {
  cursor: pointer;
}

.ss-node-glyph {
  font-size: 9.5px;
  font-weight: 650;
  fill: var(--accent-contrast, #fff);
  pointer-events: none;
}

.ss-mod-tag-text {
  font-size: 9px;
  font-weight: 650;
  fill: var(--accent-contrast, #fff);
  pointer-events: none;
}

.ss-node-label {
  font-size: 11.5px;
  font-weight: 600;
  fill: var(--text-primary);
  pointer-events: none;
}

.ss-node-sub {
  font-size: 10px;
  fill: var(--text-tertiary);
  pointer-events: none;
}

.ss-inspector {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  color: var(--text-primary);
  max-height: 540px;
  overflow-y: auto;
}

.ss-inspector-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ss-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ss-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
}

.ss-badge-mod {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--theme-line));
  color: var(--text-primary);
  font-size: 0.714286rem;
  font-weight: 600;
  white-space: nowrap;
}

.ss-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.ss-field > span {
  font-size: 0.785714rem;
  font-weight: 570;
  color: var(--text-secondary);
}

.ss-ctrl {
  width: 100%;
  box-sizing: border-box;
  min-height: 32px;
  padding: 5px 9px;
  border-radius: 7px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.821429rem;
}

.ss-ctrl:focus {
  outline: 0;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.ss-ctrl-area {
  min-height: 76px;
  resize: vertical;
  line-height: 1.55;
}

.ss-node-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

.ss-mini-btn {
  min-height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.785714rem;
  font-weight: 560;
  cursor: pointer;
}

.ss-mini-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.ss-mini-btn.is-primary {
  background: var(--neutral-solid);
  border-color: var(--neutral-solid);
  color: var(--accent-contrast);
}

.ss-mini-btn.is-danger-hover:hover:not(:disabled) {
  border-color: var(--danger);
  color: var(--danger-text);
}

.ss-mini-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ss-divider {
  height: 1px;
  background: var(--theme-line-soft);
  margin: 2px 0;
}

.ss-edge-form,
.ss-edge-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ss-edge-form {
  padding: 10px;
  border-radius: 8px;
  background: var(--surface-raised);
  border: 1px solid var(--theme-line);
}

.ss-edge-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px;
  border-radius: 8px;
  background: var(--surface-raised);
  border: 1px solid var(--theme-line-soft);
}

.ss-edge-item.is-modified {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--theme-line));
}

.ss-edge-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 0.785714rem;
}

.ss-edge-endpoints {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 5px;
}

.ss-edge-arrow {
  color: var(--text-tertiary);
  font-size: 0.785714rem;
}

.ss-edge-route {
  font-weight: 600;
  color: var(--text-primary);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ss-link-btn {
  border: 0;
  background: none;
  padding: 0 2px;
  color: var(--accent);
  font-size: 0.75rem;
  cursor: pointer;
}

.ss-link-btn.is-danger {
  color: var(--text-tertiary);
}

.ss-link-btn.is-danger:hover {
  color: var(--danger-text);
}

.ss-empty-inspector {
  margin: 4px 0 0;
  font-size: 0.821429rem;
  line-height: 1.55;
  color: var(--text-tertiary);
}
</style>
