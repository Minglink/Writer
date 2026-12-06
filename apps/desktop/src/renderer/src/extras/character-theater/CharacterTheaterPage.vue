<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { getActivePinia } from "pinia";
import { createId } from "@writer/shared";
import {
  LONG_CHAPTER_NOTES_MAX_PER_BOOK,
  LONG_CHAPTER_NOTE_MAX_CHARS,
  type ModelConfig
} from "@writer/contracts/renderer";
import AnalysisPageShell from "../analysis-ui/AnalysisPageShell.vue";
import AnalysisModelSettings from "../analysis-ui/AnalysisModelSettings.vue";
import AnalysisRefreshButton from "../analysis-ui/AnalysisRefreshButton.vue";
import PopupSelect from "../../components/PopupSelect.vue";
import { useCatalogIndexStore } from "../../stores/catalogIndexStore";
import { uiMessage } from "../../ui-feedback";
import { getErrorCode, getErrorDetail } from "../../i18n/errors";
import {
  listTheaterBookOptions,
  loadCharactersFromBook,
  orderLongChapterCards,
  type TheaterBookOption
} from "./character-loader";
import { ctText } from "./messages";
import { useCharacterTheaterStore } from "./store";
import "./character-theater.css";

const props = defineProps<{
  models: readonly ModelConfig[];
  preferredModelId: string | null;
}>();

const store = useCharacterTheaterStore();
const catalogIndex = getActivePinia() ? useCatalogIndexStore() : null;
const castOpen = ref(true);
const bookOptions = ref<TheaterBookOption[]>([]);
const selectedBookId = ref("");
const loadingCast = ref(false);
const stageListRef = ref<HTMLDivElement | null>(null);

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

watch(
  () => store.stageMessages.length,
  (nextLen, prevLen) => {
    if (nextLen <= (prevLen ?? 0)) return;
    void nextTick(() => {
      const el = stageListRef.value;
      if (!el) return;
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (typeof el.scrollTo === "function") {
        el.scrollTo({
          top: el.scrollHeight,
          behavior: prefersReducedMotion ? "auto" : "smooth"
        });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    });
  }
);

const emptyStageHint = computed(() => {
  if (store.mode === "monologue") return ctText("stageEmptyMonologue");
  if (store.mode === "roleplay") return ctText("stageEmptyRoleplay");
  if (store.mode === "tavern") return ctText("stageEmptyTavern");
  return ctText("stageEmptyMiniTheater");
});

const composerPlaceholder = computed(() => {
  if (store.mode === "monologue") return ctText("directorPlaceholderMonologue");
  if (store.mode === "roleplay") return ctText("directorPlaceholderRoleplay");
  if (store.mode === "tavern") return ctText("directorPlaceholderTavern");
  return ctText("directorPlaceholderTheater");
});

const submitLabel = computed(() => {
  if (store.isBusy) return ctText("running");
  if (store.mode === "monologue") return ctText("sendMonologue");
  if (store.mode === "roleplay") return ctText("sendRoleplay");
  if (store.mode === "tavern") return ctText("sendTavern");
  return ctText("sendMiniTheater");
});

const loadedCastBookId = ref<string | null>(null);

const selectedBookOption = computed(
  () => bookOptions.value.find((b) => b.id === selectedBookId.value) ?? null
);

const canSubmit = computed(() =>
  Boolean(
    selectedModel.value &&
    !store.isBusy &&
    !loadingCast.value &&
    (!selectedBookId.value ||
      loadedCastBookId.value === selectedBookId.value) &&
    store.directorMessage.trim() &&
    store.activeCharacters.length > 0
  )
);

function resetLoadedBookState(): void {
  store.projectRef = null;
  store.bookTitle = "";
  store.worldContext = "";
  store.foreshadowingContext = "";
  store.latestChapterContext = "";
  store.characters = [];
  store.monologueCharacterId = "";
  store.selectedCharacterIds = [];
  store.nextSpeaker = "";
}

async function refreshBooks(): Promise<void> {
  if (!window.writer) return;
  bookOptions.value = await listTheaterBookOptions(window.writer);
}

let selectBookSeq = 0;

async function handleSelectBook(): Promise<void> {
  const api = window.writer;
  const seq = ++selectBookSeq;
  const picked = selectedBookOption.value;
  store.switchBookStage(picked ? picked.id : null);
  loadedCastBookId.value = null;
  resetLoadedBookState();
  if (!api || !picked) {
    loadingCast.value = false;
    return;
  }
  loadingCast.value = true;
  try {
    const loaded = await loadCharactersFromBook(api, picked);
    if (seq !== selectBookSeq) return;
    store.applyLoadedCast(loaded);
    loadedCastBookId.value = picked.id;
    for (const warn of loaded.warnings) {
      uiMessage.warning(warn);
    }
  } finally {
    if (seq === selectBookSeq) {
      loadingCast.value = false;
    }
  }
}

const savingToBook = ref(false);
const isLongBookSelected = computed(
  () => selectedBookOption.value?.kind === "long"
);
const canSaveStage = computed(() =>
  Boolean(
    store.stageMessages.length &&
    !loadingCast.value &&
    (!selectedBookId.value ||
      (loadedCastBookId.value === selectedBookId.value &&
        store.stageSourceBookId === selectedBookId.value))
  )
);

function buildExportMarkdown(): string {
  const transcript = store.exportTranscriptText().trim();
  if (!transcript) return "";
  return [
    `# 人物剧场对白记录（${store.mode} · ${new Date().toLocaleDateString()}）`,
    store.bookTitle.trim() ? `> 关联作品：《${store.bookTitle.trim()}》` : "",
    store.latestInsight.trim()
      ? `> 核心洞察：${store.latestInsight.trim()}`
      : "",
    "",
    transcript
  ]
    .filter(Boolean)
    .join("\n");
}

async function saveToMaterialLibrary(
  api: NonNullable<typeof window.writer>,
  markdown: string,
  titlePrefix: string,
  expectedBookId: string | null
): Promise<void> {
  const snap = await api.catalog.snapshot();
  if ((selectedBookOption.value?.id ?? null) !== expectedBookId) return;
  let targetLib: { id: string; title: string } | undefined =
    snap.materials.find(
      (lib) => lib.materialKind === "character" || lib.materialKind === "mixed"
    ) ?? snap.materials[0];
  if (!targetLib) {
    targetLib =
      (await api.catalog.createLibrary({
        domain: "material",
        name: "人物剧场灵感素材",
        materialKind: "character",
        libraryType: "short"
      })) ?? undefined;
    if ((selectedBookOption.value?.id ?? null) !== expectedBookId) return;
  }
  if (!targetLib) {
    await navigator.clipboard.writeText(markdown);
    uiMessage.info("未找到可用素材库，已将剧场精彩对白复制到剪贴板。");
    return;
  }
  const entryTitle =
    `${titlePrefix ? `《${titlePrefix}》` : ""}剧场对白（${new Date().toLocaleDateString()}）`.slice(
      0,
      120
    );
  await api.catalog.createLibraryEntry({
    domain: "material",
    libraryId: targetLib.id,
    title: entryTitle,
    content: markdown,
    stageId: "character"
  });
  const indexFn = api.catalog.index;
  if (catalogIndex && typeof indexFn === "function") {
    void catalogIndex.ensureSnapshot(() => indexFn()).catch(() => undefined);
  }
  uiMessage.success(`已将本场精彩对白保存至素材库《${targetLib.title}》。`);
}

async function handleSaveStage(): Promise<void> {
  const api = window.writer;
  if (!api || !canSaveStage.value) return;
  const targetBook = selectedBookOption.value;
  const expectedBookId = targetBook?.id ?? null;
  if (store.stageSourceBookId !== expectedBookId) return;

  const fullMarkdown = buildExportMarkdown();
  if (!fullMarkdown) return;

  savingToBook.value = true;
  try {
    if (targetBook?.kind === "long") {
      const [{ workspaceIndex }, existingNotes] = await Promise.all([
        api.long.getWorkspaceIndex({ bookId: targetBook.id }),
        api.long.readChapterNotes({ bookId: targetBook.id })
      ]);
      if (selectedBookId.value !== targetBook.id) return;

      const orderedCards = orderLongChapterCards(workspaceIndex);
      const chapterByCardId = new Map(
        workspaceIndex.chapters.map((c) => [c.chapterCardId, c])
      );
      const latestWritten = [...orderedCards].reverse().find((card) => {
        const ch = chapterByCardId.get(card.id);
        if (!ch) return false;
        const sizeBytes = (ch.body as { sizeBytes?: number } | undefined)
          ?.sizeBytes;
        return ch.bodyStatus === "written" || (sizeBytes ?? 0) > 0;
      });
      const targetChapterCardId =
        latestWritten?.id ?? orderedCards[0]?.id ?? null;

      if (
        targetChapterCardId &&
        existingNotes.notes.length < LONG_CHAPTER_NOTES_MAX_PER_BOOK
      ) {
        const header = [
          `【人物剧场 · ${store.mode}】`,
          store.latestInsight.trim()
            ? `洞察：${store.latestInsight.trim()}`
            : ""
        ]
          .filter(Boolean)
          .join("\n");
        const maxTranscriptLen = Math.max(
          200,
          LONG_CHAPTER_NOTE_MAX_CHARS - header.length - 12
        );
        const recentTranscript = store
          .exportTranscriptText()
          .trim()
          .slice(-maxTranscriptLen);
        const noteContent = `${header}\n\n${recentTranscript}`.slice(
          0,
          LONG_CHAPTER_NOTE_MAX_CHARS
        );
        const now = new Date().toISOString();
        const noteId = createId("theater")
          .replace(/[^a-zA-Z0-9_-]/gu, "_")
          .slice(0, 48);
        await api.long.writeChapterNotes({
          bookId: targetBook.id,
          notes: [
            ...existingNotes.notes,
            {
              id: noteId,
              chapterCardId: targetChapterCardId,
              content: noteContent,
              createdAt: now,
              updatedAt: now
            }
          ],
          ...(existingNotes.revision
            ? { expectedRevision: existingNotes.revision }
            : {})
        });
        uiMessage.success("已将本场精彩对白与洞察保存至本书章节笔记。");
        return;
      }
    }

    await saveToMaterialLibrary(
      api,
      fullMarkdown,
      store.bookTitle.trim(),
      expectedBookId
    );
  } catch (cause: unknown) {
    uiMessage.error(
      getErrorCode(cause) === "long.document_conflict"
        ? ctText("saveToBookConflict")
        : (getErrorDetail(cause) ?? ctText("saveToBookFailed"))
    );
  } finally {
    savingToBook.value = false;
  }
}

async function handleCopyScript(): Promise<void> {
  const text = buildExportMarkdown();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    uiMessage.success("已复制精彩对白与洞察到剪贴板。");
  } catch {
    uiMessage.error("复制失败，请手动选中复制。");
  }
}

function handleSubmit(): void {
  if (!canSubmit.value) return;
  const bookId = selectedBookOption.value?.id ?? null;
  void store.perform(selectedModel.value, bookId, store.projectRef);
}

function handleEnterSubmit(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    handleSubmit();
  }
}

const bookSelectOptions = computed(() => [
  { value: "", label: ctText("selectBookPlaceholder") },
  ...bookOptions.value.map((book) => ({ value: book.id, label: book.title }))
]);

const nextSpeakerOptions = computed(() => [
  { value: "", label: ctText("nextSpeakerAuto") },
  ...store.activeCharacters.map((ch) => ({ value: ch.name, label: ch.name }))
]);

async function handlePickBookValue(nextValue: string | number): Promise<void> {
  selectedBookId.value = String(nextValue);
  await handleSelectBook();
}

onMounted(() => {
  void refreshBooks();
});
</script>

<template>
  <AnalysisPageShell
    class="character-theater-page"
    :title="ctText('title')"
    :description="ctText('description')"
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
          :clear="store.clearStage"
        />
      </div>
    </template>

    <div class="analysis-card ct-mode-bar">
      <div class="ct-mode-tabs" role="tablist" :aria-label="ctText('modeAria')">
        <button
          type="button"
          class="ct-mode-tab"
          :class="{ 'is-active': store.mode === 'monologue' }"
          :disabled="store.isBusy"
          @click="store.mode = 'monologue'"
        >
          {{ ctText("modeMonologue") }}
        </button>
        <button
          type="button"
          class="ct-mode-tab"
          :class="{ 'is-active': store.mode === 'roleplay' }"
          :disabled="store.isBusy"
          @click="store.mode = 'roleplay'"
        >
          {{ ctText("modeRoleplay") }}
        </button>
        <button
          type="button"
          class="ct-mode-tab"
          :class="{ 'is-active': store.mode === 'mini-theater' }"
          :disabled="store.isBusy"
          @click="store.mode = 'mini-theater'"
        >
          {{ ctText("modeMiniTheater") }}
        </button>
        <button
          type="button"
          class="ct-mode-tab"
          :class="{ 'is-active': store.mode === 'tavern' }"
          :disabled="store.isBusy"
          @click="store.mode = 'tavern'"
        >
          {{ ctText("modeTavern") }}
        </button>
      </div>

      <div class="ct-inline">
        <label class="ct-inline" style="font-size: 13px; cursor: pointer">
          <input
            v-model="store.includeInnerThought"
            type="checkbox"
            :disabled="store.isBusy"
          />
          <span>{{ ctText("includeInnerThought") }}</span>
        </label>
        <label
          v-if="store.mode !== 'monologue'"
          class="ct-inline"
          style="font-size: 13px"
        >
          <span>{{ ctText("turnCountLabel") }}</span>
          <input
            v-model.number="store.turnCount"
            class="ct-input"
            type="number"
            min="2"
            max="12"
            style="width: 64px"
            :disabled="store.isBusy"
          />
        </label>
      </div>
    </div>

    <details
      class="analysis-card"
      :open="castOpen"
      @toggle="castOpen = ($event.target as HTMLDetailsElement).open"
    >
      <summary>
        <strong>{{ ctText("castHeading") }}</strong>
        <span>
          <template v-if="store.mode === 'monologue'">
            {{ ctText("monologuePickHint")
            }}{{ store.activeCharacters[0]?.name ?? "-" }}
          </template>
          <template v-else>
            {{ ctText("castSelectedPrefix") }}
            {{ store.activeCharacters.length }} {{ ctText("castSelectedUnit") }}
          </template>
        </span>
      </summary>

      <div class="ct-row" style="margin-top: 12px">
        <div class="ct-inline ct-book-bar">
          <div class="ct-book-picker">
            <PopupSelect
              :model-value="selectedBookId"
              :options="bookSelectOptions"
              :accessible-label="ctText('loadFromBook')"
              :disabled="store.isBusy || loadingCast || savingToBook"
              :menu-min-width="240"
              @update:model-value="handlePickBookValue"
            />
          </div>
          <button
            type="button"
            class="secondary-button"
            :disabled="store.isBusy || loadingCast"
            @click="refreshBooks"
          >
            {{ ctText("refreshBooks") }}
          </button>
        </div>
        <button
          type="button"
          class="secondary-button"
          :disabled="store.isBusy || store.characters.length >= 30"
          @click="store.addCharacter()"
        >
          {{ ctText("addCharacter") }}
        </button>
      </div>

      <div class="ct-cast-grid">
        <div
          v-for="char in store.characters"
          :key="char.id"
          class="ct-char-card"
          :class="{
            'is-selected':
              store.mode === 'monologue'
                ? store.monologueCharacterId === char.id
                : store.selectedCharacterIds.includes(char.id)
          }"
        >
          <div class="ct-char-head">
            <input
              v-if="store.mode === 'monologue'"
              v-model="store.monologueCharacterId"
              type="radio"
              name="ct-monologue-target"
              :value="char.id"
              :aria-label="char.name || ctText('charNamePlaceholder')"
              :disabled="store.isBusy"
            />
            <input
              v-else
              type="checkbox"
              :checked="store.selectedCharacterIds.includes(char.id)"
              :aria-label="char.name || ctText('charNamePlaceholder')"
              :disabled="store.isBusy"
              @change="store.toggleCastMember(char.id)"
            />
            <input
              v-model="char.name"
              class="ct-input ct-name-input"
              :placeholder="ctText('charNamePlaceholder')"
              :disabled="store.isBusy"
            />
            <input
              v-model="char.role"
              class="ct-input"
              :placeholder="ctText('charRolePlaceholder')"
              :disabled="store.isBusy"
            />
            <button
              v-if="store.characters.length > 1"
              type="button"
              class="secondary-button ct-remove-btn"
              :disabled="store.isBusy"
              @click="store.removeCharacter(char.id)"
            >
              {{ ctText("removeCharacter") }}
            </button>
          </div>
          <textarea
            v-model="char.persona"
            class="ct-textarea"
            :placeholder="ctText('charPersonaPlaceholder')"
            :disabled="store.isBusy"
          />
        </div>
      </div>

      <div style="margin-top: 10px">
        <label style="display: flex; flex-direction: column; gap: 6px">
          <span style="font-size: 13px; font-weight: 600">{{
            ctText("worldContextLabel")
          }}</span>
          <textarea
            v-model="store.worldContext"
            class="ct-textarea"
            :placeholder="ctText('worldContextPlaceholder')"
            :disabled="store.isBusy"
          />
        </label>
      </div>
    </details>

    <div v-if="store.mode === 'mini-theater'" class="analysis-card">
      <label style="display: flex; flex-direction: column; gap: 6px">
        <strong style="font-size: 13px">{{ ctText("sceneLabel") }}</strong>
        <textarea
          v-model="store.scenePrompt"
          class="ct-textarea"
          :placeholder="ctText('scenePlaceholder')"
          :disabled="store.isBusy"
        />
      </label>
    </div>

    <div v-if="store.mode === 'tavern'" class="analysis-card">
      <div class="ct-cast-grid" style="margin-top: 0">
        <label style="display: flex; flex-direction: column; gap: 6px">
          <strong style="font-size: 13px">{{
            ctText("foreshadowingLabel")
          }}</strong>
          <textarea
            v-model="store.foreshadowingContext"
            class="ct-textarea"
            :placeholder="ctText('foreshadowingPlaceholder')"
            :disabled="store.isBusy"
          />
        </label>
        <label style="display: flex; flex-direction: column; gap: 6px">
          <strong style="font-size: 13px">{{
            ctText("latestChapterLabel")
          }}</strong>
          <textarea
            v-model="store.latestChapterContext"
            class="ct-textarea"
            :placeholder="ctText('latestChapterPlaceholder')"
            :disabled="store.isBusy"
          />
        </label>
      </div>
    </div>

    <div class="analysis-card">
      <div class="ct-row">
        <strong>{{ ctText("stageHeading") }}</strong>
        <div class="ct-inline">
          <button
            v-if="store.stageMessages.length"
            type="button"
            class="secondary-button"
            :disabled="store.isBusy || savingToBook || !canSaveStage"
            :title="!canSaveStage ? ctText('saveToBookStaleHint') : undefined"
            @click="handleSaveStage"
          >
            {{
              savingToBook
                ? ctText("savingToBook")
                : isLongBookSelected
                  ? ctText("saveToNote")
                  : ctText("saveToLibrary")
            }}
          </button>
          <button
            v-if="store.stageMessages.length"
            type="button"
            class="secondary-button"
            @click="handleCopyScript"
          >
            {{ ctText("copyScript") }}
          </button>
          <button
            v-if="store.stageMessages.length"
            type="button"
            class="secondary-button"
            :disabled="store.isBusy"
            @click="store.clearStage()"
          >
            {{ ctText("clearStage") }}
          </button>
        </div>
      </div>

      <p
        v-if="!store.stageMessages.length"
        style="font-size: 13px; opacity: 0.75; margin-top: 12px"
      >
        {{ emptyStageHint }}
      </p>

      <div v-else ref="stageListRef" class="ct-stage-list">
        <template v-for="msg in store.stageMessages" :key="msg.id">
          <div v-if="msg.isDirector" class="ct-director-msg">
            <strong>{{ ctText("directorLabel") }}: </strong>{{ msg.dialogue }}
          </div>
          <div v-else class="ct-turn-card">
            <div v-if="msg.sceneTitle" class="ct-scene-banner">
              {{ msg.sceneTitle }}
            </div>
            <div class="ct-row">
              <strong>{{ msg.speaker }}</strong>
              <span v-if="msg.action" class="ct-turn-action"
                >({{ msg.action }})</span
              >
            </div>
            <div class="ct-turn-dialogue">{{ msg.dialogue }}</div>
            <div v-if="msg.innerThought" class="ct-turn-thought">
              {{ ctText("innerThoughtPrefix") }}{{ msg.innerThought }}
            </div>
          </div>
        </template>
      </div>

      <div v-if="store.latestInsight" class="ct-insight-box">
        <strong>{{ ctText("insightPrefix") }}</strong
        >{{ store.latestInsight }}
      </div>

      <p
        v-if="store.errorMessage"
        style="color: var(--danger-text, var(--danger)); margin-top: 8px"
      >
        {{ store.errorMessage }}
      </p>

      <div class="ct-composer">
        <textarea
          v-model="store.directorMessage"
          class="ct-textarea"
          :placeholder="composerPlaceholder"
          :disabled="store.isBusy"
          @keydown="handleEnterSubmit"
        />
        <div class="ct-row">
          <div class="ct-inline">
            <div
              v-if="store.mode === 'roleplay'"
              class="ct-inline"
              style="font-size: 0.857143rem"
            >
              <span>{{ ctText("nextSpeakerLabel") }}</span>
              <PopupSelect
                :model-value="store.nextSpeaker"
                :options="nextSpeakerOptions"
                :accessible-label="ctText('nextSpeakerLabel')"
                :disabled="store.isBusy"
                size="small"
                @update:model-value="store.nextSpeaker = String($event)"
              />
            </div>
          </div>
          <div class="ct-inline">
            <button
              v-if="store.isBusy"
              type="button"
              class="secondary-button"
              @click="store.stop()"
            >
              {{ ctText("stop") }}
            </button>
            <button
              type="button"
              class="primary-button"
              :disabled="!canSubmit"
              @click="handleSubmit"
            >
              {{ submitLabel }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </AnalysisPageShell>
</template>
