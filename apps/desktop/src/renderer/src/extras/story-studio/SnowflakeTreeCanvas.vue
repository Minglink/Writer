<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import type { StoryStudioCopy } from "./messages";
import {
  SNOWFLAKE_LAYER_BADGES,
  addChildSnowflakeNode,
  computeSnowflakeTreeLayout,
  deleteSnowflakeSubtree,
  revertSnowflakeNode,
  toggleSnowflakeCollapse,
  updateSnowflakeNode,
  type DeletedSnowflakeItem,
  type SnowflakeLayer,
  type SnowflakeNode
} from "./snowflake-builder";

const props = defineProps<{
  nodes: SnowflakeNode[];
  deletedItems: DeletedSnowflakeItem[];
  copy: StoryStudioCopy;
}>();

const emit = defineEmits<{
  mutated: [];
}>();

const selectedId = ref<string | null>(props.nodes[0]?.id ?? null);
const zoom = ref(1);
const scrollWrapRef = ref<HTMLDivElement | null>(null);
const draggingScroll = ref(false);
const dragOrigin = reactive({ x: 0, y: 0, left: 0, top: 0 });

const layout = computed(() => computeSnowflakeTreeLayout(props.nodes));

const selectedNode = computed<SnowflakeNode | null>(
  () =>
    props.nodes.find((n) => n.id === selectedId.value) ?? props.nodes[0] ?? null
);

watch(
  () => props.nodes,
  (nextNodes) => {
    if (!nextNodes.some((n) => n.id === selectedId.value)) {
      selectedId.value = nextNodes[0]?.id ?? null;
    }
  }
);

function selectNode(nodeId: string): void {
  selectedId.value = nodeId;
}

function layerAccentStyle(layer: SnowflakeLayer): Record<string, string> {
  const mixRatio =
    layer === 1
      ? "36%"
      : layer === 2
        ? "26%"
        : layer === 3
          ? "18%"
          : layer === 4
            ? "12%"
            : "8%";
  return {
    "--synapse-tint": `color-mix(in srgb, var(--accent) ${mixRatio}, var(--surface-raised))`
  };
}

function handleToggleCollapse(nodeId: string): void {
  toggleSnowflakeCollapse(props.nodes, nodeId);
  emit("mutated");
}

function handleAddChild(parentId: string): void {
  const created = addChildSnowflakeNode(props.nodes, parentId);
  if (created) {
    selectedId.value = created.id;
    emit("mutated");
  }
}

function handlePatchSelected(
  patch: Partial<Pick<SnowflakeNode, "title" | "summary">>
): void {
  const current = selectedNode.value;
  if (!current) return;
  updateSnowflakeNode(props.nodes, current.id, patch);
  emit("mutated");
}

function handleRevertSelected(): void {
  const current = selectedNode.value;
  if (!current) return;
  const wasCustom = Boolean(current.isCustom);
  const parentId = current.parentId;
  revertSnowflakeNode(props.nodes, current.id);
  if (wasCustom) {
    selectedId.value = parentId ?? props.nodes[0]?.id ?? null;
  }
  emit("mutated");
}

function handleDeleteSelected(): void {
  const current = selectedNode.value;
  if (!current || current.layer === 1) return;
  const parentId = current.parentId;
  deleteSnowflakeSubtree(props.nodes, current.id, props.deletedItems);
  selectedId.value = parentId ?? props.nodes[0]?.id ?? null;
  emit("mutated");
}

function adjustZoom(delta: number): void {
  zoom.value = Number(
    Math.min(1.5, Math.max(0.65, zoom.value + delta)).toFixed(2)
  );
}

function resetZoom(): void {
  zoom.value = 1;
  if (scrollWrapRef.value) {
    scrollWrapRef.value.scrollLeft = 0;
    scrollWrapRef.value.scrollTop = 0;
  }
}

function onPointerDownCanvas(event: PointerEvent): void {
  const target = event.target as HTMLElement | null;
  if (target?.closest(".sn-card")) return;
  if (!scrollWrapRef.value) return;
  draggingScroll.value = true;
  dragOrigin.x = event.clientX;
  dragOrigin.y = event.clientY;
  dragOrigin.left = scrollWrapRef.value.scrollLeft;
  dragOrigin.top = scrollWrapRef.value.scrollTop;
}

function onPointerMoveCanvas(event: PointerEvent): void {
  if (!draggingScroll.value || !scrollWrapRef.value) return;
  scrollWrapRef.value.scrollLeft =
    dragOrigin.left - (event.clientX - dragOrigin.x);
  scrollWrapRef.value.scrollTop =
    dragOrigin.top - (event.clientY - dragOrigin.y);
}

function stopCanvasDrag(): void {
  draggingScroll.value = false;
}
</script>

<template>
  <div class="sn-workbench">
    <div class="sn-stage-wrap">
      <div class="sn-hud">
        <button
          type="button"
          class="sn-hud-btn"
          :title="copy.zoomOut"
          :aria-label="copy.zoomOut"
          @click="adjustZoom(-0.12)"
        >
          −
        </button>
        <span class="sn-hud-zoom">{{ Math.round(zoom * 100) }}%</span>
        <button
          type="button"
          class="sn-hud-btn"
          :title="copy.zoomIn"
          :aria-label="copy.zoomIn"
          @click="adjustZoom(0.12)"
        >
          +
        </button>
        <button type="button" class="sn-hud-btn" @click="resetZoom">
          100%
        </button>
      </div>

      <div
        ref="scrollWrapRef"
        class="sn-scroll-viewport"
        @pointerdown="onPointerDownCanvas"
        @pointermove="onPointerMoveCanvas"
        @pointerup="stopCanvasDrag"
        @pointerleave="stopCanvasDrag"
      >
        <div
          class="sn-stage-sizer"
          :style="{
            width: `${Math.round(layout.width * zoom)}px`,
            height: `${Math.round(layout.height * zoom)}px`
          }"
        >
          <div
            class="sn-stage-scaled"
            :style="{
              width: `${layout.width}px`,
              height: `${layout.height}px`,
              transform: `scale(${zoom})`
            }"
          >
            <svg
              class="sn-links-svg"
              :width="layout.width"
              :height="layout.height"
              :viewBox="`0 0 ${layout.width} ${layout.height}`"
            >
              <g v-for="link in layout.links" :key="link.id">
                <path
                  :d="link.path"
                  fill="none"
                  :class="['sn-synapse-path', { 'is-modified': link.modified }]"
                />
                <circle
                  :cx="link.x1"
                  :cy="link.y1"
                  r="3"
                  :class="['sn-synapse-port', { 'is-modified': link.modified }]"
                />
                <circle
                  :cx="link.x2"
                  :cy="link.y2"
                  r="3.4"
                  :class="['sn-synapse-port', { 'is-modified': link.modified }]"
                />
              </g>
            </svg>

            <div
              v-for="item in layout.nodes"
              :key="item.node.id"
              class="sn-card"
              :class="{
                'is-selected': selectedNode?.id === item.node.id,
                'is-modified': item.node.modified
              }"
              :style="{
                left: `${item.x}px`,
                top: `${item.y}px`,
                width: `${item.width}px`,
                minHeight: `${item.height}px`,
                ...layerAccentStyle(item.node.layer)
              }"
              role="button"
              tabindex="0"
              @click="selectNode(item.node.id)"
              @keydown.enter.prevent="selectNode(item.node.id)"
            >
              <div class="sn-card-top">
                <span class="sn-layer-tag">L{{ item.node.layer }}</span>
                <span v-if="item.node.modified" class="sn-mod-pill">
                  {{ copy.modifiedBadge }}
                </span>
                <div class="sn-card-actions">
                  <button
                    v-if="item.node.layer < 5"
                    type="button"
                    class="sn-add-btn"
                    :title="copy.addChildSynapse"
                    :aria-label="copy.addChildSynapse"
                    @click.stop="handleAddChild(item.node.id)"
                  >
                    +
                  </button>
                  <button
                    v-if="item.childCount > 0"
                    type="button"
                    class="sn-fold-btn"
                    :title="
                      item.node.collapsed
                        ? copy.expandChildren
                        : copy.collapseChildren
                    "
                    @click.stop="handleToggleCollapse(item.node.id)"
                  >
                    {{ item.node.collapsed ? "▸" : "▾" }} {{ item.childCount }}
                  </button>
                </div>
              </div>

              <div class="sn-card-title" :title="item.node.title">
                {{ item.node.title }}
              </div>
              <div class="sn-card-summary" :title="item.node.summary">
                {{ item.node.summary || copy.emptySynapseHint }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <aside v-if="selectedNode" class="sn-inspector">
      <div class="sn-inspector-head">
        <div class="sn-inline">
          <span class="sn-layer-tag">
            {{ SNOWFLAKE_LAYER_BADGES[selectedNode.layer] }}
          </span>
          <span v-if="selectedNode.modified" class="sn-mod-pill">
            {{ copy.modifiedBadge }}
          </span>
        </div>
        <button
          v-if="selectedNode.layer < 5"
          type="button"
          class="sn-mini-btn"
          @click="handleAddChild(selectedNode.id)"
        >
          {{ copy.addChildSynapse }}
        </button>
      </div>

      <label class="sn-field">
        <span>{{ copy.snowNodeTitle }}</span>
        <input
          :value="selectedNode.title"
          type="text"
          class="sn-ctrl"
          maxlength="160"
          @input="
            handlePatchSelected({
              title: ($event.target as HTMLInputElement).value
            })
          "
        />
      </label>

      <label class="sn-field">
        <span>{{ copy.snowNodeSummary }}</span>
        <textarea
          :value="selectedNode.summary"
          class="sn-ctrl sn-ctrl-area"
          maxlength="2400"
          @input="
            handlePatchSelected({
              summary: ($event.target as HTMLTextAreaElement).value
            })
          "
        />
      </label>

      <div class="sn-inspector-foot">
        <button
          v-if="selectedNode.modified"
          type="button"
          class="sn-mini-btn"
          @click="handleRevertSelected"
        >
          {{ copy.revertNode }}
        </button>
        <button
          v-if="selectedNode.layer > 1"
          type="button"
          class="sn-mini-btn is-danger-hover"
          @click="handleDeleteSelected"
        >
          {{ copy.deleteSynapse }}
        </button>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.sn-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 16px;
  align-items: start;
}

@container (max-width: 780px) {
  .sn-workbench {
    grid-template-columns: 1fr;
  }
}

.sn-stage-wrap {
  position: relative;
  min-width: 0;
}

.sn-hud {
  position: absolute;
  top: 10px;
  right: 12px;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--surface-raised) 90%, transparent);
  border: 1px solid var(--theme-line-soft);
}

.sn-hud-btn {
  min-height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.785714rem;
  cursor: pointer;
}

.sn-hud-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.sn-hud-zoom {
  min-width: 38px;
  text-align: center;
  font-size: 0.785714rem;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.sn-scroll-viewport {
  overflow: auto;
  height: clamp(540px, calc(100vh - 290px), 860px);
  min-height: 540px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  cursor: grab;
}

.sn-scroll-viewport:active {
  cursor: grabbing;
}

.sn-stage-sizer {
  position: relative;
}

.sn-stage-scaled {
  position: relative;
  transform-origin: 0 0;
}

.sn-links-svg {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.sn-synapse-path {
  stroke: var(--theme-line);
  stroke-width: 1.8;
}

.sn-synapse-path.is-modified {
  stroke: var(--accent);
  stroke-width: 2.3;
  stroke-dasharray: 5 3;
}

.sn-synapse-port {
  fill: var(--surface-raised);
  stroke: var(--theme-line);
  stroke-width: 1.5;
}

.sn-synapse-port.is-modified {
  fill: var(--accent);
  stroke: var(--accent);
}

.sn-card {
  position: absolute;
  box-sizing: border-box;
  max-height: 134px;
  overflow: hidden;
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--synapse-tint, var(--surface-raised));
  border: 1px solid var(--theme-line);
  color: var(--text-primary);
  display: flex;
  flex-direction: column;
  gap: 5px;
  cursor: pointer;
  user-select: none;
  transition:
    border-color 140ms ease,
    box-shadow 140ms ease;
}

.sn-card:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--theme-line));
}

.sn-card.is-selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.sn-card.is-modified {
  border-style: dashed;
  border-color: var(--accent);
}

.sn-card-top {
  display: flex;
  align-items: center;
  gap: 5px;
}

.sn-layer-tag {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-main);
  border: 1px solid var(--theme-line-soft);
  color: var(--text-secondary);
  font-size: 0.714286rem;
  font-weight: 620;
  white-space: nowrap;
}

.sn-mod-pill {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-contrast, #fff);
  font-size: 0.678571rem;
  font-weight: 620;
  white-space: nowrap;
}

.sn-card-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.sn-add-btn,
.sn-fold-btn {
  min-height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.714286rem;
  cursor: pointer;
}

.sn-add-btn {
  opacity: 0;
  transition: opacity 120ms ease;
}

.sn-card:hover .sn-add-btn,
.sn-card:focus-within .sn-add-btn,
.sn-card.is-selected .sn-add-btn {
  opacity: 1;
}

.sn-add-btn:hover,
.sn-fold-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.sn-card-title {
  font-size: 0.857143rem;
  font-weight: 620;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sn-card-summary {
  font-size: 0.785714rem;
  line-height: 1.42;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sn-inspector {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 14px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
}

.sn-inspector-head,
.sn-inspector-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sn-inspector-foot {
  justify-content: flex-end;
}

.sn-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.sn-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.sn-field > span {
  font-size: 0.785714rem;
  font-weight: 570;
  color: var(--text-secondary);
}

.sn-ctrl {
  width: 100%;
  box-sizing: border-box;
  min-height: 34px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.857143rem;
}

.sn-ctrl:focus {
  outline: 0;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.sn-ctrl-area {
  min-height: 130px;
  resize: vertical;
  line-height: 1.6;
  font-family: var(--editor-font);
}

.sn-mini-btn {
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

.sn-mini-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.sn-mini-btn.is-danger-hover:hover {
  border-color: var(--danger);
  color: var(--danger-text);
}
</style>
