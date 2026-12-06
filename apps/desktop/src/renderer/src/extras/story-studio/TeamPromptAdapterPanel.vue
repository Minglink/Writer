<script setup lang="ts">
import { createId } from "@writer/shared";
import {
  SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH,
  TeamPromptAdapterInputSchema,
  assertExtrasAgentBudget,
  type AdaptedTeamMemberDraft,
  type AgentTeamCatalogSnapshot,
  type AgentTeamProfile,
  type AgentTeamWorkspaceType,
  type ModelConfig,
  type ShortAgentSubagentDefinition,
  type SubagentAgentMode,
  type SystemEventEnvelope,
  type TeamPromptAdapterMode,
  type TeamPromptAdapterResult,
  type ThinkingLevel
} from "@writer/contracts/renderer";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import PopupSelect, {
  type PopupSelectOption
} from "../../components/PopupSelect.vue";
import { formatError } from "../../i18n/errors";
import { uiMessage } from "../../ui-feedback";
import {
  startExtrasAgentTask,
  type ExtrasAgentTaskHandle
} from "../agent-runtime/extrasAgentTask";
import type { StoryStudioCopy } from "./messages";
import {
  AGENT_MODE_DISPLAY_LABELS,
  applyAdaptedMembersToTeamSettings,
  buildUniqueTeamCopyName,
  ensureUniqueTeamName,
  extractRoleContractPreview,
  isBuiltinOrStarterTeam
} from "./team-adapter-helpers";

const rawPrompt = defineModel<string>("rawPrompt", { required: true });

const props = defineProps<{
  selectedModel: ModelConfig | undefined;
  thinkingLevel: ThinkingLevel;
  preferredWorkspaceType?: AgentTeamWorkspaceType | undefined;
  copy: StoryStudioCopy;
}>();

const mode = ref<TeamPromptAdapterMode>("merge-role");
const catalog = ref<AgentTeamCatalogSnapshot | null>(null);
const loadingTeams = ref(false);
const selectedTeamId = ref("");
const selectedRoleId = ref("");
const splitWorkspaceType = ref<AgentTeamWorkspaceType>("long");
const preferredAgentMode = ref<SubagentAgentMode>("standard");
const showOriginalPrompt = ref(false);

const running = ref(false);
const savingTeam = ref(false);
const copyStarterTeam = ref(true);
const teamNameDraft = ref("");
const strippedConflicts = ref<string[]>([]);
const preservedBoundaries = ref<string[]>([]);
const adaptedMembers = ref<AdaptedTeamMemberDraft[]>([]);

let activeHandle: ExtrasAgentTaskHandle | null = null;
let unsubscribeEvents: (() => void) | undefined;

function cleanupRun(): void {
  unsubscribeEvents?.();
  unsubscribeEvents = undefined;
  activeHandle = null;
}

onBeforeUnmount(cleanupRun);

const WORKSPACE_LABELS: Readonly<Record<AgentTeamWorkspaceType, string>> = {
  long: "长篇小说",
  short: "短篇小说",
  script: "短剧 / 剧本",
  academic: "学术写作",
  mystery: "剧本杀"
};

const workspaceTypeOptions: PopupSelectOption[] = [
  { value: "long", label: "长篇小说团队" },
  { value: "short", label: "短篇小说团队" },
  { value: "script", label: "短剧 / 剧本团队" },
  { value: "academic", label: "学术写作团队" },
  { value: "mystery", label: "剧本杀团队" }
];

const agentModeOptions: PopupSelectOption[] = [
  { value: "standard", label: AGENT_MODE_DISPLAY_LABELS.standard },
  { value: "pure-read", label: AGENT_MODE_DISPLAY_LABELS["pure-read"] },
  { value: "pure-bare", label: AGENT_MODE_DISPLAY_LABELS["pure-bare"] }
];

const teams = computed<AgentTeamProfile[]>(() => catalog.value?.teams ?? []);

const teamSelectOptions = computed<PopupSelectOption[]>(() =>
  teams.value.length
    ? teams.value.map((team) => ({
        value: team.id,
        label: `${team.name}（${WORKSPACE_LABELS[team.workspaceType]}${isBuiltinOrStarterTeam(team.id, team.name) ? " · 内置预设" : ""}）`
      }))
    : [{ value: "", label: "暂无可用团队" }]
);

const selectedTeam = computed<AgentTeamProfile | null>(
  () => teams.value.find((t) => t.id === selectedTeamId.value) ?? null
);

const uniqueRolesInTeam = computed<ShortAgentSubagentDefinition[]>(() => {
  const team = selectedTeam.value;
  if (!team) return [];
  const seen = new Set<string>();
  const list: ShortAgentSubagentDefinition[] = [];
  for (const lane of team.settings.teams) {
    for (const sub of lane.subagents) {
      if (!seen.has(sub.id)) {
        seen.add(sub.id);
        list.push(sub);
      }
    }
  }
  return list;
});

const roleSelectOptions = computed<PopupSelectOption[]>(() =>
  uniqueRolesInTeam.value.length
    ? uniqueRolesInTeam.value.map((role) => ({
        value: role.id,
        label: `${role.name}（${role.id}）`
      }))
    : [{ value: "", label: "该团队暂无角色成员" }]
);

const selectedRole = computed<ShortAgentSubagentDefinition | null>(
  () =>
    uniqueRolesInTeam.value.find((r) => r.id === selectedRoleId.value) ??
    uniqueRolesInTeam.value[0] ??
    null
);

const roleContractPreview = computed(() =>
  selectedRole.value ? extractRoleContractPreview(selectedRole.value) : null
);

const selectedTeamIsStarter = computed(() =>
  selectedTeam.value
    ? isBuiltinOrStarterTeam(selectedTeam.value.id, selectedTeam.value.name)
    : false
);

function clearStaleAdaptedOutput(): void {
  if (running.value || savingTeam.value) return;
  adaptedMembers.value = [];
  strippedConflicts.value = [];
  preservedBoundaries.value = [];
}

watch([mode, selectedTeamId, selectedRoleId, splitWorkspaceType], () => {
  clearStaleAdaptedOutput();
});

watch(
  () => props.preferredWorkspaceType,
  (wsType) => {
    if (!wsType || running.value || savingTeam.value) return;
    splitWorkspaceType.value = wsType;
    if (!teams.value.length) return;
    if (selectedTeam.value?.workspaceType === wsType) return;
    const snap = catalog.value;
    const matched =
      teams.value.find(
        (t) =>
          t.workspaceType === wsType && snap?.enabledTeamIds[wsType] === t.id
      ) ?? teams.value.find((t) => t.workspaceType === wsType);
    if (matched) {
      selectedTeamId.value = matched.id;
    }
  },
  { immediate: true }
);

watch(
  selectedTeam,
  (team) => {
    if (!team) {
      selectedRoleId.value = "";
      return;
    }
    const roles = uniqueRolesInTeam.value;
    if (!roles.some((r) => r.id === selectedRoleId.value)) {
      selectedRoleId.value = roles[0]?.id ?? "";
    }
    copyStarterTeam.value = isBuiltinOrStarterTeam(team.id, team.name);
    if (copyStarterTeam.value) {
      teamNameDraft.value = buildUniqueTeamCopyName(
        team.name,
        teams.value.map((t) => t.name)
      );
    }
  },
  { immediate: true }
);

async function loadTeams(): Promise<void> {
  if (!window.writer) return;
  loadingTeams.value = true;
  try {
    const snap = await window.writer.agentTeams.list();
    catalog.value = snap;
    if (
      !selectedTeamId.value ||
      !snap.teams.some((t) => t.id === selectedTeamId.value)
    ) {
      const targetWs = props.preferredWorkspaceType ?? "long";
      const preferred =
        snap.teams.find(
          (t) =>
            t.workspaceType === targetWs &&
            snap.enabledTeamIds[targetWs] === t.id
        ) ??
        snap.teams.find((t) => t.workspaceType === targetWs) ??
        snap.teams[0];
      selectedTeamId.value = preferred?.id ?? "";
    }
  } catch (cause: unknown) {
    uiMessage.error(formatError(cause, "加载智能体团队列表失败。"));
  } finally {
    loadingTeams.value = false;
  }
}

onMounted(() => {
  void loadTeams();
});

async function stopRun(): Promise<void> {
  if (!activeHandle || !running.value) return;
  try {
    await activeHandle.stop();
  } finally {
    cleanupRun();
    running.value = false;
  }
}

async function runAdapter(): Promise<void> {
  if (running.value) return;
  const api = window.writer;
  if (!api) {
    uiMessage.error("桌面端运行时不可用。");
    return;
  }
  const model = props.selectedModel;
  if (!model || model.enabled === false) {
    uiMessage.warning("请先在页面右上角选择一个可用模型。");
    return;
  }
  if (!rawPrompt.value.trim()) {
    uiMessage.warning("请先粘贴待适配的外部提示词。");
    return;
  }
  if (mode.value === "merge-role" && !selectedRole.value) {
    uiMessage.warning("请先选择要融合的目标团队角色。");
    return;
  }
  if (mode.value === "new-specialist" && !selectedTeam.value) {
    uiMessage.warning("请先选择要加入的目标团队。");
    return;
  }

  const effectiveWorkspaceType: AgentTeamWorkspaceType =
    mode.value === "split-team"
      ? splitWorkspaceType.value
      : (selectedTeam.value?.workspaceType ?? "long");

  const parsedInput = TeamPromptAdapterInputSchema.safeParse({
    jobId: createId("team_adapter"),
    mode: mode.value,
    workspaceType: effectiveWorkspaceType,
    rawPrompt: rawPrompt.value.trim(),
    ...(mode.value === "merge-role" && selectedRole.value
      ? {
          targetRole: {
            id: selectedRole.value.id,
            name: selectedRole.value.name,
            description: selectedRole.value.description,
            systemPrompt: selectedRole.value.systemPrompt,
            agentMode: selectedRole.value.agentMode ?? "standard"
          }
        }
      : {}),
    ...(mode.value === "new-specialist"
      ? { preferredAgentMode: preferredAgentMode.value }
      : {})
  });

  if (!parsedInput.success) {
    uiMessage.error(
      parsedInput.error.issues[0]?.message ?? "适配输入校验未通过。"
    );
    return;
  }

  try {
    assertExtrasAgentBudget(
      {
        agentId: "team-prompt-adapter",
        profile: {
          id: "default",
          name: "团队提示词无损适配",
          description: "团队提示词无损适配",
          systemPrompt: ""
        },
        input: parsedInput.data
      },
      model
    );
  } catch (cause: unknown) {
    uiMessage.error(formatError(cause, "提示词超出当前模型上下文预算。"));
    return;
  }

  running.value = true;
  try {
    let latestOutput: TeamPromptAdapterResult | undefined;

    const handle = startExtrasAgentTask(
      api,
      {
        modelId: model.id,
        thinkingLevel: model.reasoning ? props.thinkingLevel : "off",
        task: {
          agentId: "team-prompt-adapter",
          profileId: "default",
          input: parsedInput.data
        }
      },
      {
        onOutput: (output) => {
          if (output.kind === "team-prompt-adapter-result") {
            latestOutput = output.result;
          }
        }
      }
    );
    activeHandle = handle;
    unsubscribeEvents = api.events.subscribe((evt: SystemEventEnvelope) => {
      handle.handleEvent(evt);
    });

    const outcome = await handle.outcome;
    cleanupRun();
    if (outcome.status === "stopped") {
      return;
    }
    if (!latestOutput) {
      const found = outcome.outputs.find(
        (o) => o.kind === "team-prompt-adapter-result"
      );
      if (found?.kind === "team-prompt-adapter-result") {
        latestOutput = found.result;
      }
    }
    if (!latestOutput || !latestOutput.adaptedMembers.length) {
      uiMessage.error("模型未返回有效的团队角色适配结果，请重试。");
      return;
    }

    strippedConflicts.value = [...latestOutput.strippedConflicts];
    preservedBoundaries.value = [...latestOutput.preservedBoundaries];
    adaptedMembers.value = latestOutput.adaptedMembers.map((m) => ({ ...m }));

    const existingNames = teams.value.map((t) => t.name);
    if (mode.value === "split-team") {
      teamNameDraft.value = ensureUniqueTeamName(
        latestOutput.teamNameSuggestion || "外部提示词拆编团",
        existingNames
      );
    } else if (
      selectedTeam.value &&
      isBuiltinOrStarterTeam(selectedTeam.value.id, selectedTeam.value.name)
    ) {
      copyStarterTeam.value = true;
      teamNameDraft.value = buildUniqueTeamCopyName(
        selectedTeam.value.name,
        existingNames
      );
    }
    uiMessage.success(
      "已完成外部提示词与岗位边界无损适配，请确认后应用到团队。"
    );
  } catch (cause: unknown) {
    cleanupRun();
    uiMessage.error(formatError(cause, "AI 无损适配失败。"));
  } finally {
    running.value = false;
  }
}

async function applyToAgentTeam(): Promise<void> {
  if (savingTeam.value || !adaptedMembers.value.length || !window.writer) {
    return;
  }
  const invalidMember = adaptedMembers.value.find(
    (m) => !m.name.trim() || !m.systemPrompt.trim()
  );
  if (invalidMember) {
    uiMessage.warning("请确保每名适配角色的名称与系统提示词均不为空。");
    return;
  }
  const api = window.writer;
  savingTeam.value = true;
  try {
    const existingNames = teams.value.map((t) => t.name);

    if (mode.value === "split-team") {
      const desiredName = ensureUniqueTeamName(
        teamNameDraft.value.trim() || "定制拆编创作团队",
        existingNames
      );
      const prevIds = new Set(teams.value.map((t) => t.id));
      const createdSnap = await api.agentTeams.create({
        name: desiredName,
        workspaceType: splitWorkspaceType.value
      });
      const createdTeam =
        createdSnap.teams.find((t) => !prevIds.has(t.id)) ??
        createdSnap.teams.find((t) => t.name === desiredName);
      if (!createdTeam) {
        throw new Error("未能定位新建团队。");
      }
      const nextSettings = applyAdaptedMembersToTeamSettings(
        createdTeam.settings,
        "split-team",
        adaptedMembers.value
      );
      const savedSnap = await api.agentTeams.save({
        teamId: createdTeam.id,
        settings: nextSettings
      });
      catalog.value = savedSnap;
      selectedTeamId.value = createdTeam.id;
      adaptedMembers.value = [];
      strippedConflicts.value = [];
      preservedBoundaries.value = [];
      uiMessage.success(
        `已新建团队「${createdTeam.name}」并写入 ${nextSettings.teams[0]?.subagents.length ?? 0} 名专员！`
      );
      return;
    }

    const baseTeam = selectedTeam.value;
    if (!baseTeam) {
      uiMessage.warning("请先选择目标团队。");
      return;
    }

    const shouldClone = selectedTeamIsStarter.value && copyStarterTeam.value;

    let targetTeamId = baseTeam.id;
    let targetTeamName = baseTeam.name;

    if (shouldClone) {
      const copyName = teamNameDraft.value.trim()
        ? ensureUniqueTeamName(teamNameDraft.value.trim(), existingNames)
        : buildUniqueTeamCopyName(baseTeam.name, existingNames);
      const prevIds = new Set(teams.value.map((t) => t.id));
      const createdSnap = await api.agentTeams.create({
        name: copyName,
        workspaceType: baseTeam.workspaceType
      });
      const createdTeam =
        createdSnap.teams.find((t) => !prevIds.has(t.id)) ??
        createdSnap.teams.find((t) => t.name === copyName);
      if (!createdTeam) {
        throw new Error("创建团队副本失败。");
      }
      targetTeamId = createdTeam.id;
      targetTeamName = createdTeam.name;
    }

    const nextSettings = applyAdaptedMembersToTeamSettings(
      baseTeam.settings,
      mode.value,
      adaptedMembers.value,
      mode.value === "merge-role" ? selectedRole.value?.id : undefined
    );

    const savedSnap = await api.agentTeams.save({
      teamId: targetTeamId,
      settings: nextSettings
    });
    catalog.value = savedSnap;
    selectedTeamId.value = targetTeamId;
    adaptedMembers.value = [];
    strippedConflicts.value = [];
    preservedBoundaries.value = [];
    uiMessage.success(
      shouldClone
        ? `已保留原内置团队，新建副本「${targetTeamName}」并无损写入适配角色！`
        : `已将无损适配后的角色保存到团队「${targetTeamName}」！`
    );
  } catch (cause: unknown) {
    uiMessage.error(formatError(cause, "保存到智能体团队失败。"));
  } finally {
    savingTeam.value = false;
  }
}
</script>

<template>
  <section class="analysis-card tpa-panel">
    <header class="tpa-header">
      <div>
        <h3 class="tpa-title">{{ copy.adapterTitle }}</h3>
        <p class="tpa-subtitle">
          {{ copy.adapterSubtitle }}
        </p>
      </div>
      <button
        type="button"
        class="tpa-btn"
        :disabled="loadingTeams || running"
        @click="loadTeams"
      >
        {{ loadingTeams ? copy.adapterRefreshing : copy.adapterRefreshTeams }}
      </button>
    </header>

    <div
      class="tpa-mode-tabs"
      role="tablist"
      :aria-label="copy.adapterModeAria"
    >
      <button
        type="button"
        class="tpa-mode-tab"
        :class="{ 'is-active': mode === 'merge-role' }"
        :disabled="running"
        @click="mode = 'merge-role'"
      >
        {{ copy.adapterModeMerge }}
      </button>
      <button
        type="button"
        class="tpa-mode-tab"
        :class="{ 'is-active': mode === 'new-specialist' }"
        :disabled="running"
        @click="mode = 'new-specialist'"
      >
        {{ copy.adapterModeSpecialist }}
      </button>
      <button
        type="button"
        class="tpa-mode-tab"
        :class="{ 'is-active': mode === 'split-team' }"
        :disabled="running"
        @click="mode = 'split-team'"
      >
        {{ copy.adapterModeSplit }}
      </button>
    </div>

    <div class="tpa-selectors-grid">
      <template v-if="mode === 'split-team'">
        <div class="tpa-field">
          <span>{{ copy.adapterWorkspaceLabel }}</span>
          <PopupSelect
            :model-value="splitWorkspaceType"
            :options="workspaceTypeOptions"
            :accessible-label="copy.adapterWorkspaceLabel"
            :disabled="running"
            @update:model-value="
              splitWorkspaceType = $event as AgentTeamWorkspaceType
            "
          />
        </div>
      </template>

      <template v-else>
        <div class="tpa-field">
          <span>{{ copy.adapterTargetTeamLabel }}</span>
          <PopupSelect
            :model-value="selectedTeamId"
            :options="teamSelectOptions"
            :accessible-label="copy.adapterTargetTeamLabel"
            :disabled="running || !teams.length"
            @update:model-value="selectedTeamId = String($event)"
          />
        </div>

        <div v-if="mode === 'merge-role'" class="tpa-field">
          <span>{{ copy.adapterTargetRoleLabel }}</span>
          <PopupSelect
            :model-value="selectedRoleId"
            :options="roleSelectOptions"
            :accessible-label="copy.adapterTargetRoleLabel"
            :disabled="running || !uniqueRolesInTeam.length"
            @update:model-value="selectedRoleId = String($event)"
          />
        </div>

        <div v-else class="tpa-field">
          <span>{{ copy.adapterRunModeLabel }}</span>
          <PopupSelect
            :model-value="preferredAgentMode"
            :options="agentModeOptions"
            :accessible-label="copy.adapterRunModeLabel"
            :disabled="running"
            @update:model-value="
              preferredAgentMode = $event as SubagentAgentMode
            "
          />
        </div>
      </template>
    </div>

    <div
      v-if="mode === 'merge-role' && selectedRole && roleContractPreview"
      class="tpa-contract-box"
    >
      <div class="tpa-contract-head">
        <div class="tpa-inline">
          <strong>{{ copy.adapterLockedBoxTitle }}</strong>
          <code class="tpa-code">{{ selectedRole.id }}</code>
          <span class="tpa-mode-pill">{{ roleContractPreview.modeLabel }}</span>
        </div>
        <button
          type="button"
          class="tpa-link-btn"
          @click="showOriginalPrompt = !showOriginalPrompt"
        >
          {{
            showOriginalPrompt
              ? copy.adapterHideOrigPrompt
              : copy.adapterShowOrigPrompt
          }}
        </button>
      </div>
      <ul class="tpa-lock-list">
        <li
          v-for="(item, idx) in roleContractPreview.lockedHighlights"
          :key="idx"
        >
          {{ item }}
        </li>
      </ul>
      <pre v-if="showOriginalPrompt" class="tpa-orig-pre">{{
        selectedRole.systemPrompt
      }}</pre>
    </div>

    <label class="tpa-field">
      <span>{{ copy.adapterInputLabel }}</span>
      <textarea
        v-model="rawPrompt"
        class="tpa-textarea"
        :disabled="running"
        :placeholder="copy.adapterInputPlaceholder"
      />
    </label>

    <div class="tpa-run-row">
      <span class="tpa-hint">
        {{ copy.adapterHint }}
      </span>
      <div class="tpa-inline">
        <button v-if="running" type="button" class="tpa-btn" @click="stopRun">
          {{ copy.adapterStop }}
        </button>
        <button
          type="button"
          class="tpa-btn is-primary"
          :disabled="running || !rawPrompt.trim()"
          @click="runAdapter"
        >
          {{ running ? copy.adapterRunning : copy.adapterRun }}
        </button>
      </div>
    </div>

    <div v-if="adaptedMembers.length" class="tpa-results">
      <div class="tpa-diff-columns">
        <div class="tpa-diff-card is-stripped">
          <strong>{{
            copy.adapterStrippedTitle(strippedConflicts.length)
          }}</strong>
          <ul v-if="strippedConflicts.length">
            <li v-for="(c, idx) in strippedConflicts" :key="idx">{{ c }}</li>
          </ul>
          <p v-else class="tpa-empty">{{ copy.adapterStrippedEmpty }}</p>
        </div>

        <div class="tpa-diff-card is-preserved">
          <strong>{{
            copy.adapterPreservedTitle(preservedBoundaries.length)
          }}</strong>
          <ul>
            <li v-for="(b, idx) in preservedBoundaries" :key="idx">{{ b }}</li>
          </ul>
        </div>
      </div>

      <div class="tpa-members-list">
        <article
          v-for="(member, idx) in adaptedMembers"
          :key="member.id"
          class="tpa-member-card"
        >
          <div class="tpa-member-head">
            <strong>{{
              copy.adapterMemberHeading(idx, adaptedMembers.length)
            }}</strong>
            <div class="tpa-inline">
              <code class="tpa-code">{{ member.id }}</code>
              <span class="tpa-mode-pill">
                {{ AGENT_MODE_DISPLAY_LABELS[member.agentMode] }}
              </span>
            </div>
          </div>

          <div class="tpa-selectors-grid">
            <label class="tpa-field">
              <span>{{ copy.adapterMemberName }}</span>
              <input
                v-model="member.name"
                type="text"
                class="tpa-input"
                :maxlength="SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH"
              />
            </label>
            <label class="tpa-field">
              <span>{{ copy.adapterMemberDesc }}</span>
              <input
                v-model="member.description"
                type="text"
                class="tpa-input"
                :maxlength="SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH"
              />
            </label>
          </div>

          <label class="tpa-field">
            <span>{{ copy.adapterMemberPrompt }}</span>
            <textarea
              v-model="member.systemPrompt"
              class="tpa-textarea tpa-member-prompt"
              :maxlength="SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH"
              spellcheck="false"
            />
          </label>
        </article>
      </div>

      <footer class="tpa-apply-bar">
        <div class="tpa-apply-options">
          <label
            v-if="mode !== 'split-team' && selectedTeamIsStarter"
            class="tpa-checkbox-row"
          >
            <input v-model="copyStarterTeam" type="checkbox" />
            <span>{{ copy.adapterCopyCheckbox }}</span>
          </label>

          <label
            v-if="
              mode === 'split-team' ||
              (selectedTeamIsStarter && copyStarterTeam)
            "
            class="tpa-inline"
          >
            <span class="tpa-small-label">{{ copy.adapterNewTeamName }}</span>
            <input
              v-model="teamNameDraft"
              type="text"
              class="tpa-input tpa-team-name-input"
              maxlength="80"
            />
          </label>
        </div>

        <button
          type="button"
          class="tpa-btn is-primary"
          :disabled="savingTeam"
          @click="applyToAgentTeam"
        >
          {{ savingTeam ? copy.adapterApplying : copy.adapterApply }}
        </button>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.tpa-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.tpa-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.tpa-title {
  margin: 0;
  font-size: 1.07143rem;
  font-weight: 620;
  color: var(--text-primary);
}

.tpa-subtitle {
  margin: 4px 0 0;
  font-size: 0.857143rem;
  color: var(--text-secondary);
  line-height: 1.5;
}

.tpa-mode-tabs {
  display: inline-flex;
  align-self: flex-start;
  padding: 3px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  gap: 3px;
  flex-wrap: wrap;
}

.tpa-mode-tab {
  min-height: 30px;
  padding: 0 12px;
  border-radius: 7px;
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.821429rem;
  font-weight: 550;
  cursor: pointer;
}

.tpa-mode-tab.is-active {
  background: var(--surface-main);
  color: var(--text-primary);
  font-weight: 620;
  box-shadow: 0 1px 2px
    color-mix(in srgb, var(--theme-foreground) 10%, transparent);
}

.tpa-selectors-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@container (max-width: 680px) {
  .tpa-selectors-grid {
    grid-template-columns: 1fr;
  }
}

.tpa-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.tpa-field > span {
  font-size: 0.785714rem;
  font-weight: 570;
  color: var(--text-secondary);
}

.tpa-input,
.tpa-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--theme-line);
  border-radius: 8px;
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.857143rem;
}

.tpa-input {
  min-height: 34px;
  padding: 0 10px;
}

.tpa-textarea {
  min-height: 112px;
  padding: 10px 12px;
  line-height: 1.65;
  resize: vertical;
  font-family: var(--editor-font);
}

.tpa-member-prompt {
  min-height: 160px;
  font-family: var(--code-font);
  font-size: 0.821429rem;
}

.tpa-input:focus,
.tpa-textarea:focus {
  outline: 0;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.tpa-contract-box {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--theme-line));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tpa-contract-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.857143rem;
}

.tpa-lock-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.821429rem;
  color: var(--text-secondary);
  line-height: 1.5;
}

.tpa-orig-pre {
  margin: 4px 0 0;
  padding: 10px;
  border-radius: 8px;
  background: var(--surface-main);
  border: 1px solid var(--theme-line-soft);
  font-family: var(--code-font);
  font-size: 0.785714rem;
  line-height: 1.55;
  white-space: pre-wrap;
  max-height: 200px;
  overflow-y: auto;
}

.tpa-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.tpa-code {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--surface-main);
  border: 1px solid var(--theme-line-soft);
  font-family: var(--code-font);
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.tpa-mode-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--text-primary);
  font-size: 0.75rem;
  font-weight: 580;
}

.tpa-link-btn {
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 0.785714rem;
  cursor: pointer;
}

.tpa-run-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.tpa-hint {
  font-size: 0.785714rem;
  color: var(--text-tertiary);
}

.tpa-btn {
  min-height: 32px;
  padding: 0 13px;
  border-radius: 7px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.785714rem;
  font-weight: 580;
  cursor: pointer;
}

.tpa-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.tpa-btn.is-primary {
  background: var(--neutral-solid);
  border-color: var(--neutral-solid);
  color: var(--accent-contrast);
}

.tpa-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.tpa-results {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--theme-line-soft);
}

.tpa-diff-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@container (max-width: 680px) {
  .tpa-diff-columns {
    grid-template-columns: 1fr;
  }
}

.tpa-diff-card {
  padding: 11px 13px;
  border-radius: 9px;
  background: var(--surface-muted);
  border-left: 3px solid var(--theme-line);
  font-size: 0.821429rem;
}

.tpa-diff-card.is-stripped {
  border-left-color: var(--warning, #c28b35);
}

.tpa-diff-card.is-preserved {
  border-left-color: var(--success, #40845a);
}

.tpa-diff-card ul {
  margin: 6px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--text-secondary);
  line-height: 1.5;
}

.tpa-empty {
  margin: 6px 0 0;
  color: var(--text-tertiary);
}

.tpa-members-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tpa-member-card {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tpa-member-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.tpa-apply-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line);
}

.tpa-apply-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tpa-checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 0.821429rem;
  color: var(--text-primary);
  cursor: pointer;
}

.tpa-checkbox-row input {
  width: 15px;
  height: 15px;
  accent-color: var(--text-primary);
}

.tpa-small-label {
  font-size: 0.785714rem;
  color: var(--text-secondary);
}

.tpa-team-name-input {
  width: 240px;
  max-width: 100%;
}
</style>
