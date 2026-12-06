<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { getActivePinia } from "pinia";
import type {
  ChatAssistantProjectRef,
  ModelConfig
} from "@writer/contracts/renderer";
import {
  IMITATION_DIRECTION_LIMIT,
  IMITATION_REFERENCE_LIMIT,
  IMITATION_STYLE_LIMIT
} from "@writer/contracts/renderer";
import AnalysisPageShell from "../analysis-ui/AnalysisPageShell.vue";
import AnalysisModelSettings from "../analysis-ui/AnalysisModelSettings.vue";
import AnalysisRefreshButton from "../analysis-ui/AnalysisRefreshButton.vue";
import PopupSelect from "../../components/PopupSelect.vue";
import { useCatalogIndexStore } from "../../stores/catalogIndexStore";
import ImitationOverlapPreview from "./ImitationOverlapPreview.vue";
import { buildNovelImitationSample } from "@writer/shared";
import { uiMessage } from "../../ui-feedback";
import { iwText } from "./messages";
import {
  clearLegacyAutonomousImitationCache,
  useImitationWritingStore
} from "./store";
import "./imitation-writing.css";

const props = defineProps<{
  models: readonly ModelConfig[];
  preferredModelId: string | null;
}>();

const emit = defineEmits<{
  refreshCatalog: [];
  openLongBook: [bookId: string];
  openBook: [book: ChatAssistantProjectRef];
}>();

const store = useImitationWritingStore();
const catalogIndex = getActivePinia() ? useCatalogIndexStore() : null;
const editProseMode = ref(false);
const materialsOpen = ref(true);
const skillOptions = ref<Array<{ id: string; title: string; content: string }>>(
  []
);
const selectedSkillId = ref("");

const streamPreRef = ref<HTMLPreElement | null>(null);
const streamPinnedToBottom = ref(true);
let lastStreamScrollTop = 0;

function handleStreamPreScroll(): void {
  const el = streamPreRef.value;
  if (!el) return;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 32;
  if (nearBottom) {
    streamPinnedToBottom.value = true;
  } else if (el.scrollTop < lastStreamScrollTop - 2) {
    streamPinnedToBottom.value = false;
  }
  lastStreamScrollTop = el.scrollTop;
}

watch(
  () => store.isBusy,
  (busy) => {
    if (busy) {
      streamPinnedToBottom.value = true;
      lastStreamScrollTop = 0;
    }
  }
);

watch(
  () => store.streamPreview,
  (next) => {
    if (!next) {
      streamPinnedToBottom.value = true;
      lastStreamScrollTop = 0;
      return;
    }
    if (!streamPinnedToBottom.value) return;
    void nextTick(() => {
      const el = streamPreRef.value;
      if (el && streamPinnedToBottom.value) {
        el.scrollTop = el.scrollHeight;
        lastStreamScrollTop = el.scrollTop;
      }
    });
  }
);

const availableModels = computed(() =>
  props.models.filter((model) => model.enabled !== false)
);

watch(
  () => [availableModels.value, props.preferredModelId, store.isBusy] as const,
  () => {
    if (
      store.isBusy ||
      availableModels.value.some((model) => model.id === store.modelId)
    ) {
      return;
    }
    store.modelId =
      availableModels.value.find((model) => model.id === props.preferredModelId)
        ?.id ??
      availableModels.value[0]?.id ??
      "";
  },
  { immediate: true }
);

const selectedModel = computed(() =>
  availableModels.value.find((model) => model.id === store.modelId)
);

watch(
  () => [selectedModel.value, store.isBusy] as const,
  () => store.syncThinkingModel(selectedModel.value),
  { immediate: true, flush: "sync" }
);

const currentAdaptationDesign = computed(() => {
  if (store.track === "short") {
    return store.shortResult?.adaptationDesign ?? [];
  }
  return store.currentChapter?.adaptationDesign ?? [];
});

const currentAnalysisJson = computed(() => {
  if (store.track === "short") {
    return store.shortResult?.analysisJson ?? null;
  }
  return store.currentChapter?.analysisJson ?? null;
});

const canRun = computed(() =>
  Boolean(store.referenceText.trim() && selectedModel.value && !store.isBusy)
);

async function loadSkillLibraryOptions(): Promise<void> {
  const api = window.writer;
  if (!api) return;
  try {
    const snapshot = await api.catalog.snapshot();
    const collected: Array<{ id: string; title: string; content: string }> = [];
    for (const library of snapshot.skills ?? []) {
      for (const entry of library.entries ?? []) {
        if (entry.body?.trim()) {
          collected.push({
            id: entry.id,
            title: `${library.title} / ${entry.title}`,
            content: entry.body
          });
        }
      }
    }
    skillOptions.value = collected;
  } catch {
    skillOptions.value = [];
  }
}

onMounted(() => {
  clearLegacyAutonomousImitationCache();
  void loadSkillLibraryOptions();
});

const skillSelectOptions = computed(() => [
  { value: "", label: iwText("loadSkillOption") },
  ...skillOptions.value.map((s) => ({ value: s.id, label: s.title }))
]);

function handlePickSkillValue(nextValue: string | number): void {
  const id = String(nextValue);
  selectedSkillId.value = id;
  const found = skillOptions.value.find((s) => s.id === id);
  if (!found) return;
  store.styleGuideName = found.title;
  store.styleGuideText = found.content.slice(0, IMITATION_STYLE_LIMIT);
}

function applyBeginnerSample(): void {
  store.referenceName = "示例片段";
  store.referenceText =
    "测灵石亮起刺目的灰芒——零阶无灵根。满堂哄笑声中，长老随手把退婚书扔在他脚边：“给你三日搬出外门。”陆沉弯腰捡起纸页，指尖触到纸背暗纹的一瞬，视网膜上浮现出一行小字：【检测到因果契约，撕毁即可继承对方十年修为】。他抬头笑了笑，当众将婚书一撕为二。";
  store.direction =
    "改为蒸汽朋克机械学徒考核现场，测出零以太亲和度被贵族工坊解约，主角撕毁学徒契约后觉醒机械拆解词条。";
}

async function handleFileUpload(
  event: Event,
  target: "reference" | "style"
): Promise<void> {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;
  const text = await file.text();
  if (target === "reference") {
    store.referenceName = file.name;
    const sampled = buildNovelImitationSample(text, IMITATION_REFERENCE_LIMIT);
    store.referenceText = sampled.sampleText;
    if (sampled.sampled) {
      uiMessage.info(
        `已智能提取《${file.name}》全书结构（共 ${sampled.chapterCount} 章）与开篇/中段代表性文风采样。`
      );
    }
  } else {
    store.styleGuideName = file.name;
    store.styleGuideText = text.slice(0, IMITATION_STYLE_LIMIT);
  }
  if (input) input.value = "";
}

async function handleSaveShort(): Promise<void> {
  const bookId = await store.saveAsShortBook();
  if (bookId) {
    emit("refreshCatalog");
    const indexFn = window.writer?.catalog?.index;
    if (catalogIndex && typeof indexFn === "function") {
      if (!catalogIndex.snapshot?.books.some((b) => b.id === bookId)) {
        await catalogIndex
          .ensureSnapshot(() => indexFn())
          .catch(() => undefined);
      }
      await nextTick();
    }
    emit("openBook", { projectType: "short", projectId: bookId });
  }
}

async function handleSaveLong(): Promise<void> {
  const bookId = await store.saveAsLongBook();
  if (bookId) {
    emit("refreshCatalog");
    emit("openLongBook", bookId);
  }
}

function handleClear(): void {
  store.resetWorkspace();
  materialsOpen.value = true;
}
</script>

<template>
  <AnalysisPageShell
    class="imitation-writing-page"
    :title="iwText('title')"
    :description="iwText('description')"
  >
    <template #header-actions>
      <div class="analysis-header-actions">
        <AnalysisModelSettings
          v-model:model-id="store.modelId"
          v-model:thinking-level="store.thinkingLevel"
          :models="availableModels"
          :disabled="store.isBusy"
        />
        <AnalysisRefreshButton
          :busy="store.isBusy"
          :status="store.status"
          :stop="store.stop"
          :clear="handleClear"
        />
      </div>
    </template>

    <div class="analysis-card">
      <div class="iw-track-bar">
        <div
          class="iw-track-tabs"
          role="tablist"
          :aria-label="iwText('trackAria')"
        >
          <button
            type="button"
            class="iw-track-tab"
            :class="{ 'is-active': store.track === 'short' }"
            :disabled="store.isBusy"
            @click="store.track = 'short'"
          >
            {{ iwText("trackShort") }}
          </button>
          <button
            type="button"
            class="iw-track-tab"
            :class="{ 'is-active': store.track === 'long' }"
            :disabled="store.isBusy"
            @click="store.track = 'long'"
          >
            {{ iwText("trackLong") }}
          </button>
        </div>
        <div class="iw-btn-group">
          <label class="iw-field-actions">
            <span>{{ iwText("targetWords") }}</span>
            <input
              v-model.number="store.targetWordCount"
              class="iw-input"
              type="number"
              :min="100"
              :max="
                store.track === 'short' && store.shortSubMode === 'short-lead'
                  ? 800
                  : 20000
              "
              :step="
                store.track === 'short' && store.shortSubMode === 'short-lead'
                  ? 50
                  : 500
              "
              style="width: 96px"
              :disabled="store.isBusy"
              @blur="store.ensureValidTargetWordCount()"
            />
          </label>
        </div>
      </div>

      <div v-if="store.track === 'short'" class="iw-submode-row">
        <div
          class="iw-track-tabs"
          role="tablist"
          :aria-label="iwText('shortSubModeAria')"
        >
          <button
            type="button"
            class="iw-track-tab"
            :class="{ 'is-active': store.shortSubMode === 'short-lead' }"
            :disabled="store.isBusy"
            @click="store.shortSubMode = 'short-lead'"
          >
            {{ iwText("shortModeLead") }}
          </button>
          <button
            type="button"
            class="iw-track-tab"
            :class="{ 'is-active': store.shortSubMode === 'short-rewrite' }"
            :disabled="store.isBusy"
            @click="store.shortSubMode = 'short-rewrite'"
          >
            {{ iwText("shortModeFull") }}
          </button>
        </div>
      </div>
    </div>

    <details
      class="analysis-card"
      :open="materialsOpen"
      @toggle="materialsOpen = ($event.target as HTMLDetailsElement).open"
    >
      <summary>
        <strong>{{ iwText("prepareMaterials") }}</strong>
        <span>
          {{ iwText("refSummaryPrefix") }}
          {{ store.referenceText.length.toLocaleString() }}
          {{ iwText("wordsUnit") }} · {{ iwText("styleSummaryPrefix") }}
          {{
            store.styleGuideText.trim()
              ? `${store.styleGuideText.length.toLocaleString()} ${iwText("wordsUnit")}`
              : iwText("styleAuto")
          }}
        </span>
      </summary>

      <div class="iw-grid-two" style="margin-top: 12px">
        <div class="iw-field">
          <div class="iw-field-head">
            <span class="iw-field-label">
              {{ iwText("refLabel") }}
              <small v-if="store.referenceName"
                >· {{ store.referenceName }}</small
              >
            </span>
            <div class="iw-field-actions">
              <button
                type="button"
                class="secondary-button"
                :disabled="store.isBusy"
                @click="applyBeginnerSample"
              >
                {{ iwText("fillSample") }}
              </button>
              <label class="secondary-button">
                {{ iwText("importFile") }}
                <input
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  hidden
                  :disabled="store.isBusy"
                  @change="handleFileUpload($event, 'reference')"
                />
              </label>
            </div>
          </div>
          <textarea
            v-model="store.referenceText"
            class="iw-textarea"
            :maxlength="IMITATION_REFERENCE_LIMIT"
            :disabled="store.isBusy"
            :placeholder="iwText('refPlaceholder')"
            spellcheck="false"
          />
        </div>

        <div class="iw-field">
          <div class="iw-field-head">
            <span class="iw-field-label">{{ iwText("styleLabel") }}</span>
            <div class="iw-field-actions">
              <PopupSelect
                v-if="skillOptions.length"
                :model-value="selectedSkillId"
                :options="skillSelectOptions"
                :accessible-label="iwText('styleLabel')"
                :disabled="store.isBusy"
                size="small"
                @update:model-value="handlePickSkillValue"
              />
              <label class="secondary-button">
                {{ iwText("importStyleFile") }}
                <input
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  hidden
                  :disabled="store.isBusy"
                  @change="handleFileUpload($event, 'style')"
                />
              </label>
            </div>
          </div>
          <textarea
            v-model="store.styleGuideText"
            class="iw-textarea"
            :maxlength="IMITATION_STYLE_LIMIT"
            :disabled="store.isBusy"
            :placeholder="iwText('stylePlaceholder')"
            spellcheck="false"
          />
        </div>
      </div>

      <div class="iw-grid-two" style="margin-top: 12px">
        <label class="iw-field">
          <span class="iw-field-label">{{ iwText("directionLabel") }}</span>
          <textarea
            v-model="store.direction"
            class="iw-textarea iw-textarea-compact"
            :maxlength="IMITATION_DIRECTION_LIMIT"
            :disabled="store.isBusy"
            :placeholder="iwText('directionPlaceholder')"
          />
        </label>
        <label class="iw-field">
          <span class="iw-field-label">{{ iwText("constraintsLabel") }}</span>
          <textarea
            v-model="store.constraints"
            class="iw-textarea iw-textarea-compact"
            :maxlength="IMITATION_DIRECTION_LIMIT"
            :disabled="store.isBusy"
            :placeholder="iwText('constraintsPlaceholder')"
          />
        </label>
      </div>

      <div class="iw-action-row">
        <span style="font-size: 12px; opacity: 0.75">
          {{ iwText("legalLine") }}
        </span>
        <div class="iw-btn-group">
          <button
            v-if="store.track === 'short'"
            type="button"
            class="primary-button"
            :disabled="!canRun"
            @click="store.runShortImitation(selectedModel)"
          >
            {{
              store.isBusy
                ? iwText("generating")
                : store.shortSubMode === "short-lead"
                  ? iwText("startShortLead")
                  : iwText("startShort")
            }}
          </button>
          <template v-else>
            <button
              type="button"
              class="primary-button"
              :disabled="!canRun"
              @click="store.runLongOpening(selectedModel, 1)"
            >
              {{
                store.openingChapters.length
                  ? iwText("rewriteCh1")
                  : iwText("startCh1")
              }}
            </button>
            <button
              v-if="store.openingChapters.length"
              type="button"
              class="secondary-button"
              :disabled="!canRun"
              @click="store.runLongOpening(selectedModel)"
            >
              {{ iwText("continueChPrefix") }}
              {{ store.openingChapters.length + 1 }}
              {{ iwText("chapterUnit") }}
            </button>
          </template>
        </div>
      </div>
    </details>

    <div v-if="store.isBusy || store.errorMessage" class="analysis-card">
      <div class="iw-field-head">
        <strong>{{ store.activityText || iwText("runningStatus") }}</strong>
        <button
          v-if="store.isBusy"
          type="button"
          class="secondary-button"
          @click="store.stop()"
        >
          {{ iwText("stop") }}
        </button>
      </div>
      <p
        v-if="store.errorMessage"
        style="color: var(--danger-text, var(--danger)); margin-top: 8px"
      >
        {{ store.errorMessage }}
      </p>
      <pre
        v-if="store.isBusy && store.streamPreview"
        ref="streamPreRef"
        class="iw-json-pre"
        @scroll="handleStreamPreScroll"
        >{{ store.streamPreview.slice(-2400) }}</pre>
    </div>

    <div
      v-if="store.track === 'long' && store.openingChapters.length"
      class="analysis-card"
    >
      <div class="iw-field-head">
        <strong
          >{{ iwText("writtenChapters") }} ({{
            store.openingChapters.length
          }})</strong
        >
        <div class="iw-chapter-pills">
          <button
            v-for="(chapter, idx) in store.openingChapters"
            :key="chapter.chapterNumber"
            type="button"
            class="iw-chapter-pill"
            :class="{ 'is-active': idx === store.activeOpeningIndex }"
            @click="store.activeOpeningIndex = idx"
          >
            #{{ chapter.chapterNumber }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="currentAdaptationDesign.length" class="analysis-card">
      <strong>{{ iwText("adaptationDesign") }}</strong>
      <ul class="iw-design-list" style="margin-top: 8px">
        <li v-for="(item, idx) in currentAdaptationDesign" :key="idx">
          {{ item }}
        </li>
      </ul>
      <details v-if="currentAnalysisJson" style="margin-top: 10px">
        <summary style="cursor: pointer; font-size: 12px; opacity: 0.8">
          {{ iwText("viewAnalysisJson") }}
        </summary>
        <pre class="iw-json-pre">{{
          JSON.stringify(currentAnalysisJson, null, 2)
        }}</pre>
      </details>
    </div>

    <div v-if="store.activeDraftContent" class="analysis-card">
      <div
        class="iw-gate-banner"
        :class="store.overlapReport.passed ? 'is-pass' : 'is-warn'"
      >
        <div id="iw-dedupe-status">
          <strong v-if="store.overlapReport.passed">
            {{ iwText("gatePassed") }}
          </strong>
          <strong v-else>
            {{ iwText("gateWarnPrefix") }}
            {{ store.overlapReport.overlapCount }}
            {{ iwText("gateWarnMid") }}
            {{ store.overlapReport.maxOverlapLength }}
            {{ iwText("gateWarnSuffix") }}
          </strong>
          <span style="margin-left: 8px; opacity: 0.8">
            {{ iwText("draftLengthPrefix")
            }}{{ store.activeDraftContent.length.toLocaleString() }}
            {{ iwText("wordsUnit") }}
          </span>
        </div>
        <div class="iw-btn-group">
          <button
            v-if="!store.overlapReport.passed"
            type="button"
            class="primary-button"
            :disabled="store.isBusy || !selectedModel"
            @click="store.runDedupePolish(selectedModel)"
          >
            {{ iwText("dedupePolish") }}
          </button>
          <button
            type="button"
            class="secondary-button"
            @click="editProseMode = !editProseMode"
          >
            {{ editProseMode ? iwText("switchPreview") : iwText("manualEdit") }}
          </button>
          <button
            v-if="store.track === 'short'"
            type="button"
            class="primary-button"
            :disabled="store.savingBook || !store.overlapReport.passed"
            :aria-describedby="
              !store.overlapReport.passed ? 'iw-dedupe-status' : undefined
            "
            :title="
              !store.overlapReport.passed ? iwText('dedupePolish') : undefined
            "
            @click="handleSaveShort"
          >
            {{
              store.savingBook
                ? iwText("saving")
                : store.isShortLeadResult
                  ? iwText("saveShortLeadAndExpand")
                  : iwText("saveShort")
            }}
          </button>
        </div>
      </div>

      <div style="margin-top: 12px">
        <input
          v-model="store.activeDraftTitle"
          class="iw-input"
          style="width: 100%; font-weight: 600; margin-bottom: 10px"
          :placeholder="iwText('titlePlaceholder')"
        />
        <textarea
          v-if="editProseMode"
          v-model="store.activeDraftContent"
          class="iw-textarea"
          :style="{
            minHeight: store.isShortLeadResult ? '160px' : '360px'
          }"
        />
        <ImitationOverlapPreview
          v-else
          :content="store.activeDraftContent"
          :report="store.overlapReport"
        />
      </div>

      <div
        v-if="
          store.track === 'short' &&
          (store.isShortLeadResult || store.shortLeadExpansionOutline.trim())
        "
        style="margin-top: 14px"
      >
        <label class="iw-field">
          <span class="iw-field-label">{{
            iwText("leadExpansionHeading")
          }}</span>
          <textarea
            v-model="store.shortLeadExpansionOutline"
            class="iw-textarea iw-textarea-compact"
            style="min-height: 110px"
          />
        </label>
      </div>

      <div
        v-if="store.track === 'short' && store.latestStyleSummary.trim()"
        style="margin-top: 12px"
      >
        <div class="iw-outline-item">
          <strong>{{ iwText("styleSummaryHeading") }}</strong>
          <div style="margin-top: 6px; white-space: pre-wrap">
            {{ store.latestStyleSummary }}
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="store.track === 'long' && store.openingChapters.length"
      class="analysis-card"
    >
      <div class="iw-field-head">
        <strong>{{ iwText("pivotHeading") }}</strong>
        <label class="iw-field-actions">
          <span>{{ iwText("outlineCount") }}</span>
          <input
            v-model.number="store.outlineChapterCount"
            class="iw-input"
            type="number"
            min="3"
            max="30"
            style="width: 72px"
            :disabled="store.isBusy"
          />
        </label>
      </div>
      <textarea
        v-model="store.pivotIdea"
        class="iw-textarea iw-textarea-compact"
        style="margin-top: 10px"
        :disabled="store.isBusy"
        :placeholder="iwText('pivotPlaceholder')"
      />
      <div class="iw-action-row">
        <span style="font-size: 12px; opacity: 0.75">
          {{ iwText("pivotHint") }}
        </span>
        <div class="iw-btn-group">
          <button
            type="button"
            class="secondary-button"
            :disabled="!canRun || !store.pivotIdea.trim()"
            @click="store.runLongPivotOutline(selectedModel)"
          >
            {{ store.pivotPlan ? iwText("regenPivot") : iwText("genPivot") }}
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="store.savingBook"
            @click="handleSaveLong"
          >
            {{
              store.savingBook
                ? iwText("creatingLong")
                : iwText("createLongBook")
            }}
          </button>
        </div>
      </div>

      <div v-if="store.pivotPlan" style="margin-top: 14px">
        <div class="iw-pivot-grid">
          <div class="iw-outline-item">
            <strong
              >{{ iwText("newBookTitlePrefix") }}{{ store.pivotPlan.bookTitle
              }}{{ iwText("newBookTitleSuffix") }}</strong
            >
            <p style="margin: 6px 0 0">{{ store.pivotPlan.synopsis }}</p>
          </div>
          <div class="iw-outline-item">
            <strong
              >{{ iwText("coreCharacters") }} ({{
                store.pivotPlan.characters.length
              }}
              {{ iwText("personUnit") }})</strong
            >
            <ul class="iw-design-list" style="margin-top: 6px">
              <li v-for="ch in store.pivotPlan.characters" :key="ch.name">
                <strong>{{ ch.name }}</strong> ({{ ch.role }} ·
                {{ ch.identity }})
              </li>
            </ul>
          </div>
        </div>
        <div class="iw-outline-list">
          <div
            v-for="item in store.pivotPlan.outlineChapters"
            :key="item.chapterNumber"
            class="iw-outline-item"
          >
            <strong>#{{ item.chapterNumber }} {{ item.title }}</strong>
            <div>{{ item.summary }}</div>
            <div v-if="item.hook" style="opacity: 0.78; font-size: 12px">
              {{ iwText("chapterHook") }}{{ item.hook }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </AnalysisPageShell>
</template>
