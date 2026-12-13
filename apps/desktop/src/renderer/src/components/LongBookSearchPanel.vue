<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  watch
} from "vue";
import type {
  LongSearchHit,
  LongSearchScope,
  LongWorkspaceRoot
} from "@writer/contracts";
import { registerFeatureMessages } from "../i18n";
import { resolveLongWorkspaceApi } from "../types/longWorkspace";
import AppIcon from "./AppIcon.vue";

const t = registerFeatureMessages("longBookSearch", {
  "zh-CN": {
    panelLabel: "全书搜索",
    placeholder: "搜索正文、世界观、人物、剧情与连续性账本…",
    close: "关闭全书搜索",
    scopeAll: "全部",
    scopeDraft: "正文",
    scopeWorldbuilding: "世界观",
    scopeCharacter: "人物",
    scopePlot: "剧情",
    scopeContinuity: "连续性",
    searching: "正在检索全书…",
    emptyPrompt:
      "输入关键词检索整本书，点击命中项可在当前正文旁原地预览，确认后再打开原文。",
    noResults: "未找到与「{query}」匹配的内容。",
    resultCount: "找到 {count} 处命中",
    pageCount: "第 {page} 页 · {count} 处命中",
    previous: "上一页",
    next: "下一页",
    retry: "重试",
    searchFailed: "搜索失败，请重试。",
    saveRequired: "文稿尚未保存，请保存后重试。",
    preview: "原文预览",
    previewLoading: "正在加载原文片段…",
    previewFailed: "暂时无法加载该片段预览。",
    openOriginal: "打开原文",
    closePreview: "关闭预览",
    rootDraft: "正文",
    rootWorldbuilding: "世界观",
    rootCharacter: "人物",
    rootPlot: "剧情",
    rootContinuity: "连续性"
  },
  "en-US": {
    panelLabel: "Search whole book",
    placeholder: "Search draft, worldbuilding, characters, plot & ledger…",
    close: "Close whole-book search",
    scopeAll: "All",
    scopeDraft: "Draft",
    scopeWorldbuilding: "World",
    scopeCharacter: "Characters",
    scopePlot: "Plot",
    scopeContinuity: "Continuity",
    searching: "Searching whole book…",
    emptyPrompt:
      "Type a keyword to search the whole book. Click a hit to preview in place without losing your cursor.",
    noResults: 'No matches found for "{query}".',
    resultCount: "{count} matches",
    pageCount: "Page {page} · {count} matches",
    previous: "Previous",
    next: "Next",
    retry: "Retry",
    searchFailed: "Search failed. Try again.",
    saveRequired: "Save your draft before trying again.",
    preview: "Excerpt preview",
    previewLoading: "Loading excerpt preview…",
    previewFailed: "Unable to load preview excerpt.",
    openOriginal: "Open original",
    closePreview: "Close preview",
    rootDraft: "Draft",
    rootWorldbuilding: "World",
    rootCharacter: "Character",
    rootPlot: "Plot",
    rootContinuity: "Continuity"
  }
});

const props = defineProps<{
  bookId: string;
  initialQuery?: string;
  prepareSearch?: () => Promise<boolean>;
}>();

const emit = defineEmits<{
  select: [hit: LongSearchHit];
  close: [];
}>();

type ScopeLabelKey =
  | "scopeAll"
  | "scopeDraft"
  | "scopeWorldbuilding"
  | "scopeCharacter"
  | "scopePlot"
  | "scopeContinuity";

const SCOPE_OPTIONS: ReadonlyArray<{
  value: LongSearchScope;
  labelKey: ScopeLabelKey;
}> = [
  { value: "all", labelKey: "scopeAll" },
  { value: "draft", labelKey: "scopeDraft" },
  { value: "worldbuilding", labelKey: "scopeWorldbuilding" },
  { value: "character_design", labelKey: "scopeCharacter" },
  { value: "plot_design", labelKey: "scopePlot" },
  { value: "continuity_ledger", labelKey: "scopeContinuity" }
];

const inputElement = ref<HTMLInputElement | null>(null);
const resultsElement = ref<HTMLElement | null>(null);
const previewElement = ref<HTMLElement | null>(null);
const previewMatchStart = ref(0);
const snippetCharacters = 180;
const resultsId = useId();
const query = ref(props.initialQuery ?? "");
const scope = ref<LongSearchScope>("all");
const hits = ref<LongSearchHit[]>([]);
const pageIndex = ref(0);
const pageStarts = ref<(string | undefined)[]>([undefined]);
const failure = ref<{
  page: number;
  reason: "searchFailed" | "saveRequired";
} | null>(null);
const pending = ref(false);
const activeIndex = ref(0);
const previewHit = ref<LongSearchHit | null>(null);
const previewText = ref("");
const previewLoading = ref(false);
const previewFailed = ref(false);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let requestToken = 0;
let previewToken = 0;

function rootLabel(root: LongWorkspaceRoot): string {
  switch (root) {
    case "draft":
      return t("rootDraft");
    case "worldbuilding":
      return t("rootWorldbuilding");
    case "character_design":
      return t("rootCharacter");
    case "plot_design":
      return t("rootPlot");
    case "continuity_ledger":
      return t("rootContinuity");
  }
}

function compactSnippet(hit: LongSearchHit): string {
  const before = Math.min(hit.start, snippetCharacters / 2);
  if (before <= 8) return hit.snippet;
  return (
    "…" +
    Array.from(hit.snippet)
      .slice(before - 8)
      .join("")
  );
}

type SnippetSegment = { text: string; match: boolean; start?: number };

function splitSnippet(snippet: string, needle: string): SnippetSegment[] {
  const trimmed = needle.trim().normalize("NFC");
  snippet = snippet.normalize("NFC");
  if (!trimmed) {
    return [{ text: snippet, match: false }];
  }
  const matcher = new RegExp(
    trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "giu"
  );
  const segments: SnippetSegment[] = [];
  let cursor = 0;
  for (const match of snippet.matchAll(matcher)) {
    const idx = match.index;
    if (idx > cursor) {
      segments.push({ text: snippet.slice(cursor, idx), match: false });
    }
    segments.push({ text: match[0], match: true, start: idx });
    cursor = idx + match[0].length;
  }
  if (cursor < snippet.length)
    segments.push({ text: snippet.slice(cursor), match: false });
  return segments;
}

const statusText = computed(() => {
  const trimmed = query.value.trim();
  if (!trimmed) {
    return "";
  }
  if (pending.value) {
    return t("searching");
  }
  if (failure.value) return t(failure.value.reason);
  if (pageStarts.value.length > 1) {
    return t("pageCount", {
      page: pageIndex.value + 1,
      count: hits.value.length
    });
  }
  if (hits.value.length === 0) {
    return t("noResults", { query: trimmed });
  }
  return t("resultCount", { count: String(hits.value.length) });
});

async function runSearch(pageIndexToLoad: number): Promise<void> {
  const trimmed = query.value.trim();
  const token = ++requestToken;
  const api = resolveLongWorkspaceApi();
  if (!api?.search) {
    pending.value = false;
    failure.value = { page: pageIndexToLoad, reason: "searchFailed" };
    return;
  }
  pending.value = true;
  failure.value = null;
  try {
    if (props.prepareSearch) {
      const ready = await props.prepareSearch();
      if (token !== requestToken) return;
      if (!ready) {
        failure.value = { page: pageIndexToLoad, reason: "saveRequired" };
        return;
      }
    }
    const MAX_UI_HITS = 50;
    const MAX_SCAN_PAGES = 200;
    const collected: typeof hits.value = [];
    const initial = !hits.value.length;
    let cursor = pageStarts.value[pageIndexToLoad];
    const seenCursors = new Set(pageStarts.value.slice(0, pageIndexToLoad + 1));
    for (let page = 0; page < MAX_SCAN_PAGES; page += 1) {
      const result = await api.search({
        bookId: props.bookId,
        query: trimmed,
        scope: scope.value,
        limit: MAX_UI_HITS - collected.length,
        maxSnippetCharacters: snippetCharacters,
        ...(cursor ? { cursor } : {})
      });
      if (token !== requestToken) {
        return;
      }
      collected.push(...result.hits);
      if (initial && result.hits.length) hits.value = [...collected];
      cursor = result.nextCursor ?? undefined;
      if (seenCursors.has(cursor)) cursor = undefined;
      if (!cursor || collected.length >= MAX_UI_HITS) break;
      seenCursors.add(cursor);
    }
    if (!collected.length && !cursor && pageIndexToLoad > pageIndex.value) {
      pageStarts.value.splice(pageIndexToLoad);
      return;
    }
    if (!initial) {
      clearPreview();
      activeIndex.value = 0;
      if (resultsElement.value) resultsElement.value.scrollTop = 0;
    }
    pageIndex.value = pageIndexToLoad;
    pageStarts.value.splice(pageIndexToLoad + 1);
    if (cursor) pageStarts.value.push(cursor);
    hits.value = collected;
  } catch {
    if (token !== requestToken) {
      return;
    }
    failure.value = { page: pageIndexToLoad, reason: "searchFailed" };
  } finally {
    if (token === requestToken) {
      pending.value = false;
    }
  }
}

function scheduleSearch(immediate = false): void {
  requestToken += 1;
  clearPreview();
  hits.value = [];
  pageStarts.value = [undefined];
  pageIndex.value = 0;
  activeIndex.value = 0;
  failure.value = null;
  pending.value = Boolean(query.value.trim());
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (!pending.value) return;
  if (immediate) {
    void runSearch(0);
    return;
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runSearch(0);
  }, 120);
}

function clearPreview(): void {
  previewToken += 1;
  previewHit.value = null;
  previewText.value = "";
  previewLoading.value = false;
  previewFailed.value = false;
}

async function openHitPreview(hit: LongSearchHit): Promise<void> {
  const token = ++previewToken;
  previewHit.value = hit;
  previewFailed.value = false;
  const api = resolveLongWorkspaceApi();
  if (!api?.readDocument) {
    previewText.value = compactSnippet(hit);
    previewLoading.value = false;
    return;
  }
  previewLoading.value = true;
  try {
    const startOffset = Math.max(0, hit.start - 360);
    const res = await api.readDocument({
      bookId: props.bookId,
      fileId: hit.fileId,
      offset: startOffset,
      maxCharacters: 1_200
    });
    if (token !== previewToken) return;
    const prefix = startOffset > 0 ? "…" : "";
    const suffix = res.nextOffset !== null ? "…" : "";
    const before = Array.from(res.content)
      .slice(0, hit.start - startOffset)
      .join("");
    previewMatchStart.value =
      prefix.length + before.trimStart().normalize("NFC").length;
    previewText.value = `${prefix}${res.content.trim()}${suffix}`;
  } catch {
    if (token !== previewToken) return;
    previewText.value = compactSnippet(hit);
    previewFailed.value = true;
  } finally {
    if (token === previewToken) {
      previewLoading.value = false;
      await nextTick();
      if (token === previewToken)
        previewElement.value
          ?.querySelector('mark[aria-current="true"]')
          ?.scrollIntoView({ block: "nearest" });
    }
  }
}

function selectHit(hit: LongSearchHit): void {
  emit("select", hit);
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229 || event.defaultPrevented)
    return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (previewHit.value) {
      clearPreview();
      inputElement.value?.focus();
      return;
    }
    emit("close");
    return;
  }
  if (event.target !== inputElement.value || !hits.value.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    activeIndex.value =
      (activeIndex.value + direction + hits.value.length) % hits.value.length;
    void nextTick(() => {
      resultsElement.value
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    });
    return;
  }
  if (event.key === "Enter") {
    const active = hits.value[activeIndex.value] ?? hits.value[0];
    if (active) {
      event.preventDefault();
      selectHit(active);
    }
  }
}

function focusInput(): void {
  void nextTick(() => {
    inputElement.value?.focus();
    inputElement.value?.select();
  });
}

watch(query, () => scheduleSearch(), { flush: "sync" });
watch([() => props.bookId, scope], () => scheduleSearch(true), {
  flush: "sync"
});

onMounted(() => {
  focusInput();
  if (query.value.trim()) {
    scheduleSearch(true);
  }
});

onBeforeUnmount(() => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  requestToken += 1;
  previewToken += 1;
});

defineExpose({
  focusInput
});
</script>

<template>
  <section
    class="long-book-search-panel"
    role="search"
    :aria-label="t('panelLabel')"
    @keydown="handleKeydown"
  >
    <div class="long-book-search-header">
      <div class="long-book-search-input-wrap">
        <AppIcon name="search" :size="14" class="long-book-search-icon" />
        <input
          ref="inputElement"
          v-model="query"
          type="search"
          maxlength="256"
          class="long-book-search-input"
          :placeholder="t('placeholder')"
          :aria-label="t('panelLabel')"
          :aria-controls="hits.length ? resultsId : undefined"
          :aria-activedescendant="
            hits.length ? `${resultsId}-${activeIndex}` : undefined
          "
        />
      </div>
      <button
        type="button"
        class="long-book-search-close"
        :aria-label="t('close')"
        :title="t('close')"
        @click="emit('close')"
      >
        <AppIcon name="close" :size="14" />
      </button>
    </div>

    <div class="long-book-search-scopes" role="tablist">
      <button
        v-for="option in SCOPE_OPTIONS"
        :key="option.value"
        type="button"
        role="tab"
        class="long-book-search-scope"
        :class="{ 'is-active': scope === option.value }"
        :aria-selected="scope === option.value"
        @click="scope = option.value"
      >
        {{ t(option.labelKey) }}
      </button>
    </div>
    <div v-if="statusText" class="long-book-search-navigation">
      <span class="long-book-search-status" role="status">
        {{ statusText }}
      </span>
      <button
        v-if="failure"
        type="button"
        class="long-book-search-link long-book-search-retry"
        @click="runSearch(failure.page)"
      >
        {{ t("retry") }}
      </button>
      <div v-if="pageStarts.length > 1" class="long-book-search-pages">
        <button
          type="button"
          class="long-book-search-link long-book-search-previous"
          :disabled="pending || pageIndex === 0"
          @click="runSearch(pageIndex - 1)"
        >
          {{ t("previous") }}
        </button>
        <button
          type="button"
          class="long-book-search-link long-book-search-next"
          :disabled="pending || pageIndex + 1 >= pageStarts.length"
          @click="runSearch(pageIndex + 1)"
        >
          {{ t("next") }}
        </button>
      </div>
    </div>

    <div v-if="!query.trim()" class="long-book-search-empty">
      {{ t("emptyPrompt") }}
    </div>

    <div
      v-else-if="hits.length > 0"
      class="long-book-search-body"
      :class="{ 'has-preview': previewHit !== null }"
    >
      <div
        :id="resultsId"
        ref="resultsElement"
        class="long-book-search-results"
        role="listbox"
        :aria-label="t('panelLabel')"
      >
        <button
          v-for="(hit, index) in hits"
          :id="`${resultsId}-${index}`"
          :key="`${hit.fileId}:${hit.start}:${index}`"
          type="button"
          role="option"
          class="long-book-search-hit"
          :class="{
            'is-active': index === activeIndex,
            'is-previewing':
              previewHit?.fileId === hit.fileId &&
              previewHit?.start === hit.start
          }"
          :aria-selected="index === activeIndex"
          @mousemove="activeIndex = index"
          @click="
            activeIndex = index;
            openHitPreview(hit);
          "
        >
          <div class="long-book-search-hit-head">
            <span class="long-book-search-hit-badge">{{
              rootLabel(hit.root)
            }}</span>
            <span class="long-book-search-hit-title" :title="hit.title">{{
              hit.title
            }}</span>
          </div>
          <p class="long-book-search-hit-snippet">
            <template
              v-for="(segment, segIdx) in splitSnippet(
                compactSnippet(hit),
                query
              )"
              :key="segIdx"
            >
              <mark v-if="segment.match" class="long-book-search-mark">{{
                segment.text
              }}</mark>
              <template v-else>{{ segment.text }}</template>
            </template>
          </p>
        </button>
      </div>

      <aside
        v-if="previewHit"
        class="long-book-search-preview"
        :aria-label="t('preview')"
      >
        <div class="long-book-search-preview-head">
          <div class="long-book-search-hit-head">
            <span class="long-book-search-hit-badge">{{
              rootLabel(previewHit.root)
            }}</span>
            <strong
              class="long-book-search-hit-title"
              :title="previewHit.title"
              >{{ previewHit.title }}</strong
            >
          </div>
          <div class="long-book-search-preview-actions">
            <button
              type="button"
              class="dialog-primary-button long-book-search-open-btn"
              @click="selectHit(previewHit)"
            >
              {{ t("openOriginal") }}
            </button>
            <button
              type="button"
              class="long-book-search-close"
              :aria-label="t('closePreview')"
              :title="t('closePreview')"
              @click="clearPreview"
            >
              <AppIcon name="close" :size="13" />
            </button>
          </div>
        </div>
        <p v-if="previewLoading" class="long-book-search-preview-status">
          {{ t("previewLoading") }}
        </p>
        <p v-else ref="previewElement" class="long-book-search-preview-content">
          <template
            v-for="(segment, segIdx) in splitSnippet(previewText, query)"
            :key="segIdx"
          >
            <mark
              v-if="segment.match"
              :aria-current="segment.start === previewMatchStart"
              class="long-book-search-mark"
              >{{ segment.text }}</mark
            >
            <template v-else>{{ segment.text }}</template>
          </template>
        </p>
        <p v-if="previewFailed" class="long-book-search-preview-status">
          {{ t("previewFailed") }}
          <button
            type="button"
            class="long-book-search-link long-book-search-retry"
            @click="openHitPreview(previewHit)"
          >
            {{ t("retry") }}
          </button>
        </p>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.long-book-search-panel {
  position: relative;
  z-index: 8;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: 58vh;
  overflow-y: auto;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--theme-line-soft);
  background: var(--surface-raised, var(--surface-main));
}

.long-book-search-header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.long-book-search-input-wrap {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
}

.long-book-search-icon {
  position: absolute;
  left: 10px;
  color: var(--text-tertiary);
  pointer-events: none;
}

.long-book-search-input {
  width: 100%;
  min-width: 0;
  min-height: 34px;
  padding: 0 10px 0 30px;
  border: 1px solid var(--theme-line);
  border-radius: 7px;
  background: var(--surface-main);
  color: var(--text-primary);
  font-size: 0.857143rem;
  outline: none;
  transition: border-color 120ms ease;
}

.long-book-search-input:focus {
  border-color: var(--accent);
}

.long-book-search-close {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.long-book-search-close:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.long-book-search-scopes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.long-book-search-scope {
  padding: 2px 9px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 999px;
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.785714rem;
  line-height: 1.5;
  cursor: pointer;
  transition:
    border-color 120ms ease,
    background-color 120ms ease,
    color 120ms ease;
}

.long-book-search-scope:hover {
  border-color: var(--theme-line);
  color: var(--text-primary);
}

.long-book-search-scope.is-active {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--theme-line-soft));
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-main));
  color: var(--accent);
}

.long-book-search-navigation,
.long-book-search-pages {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 12px;
}

.long-book-search-pages {
  margin-left: auto;
}

.long-book-search-link {
  padding: 3px 0;
  background: transparent;
  border: 0;
  color: var(--accent);
  font-size: 0.785714rem;
  cursor: pointer;
}

.long-book-search-link:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.long-book-search-link:enabled:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.long-book-search-status {
  overflow-wrap: anywhere;
  color: var(--text-secondary);
  font-size: 0.785714rem;
}

.long-book-search-empty {
  color: var(--text-tertiary);
  font-size: 0.785714rem;
  padding: 2px 2px 4px;
}

.long-book-search-results {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 4px;
  max-height: 240px;
  overflow-y: auto;
}

.long-book-search-hit {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 7px 10px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: var(--surface-main);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 120ms ease,
    background-color 120ms ease;
}

.long-book-search-hit:hover,
.long-book-search-hit.is-active {
  border-color: var(--theme-line);
  background: var(--surface-hover);
}

.long-book-search-hit-head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.long-book-search-hit-badge {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface-raised, var(--surface-main));
  border: 1px solid var(--theme-line-soft);
  color: var(--text-secondary);
  font-size: 0.714286rem;
}

.long-book-search-hit-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.857143rem;
  font-weight: 500;
  color: var(--text-primary);
}

.long-book-search-hit-snippet {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 0.785714rem;
  line-height: 1.5;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.long-book-search-mark {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  color: var(--text-primary);
  border-radius: 2px;
  padding: 0 2px;
}

.long-book-search-body {
  display: grid;
  flex: none;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}

.long-book-search-body.has-preview {
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
}

@container (max-width: 560px) {
  .long-book-search-body.has-preview {
    grid-template-columns: minmax(0, 1fr);
  }

  .long-book-search-body.has-preview .long-book-search-results {
    max-height: 14vh;
  }
}

.long-book-search-hit.is-previewing {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.long-book-search-preview {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 8px;
  max-height: 280px;
  padding: 10px 12px;
  border: 1px solid var(--theme-line);
  border-radius: 8px;
  background: var(--surface-main);
  overflow: hidden;
}

.long-book-search-preview-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--theme-line-soft);
}

.long-book-search-preview-actions {
  display: inline-flex;
  align-items: center;
  margin-left: auto;
  gap: 6px;
  flex-shrink: 0;
}

.long-book-search-preview-content {
  margin: 0;
  overflow-y: auto;
  font-size: 0.82rem;
  line-height: 1.65;
  color: var(--text-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

.long-book-search-preview-status {
  margin: 0;
  font-size: 0.785714rem;
  color: var(--text-secondary);
}
</style>
