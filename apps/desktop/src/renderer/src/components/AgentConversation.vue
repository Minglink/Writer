<script setup lang="ts">
import type { IconName } from "../types/workspace";
import { createScopedTranslator, locale } from "../i18n";
import { computed, inject, onMounted, ref } from "vue";
import {
  activeCloudExpert,
  ensureActiveCloudExpertHydrated,
  expertMarketAllowLocalUpstream,
  setActiveCloudExpertById
} from "../stores/activeCloudExpert";
import {
  canRouteRuntimeThroughCloudExpert,
  isCloudExpertCompatibleWithWorkspace,
  isSubscriptionModel,
  type AcademicAgentId,
  type AgentTeamRunMode,
  type AgentTeamWorkspaceType,
  type AgentUserInputAnswer,
  type AgentUserInputRequestedPayload,
  type LibraryAgentDomain,
  type LibraryAgentSkill,
  type LongAgentId,
  type LongWorkspaceIndexSnapshot,
  type ModelConfig,
  type MysteryAgentId,
  type WorkspaceAgentId,
  type ThinkingLevel,
  type UserPromptAttachment
} from "@writer/contracts";
import { mysteryLabels } from "../features/mystery/mysterySharedLabels";
import { resolveAgentWelcome } from "../data/agentWelcome";
import { useConversationTextReferences } from "../composables/useConversationTextReferences";
import type { LongWorkspaceProposalItem } from "../composables/useLongWorkspaceProposals";
import type { FollowUpQueueController } from "../composables/agent-conversation/follow-up-queue";
import type { WriteApprovalItem } from "../composables/agent-conversation/write-approval";
import type {
  AgentApprovalMode,
  ChatMessage,
  ComposerReferenceOption,
  ConversationHistoryItem,
  ConversationMessageRewriteRequest,
  EditorTextReference
} from "../types/conversation";
import { uiMessage } from "../ui-feedback";
import { useConversationScrollFollow } from "../composables/useConversationScrollFollow";
import { useConversationModelOptions } from "../composables/useConversationModelOptions";
import { useWebSearchStatusStore } from "../stores/webSearchStatus";
import { useConversationTurnNavigator } from "../composables/useConversationTurnNavigator";
import AppIcon from "./AppIcon.vue";
import ConversationHistoryMenu from "./ConversationHistoryMenu.vue";
import AgentActivityFloatPanel from "./AgentActivityFloatPanel.vue";
import AgentUserInputCard from "./AgentUserInputCard.vue";
import AgentWriteApprovalCard from "./AgentWriteApprovalCard.vue";
import SubagentDrawPickerCard from "./SubagentDrawPickerCard.vue";
import ConversationComposer from "./ConversationComposer.vue";
import ConversationMessageList from "./ConversationMessageList.vue";
import ConversationTurnNavigator from "./ConversationTurnNavigator.vue";
import { AGENT_ACTIVITY_CONTEXT_KEY } from "../composables/agentActivityContext";
import { workspaceWebSearchDisabledReason } from "../composables/agent-conversation/web-search";
import { academicTreeT } from "./academic/academicTreeLabels";

const t = createScopedTranslator("components.agentConversation");
onMounted(() => ensureActiveCloudExpertHydrated());

const props = withDefaults(
  defineProps<{
    messages: ChatMessage[];
    conversationHistory: ConversationHistoryItem[];
    currentSessionId: string;
    draft: string;
    responding: boolean;
    canSend: boolean;
    canSendAttachments: boolean;
    canRewriteHistory?: boolean;
    submitEditedMessage?:
      | ((request: ConversationMessageRewriteRequest) => Promise<boolean>)
      | undefined;
    canStop: boolean;
    followUps?: FollowUpQueueController | undefined;
    runtimeAvailable: boolean;
    deferHistoryRendering?: boolean;
    models: ModelConfig[];
    selectedModelId: string;
    thinkingLevel: ThinkingLevel;
    webSearchEnabled: boolean;
    temperature: number;
    approvalMode: AgentApprovalMode;
    agentTeamMode: AgentTeamRunMode;
    contextTitle: string;
    bookTitle: string;
    stageLabel: string;
    stageIcon?: IconName | undefined;
    agentLabel: string;
    agentId:
      | WorkspaceAgentId
      | LongAgentId
      | AcademicAgentId
      | MysteryAgentId
      | undefined;
    agentWorkspaceType?: AgentTeamWorkspaceType;
    agentBookId?: string | undefined;
    allowLiveEditReview?: boolean;
    libraryDomain: LibraryAgentDomain | undefined;
    librarySkills: readonly Pick<LibraryAgentSkill, "name">[] | undefined;
    welcomeShortcuts?: readonly [string, string, string] | undefined;
    availableSkills: ComposerReferenceOption[];
    availableMaterials: ComposerReferenceOption[];
    editorReferences: EditorTextReference[];
    longProposalItems?: LongWorkspaceProposalItem[];
    longWorkspaceIndex?: LongWorkspaceIndexSnapshot | null;
    leftCollapsed: boolean;
    rightCollapsed: boolean;
    rightPane?: boolean;
    userInputRequest?: AgentUserInputRequestedPayload | null;
    userInputSubmitting?: boolean;
    /** Proposals a paused user-review run waits for. */
    writeApprovalItems?: WriteApprovalItem[] | null;
    writeApprovalSubmitFailed?: boolean;
  }>(),
  {
    allowLiveEditReview: false,
    deferHistoryRendering: true,
    canRewriteHistory: false,
    longProposalItems: () => [],
    longWorkspaceIndex: null,
    rightPane: false,
    userInputRequest: null,
    userInputSubmitting: false,
    writeApprovalItems: null,
    writeApprovalSubmitFailed: false
  }
);

const agentActivity = inject(AGENT_ACTIVITY_CONTEXT_KEY, null);
const conversationTitle = computed(() => {
  if (props.libraryDomain || !props.agentWorkspaceType) return props.agentLabel;
  const workspaceLabels = {
    short: t("shortStory"),
    script: t("screenplay"),
    long: t("novel"),
    academic: academicTreeT("academicWork"),
    mystery: mysteryLabels("murderMystery")
  };
  return `${workspaceLabels[props.agentWorkspaceType]} · ${props.bookTitle}`;
});
const agentActivityItems = computed(() => agentActivity?.items.value ?? []);
const agentActivityCollapsed = computed(
  () => agentActivity?.collapsed.value ?? false
);
const agentActivityToggle = ref<HTMLButtonElement>();

function selectAgentActivity(conversationKey: string): void {
  void agentActivity?.selectActivity(conversationKey);
}

function collapseAgentActivity(): void {
  if (agentActivity && !agentActivity.collapsed.value)
    agentActivity.toggleCollapsed();
}

const emit = defineEmits<{
  "update:draft": [value: string];
  clearEditorReferences: [];
  removeEditorReference: [referenceId: string];
  locateEditorReference: [reference: EditorTextReference];
  newConversation: [];
  selectConversation: [sessionId: string];
  send: [attachments: UserPromptAttachment[]];
  stop: [];
  suggestion: [value: string];
  toggleLeft: [];
  toggleRight: [];
  selectModel: [modelId: string];
  selectThinking: [level: ThinkingLevel];
  toggleWebSearch: [enabled: boolean];
  selectTemperature: [temperature: number];
  selectApproval: [mode: AgentApprovalMode];
  selectAgentTeamMode: [mode: AgentTeamRunMode];
  reviewEdit: [
    payload: {
      runId: string;
      proposalId: string;
      decision: "accept" | "reject";
    }
  ];
  locateEditProposal: [payload: { runId: string; proposalId: string }];
  discardEditProposal: [payload: { runId: string; proposalId: string }];
  approveLongProposal: [eventId: string];
  rejectLongProposal: [eventId: string];
  retryLongProposalPreview: [eventId: string];
  locateLongProposal: [eventId: string];
  submitUserInput: [answers: AgentUserInputAnswer[]];
  retryWriteApproval: [];
}>();

// A paused run only resumes after its proposals are reviewed, so they stay
// reviewable although the reply is still streaming.
const waitingForWriteApproval = computed(
  () => props.userInputRequest?.source === "write_approval"
);

const scrollToLatestLabel = computed(() =>
  locale.value === "en-US" ? "Scroll to latest message" : "回到最新消息"
);

const messageList = ref<HTMLElement>();

const {
  scroller,
  followsConversationTail,
  lockConversationTailForCurrentResponse,
  scrollToConversationTail,
  handleConversationWheel,
  handleConversationScroll
} = useConversationScrollFollow({
  messages: () => props.messages,
  responding: () => props.responding,
  currentSessionId: () => props.currentSessionId,
  longProposalItems: () => props.longProposalItems,
  pendingMessageIds: () =>
    props.followUps?.sentItems.value.map((item) => item.id) ?? [],
  contentElement: messageList,
  onScroll: () => scheduleActiveConversationTurnUpdate()
});

function setConversationScroller(element: unknown): void {
  scroller.value = element instanceof HTMLElement ? element : undefined;
}

function setConversationMessageList(element: unknown): void {
  messageList.value = element instanceof HTMLElement ? element : undefined;
}
const {
  composerReferences,
  insertConversationReference,
  clearComposerReferences,
  removeComposerReference,
  locateComposerReference: locateComposerReferenceInternal
} = useConversationTextReferences({
  sessionId: () => props.currentSessionId,
  externalReferences: () => props.editorReferences,
  messageList,
  clearExternalReferences: () => emit("clearEditorReferences"),
  removeExternalReference: (referenceId) =>
    emit("removeEditorReference", referenceId),
  locateExternalReference: (reference) =>
    emit("locateEditorReference", reference),
  notifications: uiMessage
});

function locateComposerReference(reference: EditorTextReference): void {
  if (reference.source === "conversation") {
    lockConversationTailForCurrentResponse();
  }
  locateComposerReferenceInternal(reference);
}
const {
  activeTurnId: activeConversationTurnId,
  scheduleActiveTurnUpdate: scheduleActiveConversationTurnUpdate,
  scrollToTurn: scrollToConversationTurn,
  turns: conversationTurns
} = useConversationTurnNavigator({
  messages: () => props.messages,
  currentSessionId: () => props.currentSessionId,
  scroller,
  messageList,
  followsTail: () => followsConversationTail.value,
  beforeNavigate: () => {
    lockConversationTailForCurrentResponse();
    followsConversationTail.value = false;
  }
});

const composer = ref<{ focusInput: () => void }>();
const welcomeContent = computed(() =>
  resolveAgentWelcome(
    props.agentId,
    props.libraryDomain,
    props.librarySkills,
    props.welcomeShortcuts,
    props.agentWorkspaceType
  )
);

function applySuggestion(value: string): void {
  emit("suggestion", value);
  composer.value?.focusInput();
}

// Search can be switched on only while the settings let a run search.
const webSearchStatus = useWebSearchStatusStore();
void webSearchStatus.ensureLoaded();
const webSearchAvailable = computed(() => webSearchStatus.usable);

const {
  selectedModel,
  availableThinkingOptions,
  modelOptions,
  showsTemperature,
  temperatureSelectOptions,
  approvalOptions,
  approvalModeIcon
} = useConversationModelOptions(props);

const cloudExpertRoutingState = computed<
  "active" | "workspace-mismatch" | "local-bypass"
>(() => {
  const expert = activeCloudExpert.value;
  if (!expert) return "active";
  if (
    !isCloudExpertCompatibleWithWorkspace(
      expert.workspaceType,
      props.agentWorkspaceType
    )
  ) {
    return "workspace-mismatch";
  }
  const model = selectedModel.value;
  if (!model) return "active";
  if (
    isSubscriptionModel(model) ||
    !canRouteRuntimeThroughCloudExpert(
      {
        provider: model.provider,
        baseUrl: model.baseUrl,
        apiKey: model.hasApiKey ? "present" : ""
      },
      { allowLocalUpstream: expertMarketAllowLocalUpstream.value }
    )
  ) {
    return "local-bypass";
  }
  return "active";
});

const cloudExpertPillTooltip = computed(() => {
  const isEn = locale.value.startsWith("en");
  if (cloudExpertRoutingState.value === "workspace-mismatch") {
    return isEn
      ? "Genre mismatch with current workspace; bypassed automatically · Click to unpin"
      : "专家文体与当前创作空间不匹配，已自动回退本地智能体 · 点击卸下";
  }
  if (cloudExpertRoutingState.value === "local-bypass") {
    return isEn
      ? "Local or subscription model active; running locally · Click to unpin"
      : "当前模型为本地直连或免 Key 订阅，已自动走本地通道 · 点击卸下";
  }
  return t("unpinCloudExpert");
});
</script>

<template>
  <main class="conversation-pane" :aria-label="t('agentConversation')">
    <header class="conversation-header">
      <div class="conversation-heading-start">
        <button
          v-if="leftCollapsed"
          class="icon-button"
          type="button"
          :aria-label="t('expandSidebar')"
          @click="emit('toggleLeft')"
        >
          <AppIcon name="panel-left" :size="18" />
        </button>
        <button
          v-if="agentActivity"
          ref="agentActivityToggle"
          class="icon-button agent-activity-toggle"
          :class="{ 'is-collapsed': agentActivityCollapsed }"
          type="button"
          :aria-label="
            agentActivityCollapsed
              ? t('expandAgentActivityList')
              : t('collapseAgentActivityList')
          "
          :aria-expanded="!agentActivityCollapsed"
          aria-controls="agent-activity-panel"
          @click="agentActivity.toggleCollapsed()"
        >
          <AppIcon
            class="agent-activity-toggle-icon"
            name="panel-top"
            :size="18"
          />
          <span
            v-if="agentActivityCollapsed && agentActivityItems.length"
            class="agent-activity-toggle-badge"
            aria-hidden="true"
          >
            {{ Math.min(agentActivityItems.length, 9)
            }}{{ agentActivityItems.length > 9 ? "+" : "" }}
          </span>
        </button>
        <div>
          <strong class="conversation-title" :title="conversationTitle">{{
            conversationTitle
          }}</strong>
          <span
            v-if="libraryDomain || !agentWorkspaceType"
            class="context-caption"
            >{{ contextTitle }}</span
          >
        </div>
      </div>
      <div class="conversation-header-actions">
        <button
          v-if="!libraryDomain && activeCloudExpert"
          type="button"
          class="cloud-expert-active-pill"
          :class="{ 'is-paused': cloudExpertRoutingState !== 'active' }"
          :title="cloudExpertPillTooltip"
          @click="setActiveCloudExpertById(null)"
        >
          <span class="cloud-expert-dot" />
          <span class="cloud-expert-name">{{
            activeCloudExpert.expertTitle
          }}</span>
          <span aria-hidden="true">×</span>
        </button>
        <ConversationHistoryMenu
          :conversation-history="conversationHistory"
          :current-session-id="currentSessionId"
          :responding="responding"
          :book-scoped="Boolean(agentWorkspaceType)"
          @select-conversation="emit('selectConversation', $event)"
        />
        <button
          class="header-text-button"
          type="button"
          @click="emit('newConversation')"
        >
          <AppIcon name="plus" :size="16" />
          {{ t("newConversation") }}
        </button>
        <button
          v-if="rightCollapsed && !rightPane"
          class="icon-button"
          type="button"
          :aria-label="t('expandTextPane')"
          @click="emit('toggleRight')"
        >
          <AppIcon name="panel-right" :size="18" />
        </button>
        <button
          v-if="rightPane"
          class="icon-button"
          type="button"
          :aria-label="t('collapseAgentPane')"
          @click="emit('toggleRight')"
        >
          <AppIcon name="panel-right" :size="18" />
        </button>
      </div>
    </header>

    <div
      class="conversation-body"
      :class="{
        'is-welcome':
          messages.length === 0 && !userInputRequest && !$slots.review
      }"
    >
      <div class="conversation-scroll-shell">
        <AgentActivityFloatPanel
          v-if="agentActivity && !agentActivityCollapsed"
          id="agent-activity-panel"
          :items="agentActivityItems"
          :toggle-button="agentActivityToggle"
          @select="selectAgentActivity"
          @dismiss="collapseAgentActivity"
        />
        <ConversationMessageList
          :messages="messages"
          :responding="responding"
          :conversation-session-id="currentSessionId"
          :runtime-available="runtimeAvailable"
          :defer-history-rendering="deferHistoryRendering"
          :can-rewrite-history="canRewriteHistory"
          :submit-edited-message="submitEditedMessage"
          :allow-live-edit-review="
            allowLiveEditReview || waitingForWriteApproval
          "
          :long-proposal-items="longProposalItems"
          :long-workspace-index="longWorkspaceIndex"
          :pending-messages="followUps?.sentItems.value"
          :welcome-content="welcomeContent"
          :show-welcome-details="!agentWorkspaceType"
          :handle-conversation-wheel="handleConversationWheel"
          :handle-conversation-scroll="handleConversationScroll"
          :set-scroller="setConversationScroller"
          :set-message-list="setConversationMessageList"
          @suggestion="applySuggestion"
          @review-edit="emit('reviewEdit', $event)"
          @locate-edit-proposal="emit('locateEditProposal', $event)"
          @discard-edit-proposal="emit('discardEditProposal', $event)"
          @approve-long-proposal="emit('approveLongProposal', $event)"
          @reject-long-proposal="emit('rejectLongProposal', $event)"
          @retry-long-proposal-preview="
            emit('retryLongProposalPreview', $event)
          "
          @locate-long-proposal="emit('locateLongProposal', $event)"
          @insert-selection="insertConversationReference"
        >
          <template v-if="$slots.empty" #empty><slot name="empty" /></template>
          <template v-if="$slots.review" #review
            ><slot name="review"
          /></template>
        </ConversationMessageList>

        <ConversationTurnNavigator
          v-if="conversationTurns.length"
          :turns="conversationTurns"
          :active-turn-id="activeConversationTurnId"
          @select="scrollToConversationTurn"
        />

        <button
          v-if="messages.length > 0 && !followsConversationTail"
          type="button"
          class="conversation-scroll-to-bottom"
          :aria-label="scrollToLatestLabel"
          :title="scrollToLatestLabel"
          @click="scrollToConversationTail"
        >
          <AppIcon
            class="conversation-scroll-to-bottom-icon"
            name="chevron"
            :size="15"
          />
        </button>
      </div>

      <footer v-if="userInputRequest" class="composer-wrap">
        <div class="composer-stack">
          <AgentWriteApprovalCard
            v-if="waitingForWriteApproval"
            :items="writeApprovalItems"
            :submitting="userInputSubmitting"
            :submit-failed="writeApprovalSubmitFailed"
            @review-edit="emit('reviewEdit', $event)"
            @stop="emit('stop')"
            @retry="emit('retryWriteApproval')"
          />
          <SubagentDrawPickerCard
            v-else-if="userInputRequest.draw"
            :request="{ ...userInputRequest, draw: userInputRequest.draw }"
            :submitting="userInputSubmitting"
            :messages="messages"
            @submit="emit('submitUserInput', $event)"
          />
          <AgentUserInputCard
            v-else
            :request="userInputRequest"
            :submitting="userInputSubmitting"
            @submit="emit('submitUserInput', $event)"
          />
        </div>
      </footer>

      <ConversationComposer
        v-else
        ref="composer"
        :draft="draft"
        :responding="responding"
        :can-send="canSend"
        :can-send-attachments="canSendAttachments"
        :can-stop="canStop"
        :follow-ups="followUps"
        :runtime-available="runtimeAvailable"
        :current-session-id="currentSessionId"
        :messages="messages"
        :messages-empty="messages.length === 0 && !$slots.review"
        :book-title="bookTitle"
        :stage-label="stageLabel"
        :stage-icon="stageIcon"
        :selected-model-id="selectedModelId"
        :selected-model="selectedModel"
        :thinking-level="thinkingLevel"
        :web-search-enabled="webSearchEnabled"
        :web-search-available="webSearchAvailable"
        :web-search-disabled-reason="workspaceWebSearchDisabledReason()"
        :temperature="temperature"
        :approval-mode="approvalMode"
        :agent-team-mode="agentTeamMode"
        :agent-id="agentId"
        :agent-workspace-type="agentWorkspaceType"
        :agent-book-id="agentBookId"
        :library-domain="libraryDomain"
        :available-skills="availableSkills"
        :available-materials="availableMaterials"
        :editor-references="composerReferences"
        :model-options="modelOptions"
        :available-thinking-options="availableThinkingOptions"
        :shows-temperature="showsTemperature"
        :temperature-select-options="temperatureSelectOptions"
        :approval-options="approvalOptions"
        :approval-mode-icon="approvalModeIcon"
        @update:draft="emit('update:draft', $event)"
        @send="emit('send', $event)"
        @stop="emit('stop')"
        @clear-editor-references="clearComposerReferences"
        @remove-editor-reference="removeComposerReference"
        @locate-editor-reference="locateComposerReference"
        @select-model="emit('selectModel', $event)"
        @select-thinking="emit('selectThinking', $event)"
        @toggle-web-search="emit('toggleWebSearch', $event)"
        @select-temperature="emit('selectTemperature', $event)"
        @select-approval="emit('selectApproval', $event)"
        @select-agent-team-mode="emit('selectAgentTeamMode', $event)"
      />
    </div>
  </main>
</template>

<style scoped>
.conversation-pane {
  grid-template-rows: 50px minmax(0, 1fr);
}

html[data-platform="darwin"] .conversation-pane {
  grid-template-rows: 52px minmax(0, 1fr);
}

.conversation-body {
  position: relative;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.conversation-body.is-welcome {
  grid-template-rows: minmax(0, 1fr) auto;
  overflow: hidden;
}

.is-welcome .conversation-scroll-shell {
  position: relative;
  align-self: stretch;
  min-height: 0;
  width: 100%;
  overflow: hidden;
}

.is-welcome :deep(.conversation-scroll) {
  height: 100%;
  overflow-y: auto;
}

.is-welcome :deep(.conversation-empty) {
  min-height: 100%;
  padding: 28px 0 20px;
}

.is-welcome :deep(.composer-wrap) {
  width: 100%;
  padding-top: 8px;
  padding-bottom: 14px;
  background: var(--surface-main);
  border-top: 1px solid var(--theme-line-soft);
}

.is-welcome :deep(.composer textarea) {
  min-height: 74px;
}

.conversation-heading-start .conversation-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversation-header-actions {
  flex-shrink: 0;
}

.cloud-expert-active-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 170px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--theme-line));
  background: var(--accent-soft);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.75rem;
  cursor: pointer;
}

.cloud-expert-active-pill.is-paused {
  border-style: dashed;
  border-color: var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-secondary);
}

.cloud-expert-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}

.cloud-expert-active-pill.is-paused .cloud-expert-dot {
  background: var(--warning);
}

.cloud-expert-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
