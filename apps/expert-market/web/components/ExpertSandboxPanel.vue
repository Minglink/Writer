<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  UPSTREAM_PRESETS,
  type ExpertPublicDetail,
  type UpstreamApiProtocol
} from "../../shared/contracts";
import { streamSandboxRun } from "../api";
import { useMarketStore } from "../stores/marketStore";
import { renderSafeMarkdown } from "../utils/markdown";

const props = defineProps<{
  expert: ExpertPublicDetail;
}>();

const store = useMarketStore();

const isOwnerOrAdmin = computed(
  () =>
    store.user !== null &&
    (store.user.id === props.expert.authorId || store.user.role === "admin")
);

const keyCode = ref("");
const selectedPresetId = ref("deepseek");
const apiProtocol = ref<UpstreamApiProtocol>("openai-completions");
const baseUrl = ref("https://api.deepseek.com/v1");
const modelId = ref("deepseek-chat");
const apiKey = ref("");
const promptText = ref("");
const running = ref(false);
const outputText = ref("");
const reasoningText = ref("");
const showAdvanced = ref(false);
let activeAbort: AbortController | null = null;

watch(
  () => [props.expert.id, props.expert.isFree, store.myBoundKeys.length],
  () => {
    if (props.expert.isFree) {
      keyCode.value = "";
      return;
    }
    const bound = store.findUsableKeyForExpert(props.expert.id);
    if (bound && !keyCode.value) {
      keyCode.value = bound;
    }
  },
  { immediate: true }
);

function applyPreset(presetId: string): void {
  selectedPresetId.value = presetId;
  const found = UPSTREAM_PRESETS.find((item) => item.id === presetId);
  if (found) {
    apiProtocol.value = found.api;
    baseUrl.value = found.baseUrl;
    modelId.value = found.defaultModel;
  }
}

function fillSampleInput(): void {
  if (props.expert.sampleBefore.trim()) {
    promptText.value = `请运用您的专家法则，帮我诊断并精修以下小说草稿：\n\n${props.expert.sampleBefore}`;
  }
}

async function runSandbox(): Promise<void> {
  if (!isOwnerOrAdmin.value && !props.expert.isFree && !keyCode.value.trim()) {
    store.notify("请先填入该专家的授权卡密后再试笔", "error");
    return;
  }
  if (!apiKey.value.trim()) {
    store.notify(
      "请填入您自己的大模型 API Key（仅当次内存透传，不保存）",
      "error"
    );
    return;
  }
  if (!promptText.value.trim()) {
    store.notify("请输入需要专家处理的构想或正文段落", "error");
    return;
  }

  running.value = true;
  outputText.value = "";
  reasoningText.value = "";
  activeAbort = new AbortController();

  try {
    await streamSandboxRun({
      expertIdOrSlug: props.expert.id,
      input: {
        ...(!props.expert.isFree && keyCode.value.trim()
          ? { keyCode: keyCode.value.trim() }
          : {}),
        deviceId: getOrCreateBrowserDeviceId(),
        deviceLabel: "Web 试笔台",
        upstream: {
          api: apiProtocol.value,
          baseUrl: baseUrl.value.trim(),
          apiKey: apiKey.value.trim(),
          modelId: modelId.value.trim()
        },
        messages: [{ role: "user", content: promptText.value.trim() }]
      },
      signal: activeAbort.signal,
      onDelta(delta) {
        if (delta.reasoning) reasoningText.value += delta.reasoning;
        if (delta.text) outputText.value += delta.text;
      },
      onError(message) {
        store.notify(message, "error");
      }
    });
  } catch (error) {
    if (!activeAbort.signal.aborted) {
      store.notify(
        error instanceof Error ? error.message : "试笔连接异常",
        "error"
      );
    }
  } finally {
    running.value = false;
    activeAbort = null;
  }
}

function stopRun(): void {
  activeAbort?.abort();
}

async function copyOutput(): Promise<void> {
  if (!outputText.value) return;
  await navigator.clipboard.writeText(outputText.value);
  store.notify("已复制专家生成正文");
}

function getOrCreateBrowserDeviceId(): string {
  const key = "writer_expert_web_device_id";
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const created = `web_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return "web_ephemeral_client";
  }
}

const renderedOutput = computed(() => renderSafeMarkdown(outputText.value));
</script>

<template>
  <aside class="paper-card sandbox-card">
    <div class="sandbox-head">
      <div>
        <span class="seal-badge">{{
          expert.isFree ? "免费开源免卡密" : "云端黑盒过流"
        }}</span>
        <h2 class="serif-heading">
          {{ expert.isFree ? "免费在线试笔台" : "凭卡在线试笔台" }}
        </h2>
      </div>
      <button
        v-if="expert.sampleBefore.trim()"
        type="button"
        class="btn-ghost btn-mini"
        @click="fillSampleInput"
      >
        填入原稿示例
      </button>
    </div>

    <p class="sandbox-note">
      您的段落与模型 Key
      经加密通道发往服务器，在云端内存注入该专家的提示词后流式返回；<strong
        >您的模型 Key 绝不落盘保存。</strong
      >
    </p>

    <div v-if="isOwnerOrAdmin" class="owner-free-banner">
      您是本专家创作者（或掌院），无需消耗卡密即可直接调试。
    </div>
    <div v-else-if="expert.isFree" class="owner-free-banner">
      本专家为开源免费专家，无需卡密即可直接在线试笔。
    </div>
    <div v-else class="form-row">
      <label class="field-label" for="sandbox-key">专家授权卡密</label>
      <input
        id="sandbox-key"
        v-model="keyCode"
        type="text"
        class="field-input mono-code"
        placeholder="WEXP-XXXX-XXXX-XXXX"
      />
    </div>

    <div class="form-row">
      <div class="label-split">
        <label class="field-label" for="sandbox-preset"
          >您使用的大模型平台</label
        >
        <button
          type="button"
          class="text-toggle"
          @click="showAdvanced = !showAdvanced"
        >
          {{ showAdvanced ? "收起接口细节" : "自定义接口/模型名" }}
        </button>
      </div>
      <select
        id="sandbox-preset"
        :value="selectedPresetId"
        class="field-select"
        @change="applyPreset(($event.target as HTMLSelectElement).value)"
      >
        <option
          v-for="preset in UPSTREAM_PRESETS"
          :key="preset.id"
          :value="preset.id"
        >
          {{ preset.label }}（默认 {{ preset.defaultModel }}）
        </option>
      </select>
    </div>

    <div v-if="showAdvanced" class="advanced-grid">
      <div>
        <label class="field-label">协议类型</label>
        <select v-model="apiProtocol" class="field-select">
          <option value="openai-completions">OpenAI Chat Completions</option>
          <option value="openai-responses">OpenAI Responses</option>
          <option value="anthropic-messages">Anthropic Messages</option>
          <option value="google-generative-ai">Google Gemini</option>
        </select>
      </div>
      <div>
        <label class="field-label">模型 ID</label>
        <input v-model="modelId" type="text" class="field-input mono-code" />
      </div>
      <div class="span-two">
        <label class="field-label"
          >接口 Base URL（需在受信任域名白名单内）</label
        >
        <input v-model="baseUrl" type="url" class="field-input mono-code" />
      </div>
    </div>

    <div class="form-row">
      <label class="field-label" for="sandbox-apikey">您的模型 API Key</label>
      <input
        id="sandbox-apikey"
        v-model="apiKey"
        type="password"
        autocomplete="off"
        class="field-input mono-code"
        placeholder="sk-...（仅本次内存透传，刷新即清空）"
      />
    </div>

    <div class="form-row">
      <label class="field-label" for="sandbox-prompt"
        >待创作构想或待精修正文</label
      >
      <textarea
        id="sandbox-prompt"
        v-model="promptText"
        rows="5"
        class="field-textarea"
        placeholder="输入您的章节细纲、人物处境或需要润色的原稿段落……"
      />
    </div>

    <div class="action-bar">
      <button
        v-if="!running"
        type="button"
        class="btn-ink full-btn"
        @click="runSandbox"
      >
        请专家执笔推演
      </button>
      <button
        v-else
        type="button"
        class="btn-danger-outline full-btn"
        @click="stopRun"
      >
        停止生成
      </button>
    </div>

    <div v-if="reasoningText || outputText || running" class="output-sheet">
      <div class="output-header">
        <span class="serif-heading">执笔成稿卷</span>
        <button
          v-if="outputText"
          type="button"
          class="text-toggle"
          @click="copyOutput"
        >
          复制全文
        </button>
      </div>

      <details v-if="reasoningText" class="reasoning-box">
        <summary>查看思考推演脉络</summary>
        <pre>{{ reasoningText }}</pre>
      </details>

      <div
        v-if="outputText"
        class="markdown-prose output-body"
        v-html="renderedOutput"
      />
      <p v-else-if="running" class="streaming-hint">
        正在云端装配专家秘卷并请求模型推演……
      </p>
    </div>
  </aside>
</template>

<style scoped>
.sandbox-card {
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sandbox-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.sandbox-head h2 {
  margin: 6px 0 0;
  font-size: 20px;
}

.btn-mini {
  min-height: 30px;
  padding: 4px 10px;
  font-size: 12.5px;
}

.sandbox-note {
  margin: 0;
  padding: 10px 12px;
  border-radius: 7px;
  background: var(--paper-muted);
  color: var(--ink-secondary);
  font-size: 12.5px;
  line-height: 1.55;
}

.owner-free-banner {
  padding: 8px 12px;
  border-radius: 7px;
  background: var(--jade-ok-soft);
  color: var(--jade-ok);
  font-size: 13px;
  font-weight: 500;
}

.form-row {
  display: flex;
  flex-direction: column;
}

.label-split {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.text-toggle {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--cinnabar);
  font-size: 12.5px;
  cursor: pointer;
}

.advanced-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  padding: 12px;
  border-radius: 8px;
  background: var(--paper-muted);
}

.span-two {
  grid-column: 1 / -1;
}

.action-bar {
  margin-top: 2px;
}

.full-btn {
  width: 100%;
}

.output-sheet {
  margin-top: 6px;
  padding: 16px;
  border-radius: 8px;
  border: 1px solid var(--line-border);
  background: var(--paper-bg);
}

.output-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--line-soft);
  font-size: 14px;
}

.reasoning-box {
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--paper-muted);
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.reasoning-box pre {
  margin: 8px 0 0;
  white-space: pre-wrap;
  font-family: var(--font-sans);
}

.output-body {
  font-size: 14.5px;
  line-height: 1.8;
}

.streaming-hint {
  margin: 8px 0;
  color: var(--ink-tertiary);
  font-size: 13.5px;
}

@media (max-width: 600px) {
  .advanced-grid {
    grid-template-columns: 1fr;
  }
}
</style>
