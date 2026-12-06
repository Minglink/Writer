<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import type { ModelConfig, ThinkingLevel } from "@writer/contracts/renderer";
import PopupSelect from "../../components/PopupSelect.vue";
import { useAutonomousWritingStore } from "./autonomous-store";
import { iwText } from "./messages";

const props = defineProps<{
  selectedModel: ModelConfig | undefined;
  thinkingLevel: ThinkingLevel;
  defaultStyleGuide: string;
  defaultReferenceGuard: string;
  defaultConstraints: string;
  initialBookId?: string | undefined;
}>();

const emit = defineEmits<{
  openLongBook: [bookId: string];
  refreshCatalog: [];
}>();

const autoStore = useAutonomousWritingStore();
const state = autoStore.state;

const statusLabel = computed(() => {
  switch (autoStore.viewedStatus) {
    case "running":
      return iwText("autoStatusRunning");
    case "reviewing":
      return iwText("autoStatusReviewing");
    case "waiting_quota":
      return `${iwText("autoStatusWaitingQuota")} (${Math.max(0, autoStore.remainingSeconds)}s)`;
    case "paused":
      return iwText("autoStatusPaused");
    case "completed":
      return iwText("autoStatusCompleted");
    case "error":
      return iwText("autoStatusError");
    default:
      return iwText("autoStatusIdle");
  }
});

watch(
  () => [props.selectedModel, props.thinkingLevel] as const,
  ([model, thinking]) => {
    autoStore.bindRuntimeContext(model, thinking, () => emit("refreshCatalog"));
  },
  { immediate: true }
);

watch(
  () => props.initialBookId,
  (nextId) => {
    if (nextId) {
      void autoStore.refreshBooks(nextId);
    }
  }
);

watch(
  () => [props.defaultStyleGuide, props.defaultReferenceGuard] as const,
  ([style, refText]) => {
    if (!state.config.styleGuideText && style) {
      state.config.styleGuideText = style;
    }
    if (!state.config.referenceGuardText && refText) {
      state.config.referenceGuardText = refText;
    }
  },
  { immediate: true }
);

onMounted(() => {
  void autoStore.refreshBooks(props.initialBookId);
  autoStore.bindRuntimeContext(props.selectedModel, props.thinkingLevel, () =>
    emit("refreshCatalog")
  );
});

const bookSelectOptions = computed(() => [
  { value: "", label: iwText("autoSelectPlaceholder") },
  ...autoStore.books.map((book) => ({ value: book.id, label: book.title }))
]);

function handleStart(): void {
  void autoStore.startLoop(props.selectedModel, props.thinkingLevel, () =>
    emit("refreshCatalog")
  );
}
</script>

<template>
  <div class="analysis-card">
    <div class="iw-field-head">
      <div>
        <strong>{{ iwText("autoTitle") }}</strong>
        <p style="margin: 4px 0 0; font-size: 0.857rem; opacity: 0.78">
          {{ iwText("autoDesc") }}
        </p>
      </div>
      <span class="iw-chapter-pill is-active">{{ statusLabel }}</span>
    </div>

    <div class="iw-grid-two" style="margin-top: 14px">
      <div class="iw-field">
        <div class="iw-field-head">
          <span class="iw-field-label">{{ iwText("autoSelectBook") }}</span>
          <button
            type="button"
            class="secondary-button"
            :disabled="autoStore.isRunning"
            @click="autoStore.refreshBooks()"
          >
            {{ iwText("autoRefreshBooks") }}
          </button>
        </div>
        <PopupSelect
          :model-value="state.config.bookId"
          :options="bookSelectOptions"
          :accessible-label="iwText('autoSelectBook')"
          :disabled="autoStore.isRunning"
          @update:model-value="autoStore.selectBook(String($event))"
        />
      </div>

      <div class="iw-grid-two">
        <label class="iw-field">
          <span class="iw-field-label">{{ iwText("autoGoalWords") }}</span>
          <input
            v-model.number="state.config.targetWords"
            class="iw-input"
            type="number"
            min="5000"
            max="2000000"
            step="10000"
            :disabled="autoStore.isRunning"
          />
        </label>
        <label class="iw-field">
          <span class="iw-field-label">{{ iwText("autoBatchSize") }}</span>
          <input
            v-model.number="state.config.batchSize"
            class="iw-input"
            type="number"
            min="1"
            max="20"
            :disabled="autoStore.isRunning"
          />
        </label>
      </div>
    </div>

    <div class="iw-grid-two" style="margin-top: 10px">
      <div class="iw-grid-two">
        <label class="iw-field">
          <span class="iw-field-label">{{ iwText("autoChapterWords") }}</span>
          <input
            v-model.number="state.config.chapterTargetWords"
            class="iw-input"
            type="number"
            min="800"
            max="8000"
            step="200"
            :disabled="autoStore.isRunning"
          />
        </label>
        <label class="iw-field">
          <span class="iw-field-label">{{ iwText("autoQuotaWait") }}</span>
          <input
            v-model.number="state.config.quotaRetryMinutes"
            class="iw-input"
            type="number"
            min="1"
            max="360"
            :disabled="autoStore.isRunning"
          />
        </label>
      </div>
      <label
        class="iw-field-actions"
        style="align-self: end; padding-bottom: 6px; cursor: pointer"
      >
        <input
          v-model="state.config.pauseAfterBatch"
          type="checkbox"
          :disabled="autoStore.isRunning"
        />
        <span>{{ iwText("autoPauseAfterBatch") }}</span>
      </label>
    </div>

    <label class="iw-field" style="margin-top: 10px">
      <span class="iw-field-label">{{ iwText("autoConstraintsLabel") }}</span>
      <textarea
        v-model="state.config.constraints"
        class="iw-textarea iw-textarea-compact"
        :disabled="autoStore.isRunning"
      />
    </label>

    <div class="iw-progress-box">
      <div class="iw-field-head" style="font-size: 0.928rem">
        <span>
          {{ iwText("autoProgressPrefix") }}:
          <strong>{{
            autoStore.hasViewedProgress
              ? state.totalWrittenWords.toLocaleString()
              : "—"
          }}</strong>
          /
          {{ state.config.targetWords.toLocaleString() }}
          <template v-if="autoStore.hasViewedProgress"
            >({{ autoStore.progressPercent }}%)</template
          >
        </span>
        <span>
          {{ iwText("autoChapterCursor")
          }}{{ autoStore.hasViewedProgress ? state.currentChapterNumber : "—"
          }}{{ iwText("chapterUnit") }}
        </span>
      </div>
      <div class="iw-progress-track">
        <div
          class="iw-progress-fill"
          :style="{ width: `${autoStore.progressPercent}%` }"
        />
      </div>
    </div>

    <div class="iw-action-row">
      <div class="iw-btn-group">
        <button
          v-if="!autoStore.isRunning"
          type="button"
          class="primary-button"
          :disabled="
            !state.config.bookId ||
            !props.selectedModel ||
            !autoStore.isViewingActiveJob
          "
          @click="handleStart"
        >
          {{
            autoStore.viewedStatus === "waiting_quota"
              ? iwText("autoRetryNow")
              : iwText("autoStart")
          }}
        </button>
        <button
          v-if="
            autoStore.isViewingActiveJob &&
            (autoStore.isRunning || autoStore.viewedStatus === 'waiting_quota')
          "
          type="button"
          class="secondary-button"
          @click="autoStore.pauseLoop()"
        >
          {{ iwText("autoPause") }}
        </button>
        <button
          type="button"
          class="secondary-button"
          :disabled="autoStore.isRunning || !autoStore.isViewingActiveJob"
          @click="autoStore.resetLoop()"
        >
          {{ iwText("autoReset") }}
        </button>
      </div>
      <button
        v-if="state.config.bookId"
        type="button"
        class="secondary-button"
        @click="emit('openLongBook', state.config.bookId)"
      >
        {{ iwText("autoOpenBook") }}
      </button>
    </div>

    <p v-if="!autoStore.isViewingActiveJob" role="status">
      {{
        iwText("autoOtherBookJob").replace(
          "{book}",
          autoStore.activeJobBookTitle
        )
      }}
      <template v-if="autoStore.remainingSeconds > 0"
        >({{ autoStore.remainingSeconds }}s)</template
      >
    </p>

    <div style="margin-top: 14px">
      <strong style="font-size: 0.928rem">{{ iwText("autoLogsTitle") }}</strong>
      <p
        v-if="!autoStore.activeLogs.length"
        style="font-size: 0.857rem; opacity: 0.72; margin-top: 6px"
      >
        {{ iwText("autoLogsEmpty") }}
      </p>
      <div
        v-else
        class="iw-outline-list"
        style="max-height: 240px; overflow-y: auto"
      >
        <div
          v-for="entry in autoStore.activeLogs"
          :key="entry.id"
          class="iw-outline-item"
          style="padding: 6px 10px; font-size: 0.857rem"
        >
          <span style="opacity: 0.65; margin-right: 8px">{{ entry.at }}</span>
          <span>{{ entry.message }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
