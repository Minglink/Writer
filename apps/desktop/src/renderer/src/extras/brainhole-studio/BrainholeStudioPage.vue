<script setup lang="ts">
import { computed, nextTick } from "vue";
import { getActivePinia } from "pinia";
import type {
  ChatAssistantProjectRef,
  ModelConfig
} from "@writer/contracts/renderer";
import AnalysisPageShell from "../analysis-ui/AnalysisPageShell.vue";
import AnalysisModelSettings from "../analysis-ui/AnalysisModelSettings.vue";
import AnalysisRefreshButton from "../analysis-ui/AnalysisRefreshButton.vue";
import { locale } from "../../i18n";
import { useCatalogIndexStore } from "../../stores/catalogIndexStore";
import { brainholeCopy } from "./messages";
import { VIRAL_TWIST_CHIPS, useBrainholeStudio } from "./useBrainholeStudio";

const props = defineProps<{
  models: readonly ModelConfig[];
  preferredModelId: string | null;
}>();

const emit = defineEmits<{
  refreshCatalog: [];
  openBook: [book: ChatAssistantProjectRef];
}>();

const catalogIndex = getActivePinia() ? useCatalogIndexStore() : null;

const {
  mode,
  seedText,
  genreHint,
  avoidCliches,
  count,
  modelId,
  thinkingLevel,
  status,
  errorMessage,
  ideas,
  savingIndex,
  isBusy,
  availableModels,
  selectedModel,
  ensureValidCount,
  stop,
  clearWorkspace,
  applyTwistChip,
  runGenerate,
  copyHook,
  escalateIdea,
  saveAsShort
} = useBrainholeStudio({
  models: () => props.models,
  preferredModelId: () => props.preferredModelId,
  onBookSaved: (saved) => {
    if (!saved) return;
    void (async () => {
      emit("refreshCatalog");
      const indexFn = window.writer?.catalog?.index;
      if (catalogIndex && typeof indexFn === "function") {
        if (!catalogIndex.snapshot?.books.some((b) => b.id === saved.id)) {
          await catalogIndex
            .ensureSnapshot(() => indexFn())
            .catch(() => undefined);
        }
        await nextTick();
      }
      emit("openBook", { projectType: "short", projectId: saved.id });
    })();
  }
});

const copy = computed(() => brainholeCopy(locale.value));
</script>

<template>
  <AnalysisPageShell
    class="brainhole-studio-page"
    :title="copy.title"
    :description="copy.desc"
  >
    <template #header-actions>
      <div class="analysis-header-actions">
        <AnalysisModelSettings
          v-model:model-id="modelId"
          v-model:thinking-level="thinkingLevel"
          :models="availableModels"
          :disabled="isBusy"
        />
        <AnalysisRefreshButton
          :busy="isBusy"
          :status="status"
          :stop="stop"
          :clear="clearWorkspace"
        />
      </div>
    </template>

    <div class="analysis-card bh-mode-bar">
      <div class="bh-tabs" role="tablist">
        <button
          type="button"
          class="bh-tab"
          :class="{ 'is-active': mode === 'lead-clone' }"
          :disabled="isBusy"
          @click="mode = 'lead-clone'"
        >
          {{ copy.modeLead }}
        </button>
        <button
          type="button"
          class="bh-tab"
          :class="{ 'is-active': mode === 'anti-trope' }"
          :disabled="isBusy"
          @click="mode = 'anti-trope'"
        >
          {{ copy.modeAnti }}
        </button>
        <button
          type="button"
          class="bh-tab"
          :class="{ 'is-active': mode === 'twist-escalate' }"
          :disabled="isBusy"
          @click="mode = 'twist-escalate'"
        >
          {{ copy.modeTwist }}
        </button>
      </div>
      <label class="bh-inline">
        <span>{{ copy.countLabel }}</span>
        <input
          v-model.number="count"
          class="bh-input"
          type="number"
          :min="1"
          :max="6"
          style="width: 64px"
          :disabled="isBusy"
          @blur="ensureValidCount"
        />
      </label>
    </div>

    <div class="analysis-card">
      <div class="bh-inline" style="margin-bottom: 10px">
        <button
          v-for="chip in VIRAL_TWIST_CHIPS"
          :key="chip.id"
          type="button"
          class="secondary-button"
          :disabled="isBusy"
          @click="applyTwistChip(chip)"
        >
          + {{ chip.label }}
        </button>
      </div>

      <label class="bh-field">
        <strong>{{ copy.seedLabel }}</strong>
        <textarea
          v-model="seedText"
          class="bh-textarea"
          :placeholder="copy.seedPlaceholder"
          :disabled="isBusy"
        />
      </label>

      <div class="bh-grid-two" style="margin-top: 10px">
        <label class="bh-field">
          <span>{{ copy.genreLabel }}</span>
          <input
            v-model="genreHint"
            class="bh-input"
            :placeholder="copy.genrePlaceholder"
            :disabled="isBusy"
          />
        </label>
        <label class="bh-field">
          <span>{{ copy.avoidLabel }}</span>
          <input v-model="avoidCliches" class="bh-input" :disabled="isBusy" />
        </label>
      </div>

      <p
        v-if="errorMessage"
        style="color: var(--danger-text, var(--danger)); margin-top: 8px"
      >
        {{ errorMessage }}
      </p>

      <div class="bh-actions">
        <button
          v-if="isBusy"
          type="button"
          class="secondary-button"
          @click="stop"
        >
          {{ copy.stop }}
        </button>
        <button
          type="button"
          class="primary-button"
          :disabled="isBusy || !seedText.trim() || !selectedModel"
          @click="runGenerate"
        >
          {{ isBusy ? copy.generating : copy.generate }}
        </button>
      </div>
    </div>

    <div v-if="ideas.length" class="bh-idea-list">
      <article
        v-for="(idea, idx) in ideas"
        :key="idx"
        class="analysis-card bh-idea-card"
      >
        <div class="bh-mode-bar">
          <strong style="font-size: 16px">{{ idea.title }}</strong>
          <div class="bh-inline">
            <span v-for="tag in idea.tags" :key="tag" class="bh-tag">
              {{ tag }}
            </span>
          </div>
        </div>
        <div class="bh-hook-box">{{ idea.hookLead }}</div>
        <div class="bh-meta">
          <div>
            <strong>{{ copy.contrast }}</strong
            >{{ idea.coreContrast }}
          </div>
          <div>
            <strong>{{ copy.twist }}</strong
            >{{ idea.payoffTwist }}
          </div>
          <div>
            <strong>{{ copy.fresh }}</strong
            >{{ idea.whyFresh }}
          </div>
        </div>
        <div class="bh-actions">
          <button
            type="button"
            class="secondary-button"
            @click="copyHook(idea.hookLead)"
          >
            {{ copy.copyLead }}
          </button>
          <button
            type="button"
            class="secondary-button"
            @click="escalateIdea(idea)"
          >
            {{ copy.escalateThis }}
          </button>
          <button
            type="button"
            class="primary-button"
            :disabled="savingIndex === idx"
            @click="saveAsShort(idea, idx)"
          >
            {{ savingIndex === idx ? copy.saving : copy.saveShort }}
          </button>
        </div>
      </article>
    </div>
  </AnalysisPageShell>
</template>

<style scoped>
.brainhole-studio-page {
  container-type: inline-size;
}

.bh-mode-bar,
.bh-actions,
.bh-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.bh-mode-bar {
  justify-content: space-between;
}

.bh-actions {
  justify-content: flex-end;
  margin-top: 12px;
}

.bh-tabs {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  gap: 3px;
  flex-wrap: wrap;
}

.bh-tab {
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  min-height: 30px;
  padding: 0 13px;
  border-radius: 7px;
  font-size: 0.857143rem;
  font-weight: 540;
  white-space: nowrap;
  cursor: pointer;
}

.bh-tab:hover:not(.is-active) {
  color: var(--text-primary);
}

.bh-tab.is-active {
  background: var(--surface-main);
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px
    color-mix(in srgb, var(--theme-foreground) 10%, transparent);
}

.bh-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.857143rem;
}

.bh-grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@container (max-width: 680px) {
  .bh-grid-two {
    grid-template-columns: 1fr;
  }
}

.bh-input,
.bh-textarea {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.892857rem;
}

.bh-input:focus,
.bh-textarea:focus {
  outline: none;
  border-color: var(--accent);
}

.bh-textarea {
  min-height: 110px;
  resize: vertical;
  line-height: 1.65;
}

.bh-idea-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bh-hook-box {
  margin-top: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  border-left: 3px solid var(--accent);
  background: var(--surface-muted);
  color: var(--text-primary);
  font-size: 1rem;
  line-height: 1.8;
  white-space: pre-wrap;
}

.bh-meta {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.928rem;
  line-height: 1.6;
}

.bh-tag {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.785rem;
  white-space: nowrap;
  background: var(--accent-soft);
  color: var(--text-primary);
}
</style>
