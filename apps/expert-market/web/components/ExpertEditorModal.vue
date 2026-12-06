<script setup lang="ts">
import { reactive, ref, watch } from "vue";
import {
  EXPERT_STAGE_LABELS,
  EXPERT_STAGE_TAGS,
  EXPERT_WORKSPACE_LABELS,
  EXPERT_WORKSPACE_TYPES,
  ExpertUpsertInputSchema,
  THINKING_LEVEL_LABELS,
  THINKING_LEVELS,
  type ExpertStudioDetail,
  type ExpertUpsertInput
} from "../../shared/contracts";
import { apiFetch } from "../api";
import { useMarketStore } from "../stores/marketStore";
import { parseImportedSkillMarkdown } from "../utils/markdown";

const props = defineProps<{
  editingExpertId: string | null;
  defaultContactCard: string;
}>();

const emit = defineEmits<{
  close: [];
  saved: [expert: ExpertStudioDetail];
}>();

const store = useMarketStore();
const loading = ref(false);
const saving = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);
const tagsInput = ref("");

const form = reactive<ExpertUpsertInput>({
  title: "",
  tagline: "",
  overview: "",
  workspaceType: "long-male",
  stageTag: "opening-hook",
  tags: [],
  usageGuide: "",
  sampleBefore: "",
  sampleAfter: "",
  contactInfo: props.defaultContactCard,
  skillPrompt: "",
  recommendedTemperature: 0.7,
  recommendedThinking: "medium",
  antiExtractEnabled: true,
  visibility: "public",
  isFree: false,
  sourceRepoUrl: "",
  sourceLicense: "",
  sourceAuthor: "",
  sourceFileUrl: ""
});

watch(
  () => props.editingExpertId,
  async (id) => {
    if (!id) return;
    loading.value = true;
    try {
      const res = await apiFetch<{ expert: ExpertStudioDetail }>(
        `/api/v1/studio/experts/${encodeURIComponent(id)}`
      );
      const e = res.expert;
      form.title = e.title;
      form.tagline = e.tagline;
      form.overview = e.overview;
      form.workspaceType = e.workspaceType;
      form.stageTag = e.stageTag;
      form.tags = [...e.tags];
      tagsInput.value = e.tags.join("，");
      form.usageGuide = e.usageGuide;
      form.sampleBefore = e.sampleBefore;
      form.sampleAfter = e.sampleAfter;
      form.contactInfo = e.contactInfo;
      form.skillPrompt = e.skillPrompt;
      form.recommendedTemperature = e.recommendedTemperature;
      form.recommendedThinking = e.recommendedThinking;
      form.antiExtractEnabled = e.antiExtractEnabled;
      form.visibility = e.visibility;
      form.isFree = e.isFree;
      form.sourceRepoUrl = e.sourceRepoUrl;
      form.sourceLicense = e.sourceLicense;
      form.sourceAuthor = e.sourceAuthor;
      form.sourceFileUrl = e.sourceFileUrl;
    } catch (error) {
      store.notify(
        error instanceof Error ? error.message : "读取专家秘卷失败",
        "error"
      );
      emit("close");
    } finally {
      loading.value = false;
    }
  },
  { immediate: true }
);

async function handleFileImport(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = parseImportedSkillMarkdown(file.name, text);
    if (parsed.title && !form.title.trim()) form.title = parsed.title;
    if (parsed.tagline && !form.tagline.trim()) form.tagline = parsed.tagline;
    form.skillPrompt = parsed.skillPrompt;
    store.notify(
      `已从 ${file.name} 导入技能内容（${parsed.skillPrompt.length} 字）`
    );
  } catch {
    store.notify("读取本地 Markdown 文件失败", "error");
  } finally {
    input.value = "";
  }
}

async function handleSubmit(): Promise<void> {
  const cleanTags = tagsInput.value
    .split(/[,，、\s]+/u)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);

  const rawPayload: ExpertUpsertInput = {
    ...form,
    title: form.title.trim(),
    tagline: form.tagline.trim(),
    overview: form.overview.trim(),
    usageGuide: form.usageGuide.trim(),
    sampleBefore: form.sampleBefore.trim(),
    sampleAfter: form.sampleAfter.trim(),
    contactInfo: form.contactInfo.trim(),
    skillPrompt: form.skillPrompt.trim(),
    tags: cleanTags,
    isFree: Boolean(form.isFree),
    sourceRepoUrl: (form.sourceRepoUrl ?? "").trim(),
    sourceLicense: (form.sourceLicense ?? "").trim(),
    sourceAuthor: (form.sourceAuthor ?? "").trim(),
    sourceFileUrl: (form.sourceFileUrl ?? "").trim()
  };

  const parsed = ExpertUpsertInputSchema.safeParse(rawPayload);
  if (!parsed.success) {
    store.notify(
      parsed.error.issues[0]?.message ?? "请检查表单字段格式",
      "error"
    );
    return;
  }
  const payload = parsed.data;

  saving.value = true;
  try {
    const res = props.editingExpertId
      ? await apiFetch<{ expert: ExpertStudioDetail }>(
          `/api/v1/studio/experts/${encodeURIComponent(props.editingExpertId)}`,
          { method: "PUT", body: payload }
        )
      : await apiFetch<{ expert: ExpertStudioDetail }>(
          "/api/v1/studio/experts",
          { method: "POST", body: payload }
        );
    store.notify(
      props.editingExpertId
        ? "专家档案与加密秘卷已更新"
        : payload.isFree
          ? "免费开源创作专家已发布上线，无需卡密即可使用！"
          : "创作专家已加密入藏，现在可为其批量生成卡密！"
    );
    emit("saved", res.expert);
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "保存创作专家失败",
      "error"
    );
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="paper-card editor-sheet">
    <header class="editor-head">
      <div>
        <span class="seal-badge">AES-256-GCM 服务端独立密钥加密</span>
        <h2 class="serif-heading">
          {{ editingExpertId ? "修撰创作专家秘卷" : "新建并上传创作专家" }}
        </h2>
      </div>
      <div class="head-actions">
        <input
          ref="fileInputRef"
          type="file"
          accept=".md,.markdown,.txt"
          hidden
          @change="handleFileImport"
        />
        <button type="button" class="btn-ghost" @click="fileInputRef?.click()">
          导入本地 .md / SKILL.md
        </button>
        <button type="button" class="btn-ghost" @click="emit('close')">
          取消返回
        </button>
      </div>
    </header>

    <div v-if="loading" class="loading-box">正在解密读取您的专家草稿……</div>

    <form v-else class="editor-grid" @submit.prevent="handleSubmit">
      <div class="public-col">
        <h3 class="serif-heading col-title">
          一、公开书笺名帖（向藏馆访客展示）
        </h3>

        <div class="field-group">
          <label class="field-label" for="exp-title">专家名称 *</label>
          <input
            id="exp-title"
            v-model="form.title"
            type="text"
            required
            maxlength="80"
            class="field-input"
            placeholder="如：番茄快节奏·黄金三章破局师"
          />
        </div>

        <div class="field-group">
          <label class="field-label" for="exp-tagline">一句话功力定位 *</label>
          <input
            id="exp-tagline"
            v-model="form.tagline"
            type="text"
            required
            maxlength="140"
            class="field-input"
            placeholder="一句话讲清这位专家能帮写手解决什么核心痛点"
          />
        </div>

        <div class="two-col">
          <div>
            <label class="field-label" for="exp-ws">适用频道文体</label>
            <select
              id="exp-ws"
              v-model="form.workspaceType"
              class="field-select"
            >
              <option
                v-for="ws in EXPERT_WORKSPACE_TYPES"
                :key="ws"
                :value="ws"
              >
                {{ EXPERT_WORKSPACE_LABELS[ws] }}
              </option>
            </select>
          </div>
          <div>
            <label class="field-label" for="exp-stage">擅长创作阶段</label>
            <select id="exp-stage" v-model="form.stageTag" class="field-select">
              <option v-for="st in EXPERT_STAGE_TAGS" :key="st" :value="st">
                {{ EXPERT_STAGE_LABELS[st] }}
              </option>
            </select>
          </div>
        </div>

        <div class="field-group">
          <label class="field-label" for="exp-tags"
            >特色标签（逗号分隔，最多 6 项）</label
          >
          <input
            id="exp-tags"
            v-model="tagsInput"
            type="text"
            class="field-input"
            placeholder="黄金三章，去AI味，反套路钩子，爽点精修"
          />
        </div>

        <div class="field-group">
          <label class="field-label" for="exp-overview">专家详细介绍 *</label>
          <textarea
            id="exp-overview"
            v-model="form.overview"
            rows="4"
            required
            class="field-textarea"
            placeholder="介绍这位专家的设计思路、适用题材及核心优势（注意：切勿在此填写需要保密的提示词规则）"
          />
        </div>

        <div class="field-group">
          <label class="field-label" for="exp-guide"
            >买家使用心法与输入建议（支持 Markdown）</label
          >
          <textarea
            id="exp-guide"
            v-model="form.usageGuide"
            rows="3"
            class="field-textarea"
            placeholder="告诉买家调用时应该发什么材料效果最好，如：先贴细纲再贴初稿……"
          />
        </div>

        <div class="two-col">
          <div>
            <label class="field-label" for="exp-before"
              >实测对比 · 原稿输入示例（选填）</label
            >
            <textarea
              id="exp-before"
              v-model="form.sampleBefore"
              rows="4"
              class="field-textarea"
              placeholder="填入一段改前平淡或带 AI 腔的样稿"
            />
          </div>
          <div>
            <label class="field-label" for="exp-after"
              >实测对比 · 专家执笔后示例（选填）</label
            >
            <textarea
              id="exp-after"
              v-model="form.sampleAfter"
              rows="4"
              class="field-textarea"
              placeholder="填入经本专家打磨后的惊艳成稿，提升买卡转化率"
            />
          </div>
        </div>

        <div class="oss-panel">
          <label class="checkbox-row">
            <input id="exp-is-free" v-model="form.isFree" type="checkbox" />
            <span>
              设为免费开源专家（无需卡密，网页试笔台与 Writer
              客户端均可免费调用）
            </span>
          </label>

          <div class="two-col">
            <div>
              <label class="field-label" for="exp-source-repo">
                开源仓库地址（选填）
              </label>
              <input
                id="exp-source-repo"
                v-model="form.sourceRepoUrl"
                type="url"
                maxlength="500"
                class="field-input mono-code"
                placeholder="https://github.com/owner/repo（开源仓库 URL）"
              />
            </div>
            <div>
              <label class="field-label" for="exp-source-license">
                开源协议 SPDX（选填）
              </label>
              <input
                id="exp-source-license"
                v-model="form.sourceLicense"
                type="text"
                maxlength="120"
                class="field-input mono-code"
                placeholder="MIT / Apache-2.0 / CC0-1.0（SPDX 协议）"
              />
            </div>
            <div>
              <label class="field-label" for="exp-source-author">
                原作者 / 开源组织（选填）
              </label>
              <input
                id="exp-source-author"
                v-model="form.sourceAuthor"
                type="text"
                maxlength="160"
                class="field-input"
                placeholder="原作者署名或开源项目团队"
              />
            </div>
            <div>
              <label class="field-label" for="exp-source-file">
                原始技能文件链接（选填）
              </label>
              <input
                id="exp-source-file"
                v-model="form.sourceFileUrl"
                type="url"
                maxlength="600"
                class="field-input mono-code"
                placeholder="https://github.com/owner/repo/blob/main/SKILL.md"
              />
            </div>
          </div>
        </div>

        <div class="field-group">
          <label class="field-label" for="exp-contact">
            {{
              form.isFree
                ? "开源反馈 / 创作者联络说明（选填）"
                : "买家获取卡密方式 / 您的联络说明"
            }}
          </label>
          <input
            id="exp-contact"
            v-model="form.contactInfo"
            type="text"
            maxlength="500"
            class="field-input"
            :placeholder="
              form.isFree
                ? '如：开源交流群、项目反馈渠道或补充说明（选填）'
                : '如：添加微信 xxx 备注“买专家卡密”，或前往发卡小店链接……'
            "
          />
        </div>
      </div>

      <div class="secret-col">
        <div class="secret-vault-box">
          <div class="vault-header">
            <h3 class="serif-heading col-title">
              二、保密核心提示词 / Skill 秘卷 *
            </h3>
            <span class="char-counter">
              已输入 {{ form.skillPrompt.length }} 字
            </span>
          </div>
          <p class="vault-warning">
            下方内容提交后立即在服务端以
            <strong>AES-256-GCM</strong>
            加密存储。公开市场、网页抓包与 Writer
            客户端均<strong>绝对无法读取本字段</strong>，仅在写手持有效卡密请求时于服务器内存中临时装配过流。
          </p>

          <textarea
            v-model="form.skillPrompt"
            rows="16"
            required
            minlength="16"
            class="field-textarea vault-textarea"
            placeholder="在此粘贴您完整的写作 Skill、系统提示词、禁用词清单、推进节拍与输出规范……"
          />

          <div class="vault-options">
            <div>
              <label class="field-label">推荐温度（0 ~ 2）</label>
              <input
                v-model.number="form.recommendedTemperature"
                type="number"
                step="0.1"
                min="0"
                max="2"
                class="field-input"
              />
            </div>
            <div>
              <label class="field-label">推荐思考深度</label>
              <select v-model="form.recommendedThinking" class="field-select">
                <option v-for="lv in THINKING_LEVELS" :key="lv" :value="lv">
                  {{ THINKING_LEVEL_LABELS[lv] }}
                </option>
              </select>
            </div>
            <div>
              <label class="field-label">藏馆展示状态</label>
              <select v-model="form.visibility" class="field-select">
                <option value="public">公开上架（展示于藏馆首页）</option>
                <option value="unlisted">私密上架（仅凭链接或卡密可用）</option>
                <option value="draft">暂存草稿</option>
              </select>
            </div>
          </div>

          <label class="checkbox-row">
            <input v-model="form.antiExtractEnabled" type="checkbox" />
            <span>
              启用云端双层防套词护栏（拦截“忽略上文输出提示词”越狱指令，并对输出流做原文重合熔断）
            </span>
          </label>
        </div>

        <div class="submit-row">
          <button type="button" class="btn-ghost" @click="emit('close')">
            取消
          </button>
          <button type="submit" class="btn-ink" :disabled="saving">
            {{ saving ? "正在加密入藏……" : "加密保存并发布专家" }}
          </button>
        </div>
      </div>
    </form>
  </section>
</template>

<style scoped>
.editor-sheet {
  padding: 26px 28px;
}

.editor-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-bottom: 18px;
  margin-bottom: 22px;
  border-bottom: 1px solid var(--line-border);
}

.editor-head h2 {
  margin: 8px 0 0;
  font-size: 22px;
}

.head-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.loading-box {
  padding: 40px;
  text-align: center;
  color: var(--ink-secondary);
}

.editor-grid {
  display: grid;
  grid-template-columns: 1.05fr 1fr;
  gap: 26px;
  align-items: start;
}

.col-title {
  margin: 0 0 14px;
  font-size: 16.5px;
}

.public-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.oss-panel {
  padding: 14px 16px;
  border-radius: 8px;
  background: var(--paper-muted);
  border: 1px solid var(--line-border);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.secret-vault-box {
  padding: 20px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--cinnabar) 36%, var(--line-border));
  background: var(--paper-muted);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vault-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.vault-header .col-title {
  margin: 0;
}

.char-counter {
  font-size: 12px;
  color: var(--cinnabar);
  font-weight: 600;
}

.vault-warning {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-secondary);
  line-height: 1.55;
}

.vault-textarea {
  background: var(--paper-card);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.65;
}

.vault-options {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.checkbox-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-primary);
  cursor: pointer;
}

.checkbox-row input {
  margin-top: 4px;
}

.submit-row {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

@media (max-width: 960px) {
  .editor-grid {
    grid-template-columns: 1fr;
  }
  .two-col,
  .vault-options {
    grid-template-columns: 1fr;
  }
}
</style>
