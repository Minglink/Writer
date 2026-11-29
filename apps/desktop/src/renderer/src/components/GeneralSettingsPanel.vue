<script setup lang="ts">
import type {
  AppLanguage,
  GeneralPermissionMode,
  WorkspacePaneLayout
} from "@writer/contracts";
import { computed, nextTick } from "vue";
import { createScopedTranslator } from "../i18n";
import { getProjectLinkItems } from "../utils/projectLinks";
import AppIcon from "./AppIcon.vue";
import PopupSelect from "./PopupSelect.vue";

const t = createScopedTranslator("foundation");
const primaryPromoLinks = computed(() =>
  getProjectLinkItems(false).filter((item) => item.primary)
);
const secondaryPromoLinks = computed(() =>
  getProjectLinkItems(true).filter((item) => !item.primary)
);

const props = defineProps<{
  permissionMode: GeneralPermissionMode;
  autoSaveEnabled: boolean;
  versionHistoryEnabled: boolean;
  language: AppLanguage;
  showInMenuBar: boolean;
  taskNotification: boolean;
  useNetworkProxy: boolean;
  workspacePaneLayout: WorkspacePaneLayout;
}>();

const emit = defineEmits<{
  updatePermissionMode: [mode: GeneralPermissionMode];
  updateAutoSave: [enabled: boolean];
  updateVersionHistoryEnabled: [enabled: boolean];
  updateLanguage: [language: AppLanguage];
  updateShowInMenuBar: [enabled: boolean];
  updateTaskNotification: [enabled: boolean];
  updateUseNetworkProxy: [enabled: boolean];
  updateWorkspacePaneLayout: [layout: WorkspacePaneLayout];
}>();

function updateVersionHistory(event: Event): void {
  const input = event.target as HTMLInputElement;
  emit("updateVersionHistoryEnabled", input.checked);
  void nextTick(() => {
    input.checked = props.versionHistoryEnabled;
  });
}

const languageOptions = computed<Array<{ value: AppLanguage; label: string }>>(
  () => [
    { value: "auto", label: t("systemLanguage") },
    { value: "zh-CN", label: t("simplifiedChinese") },
    { value: "en-US", label: t("english") }
  ]
);
const workspacePaneLayoutOptions = computed<
  Array<{
    value: WorkspacePaneLayout;
    label: string;
  }>
>(() => [
  { value: "agent-editor", label: t("agentFirst") },
  { value: "editor-agent", label: t("editorFirst") }
]);
</script>

<template>
  <section class="settings-group">
    <h2 class="settings-group-title">{{ t("permissions") }}</h2>
    <div
      class="settings-card"
      role="radiogroup"
      :aria-label="t('approvalLabel')"
    >
      <label class="settings-item">
        <span class="settings-item-text"
          ><strong>{{ t("requestApproval") }}</strong
          ><small>{{ t("requestApprovalDescription") }}</small></span
        >
        <span class="settings-toggle"
          ><input
            type="radio"
            name="general-permission-mode"
            :checked="permissionMode === 'request-approval'"
            :aria-label="t('requestApproval')"
            @change="emit('updatePermissionMode', 'request-approval')"
        /></span>
      </label>
      <label class="settings-item">
        <span class="settings-item-text"
          ><strong>{{ t("autoApproval") }}</strong
          ><small>{{ t("autoApprovalDescription") }}</small></span
        >
        <span class="settings-toggle"
          ><input
            type="radio"
            name="general-permission-mode"
            :checked="permissionMode === 'auto-approve'"
            :aria-label="t('autoApproval')"
            @change="emit('updatePermissionMode', 'auto-approve')"
        /></span>
      </label>
    </div>

    <h2 class="settings-group-title">{{ t("general") }}</h2>
    <div class="settings-card">
      <label class="settings-item">
        <span class="settings-item-text"
          ><strong>{{ t("autoSave") }}</strong
          ><small>{{ t("autoSaveDescription") }}</small></span
        >
        <span class="settings-toggle"
          ><input
            type="checkbox"
            :checked="autoSaveEnabled"
            @change="
              emit(
                'updateAutoSave',
                ($event.target as HTMLInputElement).checked
              )
            "
        /></span>
      </label>
      <div class="settings-item settings-select-item">
        <span class="settings-item-text"
          ><strong>{{ t("layout") }}</strong
          ><small>{{ t("layoutDescription") }}</small></span
        >
        <PopupSelect
          class="general-select-control"
          :model-value="workspacePaneLayout"
          :options="workspacePaneLayoutOptions"
          :accessible-label="t('layoutLabel')"
          align="end"
          :menu-min-width="238"
          @update:model-value="
            emit(
              'updateWorkspacePaneLayout',
              String($event) as WorkspacePaneLayout
            )
          "
        />
      </div>
      <div class="settings-item settings-select-item">
        <span class="settings-item-text"
          ><strong>{{ t("language") }}</strong
          ><small>{{ t("languageDescription") }}</small></span
        >
        <PopupSelect
          class="general-select-control"
          :model-value="language"
          :options="languageOptions"
          :accessible-label="t('languageLabel')"
          align="end"
          :menu-min-width="210"
          @update:model-value="
            emit('updateLanguage', String($event) as AppLanguage)
          "
        />
      </div>
      <label class="settings-item"
        ><span class="settings-item-text"
          ><strong>{{ t("menuBar") }}</strong
          ><small>{{ t("menuBarDescription") }}</small></span
        ><span class="settings-toggle"
          ><input
            type="checkbox"
            :checked="showInMenuBar"
            @change="
              emit(
                'updateShowInMenuBar',
                ($event.target as HTMLInputElement).checked
              )
            " /></span
      ></label>
      <label class="settings-item"
        ><span class="settings-item-text"
          ><strong>{{ t("taskNotification") }}</strong
          ><small>{{ t("taskNotificationDescription") }}</small></span
        ><span class="settings-toggle"
          ><input
            type="checkbox"
            :checked="taskNotification"
            :aria-label="t('taskNotification')"
            @change="
              emit(
                'updateTaskNotification',
                ($event.target as HTMLInputElement).checked
              )
            " /></span
      ></label>
    </div>

    <h2 class="settings-group-title">{{ t("versionControl") }}</h2>
    <div class="settings-card">
      <label class="settings-item">
        <span class="settings-item-text">
          <strong>{{ t("versionHistory") }}</strong>
          <small>{{ t("versionHistoryDescription") }}</small>
        </span>
        <span class="settings-toggle">
          <input
            type="checkbox"
            role="switch"
            :checked="versionHistoryEnabled"
            :aria-label="t('versionHistory')"
            @change="updateVersionHistory"
          />
        </span>
      </label>
    </div>

    <h2 class="settings-group-title">{{ t("network") }}</h2>
    <div class="settings-card">
      <label class="settings-item">
        <span class="settings-item-text"
          ><strong>{{ t("proxy") }}</strong
          ><small>{{ t("proxyDescription") }}</small></span
        >
        <span class="settings-toggle"
          ><input
            type="checkbox"
            :checked="useNetworkProxy"
            :aria-label="t('proxy')"
            @change="
              emit(
                'updateUseNetworkProxy',
                ($event.target as HTMLInputElement).checked
              )
            "
        /></span>
      </label>
    </div>

    <h2 class="settings-group-title">{{ t("projectAndCommunity") }}</h2>
    <div class="settings-card">
      <div
        v-for="item in primaryPromoLinks"
        :key="item.id"
        class="settings-item general-link-item"
      >
        <span class="settings-item-text">
          <strong>{{ item.label }}</strong>
          <small
            >{{ item.hint }} · <code>{{ item.displayUrl }}</code></small
          >
        </span>
        <a
          class="dialog-secondary-button general-link-button"
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer"
          :title="item.url"
        >
          <AppIcon :name="item.icon" :size="15" />
          <span>{{ t("openLink") }}</span>
          <AppIcon name="external" :size="12" />
        </a>
      </div>
      <div class="settings-item general-link-item">
        <span class="settings-item-text">
          <strong>{{ t("projectReleases") }} / {{ t("projectIssues") }}</strong>
          <small>{{ t("projectReleasesIssuesHint") }}</small>
        </span>
        <div class="general-link-actions">
          <a
            v-for="item in secondaryPromoLinks"
            :key="item.id"
            class="dialog-secondary-button general-link-button"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            :title="item.url"
          >
            <AppIcon :name="item.icon" :size="14" />
            <span>{{ item.shortLabel }}</span>
            <AppIcon name="external" :size="12" />
          </a>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped src="./settings-page.css"></style>
<style scoped>
.settings-select-item {
  flex-wrap: wrap;
}

.settings-select-item .settings-item-text {
  min-width: min(240px, 100%);
}

.general-select-control {
  width: 210px;
  min-width: 160px;
  max-width: 210px;
  flex: 0 1 210px;
}

.general-link-item {
  flex-wrap: wrap;
  cursor: default;
}

.general-link-item code {
  color: var(--text-tertiary);
  font-family: var(--code-font);
  font-size: 0.85em;
  overflow-wrap: anywhere;
}

.general-link-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.general-link-button {
  flex-shrink: 0;
  text-decoration: none;
}
</style>
