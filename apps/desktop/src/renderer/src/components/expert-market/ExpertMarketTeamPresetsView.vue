<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import {
  ErrorPayloadSchema,
  type AgentTeamCatalogSnapshot,
  type AgentTeamProfile,
  type ShortAgentSubagentDefinition
} from "@writer/contracts";
import { uiMessage } from "../../ui-feedback";
import AppIcon from "../AppIcon.vue";
import type { ExpertMarketCopy } from "./expertMarketCopy";
import {
  GENRE_TEAM_PRESETS,
  TEAM_PRESET_FILTER_TABS,
  findInstalledPresetTeam,
  isPresetTeamEnabled,
  resolveUniquePresetTeamName,
  type GenreTeamPreset,
  type TeamPresetFilterTab
} from "./genreTeamPresets";

const props = defineProps<{
  catalog: AgentTeamCatalogSnapshot | null;
  copy: ExpertMarketCopy;
}>();

const emit = defineEmits<{
  catalogChange: [catalog: AgentTeamCatalogSnapshot];
}>();

const selectedTab = ref<TeamPresetFilterTab>("all");
const searchQuery = ref("");
const activePreset = ref<GenreTeamPreset | null>(null);
const closeBtnRef = ref<{ focus?: () => void } | null>(null);
let lastTriggerEl: { focus?: () => void } | null = null;
const busyPresetId = ref<string | null>(null);
const busyAction = ref<"install-enable" | "install-only" | "toggle" | null>(
  null
);

function extractTeamErrorMessage(error: unknown, fallback: string): string {
  const payload = ErrorPayloadSchema.safeParse(error);
  if (payload.success && payload.data.message.trim()) {
    return payload.data.message.trim();
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}

function openRoleModal(preset: GenreTeamPreset, event?: Event): void {
  const currentTarget = event?.currentTarget as
    { focus?: () => void } | null | undefined;
  lastTriggerEl = currentTarget ?? null;
  activePreset.value = preset;
  void nextTick(() => {
    closeBtnRef.value?.focus?.();
  });
}

function closeRoleModal(): void {
  activePreset.value = null;
  const target = lastTriggerEl;
  lastTriggerEl = null;
  void nextTick(() => {
    target?.focus?.();
  });
}

function requireWriterApi() {
  if (!window.writer) {
    throw new Error(props.copy.teamInstallErrorFallback);
  }
  return window.writer;
}

function countForTab(tab: TeamPresetFilterTab): number {
  if (tab === "all") return GENRE_TEAM_PRESETS.length;
  return GENRE_TEAM_PRESETS.filter((item) => item.workspaceType === tab).length;
}

const filteredPresets = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return GENRE_TEAM_PRESETS.filter((preset) => {
    if (
      selectedTab.value !== "all" &&
      preset.workspaceType !== selectedTab.value
    ) {
      return false;
    }
    if (!q) return true;
    const subagentText =
      preset.profile.settings.teams[0]?.subagents
        .map((m) => `${m.name} ${m.description}`)
        .join(" ") ?? "";
    const haystack = [
      preset.profile.name,
      preset.tagline,
      preset.overview,
      preset.rosterCapsule,
      ...preset.genreTags,
      subagentText
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
});

function installedFor(preset: GenreTeamPreset): AgentTeamProfile | null {
  return findInstalledPresetTeam(props.catalog, preset);
}

function enabledFor(preset: GenreTeamPreset): boolean {
  const installed = installedFor(preset);
  return isPresetTeamEnabled(props.catalog, installed);
}

function membersOf(
  preset: GenreTeamPreset
): readonly ShortAgentSubagentDefinition[] {
  return preset.profile.settings.teams[0]?.subagents ?? [];
}

function boundaryNoteFor(preset: GenreTeamPreset, subagentId: string): string {
  return (
    preset.workflowSteps.find((step) => step.subagentId === subagentId)
      ?.boundaryNote ?? ""
  );
}

async function handleInstallPreset(
  preset: GenreTeamPreset,
  enableNow: boolean
): Promise<void> {
  if (busyPresetId.value) return;
  busyPresetId.value = preset.id;
  busyAction.value = enableNow ? "install-enable" : "install-only";
  try {
    const api = requireWriterApi();
    const baseCatalog = props.catalog ?? (await api.agentTeams.list());
    const alreadyInstalled = findInstalledPresetTeam(baseCatalog, preset);
    if (alreadyInstalled) {
      let nextCatalog = baseCatalog;
      if (enableNow && !isPresetTeamEnabled(baseCatalog, alreadyInstalled)) {
        nextCatalog = await api.agentTeams.setEnabled({
          teamId: alreadyInstalled.id,
          enabled: true
        });
      }
      emit("catalogChange", nextCatalog);
      uiMessage.success(
        enableNow
          ? props.copy.toastTeamEnabled(alreadyInstalled.name)
          : props.copy.toastTeamInstalledOnly(alreadyInstalled.name)
      );
      return;
    }

    const uniqueName = resolveUniquePresetTeamName(
      baseCatalog,
      preset.profile.name
    );
    const prevIds = new Set(baseCatalog.teams.map((t) => t.id));
    const createdCatalog = await api.agentTeams.create({
      name: uniqueName,
      workspaceType: preset.profile.workspaceType
    });
    const createdTeam =
      createdCatalog.teams.find((t) => !prevIds.has(t.id)) ??
      createdCatalog.teams.find(
        (t) => t.name.toLocaleLowerCase() === uniqueName.toLocaleLowerCase()
      );
    if (!createdTeam) {
      throw new Error("Failed to locate newly created agent team.");
    }

    let finalCatalog: AgentTeamCatalogSnapshot;
    try {
      finalCatalog = await api.agentTeams.save({
        teamId: createdTeam.id,
        settings: structuredClone(preset.profile.settings)
      });
    } catch (saveError: unknown) {
      await api.agentTeams
        .delete?.({ teamId: createdTeam.id })
        .catch(() => undefined);
      throw saveError;
    }
    if (enableNow) {
      finalCatalog = await api.agentTeams.setEnabled({
        teamId: createdTeam.id,
        enabled: true
      });
    }
    emit("catalogChange", finalCatalog);
    uiMessage.success(
      enableNow
        ? props.copy.toastTeamInstalledAndEnabled(createdTeam.name)
        : props.copy.toastTeamInstalledOnly(createdTeam.name)
    );
  } catch (error: unknown) {
    uiMessage.error(
      extractTeamErrorMessage(error, props.copy.teamInstallErrorFallback)
    );
  } finally {
    busyPresetId.value = null;
    busyAction.value = null;
  }
}

async function handleToggleInstalledPreset(
  preset: GenreTeamPreset
): Promise<void> {
  const installed = installedFor(preset);
  if (!installed || busyPresetId.value) return;
  busyPresetId.value = preset.id;
  busyAction.value = "toggle";
  try {
    const api = requireWriterApi();
    const nextEnabled = !isPresetTeamEnabled(props.catalog, installed);
    const updatedCatalog = await api.agentTeams.setEnabled({
      teamId: installed.id,
      enabled: nextEnabled
    });
    emit("catalogChange", updatedCatalog);
    if (nextEnabled) {
      uiMessage.success(props.copy.toastTeamEnabled(installed.name));
    } else {
      uiMessage.info(props.copy.toastTeamDisabled(installed.name));
    }
  } catch (error: unknown) {
    uiMessage.error(
      extractTeamErrorMessage(error, props.copy.teamInstallErrorFallback)
    );
  } finally {
    busyPresetId.value = null;
    busyAction.value = null;
  }
}

function handleEscape(event: KeyboardEvent): void {
  if (event.key === "Escape" && activePreset.value) {
    event.stopImmediatePropagation();
    closeRoleModal();
  }
}

onMounted(() => {
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", handleEscape);
  }
});

onBeforeUnmount(() => {
  if (typeof document !== "undefined") {
    document.removeEventListener("keydown", handleEscape);
  }
});
</script>

<template>
  <div class="em-team-presets-wrap">
    <div class="em-team-filter-card">
      <div class="em-team-search-row">
        <div class="em-team-search-box">
          <AppIcon name="search" :size="15" />
          <input
            v-model="searchQuery"
            type="search"
            class="em-team-search-input"
            :placeholder="copy.teamSearchPlaceholder"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="em-team-clear-btn"
            :aria-label="copy.clearSearch"
            @click="searchQuery = ''"
          >
            ×
          </button>
        </div>
      </div>

      <div class="em-team-pill-row">
        <span class="em-team-pill-label">{{ copy.teamFilterLabel }}</span>
        <button
          v-for="tab in TEAM_PRESET_FILTER_TABS"
          :key="tab"
          type="button"
          class="em-team-pill"
          :class="{ 'is-selected': selectedTab === tab }"
          @click="selectedTab = tab"
        >
          <span>{{ copy.teamWorkspaceLabels[tab] }}</span>
          <span class="em-team-pill-count">{{ countForTab(tab) }}</span>
        </button>
      </div>

      <p class="em-team-safety-note">
        <AppIcon name="check" :size="14" />
        <span>{{ copy.teamNonDestructiveNote }}</span>
      </p>
    </div>

    <div v-if="!filteredPresets.length" class="em-team-empty-box">
      <p>{{ copy.teamEmptyPresets }}</p>
      <button
        type="button"
        class="em-team-btn em-team-btn-secondary"
        @click="
          selectedTab = 'all';
          searchQuery = '';
        "
      >
        {{ copy.resetFiltersBtn }}
      </button>
    </div>

    <div v-else class="em-team-grid">
      <article
        v-for="preset in filteredPresets"
        :key="preset.id"
        class="em-team-card"
        :class="{
          'is-enabled-team': enabledFor(preset),
          'is-installed-team':
            Boolean(installedFor(preset)) && !enabledFor(preset)
        }"
      >
        <div class="em-team-card-top">
          <div class="em-team-badges">
            <span class="em-team-ws-badge">
              {{ copy.teamWorkspaceLabels[preset.workspaceType] }}
            </span>
            <span
              v-for="tag in preset.genreTags"
              :key="tag"
              class="em-team-genre-tag"
            >
              {{ tag }}
            </span>
          </div>

          <span
            class="em-team-status-chip"
            :class="{
              'is-enabled': enabledFor(preset),
              'is-installed':
                Boolean(installedFor(preset)) && !enabledFor(preset)
            }"
          >
            {{
              enabledFor(preset)
                ? copy.teamEnabledChip
                : installedFor(preset)
                  ? copy.teamInstalledChip
                  : copy.teamReadyChip
            }}
          </span>
        </div>

        <div class="em-team-header-block">
          <h2 class="em-team-title">{{ preset.profile.name }}</h2>
          <p class="em-team-tagline">{{ preset.tagline }}</p>
        </div>

        <p class="em-team-overview">{{ preset.overview }}</p>

        <div class="em-team-roster-capsule">
          <AppIcon name="model" :size="14" />
          <span>{{ preset.rosterCapsule }}</span>
        </div>

        <div class="em-team-pipeline-box">
          <div class="em-team-pipeline-label">
            {{ copy.teamPipelineHeading }}
          </div>
          <ol class="em-team-pipeline-steps">
            <li
              v-for="(step, idx) in preset.workflowSteps"
              :key="step.subagentId"
              class="em-team-step-item"
            >
              <div class="em-team-step-node">
                <span class="em-team-step-stage">{{ step.shortStage }}</span>
                <span
                  class="em-team-mode-mini"
                  :class="`is-mode-${step.agentMode}`"
                >
                  {{ copy.teamModeBadge[step.agentMode] }}
                </span>
              </div>
              <span
                v-if="idx < preset.workflowSteps.length - 1"
                class="em-team-step-arrow"
                aria-hidden="true"
              >
                →
              </span>
            </li>
          </ol>
        </div>

        <div class="em-team-actions">
          <button
            type="button"
            class="em-team-btn em-team-btn-ghost"
            @click="openRoleModal(preset, $event)"
          >
            {{ copy.teamInspectRolesBtn }}
          </button>

          <div class="em-team-actions-right">
            <template v-if="!installedFor(preset)">
              <button
                type="button"
                class="em-team-btn em-team-btn-secondary"
                :disabled="busyPresetId === preset.id"
                @click="handleInstallPreset(preset, false)"
              >
                {{
                  busyPresetId === preset.id && busyAction === "install-only"
                    ? copy.teamInstallingBtn
                    : copy.teamInstallOnlyBtn
                }}
              </button>
              <button
                type="button"
                class="em-team-btn em-team-btn-primary"
                :disabled="busyPresetId === preset.id"
                @click="handleInstallPreset(preset, true)"
              >
                {{
                  busyPresetId === preset.id && busyAction === "install-enable"
                    ? copy.teamInstallingBtn
                    : copy.teamInstallAndEnableBtn
                }}
              </button>
            </template>

            <button
              v-else
              type="button"
              class="em-team-btn"
              :class="
                enabledFor(preset)
                  ? 'em-team-btn-active-outline'
                  : 'em-team-btn-primary'
              "
              :disabled="busyPresetId === preset.id"
              :title="
                enabledFor(preset) ? copy.teamDisableToggleTitle : undefined
              "
              @click="handleToggleInstalledPreset(preset)"
            >
              <AppIcon v-if="enabledFor(preset)" name="check" :size="14" />
              <span>{{
                busyPresetId === preset.id && busyAction === "toggle"
                  ? copy.teamSwitchingBtn
                  : enabledFor(preset)
                    ? copy.teamEnabledNowBtn
                    : copy.teamEnableNowBtn
              }}</span>
            </button>
          </div>
        </div>
      </article>
    </div>

    <Teleport to="body">
      <div
        v-if="activePreset"
        class="em-team-modal-backdrop"
        @click.self="closeRoleModal()"
      >
        <div
          class="em-team-modal"
          role="dialog"
          aria-modal="true"
          :aria-label="copy.teamDetailModalTitle"
        >
          <header class="em-team-modal-header">
            <div class="em-team-modal-header-main">
              <div class="em-team-modal-title-row">
                <span class="em-team-ws-badge">
                  {{ copy.teamWorkspaceLabels[activePreset.workspaceType] }}
                </span>
                <h3 class="em-team-modal-title">
                  {{ activePreset.profile.name }}
                </h3>
              </div>
              <p class="em-team-modal-sub">
                {{ activePreset.rosterCapsule }}
              </p>
            </div>
            <button
              ref="closeBtnRef"
              type="button"
              class="em-team-close-btn"
              :aria-label="copy.closeBtn"
              @click="closeRoleModal()"
            >
              ×
            </button>
          </header>

          <div class="em-team-modal-body">
            <p class="em-team-modal-lead">{{ activePreset.overview }}</p>

            <div class="em-team-role-list">
              <section
                v-for="(member, index) in membersOf(activePreset)"
                :key="member.id"
                class="em-team-role-card"
              >
                <div class="em-team-role-top">
                  <div class="em-team-role-name-row">
                    <span class="em-team-role-index">{{ index + 1 }}</span>
                    <strong class="em-team-role-name">{{ member.name }}</strong>
                    <code class="em-team-role-id">{{ member.id }}</code>
                  </div>
                  <span
                    class="em-team-mode-pill"
                    :class="`is-mode-${member.agentMode}`"
                  >
                    {{ copy.teamModeDetailLabel[member.agentMode] }}
                  </span>
                </div>

                <div class="em-team-role-field">
                  <span class="em-team-role-field-label">
                    {{ copy.teamRoleDutyLabel }}
                  </span>
                  <p class="em-team-role-field-text">
                    {{ member.description }}
                  </p>
                </div>

                <div
                  v-if="boundaryNoteFor(activePreset, member.id)"
                  class="em-team-role-boundary"
                >
                  <span class="em-team-role-field-label">
                    {{ copy.teamRoleBoundaryLabel }}
                  </span>
                  <p class="em-team-role-field-text">
                    {{ boundaryNoteFor(activePreset, member.id) }}
                  </p>
                </div>

                <details class="em-team-prompt-details">
                  <summary>{{ copy.teamRolePromptExpandLabel }}</summary>
                  <pre class="em-team-prompt-pre">{{
                    member.systemPrompt
                  }}</pre>
                </details>
              </section>
            </div>
          </div>

          <footer class="em-team-modal-footer">
            <button
              type="button"
              class="em-team-btn em-team-btn-ghost"
              @click="closeRoleModal()"
            >
              {{ copy.closeBtn }}
            </button>

            <template v-if="!installedFor(activePreset)">
              <button
                type="button"
                class="em-team-btn em-team-btn-secondary"
                :disabled="busyPresetId === activePreset.id"
                @click="handleInstallPreset(activePreset, false)"
              >
                {{
                  busyPresetId === activePreset.id &&
                  busyAction === "install-only"
                    ? copy.teamInstallingBtn
                    : copy.teamInstallOnlyBtn
                }}
              </button>
              <button
                type="button"
                class="em-team-btn em-team-btn-primary"
                :disabled="busyPresetId === activePreset.id"
                @click="handleInstallPreset(activePreset, true)"
              >
                {{
                  busyPresetId === activePreset.id &&
                  busyAction === "install-enable"
                    ? copy.teamInstallingBtn
                    : copy.teamInstallAndEnableBtn
                }}
              </button>
            </template>

            <button
              v-else
              type="button"
              class="em-team-btn"
              :class="
                enabledFor(activePreset)
                  ? 'em-team-btn-active-outline'
                  : 'em-team-btn-primary'
              "
              :disabled="busyPresetId === activePreset.id"
              @click="handleToggleInstalledPreset(activePreset)"
            >
              {{
                busyPresetId === activePreset.id && busyAction === "toggle"
                  ? copy.teamSwitchingBtn
                  : enabledFor(activePreset)
                    ? copy.teamEnabledNowBtn
                    : copy.teamEnableNowBtn
              }}
            </button>
          </footer>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.em-team-presets-wrap {
  max-width: 1080px;
  margin-left: auto;
  margin-right: auto;
}

.em-team-filter-card {
  padding: 16px 18px;
  margin-bottom: 20px;
  border-radius: 12px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.em-team-search-row {
  display: flex;
  gap: 10px;
}

.em-team-search-box {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  min-height: 36px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-tertiary);
}

.em-team-search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: 0.875rem;
  outline: none;
}

.em-team-clear-btn {
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  font-size: 1rem;
  padding: 0 4px;
}

.em-team-pill-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.em-team-pill-label {
  font-size: 0.8125rem;
  color: var(--text-tertiary);
  margin-right: 4px;
}

.em-team-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}

.em-team-pill:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.em-team-pill.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 600;
}

.em-team-pill-count {
  font-size: 0.72rem;
  opacity: 0.78;
}

.em-team-safety-note {
  margin: 0;
  padding-top: 8px;
  border-top: 1px solid var(--theme-line-soft);
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78125rem;
  line-height: 1.5;
  color: var(--text-secondary);
}

.em-team-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(380px, 100%), 1fr));
  gap: 16px;
}

.em-team-card {
  display: flex;
  flex-direction: column;
  padding: 18px;
  border-radius: 12px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  gap: 12px;
  min-width: 0;
}

.em-team-card.is-enabled-team {
  border-color: color-mix(in srgb, var(--accent) 52%, var(--theme-line));
  background: color-mix(in srgb, var(--accent-soft) 18%, var(--surface-raised));
}

.em-team-card-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.em-team-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.em-team-ws-badge {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  background: var(--accent-soft);
  color: var(--accent);
}

.em-team-genre-tag {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.75rem;
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.em-team-status-chip {
  flex-shrink: 0;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 0.75rem;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.em-team-status-chip.is-installed {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--theme-line-soft));
  background: color-mix(in srgb, var(--accent-soft) 55%, var(--surface-raised));
  color: var(--text-primary);
  font-weight: 560;
}

.em-team-status-chip.is-enabled {
  border-color: color-mix(in srgb, var(--success) 42%, var(--theme-line-soft));
  background: color-mix(in srgb, var(--success) 14%, var(--surface-raised));
  color: var(--success);
  font-weight: 600;
}

.em-team-header-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.em-team-title {
  margin: 0;
  font-size: 1.09375rem;
  font-weight: 650;
  line-height: 1.35;
  color: var(--text-primary);
}

.em-team-tagline {
  margin: 0;
  font-size: 0.84375rem;
  font-weight: 550;
  color: var(--text-primary);
}

.em-team-overview {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.62;
  color: var(--text-secondary);
}

.em-team-roster-capsule {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-primary);
  font-size: 0.78125rem;
  font-weight: 550;
  max-width: 100%;
}

.em-team-pipeline-box {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.em-team-pipeline-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-tertiary);
}

.em-team-pipeline-steps {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.em-team-step-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.em-team-step-node {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 7px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  font-size: 0.75rem;
}

.em-team-step-stage {
  color: var(--text-primary);
  font-weight: 550;
}

.em-team-step-arrow {
  color: var(--text-tertiary);
  font-size: 0.75rem;
}

.em-team-mode-mini,
.em-team-mode-pill {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 0.6875rem;
  font-weight: 560;
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.em-team-mode-pill {
  padding: 3px 8px;
  font-size: 0.75rem;
}

.em-team-mode-mini.is-mode-pure-read,
.em-team-mode-pill.is-mode-pure-read {
  background: color-mix(in srgb, var(--accent-soft) 72%, var(--surface-main));
  color: var(--accent);
}

.em-team-mode-mini.is-mode-pure-bare,
.em-team-mode-pill.is-mode-pure-bare {
  background: color-mix(in srgb, var(--warning) 15%, var(--surface-main));
  color: var(--text-primary);
  border: 1px solid
    color-mix(in srgb, var(--warning) 35%, var(--theme-line-soft));
}

.em-team-actions {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--theme-line-soft);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.em-team-actions-right {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 7px;
}

.em-team-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 7px;
  font: inherit;
  font-size: 0.785714rem;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
}

.em-team-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.em-team-btn-primary {
  background: var(--neutral-solid);
  color: var(--surface-main);
}

:global(html[data-theme="dark"]) .em-team-btn-primary {
  background: var(--accent);
  color: var(--accent-contrast, #ffffff);
}

.em-team-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.em-team-btn-secondary {
  border-color: var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
}

.em-team-btn-secondary:hover:not(:disabled),
.em-team-btn-ghost:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.em-team-btn-ghost {
  border-color: var(--theme-line-soft);
  background: transparent;
  color: var(--text-secondary);
}

.em-team-btn-active-outline {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 600;
}

.em-team-empty-box {
  padding: 40px 24px;
  text-align: center;
  border-radius: 12px;
  border: 1px dashed var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.em-team-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: color-mix(in srgb, var(--theme-foreground) 28%, transparent);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

:global(html[data-theme="dark"]) .em-team-modal-backdrop {
  background: rgb(0 0 0 / 0.56);
}

.em-team-modal {
  width: min(820px, 100vw - 48px);
  max-height: min(720px, 100vh - 60px);
  display: flex;
  flex-direction: column;
  border-radius: 15px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  box-shadow:
    0 24px 70px var(--shadow-color, rgb(0 0 0 / 0.2)),
    0 2px 8px rgb(0 0 0 / 0.08);
}

.em-team-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 22px;
  border-bottom: 1px solid var(--theme-line-soft);
}

.em-team-modal-header-main {
  min-width: 0;
}

.em-team-modal-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.em-team-modal-title {
  margin: 0;
  font-size: 1.09375rem;
  font-weight: 650;
}

.em-team-modal-sub {
  margin: 4px 0 0;
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.em-team-close-btn {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
}

.em-team-close-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.em-team-modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.em-team-modal-lead {
  margin: 0;
  font-size: 0.857143rem;
  line-height: 1.65;
  color: var(--text-secondary);
}

.em-team-role-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.em-team-role-card {
  padding: 14px 16px;
  border-radius: 11px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.em-team-role-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.em-team-role-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.em-team-role-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
}

.em-team-role-name {
  font-size: 0.9375rem;
  font-weight: 640;
  color: var(--text-primary);
}

.em-team-role-id {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-muted);
  color: var(--text-tertiary);
  font-size: 0.72rem;
}

.em-team-role-field,
.em-team-role-boundary {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.em-team-role-boundary {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-muted);
}

.em-team-role-field-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--text-tertiary);
}

.em-team-role-field-text {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.58;
  color: var(--text-primary);
}

.em-team-prompt-details {
  font-size: 0.78125rem;
  color: var(--text-secondary);
}

.em-team-prompt-details summary {
  cursor: pointer;
  color: var(--accent);
  font-weight: 550;
  user-select: none;
}

.em-team-prompt-pre {
  margin: 8px 0 0;
  padding: 12px;
  border-radius: 8px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.78125rem;
  line-height: 1.62;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.em-team-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 7px;
  padding: 12px 22px;
  border-top: 1px solid var(--theme-line-soft);
}
</style>
