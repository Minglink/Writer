<script setup lang="ts">
import { computed, ref } from "vue";
import {
  auditManuscript,
  type ManuscriptAuditCategory,
  type ManuscriptAuditMatch
} from "../utils/manuscriptAudit";
import { locale } from "../i18n";
import type { ManuscriptAuditEdit } from "../composables/manuscriptAuditEdit";

const props = defineProps<{
  content: string;
  readOnly?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  updateContent: [nextContent: string, edit: ManuscriptAuditEdit];
}>();

const CUSTOM_TERMS_KEY = "writer.manuscriptAudit.customTerms.v1";

function loadCustomTerms(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TERMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

const customTerms = ref<string[]>(loadCustomTerms());
const newCustomTerm = ref("");
const filterCategory = ref<"all" | ManuscriptAuditCategory>("all");
const viewTab = ref<"highlight" | "list">("highlight");
const activeMatchId = ref<string | null>(null);
const customReplacement = ref("");
const listReplacements = ref<Record<string, string>>({});

const isEn = computed(() => locale.value.startsWith("en"));
const labels = computed(() =>
  isEn.value
    ? {
        title: "Manuscript Audit",
        close: "Close",
        aiIndex: "AI-Taste Index",
        clean: "Clean",
        mild: "Mild AI",
        moderate: "Polish Recommended",
        heavy: "Heavy AI",
        all: "All",
        aiCliche: "AI Clichés",
        sensitive: "Sensitive",
        custom: "Custom",
        highlightView: "Highlighted",
        listView: "Issues",
        addTermPlaceholder: "Add custom banned term…",
        addTermBtn: "+ Add",
        noMatches:
          "No AI clichés, sensitive words, or custom banned terms found.",
        deleteWord: "Delete",
        applyCustom: "Replace",
        customReplacePlaceholder: "Custom replacement…",
        clickHint:
          "Click any highlighted term below to replace or delete it in place.",
        dialogueRatio: "Dialogue",
        avgParagraph: "Avg para"
      }
    : {
        title: "成稿体检",
        close: "收起",
        aiIndex: "AI 味指数",
        clean: "自然清爽",
        mild: "轻度痕迹",
        moderate: "建议精修",
        heavy: "明显套话",
        all: "全部",
        aiCliche: "高频套话",
        sensitive: "敏感词",
        custom: "自定义词",
        highlightView: "原文标亮",
        listView: "问题清单",
        addTermPlaceholder: "添加个人禁用词…",
        addTermBtn: "+ 添加",
        noMatches: "当前正文未检出高频套话、敏感词或自定义禁用词，文面清爽。",
        deleteWord: "直接删词",
        applyCustom: "替换",
        customReplacePlaceholder: "输入替换词…",
        clickHint: "点击下方标亮词条可就地替换或删词。",
        dialogueRatio: "对话",
        avgParagraph: "均段"
      }
);

const report = computed(() =>
  auditManuscript(props.content, { customTerms: customTerms.value })
);

const levelLabel = computed(() => {
  switch (report.value.aiTasteLevel) {
    case "clean":
      return labels.value.clean;
    case "mild":
      return labels.value.mild;
    case "moderate":
      return labels.value.moderate;
    default:
      return labels.value.heavy;
  }
});

const filteredMatches = computed(() =>
  filterCategory.value === "all"
    ? report.value.matches
    : report.value.matches.filter((m) => m.category === filterCategory.value)
);

const activeMatch = computed<ManuscriptAuditMatch | null>(() => {
  if (!activeMatchId.value) return filteredMatches.value[0] ?? null;
  return (
    filteredMatches.value.find((m) => m.id === activeMatchId.value) ??
    filteredMatches.value[0] ??
    null
  );
});

interface Segment {
  text: string;
  match?: ManuscriptAuditMatch;
}

const highlightedSegments = computed<Segment[]>(() => {
  const raw = props.content;
  const list = filteredMatches.value;
  if (!raw || !list.length) return [{ text: raw }];
  const segs: Segment[] = [];
  let cursor = 0;
  for (const match of list) {
    if (match.start < cursor) continue;
    if (match.start > cursor) {
      segs.push({ text: raw.slice(cursor, match.start) });
    }
    segs.push({ text: raw.slice(match.start, match.end), match });
    cursor = match.end;
  }
  if (cursor < raw.length) segs.push({ text: raw.slice(cursor) });
  return segs;
});

function persistCustomTerms(): void {
  try {
    localStorage.setItem(CUSTOM_TERMS_KEY, JSON.stringify(customTerms.value));
  } catch {
    // Ignore storage quota errors.
  }
}

function addCustomTerm(): void {
  const term = newCustomTerm.value.trim();
  if (!term || customTerms.value.includes(term)) {
    newCustomTerm.value = "";
    return;
  }
  customTerms.value = [term, ...customTerms.value].slice(0, 100);
  newCustomTerm.value = "";
  persistCustomTerms();
}

function removeCustomTerm(term: string): void {
  customTerms.value = customTerms.value.filter((t) => t !== term);
  persistCustomTerms();
}

function replaceMatch(match: ManuscriptAuditMatch, replacement: string): void {
  if (
    props.readOnly ||
    props.content.slice(match.start, match.end) !== match.term
  )
    return;
  const next =
    props.content.slice(0, match.start) +
    replacement +
    props.content.slice(match.end);
  emit("updateContent", next, {
    start: match.start,
    end: match.end,
    replacementLength: replacement.length
  });
  customReplacement.value = "";
  listReplacements.value = {};
  activeMatchId.value = null;
}
</script>

<template>
  <section class="ma-panel" role="region" :aria-label="labels.title">
    <header class="ma-header">
      <div class="ma-title-group">
        <strong>{{ labels.title }}</strong>
        <span class="ma-score-pill" :class="`is-${report.aiTasteLevel}`">
          {{ labels.aiIndex }} {{ report.aiTasteScore }} · {{ levelLabel }}
        </span>
        <span v-if="report.charCount > 0" class="ma-rhythm-pill">
          {{ labels.dialogueRatio }} {{ report.dialogueRatio }}% ·
          {{ labels.avgParagraph }} {{ report.avgParagraphLength }}
        </span>
      </div>
      <div class="ma-actions">
        <div class="ma-segmented">
          <button
            type="button"
            class="ma-seg-btn"
            :class="{ 'is-active': viewTab === 'highlight' }"
            @click="viewTab = 'highlight'"
          >
            {{ labels.highlightView }}
          </button>
          <button
            type="button"
            class="ma-seg-btn"
            :class="{ 'is-active': viewTab === 'list' }"
            @click="viewTab = 'list'"
          >
            {{ labels.listView }} ({{ report.matches.length }})
          </button>
        </div>
        <button type="button" class="ma-close-btn" @click="emit('close')">
          {{ labels.close }}
        </button>
      </div>
    </header>

    <div class="ma-toolbar">
      <div class="ma-filters">
        <button
          type="button"
          class="ma-filter-pill"
          :class="{ 'is-active': filterCategory === 'all' }"
          @click="filterCategory = 'all'"
        >
          {{ labels.all }} ({{ report.matches.length }})
        </button>
        <button
          type="button"
          class="ma-filter-pill is-ai"
          :class="{ 'is-active': filterCategory === 'ai-cliche' }"
          @click="filterCategory = 'ai-cliche'"
        >
          {{ labels.aiCliche }} ({{ report.aiClicheCount }})
        </button>
        <button
          type="button"
          class="ma-filter-pill is-sensitive"
          :class="{ 'is-active': filterCategory === 'sensitive' }"
          @click="filterCategory = 'sensitive'"
        >
          {{ labels.sensitive }} ({{ report.sensitiveCount }})
        </button>
        <button
          type="button"
          class="ma-filter-pill is-custom"
          :class="{ 'is-active': filterCategory === 'custom' }"
          @click="filterCategory = 'custom'"
        >
          {{ labels.custom }} ({{ report.customCount }})
        </button>
      </div>

      <form class="ma-custom-form" @submit.prevent="addCustomTerm">
        <input
          v-model="newCustomTerm"
          class="ma-input"
          :placeholder="labels.addTermPlaceholder"
        />
        <button type="submit" class="ma-tab-btn">
          {{ labels.addTermBtn }}
        </button>
      </form>
    </div>

    <div v-if="report.rhythmHints.length" class="ma-rhythm-hints">
      <span v-for="hint in report.rhythmHints" :key="hint">{{ hint }}</span>
    </div>

    <div v-if="customTerms.length" class="ma-custom-tags">
      <button
        v-for="term in customTerms"
        :key="term"
        type="button"
        class="ma-custom-tag"
        @click="removeCustomTerm(term)"
      >
        {{ term }} ×
      </button>
    </div>

    <p v-if="!filteredMatches.length" class="ma-empty">
      {{ labels.noMatches }}
    </p>

    <template v-else-if="viewTab === 'highlight'">
      <div v-if="activeMatch" class="ma-fix-bar">
        <div class="ma-fix-info">
          <span class="ma-badge" :class="`is-${activeMatch.category}`">
            {{ activeMatch.term }}
          </span>
          <span class="ma-fix-reason">{{ activeMatch.reason }}</span>
        </div>
        <div v-if="!readOnly" class="ma-fix-controls">
          <button
            v-for="sug in activeMatch.suggestions.filter(Boolean)"
            :key="sug"
            type="button"
            class="ma-sug-btn"
            @click="replaceMatch(activeMatch, sug)"
          >
            {{ sug }}
          </button>
          <button
            type="button"
            class="ma-sug-btn"
            @click="replaceMatch(activeMatch, '')"
          >
            {{ labels.deleteWord }}
          </button>
          <input
            v-model="customReplacement"
            class="ma-input"
            style="width: 130px"
            :placeholder="labels.customReplacePlaceholder"
          />
          <button
            type="button"
            class="ma-tab-btn is-active"
            :disabled="!customReplacement.length"
            @click="replaceMatch(activeMatch, customReplacement)"
          >
            {{ labels.applyCustom }}
          </button>
        </div>
      </div>

      <div class="ma-prose-box">
        <template v-for="(seg, idx) in highlightedSegments" :key="idx">
          <mark
            v-if="seg.match"
            class="ma-mark"
            :class="[
              `is-${seg.match.category}`,
              { 'is-selected': activeMatch?.id === seg.match.id }
            ]"
            :title="seg.match.reason"
            @click="activeMatchId = seg.match.id"
            >{{ seg.text }}</mark
          >
          <template v-else>{{ seg.text }}</template>
        </template>
      </div>
    </template>

    <div v-else class="ma-list">
      <div
        v-for="match in filteredMatches"
        :key="match.id"
        class="ma-list-item"
      >
        <div class="ma-fix-info">
          <span class="ma-badge" :class="`is-${match.category}`">
            {{ match.term }}
          </span>
          <span class="ma-excerpt">…{{ match.excerpt }}…</span>
        </div>
        <div class="ma-fix-reason">{{ match.reason }}</div>
        <div v-if="!readOnly" class="ma-fix-controls">
          <button
            v-for="sug in match.suggestions.filter(Boolean)"
            :key="sug"
            type="button"
            class="ma-sug-btn"
            @click="replaceMatch(match, sug)"
          >
            {{ sug }}
          </button>
          <button
            type="button"
            class="ma-sug-btn"
            @click="replaceMatch(match, '')"
          >
            {{ labels.deleteWord }}
          </button>
          <input
            v-model="listReplacements[match.id]"
            class="ma-input"
            style="width: 120px"
            :placeholder="labels.customReplacePlaceholder"
          />
          <button
            type="button"
            class="ma-tab-btn is-active"
            :disabled="!listReplacements[match.id]?.length"
            @click="replaceMatch(match, listReplacements[match.id] ?? '')"
          >
            {{ labels.applyCustom }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ma-panel {
  border-bottom: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  color: var(--text-primary);
  padding: 10px clamp(14px, 3.5%, 24px) 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 0.857143rem;
  max-block-size: min(35vh, 252px);
  overflow-y: auto;
  flex-shrink: 0;
}

.ma-header,
.ma-toolbar,
.ma-title-group,
.ma-actions,
.ma-filters,
.ma-custom-form,
.ma-fix-info,
.ma-fix-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ma-header {
  position: sticky;
  top: -10px;
  z-index: 2;
  background: var(--surface-raised);
  padding: 4px 0;
  margin-top: -4px;
}

.ma-header,
.ma-toolbar {
  justify-content: space-between;
}

.ma-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 7px;
  background: var(--surface-muted);
}

.ma-seg-btn {
  min-height: 24px;
  padding: 0 9px;
  border-radius: 5px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 0.75rem;
  white-space: nowrap;
  cursor: pointer;
}

.ma-seg-btn.is-active {
  background: var(--surface-main);
  color: var(--text-primary);
  font-weight: 580;
  box-shadow: 0 1px 2px
    color-mix(in srgb, var(--theme-foreground) 9%, transparent);
}

.ma-score-pill {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
}

.ma-score-pill.is-clean {
  background: var(--success-soft, rgba(64, 132, 90, 0.16));
  color: var(--text-primary);
}

.ma-score-pill.is-mild {
  background: var(--warning-soft, rgba(194, 139, 53, 0.2));
  color: var(--text-primary);
}

.ma-score-pill.is-moderate,
.ma-score-pill.is-heavy {
  background: var(--danger-soft, rgba(169, 79, 71, 0.22));
  color: color-mix(in srgb, var(--danger-text) 72%, var(--text-primary));
}

.ma-rhythm-pill {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 0.714286rem;
  white-space: nowrap;
}

.ma-rhythm-hints {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.ma-tab-btn,
.ma-close-btn,
.ma-filter-pill,
.ma-sug-btn {
  min-height: 26px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.75rem;
  white-space: nowrap;
  cursor: pointer;
}

.ma-tab-btn:hover,
.ma-close-btn:hover,
.ma-filter-pill:hover,
.ma-sug-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.ma-tab-btn.is-active,
.ma-filter-pill.is-active {
  background: var(--accent-soft);
  color: var(--text-primary);
  border-color: color-mix(in srgb, var(--accent) 48%, var(--theme-line));
  font-weight: 600;
}

.ma-input {
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  font-size: 0.785714rem;
}

.ma-input::placeholder {
  color: color-mix(in srgb, var(--text-secondary) 88%, var(--text-primary));
  opacity: 1;
}

.ma-input:focus {
  outline: none;
  border-color: var(--accent);
}

.ma-custom-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.ma-custom-tag {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--accent);
  background: var(--accent-soft);
  color: var(--text-primary);
  font-size: 0.785rem;
  cursor: pointer;
}

.ma-fix-bar {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.ma-badge {
  padding: 2px 8px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 0.857rem;
  color: var(--text-primary);
}

.ma-badge.is-ai-cliche {
  background: var(--warning-soft, rgba(217, 146, 38, 0.24));
}

.ma-badge.is-sensitive {
  background: var(--danger-soft, rgba(214, 69, 69, 0.24));
}

.ma-badge.is-custom {
  background: var(--accent-soft);
}

.ma-fix-reason {
  font-size: 0.857rem;
  color: var(--text-secondary);
}

.ma-prose-box {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--surface-muted);
  color: var(--text-primary);
  white-space: pre-wrap;
  line-height: 1.85;
  font-size: 1rem;
}

.ma-mark {
  color: var(--text-primary);
  border-radius: 3px;
  padding: 0 2px;
  cursor: pointer;
}

.ma-mark.is-ai-cliche {
  background: var(--warning-soft, rgba(217, 146, 38, 0.28));
  border-bottom: 2px solid var(--warning, #c28b35);
}

.ma-mark.is-sensitive {
  background: var(--danger-soft, rgba(214, 69, 69, 0.28));
  border-bottom: 2px solid var(--danger, #a94f47);
}

.ma-mark.is-custom {
  background: var(--accent-soft);
  border-bottom: 2px solid var(--accent);
}

.ma-mark.is-selected {
  outline: 2px solid var(--accent);
}

.ma-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ma-list-item {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ma-excerpt {
  font-size: 0.857rem;
  color: var(--text-secondary);
}

.ma-empty {
  margin: 4px 0;
  font-size: 0.928rem;
  color: var(--text-primary);
}
</style>
