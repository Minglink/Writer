<script lang="ts">
import { shallowRef } from "vue";

const sharedTaskPipelineBadge = shallowRef<{
  active: boolean;
  status: "idle" | "running" | "waiting-approval";
  label: string;
}>({
  active: false,
  status: "idle",
  label: ""
});
</script>

<script setup lang="ts">
import { createScopedTranslator, locale } from "../i18n";
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch
} from "vue";
import type {
  AcademicAgentId,
  AgentTeamRunMode,
  AgentTeamWorkspaceType,
  LibraryAgentDomain,
  LongAgentId,
  ModelConfig,
  MysteryAgentId,
  ThinkingLevel,
  UserPromptAttachment,
  WorkspaceAgentId
} from "@writer/contracts";
import {
  PROMPT_ATTACHMENT_MAX_ITEMS,
  maxTextAttachmentCharactersForBudget
} from "@writer/contracts/renderer";
import type {
  AgentApprovalMode,
  ChatMessage,
  ComposerReferenceOption,
  EditorTextReference
} from "../types/conversation";
import type { IconName } from "../types/workspace";
import type { ModelSelectOption } from "../utils/modelSelectOptions";
import type { ComposerReferenceTrigger } from "../utils/composerReferences";
import { agentTeamMemberReferences } from "../utils/agentTeamMemberReferences";
import { PROMPT_ATTACHMENT_ACCEPT } from "../utils/promptAttachments";
import { useConversationAttachments } from "../composables/useConversationAttachments";
import { useConversationComposer } from "../composables/useConversationComposer";
import { useAttachmentDrop } from "../composables/useAttachmentDrop";
import { countPendingEditReviews } from "../composables/agent-conversation/pending-review";
import { uiMessage } from "../ui-feedback";
import { useVoiceInput } from "../composables/useVoiceInput";
import { useComposerQueue } from "../composables/useComposerQueue";
import type { FollowUpQueueController } from "../composables/agent-conversation/follow-up-queue";
import { useSettingsStore } from "../stores/settingsStore";
import {
  consumePendingWorkspacePromptIntent,
  pendingWorkspacePromptIntent
} from "../stores/pendingWorkspacePromptIntent";
import AppIcon from "./AppIcon.vue";
import PromptAttachmentList from "./PromptAttachmentList.vue";
import AgentTeamModeSelect from "./AgentTeamModeSelect.vue";
import ContextCompactionButton from "./ContextCompactionButton.vue";
import ContextWindowIndicator from "./ContextWindowIndicator.vue";
import ConversationModelConfigSelect from "./ConversationModelConfigSelect.vue";
import PopupSelect from "./PopupSelect.vue";
import ComposerContextBar from "./ComposerContextBar.vue";
import ComposerMoreSettings from "./ComposerMoreSettings.vue";
import ComposerQueuedMessages from "./ComposerQueuedMessages.vue";
import VoiceInputBar from "./VoiceInputBar.vue";

const TaskPipelinePopover = defineAsyncComponent(
  () => import("./TaskPipelinePopover.vue")
);

const t = createScopedTranslator("components.conversationComposer");

const settingsStore = useSettingsStore();
const textAttachmentsTotalMaxCharacters = () =>
  maxTextAttachmentCharactersForBudget(
    settingsStore.generalSettings.contextCompaction.budgetTokens
  );
const composerStack = ref<HTMLDivElement>();
const referenceMenuMaxHeight = ref<number>();

const props = defineProps<{
  draft: string;
  responding: boolean;
  canSend: boolean;
  canSendAttachments: boolean;
  canStop: boolean;
  runtimeAvailable: boolean;
  currentSessionId: string;
  messages: ChatMessage[];
  messagesEmpty: boolean;
  bookTitle: string;
  stageLabel: string;
  stageIcon?: IconName | undefined;
  selectedModelId: string;
  selectedModel: ModelConfig | undefined;
  thinkingLevel: ThinkingLevel;
  temperature: number;
  approvalMode: AgentApprovalMode;
  agentTeamMode: AgentTeamRunMode;
  agentId:
    | WorkspaceAgentId
    | LongAgentId
    | AcademicAgentId
    | MysteryAgentId
    | undefined;
  agentWorkspaceType: AgentTeamWorkspaceType | undefined;
  agentBookId?: string | undefined;
  libraryDomain: LibraryAgentDomain | undefined;
  availableSkills: ComposerReferenceOption[];
  availableMaterials: ComposerReferenceOption[];
  editorReferences: EditorTextReference[];
  modelOptions: ModelSelectOption[];
  availableThinkingOptions: Array<{ value: ThinkingLevel; label: string }>;
  webSearchEnabled: boolean;
  webSearchAvailable: boolean;
  webSearchDisabledReason: string;
  showsTemperature: boolean;
  temperatureSelectOptions: Array<{ value: number; label: string }>;
  approvalOptions: Array<{
    value: AgentApprovalMode;
    label: string;
    description: string;
  }>;
  approvalModeIcon: IconName;
  /** Messages typed while the agent works; absent where queueing is off. */
  followUps?: FollowUpQueueController | undefined;
}>();

const emit = defineEmits<{
  "update:draft": [value: string];
  send: [attachments: UserPromptAttachment[]];
  stop: [];
  clearEditorReferences: [];
  removeEditorReference: [referenceId: string];
  locateEditorReference: [reference: EditorTextReference];
  selectModel: [modelId: string];
  selectThinking: [level: ThinkingLevel];
  toggleWebSearch: [enabled: boolean];
  selectTemperature: [temperature: number];
  selectApproval: [mode: AgentApprovalMode];
  selectAgentTeamMode: [mode: AgentTeamRunMode];
}>();

// `#` lists the bound team's members, and only while team mode is on.
const teamMemberOptions = computed(() =>
  props.agentTeamMode === "team" && props.agentWorkspaceType && props.agentId
    ? agentTeamMemberReferences(
        settingsStore.agentTeamCatalog,
        props.agentWorkspaceType,
        props.agentId,
        props.agentBookId
      )
    : null
);
const REFERENCE_TRIGGER_ICONS: Record<ComposerReferenceTrigger, IconName> = {
  "/": "sparkles",
  "@": "archive",
  "#": "brain"
};

const closeReferenceMenuHolder = { run() {} };
const {
  attachmentInput,
  pendingAttachments,
  readingAttachments,
  openAttachmentPicker,
  addAttachmentFiles,
  handleAttachmentChange,
  handleComposerPaste,
  removePendingAttachment
} = useConversationAttachments({
  currentSessionId: () => props.currentSessionId,
  closeReferenceMenu: () => closeReferenceMenuHolder.run(),
  textAttachmentMaxCharacters: () =>
    settingsStore.generalSettings.textAttachmentMaxCharacters,
  textAttachmentsTotalMaxCharacters
});
const {
  composerInput,
  activeReference,
  activeReferenceIndex,
  canSubmit,
  hasContent,
  referenceOptions,
  filteredReferenceOptions,
  referenceMenuTitle,
  referenceMenuHint,
  composerPlaceholder,
  updateActiveReference,
  handleInput,
  closeReferenceMenu,
  focusInput,
  selectReference,
  submitMessage,
  handleKeydown
} = useConversationComposer({
  draft: () => props.draft,
  canSend: () => props.canSend,
  canSendAttachments: () => props.canSendAttachments,
  responding: () => props.responding,
  canQueue: () => props.followUps?.canQueue.value ?? false,
  onSubmitBlocked: () => {
    if (blockedByReview.value) notifyReviewBlocked();
  },
  runtimeAvailable: () => props.runtimeAvailable,
  libraryDomain: () => props.libraryDomain,
  availableSkills: () => props.availableSkills,
  availableMaterials: () => props.availableMaterials,
  availableTeamMembers: () => teamMemberOptions.value,
  editorReferences: () => props.editorReferences,
  textAttachmentMaxCharacters: () =>
    settingsStore.generalSettings.textAttachmentMaxCharacters,
  textAttachmentsTotalMaxCharacters,
  contextCompactionBudgetTokens: () =>
    settingsStore.generalSettings.contextCompaction.budgetTokens,
  pendingAttachments,
  readingAttachments,
  emitDraft: (value) => emit("update:draft", value),
  emitSend: (attachments) => emit("send", attachments),
  emitQueue: (attachments) => props.followUps?.enqueue(attachments) ?? false,
  emitClearEditorReferences: () => emit("clearEditorReferences")
});
closeReferenceMenuHolder.run = closeReferenceMenu;
const pendingReviewCount = computed(() =>
  countPendingEditReviews(props.messages)
);
const blockedByReview = computed(
  () =>
    !props.responding &&
    !canSubmit.value &&
    hasContent.value &&
    pendingReviewCount.value > 0
);
const reviewBlockedText = computed(() =>
  t("reviewBlocksSend", { count: pendingReviewCount.value })
);
function notifyReviewBlocked(): void {
  uiMessage.warning(reviewBlockedText.value);
}
const {
  draggingFiles,
  handleDragEnter,
  handleDragOver,
  handleDragLeave,
  handleDrop
} = useAttachmentDrop({
  canReceive: () =>
    props.runtimeAvailable &&
    !readingAttachments.value &&
    !(props.responding && !props.followUps),
  addFiles: (files) => addAttachmentFiles(files),
  closeReferenceMenu
});

function updateReferenceMenuHeight(): void {
  if (!activeReference.value || !composerStack.value) return;
  const body = composerStack.value.closest(".conversation-body");
  const bodyTop = body?.getBoundingClientRect().top ?? 0;
  const stackTop = composerStack.value.getBoundingClientRect().top;
  referenceMenuMaxHeight.value = Math.max(
    96,
    Math.floor(stackTop - bodyTop - 16)
  );
}

watch(activeReference, (reference) => {
  if (reference) void nextTick(updateReferenceMenuHeight);
});

onMounted(() => {
  window.addEventListener("resize", updateReferenceMenuHeight);
  window.addEventListener("scroll", updateReferenceMenuHeight, true);
});

onUnmounted(() => {
  clearIntentHydrateTimer();
  window.removeEventListener("resize", updateReferenceMenuHeight);
  window.removeEventListener("scroll", updateReferenceMenuHeight, true);
});

const voice = useVoiceInput({
  sessionKey: () => props.currentSessionId,
  draft: () => props.draft,
  input: composerInput,
  updateDraft: (value) => emit("update:draft", value),
  canStart: () =>
    props.runtimeAvailable && !(props.responding && !props.followUps),
  canSend: () => canSubmit.value && props.runtimeAvailable,
  send: submitMessage
});

// Without a queue the composer keeps waiting for the run, as before.
const lockedWhileRunning = computed(() => props.responding && !props.followUps);
const queue = useComposerQueue({
  draft: () => props.draft,
  emitDraft: (value) => emit("update:draft", value),
  input: composerInput,
  pendingAttachments,
  take: (itemId) => props.followUps?.withdraw(itemId),
  tooManyAttachments: () => t("withdrawTooManyAttachments")
});

function startVoice(): void {
  closeReferenceMenu();
  void voice.start();
}

function editorReferenceTooltip(reference: EditorTextReference): string {
  const preview =
    reference.text.length > 1_000
      ? `${reference.text.slice(0, 1_000)}…`
      : reference.text;
  return t("valueLinesValueValueValue", {
    arg0: reference.documentPath.join(" / "),
    arg1: reference.startLine,
    arg2: reference.endLine,
    arg3: preview
  });
}
function handleApprovalChange(value: string | number): void {
  if (value === "request-approval" || value === "auto-approve")
    emit("selectApproval", value);
}

const taskPipelineOpen = ref(false);
const taskPipelineTrigger = ref<HTMLButtonElement | null>(null);
const taskPipelinePopover = ref<{
  cancelPipeline: (options?: { stopCurrentRun?: boolean }) => void;
} | null>(null);

const supportsTaskPipeline = computed(
  () =>
    !props.libraryDomain &&
    Boolean(props.agentBookId) &&
    (props.agentWorkspaceType === "long" ||
      props.agentWorkspaceType === "short" ||
      props.agentWorkspaceType === "script")
);

const shouldMountTaskPipeline = computed(
  () =>
    (supportsTaskPipeline.value && taskPipelineOpen.value) ||
    sharedTaskPipelineBadge.value.active
);

const isEnLocale = computed(() => locale.value.startsWith("en"));

const taskPipelineButtonLabel = computed(() => {
  const badge = sharedTaskPipelineBadge.value;
  if (badge.active && badge.label) return badge.label;
  return isEnLocale.value ? "Task pipeline" : "目标任务";
});

const taskPipelineButtonTitle = computed(() => {
  if (sharedTaskPipelineBadge.value.active) {
    return isEnLocale.value
      ? `${taskPipelineButtonLabel.value} · Click to inspect progress`
      : `${taskPipelineButtonLabel.value} · 点击查看进度或管理`;
  }
  return isEnLocale.value
    ? "Configure structured writing, de-AI review, and continuity pipeline"
    : "配置章纲、正文、审校去味与连续性归档目标任务流水线";
});

const taskPipelineStopLabel = computed(() =>
  isEnLocale.value ? "Stop task pipeline" : "停止后续目标任务"
);

function toggleTaskPipelinePopover(): void {
  closeReferenceMenu();
  taskPipelineOpen.value = !taskPipelineOpen.value;
}

function handleTaskPipelineStatusChange(payload: {
  active: boolean;
  status: "idle" | "running" | "waiting-approval";
  label: string;
}): void {
  sharedTaskPipelineBadge.value = payload;
}

function stopTaskPipelineQuick(): void {
  taskPipelinePopover.value?.cancelPipeline({ stopCurrentRun: false });
}

function handleStopGeneration(): void {
  if (sharedTaskPipelineBadge.value.active) {
    taskPipelinePopover.value?.cancelPipeline({ stopCurrentRun: false });
  }
  emit("stop");
}

watch(supportsTaskPipeline, (supported) => {
  if (!supported) taskPipelineOpen.value = false;
});

let intentHydrateTimer: ReturnType<typeof setTimeout> | undefined;
let hydratingIntentBackup: {
  key: string;
  expiresAt: number;
  draft: string;
  attachments: UserPromptAttachment[];
} | null = null;

function clearIntentHydrateTimer(): void {
  if (intentHydrateTimer !== undefined) {
    clearTimeout(intentHydrateTimer);
    intentHydrateTimer = undefined;
  }
}

function appendIntentAttachments(
  attachments: readonly UserPromptAttachment[]
): void {
  if (!attachments.length) return;
  const existingIds = new Set(pendingAttachments.value.map((item) => item.id));
  const next = attachments.filter((item) => !existingIds.has(item.id));
  if (next.length) {
    pendingAttachments.value = [...pendingAttachments.value, ...next].slice(
      0,
      PROMPT_ATTACHMENT_MAX_ITEMS
    );
  }
}

function consumeMatchingPromptIntent(allowUnhydrated: boolean): void {
  clearIntentHydrateTimer();
  const workspaceType = props.agentWorkspaceType;
  const bookId = props.agentBookId;
  const pending = pendingWorkspacePromptIntent.value;
  if (
    !workspaceType ||
    !bookId ||
    !pending ||
    pending.project.projectType !== workspaceType ||
    pending.project.projectId !== bookId
  ) {
    return;
  }
  const hydrated =
    Boolean(props.selectedModelId) ||
    props.modelOptions.length > 0 ||
    props.messages.length > 0;
  if (!hydrated && !allowUnhydrated) {
    intentHydrateTimer = setTimeout(() => {
      intentHydrateTimer = undefined;
      consumeMatchingPromptIntent(true);
    }, 40);
    return;
  }
  const intent = consumePendingWorkspacePromptIntent({
    projectType: pending.project.projectType,
    projectId: bookId
  });
  if (!intent) return;
  hydratingIntentBackup = !hydrated
    ? {
        key: `${workspaceType}:${bookId}`,
        expiresAt: Date.now() + 1_000,
        draft: intent.draft,
        attachments: intent.attachments ?? []
      }
    : null;
  emit("update:draft", intent.draft);
  if (intent.attachments?.length) appendIntentAttachments(intent.attachments);
  focusInput();
}

watch(
  [
    () => props.agentWorkspaceType,
    () => props.agentBookId,
    () => pendingWorkspacePromptIntent.value,
    () => Boolean(props.selectedModelId || props.modelOptions.length),
    () => props.currentSessionId
  ] as const,
  ([workspaceType, bookId, , hydrated]) => {
    const activeKey = `${workspaceType ?? ""}:${bookId ?? ""}`;
    if (hydratingIntentBackup) {
      if (
        activeKey !== hydratingIntentBackup.key ||
        Date.now() > hydratingIntentBackup.expiresAt
      ) {
        hydratingIntentBackup = null;
      } else {
        if (!props.draft && hydratingIntentBackup.draft) {
          emit("update:draft", hydratingIntentBackup.draft);
        }
        appendIntentAttachments(hydratingIntentBackup.attachments);
        if (hydrated) hydratingIntentBackup = null;
      }
    }
    consumeMatchingPromptIntent(false);
  },
  { immediate: true, flush: "post" }
);

defineExpose({ focusInput });
</script>

<template>
  <footer
    class="composer-wrap"
    @dragenter="handleDragEnter"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <div ref="composerStack" class="composer-stack">
      <div
        v-if="activeReference"
        id="composer-reference-menu"
        class="composer-reference-menu"
        role="listbox"
        :aria-label="referenceMenuTitle"
        :style="
          referenceMenuMaxHeight === undefined
            ? undefined
            : { maxHeight: `${referenceMenuMaxHeight}px` }
        "
      >
        <div class="composer-reference-heading">
          <span class="composer-reference-trigger">{{
            activeReference.trigger
          }}</span>
          <div>
            <strong>{{ referenceMenuTitle }}</strong>
            <span>{{ referenceMenuHint }}</span>
          </div>
          <kbd>Esc</kbd>
        </div>
        <div
          v-if="filteredReferenceOptions.length"
          class="composer-reference-options"
        >
          <button
            v-for="(option, index) in filteredReferenceOptions"
            :id="`composer-reference-option-${index}`"
            :key="option.id"
            type="button"
            role="option"
            :aria-selected="index === activeReferenceIndex"
            :class="{ 'is-selected': index === activeReferenceIndex }"
            @mouseenter="activeReferenceIndex = index"
            @mousedown.prevent="selectReference(option)"
          >
            <span class="composer-reference-icon">
              <AppIcon
                :name="REFERENCE_TRIGGER_ICONS[activeReference.trigger]"
                :size="17"
              />
            </span>
            <span class="composer-reference-copy">
              <strong>{{ option.label }}</strong>
              <small>{{ option.detail }}</small>
            </span>
            <span class="composer-reference-token">{{
              activeReference.trigger
            }}</span>
          </button>
        </div>
        <div v-else class="composer-reference-empty">
          {{
            referenceOptions.length
              ? t("noMatchingContent")
              : activeReference.trigger === "/"
                ? t("thisAgentHasNoAvailableSkills")
                : activeReference.trigger === "#"
                  ? t("thisTeamHasNoEnabledMembers")
                  : t("thisAgentHasNoAvailableMaterials")
          }}
        </div>
        <div class="composer-reference-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> {{ t("select") }}</span>
          <span><kbd>Enter</kbd> {{ t("insert") }}</span>
        </div>
      </div>

      <ComposerQueuedMessages
        v-if="followUps?.waitingItems.value.length"
        :items="followUps.waitingItems.value"
        :responding="responding"
        :has-pending-edit-review="followUps.reviewPending.value"
        :can-send-now="followUps.canSendNow.value"
        @withdraw="queue.withdraw"
        @send-now="followUps.sendNow"
      />
      <div class="composer" :class="{ 'is-disabled': lockedWhileRunning }">
        <ComposerContextBar
          v-if="messagesEmpty"
          :book-title="bookTitle"
          :stage-label="stageLabel"
          :stage-icon="stageIcon"
          :responding="responding"
        />
        <div
          class="composer-input-surface"
          :class="{ 'is-file-drag-over': draggingFiles }"
        >
          <div
            v-if="draggingFiles"
            class="composer-file-drop-hint"
            aria-hidden="true"
          >
            <AppIcon name="file" :size="20" />
            <span>{{ t("dropFilesToAttach") }}</span>
          </div>
          <input
            ref="attachmentInput"
            class="composer-file-input"
            type="file"
            multiple
            :accept="PROMPT_ATTACHMENT_ACCEPT"
            tabindex="-1"
            aria-hidden="true"
            @change="handleAttachmentChange"
          />
          <div
            v-if="editorReferences.length"
            class="composer-editor-reference-list"
            :aria-label="t('referencedManuscriptSelections')"
          >
            <div
              v-for="editorReference in editorReferences"
              :key="editorReference.id"
              class="composer-editor-reference"
            >
              <button
                class="composer-editor-reference-main"
                type="button"
                :title="editorReferenceTooltip(editorReference)"
                :aria-label="
                  t('goToValue', {
                    arg0: editorReference.label
                  })
                "
                @click="emit('locateEditorReference', editorReference)"
              >
                <AppIcon name="quote" :size="13" />
                <span>{{ editorReference.label }}</span>
              </button>
              <button
                class="composer-editor-reference-remove"
                type="button"
                :aria-label="
                  t('removeManuscriptReferenceValue', {
                    arg0: editorReference.label
                  })
                "
                @click="emit('removeEditorReference', editorReference.id)"
              >
                <AppIcon name="close" :size="11" />
              </button>
            </div>
          </div>
          <PromptAttachmentList
            :pending-attachments="pendingAttachments"
            :reading-attachments="readingAttachments"
            @remove="removePendingAttachment"
          />
          <textarea
            ref="composerInput"
            :value="draft"
            rows="1"
            :placeholder="composerPlaceholder"
            :aria-label="t('agentMessage')"
            aria-autocomplete="list"
            :aria-expanded="Boolean(activeReference)"
            :aria-controls="
              activeReference ? 'composer-reference-menu' : undefined
            "
            :aria-activedescendant="
              activeReference && filteredReferenceOptions.length
                ? `composer-reference-option-${activeReferenceIndex}`
                : undefined
            "
            :disabled="
              !runtimeAvailable || voice.active.value || lockedWhileRunning
            "
            @blur="closeReferenceMenu"
            @click="updateActiveReference($event.target as HTMLTextAreaElement)"
            @input="handleInput"
            @keydown="handleKeydown"
            @paste="handleComposerPaste"
          />
          <VoiceInputBar
            v-if="voice.active.value"
            :state="voice.state.value"
            :elapsed-ms="voice.elapsedMs.value"
            :levels="voice.levels.value"
            :send-disabled="!runtimeAvailable"
            @cancel="voice.cancel"
            @stop="voice.stop"
            @send="voice.stopAndSend"
            @retry="voice.retry"
          />
          <div v-else class="composer-toolbar">
            <div class="composer-tools">
              <button
                class="round-tool-button"
                type="button"
                :aria-label="t('uploadAttachment')"
                :title="t('uploadTXTMDPDFWordDocxOrImages')"
                :disabled="
                  !runtimeAvailable || readingAttachments || lockedWhileRunning
                "
                @click="openAttachmentPicker"
              >
                <AppIcon name="plus" :size="18" />
              </button>
              <ConversationModelConfigSelect
                :selected-model-id="selectedModelId"
                :model-options="modelOptions"
                :thinking-level="thinkingLevel"
                :thinking-options="availableThinkingOptions"
                :temperature="temperature"
                :temperature-options="temperatureSelectOptions"
                :shows-temperature="showsTemperature"
                :web-search-enabled="webSearchEnabled"
                :web-search-available="webSearchAvailable"
                :web-search-disabled-reason="webSearchDisabledReason"
                :responding="responding"
                @select-model="emit('selectModel', $event)"
                @select-thinking="emit('selectThinking', $event)"
                @select-temperature="emit('selectTemperature', $event)"
                @toggle-web-search="emit('toggleWebSearch', $event)"
              />
              <span
                v-if="supportsTaskPipeline"
                class="composer-task-pipeline-group"
                :class="{
                  'is-active': sharedTaskPipelineBadge.active,
                  'is-waiting':
                    sharedTaskPipelineBadge.status === 'waiting-approval',
                  'is-open': taskPipelineOpen
                }"
              >
                <button
                  ref="taskPipelineTrigger"
                  class="composer-task-pipeline-btn"
                  type="button"
                  aria-haspopup="dialog"
                  :aria-expanded="taskPipelineOpen"
                  :aria-label="taskPipelineButtonLabel"
                  :title="taskPipelineButtonTitle"
                  :disabled="
                    !runtimeAvailable && !sharedTaskPipelineBadge.active
                  "
                  @click="toggleTaskPipelinePopover"
                >
                  <span
                    v-if="sharedTaskPipelineBadge.active"
                    class="composer-task-pipeline-dot"
                    aria-hidden="true"
                  />
                  <AppIcon v-else name="wand" :size="14" />
                  <span class="composer-task-pipeline-label">{{
                    taskPipelineButtonLabel
                  }}</span>
                </button>
                <button
                  v-if="sharedTaskPipelineBadge.active"
                  class="composer-task-pipeline-stop"
                  type="button"
                  :aria-label="taskPipelineStopLabel"
                  :title="taskPipelineStopLabel"
                  @click.stop="stopTaskPipelineQuick"
                >
                  <AppIcon name="close" :size="12" />
                </button>
              </span>
            </div>
            <div class="composer-actions">
              <ComposerMoreSettings>
                <ContextWindowIndicator
                  v-if="settingsStore.generalSettings.showContextUsage"
                  :messages="messages"
                  :model="selectedModel"
                />
                <ContextCompactionButton
                  v-if="
                    settingsStore.generalSettings.contextCompaction
                      .showManualButton && !messagesEmpty
                  "
                  :session-id="currentSessionId"
                  :disabled="responding"
                />
                <AgentTeamModeSelect
                  v-if="agentWorkspaceType && agentId"
                  :model-value="agentTeamMode"
                  :workspace-type="agentWorkspaceType"
                  :parent-agent-id="agentId"
                  :book-id="agentBookId"
                  @update:model-value="emit('selectAgentTeamMode', $event)"
                />
                <PopupSelect
                  :model-value="approvalMode"
                  :options="approvalOptions"
                  :accessible-label="t('selectManuscriptEditingPermission')"
                  variant="compact"
                  align="end"
                  :menu-min-width="300"
                  @update:model-value="handleApprovalChange"
                >
                  <template #prefix
                    ><AppIcon :name="approvalModeIcon" :size="14"
                  /></template>
                </PopupSelect>
              </ComposerMoreSettings>
              <button
                class="round-tool-button"
                type="button"
                :aria-label="t('voiceInput')"
                :title="t('voiceInput')"
                :disabled="!runtimeAvailable || lockedWhileRunning"
                @click="startVoice"
              >
                <AppIcon name="mic" :size="18" />
              </button>
              <button
                v-if="!responding || (followUps && hasContent)"
                class="send-button"
                type="button"
                :class="{ 'is-blocked': blockedByReview }"
                :aria-label="responding ? t('queueMessage') : t('sendMessage')"
                :aria-disabled="!canSubmit"
                :title="
                  blockedByReview
                    ? reviewBlockedText
                    : responding
                      ? t('queueMessage')
                      : undefined
                "
                :disabled="!canSubmit && !blockedByReview"
                @click="
                  blockedByReview ? notifyReviewBlocked() : submitMessage()
                "
              >
                <AppIcon name="arrow-up" :size="18" />
              </button>
              <button
                v-else
                class="send-button stop-button"
                type="button"
                :aria-label="t('stopGeneration')"
                :title="t('stopGeneration')"
                :disabled="!canStop"
                @click="handleStopGeneration"
              >
                <AppIcon name="stop" :size="15" />
              </button>
            </div>
          </div>
          <TaskPipelinePopover
            v-if="shouldMountTaskPipeline"
            ref="taskPipelinePopover"
            v-model:open="taskPipelineOpen"
            :anchor-el="taskPipelineTrigger"
            :draft="draft"
            :responding="responding"
            :can-send="canSend"
            :runtime-available="runtimeAvailable"
            :current-session-id="currentSessionId"
            :messages="messages"
            :book-title="bookTitle"
            :approval-mode="approvalMode"
            :agent-team-mode="agentTeamMode"
            :agent-id="agentId"
            :agent-workspace-type="agentWorkspaceType"
            :agent-book-id="agentBookId"
            @update:draft="emit('update:draft', $event)"
            @send="emit('send', $event)"
            @stop="emit('stop')"
            @select-approval="emit('selectApproval', $event)"
            @select-agent-team-mode="emit('selectAgentTeamMode', $event)"
            @status-change="handleTaskPipelineStatusChange"
            @return-focus="taskPipelineTrigger?.focus()"
          />
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.composer-task-pipeline-group {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  min-width: 0;
  max-width: min(16rem, 100%);
  height: 28px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.composer-task-pipeline-group.is-active {
  flex: 0 1 auto;
  min-width: 4.5rem;
}

.composer-task-pipeline-group:hover,
.composer-task-pipeline-group.is-open {
  border-color: var(--theme-line);
  background: var(--surface-hover);
  color: var(--text-primary);
}

.composer-task-pipeline-group.is-active {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--theme-line));
  background: var(--accent-soft);
  color: var(--text-primary);
}

.composer-task-pipeline-group.is-waiting {
  border-color: color-mix(in srgb, var(--warning) 42%, var(--theme-line));
  background: color-mix(in srgb, var(--warning) 12%, var(--surface-main));
}

.composer-task-pipeline-btn {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  height: 100%;
  gap: 5px;
  padding: 0 9px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.785714rem;
  font-weight: 560;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
}

.composer-task-pipeline-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.composer-task-pipeline-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer-task-pipeline-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--accent);
}

.composer-task-pipeline-group.is-waiting .composer-task-pipeline-dot {
  background: var(--warning);
}

.composer-task-pipeline-stop {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 22px;
  height: 22px;
  margin-right: 3px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.composer-task-pipeline-stop:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}
</style>
