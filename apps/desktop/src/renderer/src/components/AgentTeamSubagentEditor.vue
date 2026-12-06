<script setup lang="ts">
import { createId } from "@writer/shared";
import {
  SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH,
  SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH,
  TeamPromptAdapterInputSchema,
  type AgentTeamWorkspaceType,
  type ShortAgentSubagentDefinition,
  type ShortAgentSubagentModelMode,
  type SubagentAgentMode,
  type SubagentDrawSettings,
  type SubagentWebSearchMode,
  type SystemEventEnvelope
} from "@writer/contracts/renderer";
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import {
  startExtrasAgentTask,
  type ExtrasAgentTaskHandle
} from "../extras/agent-runtime/extrasAgentTask";
import { createScopedTranslator, locale } from "../i18n";
import { formatError } from "../i18n/errors";
import { uiMessage } from "../ui-feedback";
import AppIcon from "./AppIcon.vue";
import PopupSelect, { type PopupSelectOption } from "./PopupSelect.vue";
import SubagentDrawField from "./SubagentDrawField.vue";
import SubagentModeField from "./SubagentModeField.vue";
import SubagentModelField from "./SubagentModelField.vue";
import SubagentWebSearchField from "./SubagentWebSearchField.vue";
import {
  SUBAGENT_AGENT_MODE_LABELS,
  SUBAGENT_WEB_SEARCH_LABELS
} from "./agentTeamSettingsMeta";
import type { SubagentModelConfig } from "./useSubagentModelConfig";

const t = createScopedTranslator("components.agentTeamSubagentEditor");

const ADAPTER_ZH = {
  toggleTitle: "✨ 粘贴外部提示词无损适配当前角色",
  hint: "自动锁死当前角色的岗位定位、运行模式与落盘工具边界，剥离外部提示词中的多轮提问与越界冲突条款后填入下方编辑器（确认后点保存才落盘）。",
  modelLabel: "适配模型",
  placeholder: "粘贴外部收集的写文提示词、人物技法或审稿清单…",
  run: "✨ 无损适配并填入",
  running: "无损适配中…",
  stop: "停止",
  undo: "撤销本次填入",
  strippedPrefix: "已剥离冲突：",
  preservedPrefix: "已锁死保留：",
  needPrompt: "请先粘贴待适配的外部提示词。",
  needModel: "请先在「模型与连接」启用至少一个文本生成模型。",
  doneToast:
    "已完成无损适配并填入系统提示词编辑器，确认无误后点击保存即可生效。"
};

const ADAPTER_EN: typeof ADAPTER_ZH = {
  toggleTitle: "✨ Losslessly Adapt External Prompt into Current Role",
  hint: "Locks this role's mission, run mode, and write-tool boundaries while stripping multi-turn Q&A and out-of-scope clauses into the editor below.",
  modelLabel: "Adapter Model",
  placeholder:
    "Paste external writing prompt, style craft rules, or review checklist…",
  run: "✨ Adapt & Fill Prompt",
  running: "Adapting…",
  stop: "Stop",
  undo: "Undo Fill",
  strippedPrefix: "Stripped conflicts: ",
  preservedPrefix: "Preserved boundaries: ",
  needPrompt: "Paste an external prompt first.",
  needModel: "Enable at least one text generation model first.",
  doneToast: "Adapted prompt filled into editor. Click Save when ready."
};

const adapterCopy = computed(() =>
  locale.value.startsWith("en") ? ADAPTER_EN : ADAPTER_ZH
);

const name = defineModel<string>("name", { required: true });
const description = defineModel<string>("description", { required: true });
const systemPrompt = defineModel<string>("systemPrompt", { required: true });
const agentMode = defineModel<SubagentAgentMode>("agentMode", {
  required: true
});
const webSearchMode = defineModel<SubagentWebSearchMode | undefined>(
  "webSearchMode",
  { required: true }
);
const draw = defineModel<SubagentDrawSettings | undefined>("draw", {
  required: true
});

const props = defineProps<{
  subagent: ShortAgentSubagentDefinition;
  disabled: boolean;
  modelOptions: readonly PopupSelectOption[];
  thinkingOptions: readonly PopupSelectOption[];
  temperatureOptions: readonly PopupSelectOption[];
  modelConfig: SubagentModelConfig;
}>();

const emit = defineEmits<{
  setModelMode: [mode: ShortAgentSubagentModelMode];
  setModelId: [modelId: string];
  setThinkingLevel: [level: string];
  setTemperature: [temperature: number];
  done: [];
}>();

// Run mode, web search, draws and model are rarely touched, so they stay folded away
// until asked for; the summary keeps the current choices visible.
const advancedOpen = ref(false);
const advancedPanelId = `subagent-advanced-${useId()}`;

const adapterOpen = ref(false);
const adapterPanelId = `subagent-adapter-${useId()}`;
const externalRawPrompt = ref("");
const adapterModelId = ref("");
const adapterRunning = ref(false);
const previousPromptBackup = ref<string | null>(null);
const previousDescriptionBackup = ref<string | null>(null);
const lastStripped = ref<string[]>([]);
const lastPreserved = ref<string[]>([]);

let adapterHandle: ExtrasAgentTaskHandle | null = null;
let unsubscribeAdapterEvents: (() => void) | undefined;

function cleanupAdapterRun(): void {
  unsubscribeAdapterEvents?.();
  unsubscribeAdapterEvents = undefined;
  adapterHandle = null;
}

onBeforeUnmount(cleanupAdapterRun);

watch(
  () => props.subagent.id,
  () => {
    if (adapterRunning.value) {
      void stopInlineAdapter();
    }
    previousPromptBackup.value = null;
    previousDescriptionBackup.value = null;
    lastStripped.value = [];
    lastPreserved.value = [];
  }
);

watch(
  () => [props.modelOptions, props.subagent.modelId] as const,
  () => {
    if (
      adapterModelId.value &&
      props.modelOptions.some(
        (opt) => String(opt.value) === adapterModelId.value
      )
    ) {
      return;
    }
    const preferred =
      props.subagent.modelId &&
      props.modelOptions.some(
        (opt) => String(opt.value) === props.subagent.modelId
      )
        ? props.subagent.modelId
        : String(props.modelOptions[0]?.value ?? "");
    adapterModelId.value = preferred;
  },
  { immediate: true }
);

function inferWorkspaceType(): AgentTeamWorkspaceType {
  const text = `${props.subagent.id} ${name.value} ${systemPrompt.value}`;
  if (/reference_card|学术|论文/iu.test(text)) return "academic";
  if (/剧本杀|凶手|线索卡/iu.test(text)) return "mystery";
  if (/drama_|短剧|分集|内景\/外景/iu.test(text)) return "script";
  if (/short_|draft_section|短篇/iu.test(text)) return "short";
  return "long";
}

async function stopInlineAdapter(): Promise<void> {
  if (!adapterHandle || !adapterRunning.value) return;
  try {
    await adapterHandle.stop();
  } finally {
    cleanupAdapterRun();
    adapterRunning.value = false;
  }
}

function undoInlineAdapterFill(): void {
  if (previousPromptBackup.value !== null) {
    systemPrompt.value = previousPromptBackup.value;
    previousPromptBackup.value = null;
  }
  if (previousDescriptionBackup.value !== null) {
    description.value = previousDescriptionBackup.value;
    previousDescriptionBackup.value = null;
  }
}

async function runInlineAdapter(): Promise<void> {
  if (adapterRunning.value || props.disabled) return;
  const api = window.writer;
  if (!api) return;
  if (!externalRawPrompt.value.trim()) {
    uiMessage.warning(adapterCopy.value.needPrompt);
    return;
  }
  const chosenModelId =
    adapterModelId.value || String(props.modelOptions[0]?.value ?? "");
  if (!chosenModelId) {
    uiMessage.warning(adapterCopy.value.needModel);
    return;
  }

  const effectiveName =
    (name.value || props.subagent.name).trim() || "团队专员";
  const effectiveDescription =
    (description.value || props.subagent.description).trim() ||
    `${effectiveName}专项协作职责`;
  const existingPrompt =
    systemPrompt.value.trim() || props.subagent.systemPrompt.trim();
  const currentPrompt =
    existingPrompt ||
    (agentMode.value === "pure-read"
      ? `你是「${effectiveName}」（只读模式），单轮独立完成主智能体委派的分析或审校任务，严禁调用任何写入或创建工具。`
      : agentMode.value === "pure-bare"
        ? `你是「${effectiveName}」（无工具盲演模式），完全隔绝工作区工具与全局大纲，仅依据当前委派上下文推演。`
        : `你是「${effectiveName}」，负责${effectiveDescription}，单轮独立完成主智能体委派任务并严格遵守工作区读写落盘边界。`);

  const parsedInput = TeamPromptAdapterInputSchema.safeParse({
    jobId: createId("inline_role_adapter"),
    mode: "merge-role",
    workspaceType: inferWorkspaceType(),
    rawPrompt: externalRawPrompt.value.trim(),
    targetRole: {
      id: props.subagent.id,
      name: effectiveName,
      description: effectiveDescription,
      systemPrompt: currentPrompt,
      agentMode: agentMode.value
    }
  });
  if (!parsedInput.success) {
    uiMessage.error(parsedInput.error.issues[0]?.message ?? "Invalid prompt.");
    return;
  }

  adapterRunning.value = true;
  try {
    let adaptedPromptText = "";
    let adaptedDescriptionText = "";
    let stripped: string[] = [];
    let preserved: string[] = [];

    const handle = startExtrasAgentTask(
      api,
      {
        modelId: chosenModelId,
        thinkingLevel: "off",
        task: {
          agentId: "team-prompt-adapter",
          profileId: "default",
          input: parsedInput.data
        }
      },
      {
        onOutput: (out) => {
          if (
            out.kind === "team-prompt-adapter-result" &&
            out.result.adaptedMembers[0]
          ) {
            adaptedPromptText = out.result.adaptedMembers[0].systemPrompt;
            adaptedDescriptionText = out.result.adaptedMembers[0].description;
            stripped = out.result.strippedConflicts;
            preserved = out.result.preservedBoundaries;
          }
        }
      }
    );
    adapterHandle = handle;
    unsubscribeAdapterEvents = api.events.subscribe(
      (evt: SystemEventEnvelope) => {
        handle.handleEvent(evt);
      }
    );

    const outcome = await handle.outcome;
    cleanupAdapterRun();
    if (outcome.status === "stopped") return;

    if (!adaptedPromptText) {
      const found = outcome.outputs.find(
        (o) => o.kind === "team-prompt-adapter-result"
      );
      if (
        found?.kind === "team-prompt-adapter-result" &&
        found.result.adaptedMembers[0]
      ) {
        adaptedPromptText = found.result.adaptedMembers[0].systemPrompt;
        adaptedDescriptionText = found.result.adaptedMembers[0].description;
        stripped = found.result.strippedConflicts;
        preserved = found.result.preservedBoundaries;
      }
    }
    if (!adaptedPromptText.trim()) return;

    previousPromptBackup.value = systemPrompt.value;
    if (!description.value.trim() && adaptedDescriptionText.trim()) {
      previousDescriptionBackup.value = description.value;
      description.value = adaptedDescriptionText
        .trim()
        .slice(0, SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH);
    } else {
      previousDescriptionBackup.value = null;
    }
    systemPrompt.value = adaptedPromptText
      .trim()
      .slice(0, SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH);
    lastStripped.value = stripped;
    lastPreserved.value = preserved;
    uiMessage.success(adapterCopy.value.doneToast);
  } catch (cause: unknown) {
    cleanupAdapterRun();
    uiMessage.error(formatError(cause, "Adaptation failed."));
  } finally {
    adapterRunning.value = false;
  }
}

const advancedSummary = computed(() => {
  const parts: string[] = [SUBAGENT_AGENT_MODE_LABELS[agentMode.value]];
  if (
    agentMode.value !== "pure-bare" &&
    webSearchMode.value &&
    webSearchMode.value !== "inherit"
  ) {
    parts.push(
      t("webSearchSummary", {
        arg0: SUBAGENT_WEB_SEARCH_LABELS[webSearchMode.value]
      })
    );
  }
  if (agentMode.value !== "standard" && draw.value?.enabled) {
    parts.push(
      draw.value.countMode === "auto"
        ? t("drawSummaryAuto")
        : t("drawSummary", { arg0: draw.value.count })
    );
  }
  if (props.subagent.modelMode === "custom") {
    const model = props.modelOptions.find(
      (option) => option.value === props.subagent.modelId
    );
    parts.push(model?.label ?? t("customModel"));
  } else {
    parts.push(t("primaryAgentModel"));
  }
  return parts.join(" · ");
});
</script>

<template>
  <div class="subagent-editor">
    <section class="editor-group" :aria-label="t('basics')">
      <h4>{{ t("basics") }}</h4>
      <label class="form-field">
        <span>{{ t("name") }}</span>
        <input
          v-model="name"
          type="text"
          :maxlength="SHORT_AGENT_SUBAGENT_NAME_MAX_LENGTH"
          :disabled="disabled"
          :placeholder="t('forExampleContinuityReview')"
        />
      </label>
      <label class="form-field">
        <span>{{ t("capabilities") }}</span>
        <textarea
          v-model="description"
          class="description-input"
          :maxlength="SHORT_AGENT_SUBAGENT_DESCRIPTION_MAX_LENGTH"
          :disabled="disabled"
          :placeholder="t('describeTheTasksItHandlesSoThePrimaryAgent')"
        />
      </label>
    </section>

    <section class="editor-group" :aria-label="t('systemPrompt')">
      <header>
        <h4>{{ t("systemPrompt") }}</h4>
        <span class="char-count"
          >{{ systemPrompt.length }} /
          {{ SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH }}</span
        >
      </header>

      <div class="inline-adapter-box">
        <button
          type="button"
          class="inline-adapter-toggle"
          :aria-expanded="adapterOpen"
          :aria-controls="adapterPanelId"
          :disabled="disabled"
          @click="adapterOpen = !adapterOpen"
        >
          <span>{{ adapterCopy.toggleTitle }}</span>
          <AppIcon
            class="advanced-chevron"
            :class="{ 'is-open': adapterOpen }"
            name="chevron"
            :size="14"
          />
        </button>

        <div
          v-if="adapterOpen"
          :id="adapterPanelId"
          class="inline-adapter-body"
        >
          <p class="inline-adapter-hint">{{ adapterCopy.hint }}</p>

          <textarea
            v-model="externalRawPrompt"
            class="inline-adapter-input"
            :disabled="disabled || adapterRunning"
            :placeholder="adapterCopy.placeholder"
            spellcheck="false"
          />

          <div class="inline-adapter-actions">
            <div v-if="modelOptions.length" class="inline-adapter-model">
              <PopupSelect
                :model-value="adapterModelId"
                :options="modelOptions"
                :accessible-label="adapterCopy.modelLabel"
                size="small"
                :disabled="disabled || adapterRunning"
                @update:model-value="adapterModelId = String($event)"
              />
            </div>

            <div class="inline-adapter-btns">
              <button
                v-if="previousPromptBackup !== null && !adapterRunning"
                type="button"
                class="inline-adapter-btn"
                @click="undoInlineAdapterFill"
              >
                {{ adapterCopy.undo }}
              </button>
              <button
                v-if="adapterRunning"
                type="button"
                class="inline-adapter-btn"
                @click="stopInlineAdapter"
              >
                {{ adapterCopy.stop }}
              </button>
              <button
                type="button"
                class="inline-adapter-btn is-primary"
                :disabled="
                  disabled || adapterRunning || !externalRawPrompt.trim()
                "
                @click="runInlineAdapter"
              >
                {{ adapterRunning ? adapterCopy.running : adapterCopy.run }}
              </button>
            </div>
          </div>

          <div
            v-if="lastStripped.length || lastPreserved.length"
            class="inline-adapter-report"
          >
            <div v-if="lastStripped.length">
              <strong>{{ adapterCopy.strippedPrefix }}</strong
              >{{ lastStripped.join("；") }}
            </div>
            <div v-if="lastPreserved.length">
              <strong>{{ adapterCopy.preservedPrefix }}</strong
              >{{ lastPreserved.slice(0, 3).join("；") }}
            </div>
          </div>
        </div>
      </div>

      <textarea
        v-model="systemPrompt"
        class="prompt-input"
        :aria-label="t('systemPrompt')"
        :maxlength="SHORT_AGENT_SUBAGENT_SYSTEM_PROMPT_MAX_LENGTH"
        :disabled="disabled"
        spellcheck="false"
        :placeholder="t('defineTheSubagentSRoleMethodsAndHandoffRequirements')"
      />
    </section>

    <section
      class="editor-group advanced-group"
      :aria-label="t('advancedSettings')"
    >
      <button
        type="button"
        class="advanced-toggle"
        :aria-expanded="advancedOpen"
        :aria-controls="advancedPanelId"
        @click="advancedOpen = !advancedOpen"
      >
        <span class="advanced-title">{{ t("advancedSettings") }}</span>
        <span class="advanced-summary">{{ advancedSummary }}</span>
        <AppIcon
          class="advanced-chevron"
          :class="{ 'is-open': advancedOpen }"
          name="chevron"
          :size="14"
        />
      </button>
      <div v-if="advancedOpen" :id="advancedPanelId" class="advanced-body">
        <SubagentModeField
          v-model="agentMode"
          :name="`subagent-agent-mode-${subagent.id}`"
          :disabled="disabled"
        />
        <SubagentWebSearchField
          v-model="webSearchMode"
          :name="`subagent-web-search-${subagent.id}`"
          :agent-mode="agentMode"
          :disabled="disabled"
        />
        <SubagentDrawField
          v-model="draw"
          :name="`subagent-draw-${subagent.id}`"
          :agent-mode="agentMode"
          :disabled="disabled"
          :model-config="modelConfig"
        />
        <SubagentModelField
          :name="`subagent-model-mode-${subagent.id}`"
          :model-mode="subagent.modelMode"
          :model-id="subagent.modelId"
          :thinking-level="subagent.thinkingLevel"
          :temperature="subagent.temperature"
          :model-options="modelOptions"
          :thinking-options="thinkingOptions"
          :temperature-options="temperatureOptions"
          :disabled="disabled"
          @set-mode="emit('setModelMode', $event)"
          @set-model-id="emit('setModelId', $event)"
          @set-thinking-level="emit('setThinkingLevel', $event)"
          @set-temperature="emit('setTemperature', $event)"
        />
      </div>
    </section>

    <footer class="editor-footer">
      <span
        >ID: <code>{{ subagent.id }}</code></span
      >
      <button type="button" :disabled="disabled" @click="emit('done')">
        {{ t("doneEditing") }}
      </button>
    </footer>
  </div>
</template>

<style scoped>
.subagent-editor {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  border-top: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
}
.editor-group {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 16px;
}
.editor-group + .editor-group {
  border-top: 1px solid var(--theme-line-soft);
}
.editor-group > header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.editor-group h4 {
  margin: 0;
  color: var(--text-tertiary);
  font-size: 0.785714rem;
  font-weight: 650;
  letter-spacing: 0.04em;
}
.inline-adapter-box {
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  background: var(--surface-raised);
  overflow: hidden;
}
.inline-adapter-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 9px 12px;
  border: 0;
  background: none;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.821429rem;
  font-weight: 580;
  text-align: left;
  cursor: pointer;
}
.inline-adapter-toggle:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}
.inline-adapter-body {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 2px 12px 12px;
  border-top: 1px solid var(--theme-line-soft);
}
.inline-adapter-hint {
  margin: 6px 0 0;
  font-size: 0.785714rem;
  line-height: 1.5;
  color: var(--text-tertiary);
}
.inline-adapter-input {
  width: 100%;
  min-height: 84px;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.821429rem;
  line-height: 1.55;
  resize: vertical;
}
.inline-adapter-input:focus {
  outline: 0;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.inline-adapter-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.inline-adapter-model {
  width: 210px;
  max-width: 100%;
}
.inline-adapter-btns {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.inline-adapter-btn {
  min-height: 30px;
  padding: 0 11px;
  border-radius: 7px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.785714rem;
  font-weight: 580;
  cursor: pointer;
}
.inline-adapter-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}
.inline-adapter-btn.is-primary {
  background: var(--neutral-solid);
  border-color: var(--neutral-solid);
  color: var(--accent-contrast);
}
.inline-adapter-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.inline-adapter-report {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--surface-muted);
  font-size: 0.75rem;
  line-height: 1.5;
  color: var(--text-secondary);
}
.advanced-group {
  padding: 0;
}
.advanced-toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 14px 16px;
  border: 0;
  background: none;
  color: var(--text-tertiary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.advanced-toggle:hover {
  background: var(--surface-hover);
}
.advanced-toggle:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--accent) 45%, transparent);
  outline-offset: -2px;
}
.advanced-title {
  flex: none;
  font-size: 0.785714rem;
  font-weight: 650;
  letter-spacing: 0.04em;
}
.advanced-summary {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 0.785714rem;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.advanced-chevron {
  flex: none;
  transition: transform 150ms ease;
}
.advanced-chevron.is-open {
  transform: rotate(90deg);
}
.advanced-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  padding: 4px 16px 18px;
}
.char-count {
  color: var(--text-tertiary);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}
.form-field {
  display: grid;
  gap: 6px;
}
.form-field > span {
  color: var(--text-secondary);
  font-size: 0.821429rem;
  font-weight: 620;
}
.form-field input,
.form-field textarea,
.prompt-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  outline: 0;
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  line-height: 1.55;
  resize: vertical;
}
.form-field input {
  min-height: 38px;
  padding: 8px 10px;
}
.form-field textarea,
.prompt-input {
  padding: 9px 10px;
}
.description-input {
  min-height: 76px;
}
.prompt-input {
  min-height: 180px;
  font-family: var(--code-font);
  font-size: 0.892857rem;
}
.form-field input:focus,
.form-field textarea:focus,
.prompt-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.form-field input::placeholder,
.form-field textarea::placeholder,
.prompt-input::placeholder {
  color: var(--text-tertiary);
}
.editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  border-top: 1px solid var(--theme-line-soft);
  color: var(--text-tertiary);
  font-size: 0.75rem;
}
.editor-footer code {
  overflow-wrap: anywhere;
  color: var(--text-secondary);
}
.editor-footer button {
  flex: none;
  padding: 7px 12px;
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  background: var(--surface-raised);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.821429rem;
  font-weight: 600;
  cursor: pointer;
}
.editor-footer button:hover:not(:disabled) {
  background: var(--surface-hover);
}
.editor-footer button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
</style>
