<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  EXPERT_STAGE_LABELS,
  EXPERT_WORKSPACE_LABELS,
  THINKING_LEVEL_LABELS,
  type ExpertPublicDetail
} from "../../shared/contracts";
import { apiFetch } from "../api";
import ExpertSandboxPanel from "../components/ExpertSandboxPanel.vue";
import { navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";
import { renderSafeMarkdown } from "../utils/markdown";
import { sanitizeHttpUrl } from "../utils/url";

const props = defineProps<{
  slugOrId: string;
}>();

const store = useMarketStore();
const expert = ref<ExpertPublicDetail | null>(null);
const loading = ref(true);

async function loadDetail(): Promise<void> {
  loading.value = true;
  try {
    const res = await apiFetch<{ expert: ExpertPublicDetail }>(
      `/api/v1/experts/${encodeURIComponent(props.slugOrId)}`
    );
    expert.value = res.expert;
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "未找到该创作专家",
      "error"
    );
    navigateTo("/");
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.slugOrId,
  () => void loadDetail()
);

onMounted(() => void loadDetail());

const renderedGuide = computed(() =>
  expert.value ? renderSafeMarkdown(expert.value.usageGuide) : ""
);

const safeSourceRepoUrl = computed(() =>
  sanitizeHttpUrl(expert.value?.sourceRepoUrl)
);

const safeSourceFileUrl = computed(() =>
  sanitizeHttpUrl(expert.value?.sourceFileUrl)
);

async function copyContact(): Promise<void> {
  if (!expert.value?.contactInfo) return;
  await navigator.clipboard.writeText(expert.value.contactInfo);
  store.notify("已复制获取卡密联络说明");
}

async function handleToggleFavorite(): Promise<void> {
  if (!expert.value) return;
  if (!store.user) {
    navigateTo(
      `/login?redirect=${encodeURIComponent(`/experts/${expert.value.slug}`)}`
    );
    return;
  }
  try {
    await store.toggleFavorite(expert.value.id, expert.value.title);
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "收藏操作失败",
      "error"
    );
  }
}
</script>

<template>
  <main class="folio-container detail-page">
    <div class="back-row">
      <a
        href="/market"
        class="back-link"
        @click.prevent="navigateTo('/market')"
      >
        ← 返回专家市场名录
      </a>
    </div>

    <div v-if="loading" class="paper-card loading-sheet">
      正在展卷读取专家档案……
    </div>

    <div v-else-if="expert" class="detail-layout">
      <section class="folio-main">
        <article class="paper-card profile-sheet">
          <div class="meta-badges">
            <span v-if="expert.isFree" class="status-pill is-ok">
              免费开源 · 无需卡密
            </span>
            <span v-else class="status-pill is-warn">卡密授权使用</span>
            <span class="seal-badge">{{
              EXPERT_WORKSPACE_LABELS[expert.workspaceType]
            }}</span>
            <span class="ink-tag">{{
              EXPERT_STAGE_LABELS[expert.stageTag]
            }}</span>
            <span class="ink-tag">
              推荐温度 {{ expert.recommendedTemperature }} ·
              {{ THINKING_LEVEL_LABELS[expert.recommendedThinking] }}
            </span>
            <span v-if="expert.antiExtractEnabled" class="status-pill is-ok">
              防套词秘卷锁已启用
            </span>
            <button
              type="button"
              class="btn-ghost btn-small"
              style="margin-left: auto"
              @click="handleToggleFavorite"
            >
              {{
                store.isFavorited(expert.id)
                  ? "★ 已收藏（客户端已同步）"
                  : "☆ 收藏至账号（同步客户端）"
              }}
            </button>
          </div>

          <h1 class="serif-heading detail-title">{{ expert.title }}</h1>
          <p class="detail-tagline">{{ expert.tagline }}</p>

          <div class="author-strip">
            <div>
              <strong>主理创作者：{{ expert.authorName }}</strong>
              <span class="author-handle">@{{ expert.authorUsername }}</span>
            </div>
            <div class="author-stats">
              <span>{{
                expert.isFree
                  ? "免卡密免费开放"
                  : `${expert.activationCount} 席卡密已激活`
              }}</span>
              <span>·</span>
              <span>{{ expert.runCount }} 次云端执笔</span>
            </div>
          </div>

          <div class="section-block">
            <h3 class="serif-heading block-heading">专家功底与定位</h3>
            <p class="overview-text">{{ expert.overview }}</p>
            <div v-if="expert.tags.length > 0" class="detail-tags">
              <span v-for="tag in expert.tags" :key="tag" class="ink-tag">
                # {{ tag }}
              </span>
            </div>
          </div>

          <div
            v-if="
              expert.sourceAuthor ||
              expert.sourceLicense ||
              safeSourceRepoUrl ||
              safeSourceFileUrl
            "
            class="section-block"
          >
            <h3 class="serif-heading block-heading">开源出处与授权协议</h3>
            <div class="attribution-card">
              <div v-if="expert.sourceAuthor" class="attr-row">
                <span class="attr-label">原作者 / 开源团队</span>
                <strong>{{ expert.sourceAuthor }}</strong>
              </div>
              <div v-if="expert.sourceLicense" class="attr-row">
                <span class="attr-label">开源授权协议</span>
                <span class="ink-tag mono-code">{{
                  expert.sourceLicense
                }}</span>
              </div>
              <div v-if="safeSourceRepoUrl" class="attr-row">
                <span class="attr-label">开源仓库</span>
                <a
                  :href="safeSourceRepoUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="source-link mono-code"
                >
                  {{ safeSourceRepoUrl }}
                </a>
              </div>
              <div v-if="safeSourceFileUrl" class="attr-row">
                <span class="attr-label">原始技能文件</span>
                <a
                  :href="safeSourceFileUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="source-link mono-code"
                >
                  {{ safeSourceFileUrl }}
                </a>
              </div>
            </div>
          </div>

          <div
            v-if="expert.sampleBefore.trim() && expert.sampleAfter.trim()"
            class="section-block"
          >
            <h3 class="serif-heading block-heading">实测执笔前后对照卷</h3>
            <div class="comparison-spread">
              <div class="spread-pane is-before">
                <span class="pane-kicker">原稿 / 粗纲输入</span>
                <pre>{{ expert.sampleBefore }}</pre>
              </div>
              <div class="spread-pane is-after">
                <span class="pane-kicker is-accent">专家执笔后成稿</span>
                <pre>{{ expert.sampleAfter }}</pre>
              </div>
            </div>
          </div>

          <div v-if="expert.usageGuide.trim()" class="section-block">
            <h3 class="serif-heading block-heading">使用心法与调用建议</h3>
            <div class="markdown-prose" v-html="renderedGuide" />
          </div>

          <div class="contact-card-box">
            <template v-if="expert.isFree">
              <div class="contact-head">
                <h3 class="serif-heading">开源免费使用 · 无需卡密</h3>
              </div>
              <p class="contact-body">
                本专家已设为免费开源开放，您无需购买或输入任何卡密，可直接在右侧试笔台输入自己的大模型
                API Key 在线执笔，或在《作家 · Writer》桌面端选中后直接调用。
              </p>
              <p v-if="expert.contactInfo" class="contact-body contact-note">
                补充说明：{{ expert.contactInfo }}
              </p>
            </template>
            <template v-else>
              <div class="contact-head">
                <h3 class="serif-heading">如何获取该专家卡密？</h3>
                <button
                  v-if="expert.contactInfo"
                  type="button"
                  class="btn-ghost btn-small"
                  @click="copyContact"
                >
                  复制联络方式
                </button>
              </div>
              <p class="contact-body">
                {{
                  expert.contactInfo ||
                  "主理人暂未填写公开获取渠道，若您已持有卡密可直接在右侧试笔台或 Writer 客户端填入使用。"
                }}
              </p>
            </template>
            <div class="creator-quick-jump">
              <span>
                <strong>桌面端账号云协同：</strong>在《作家 ·
                Writer》桌面端左下角登录同一官网账号，您收藏的专家、已认领卡密及本人发布的专家将自动双向同步。
              </span>
              <button
                type="button"
                class="btn-ghost btn-small"
                @click="navigateTo('/download')"
              >
                下载桌面端 v{{ store.latestRelease?.version || "0.2.6" }}
              </button>
            </div>
            <div
              v-if="store.user?.id === expert.authorId"
              class="creator-quick-jump"
            >
              <span>这是您发布的专家：</span>
              <button
                type="button"
                class="btn-ink btn-small"
                @click="navigateTo('/studio')"
              >
                {{
                  expert.isFree
                    ? "前往创作者书房编辑档案"
                    : "前往创作者书房编辑或批量制卡"
                }}
              </button>
            </div>
          </div>
        </article>
      </section>

      <ExpertSandboxPanel :expert="expert" />
    </div>
  </main>
</template>

<style scoped>
.detail-page {
  padding-top: 22px;
  padding-bottom: 72px;
}

.back-row {
  margin-bottom: 16px;
}

.back-link {
  font-size: 13.5px;
  color: var(--ink-secondary);
}

.back-link:hover {
  color: var(--cinnabar);
}

.loading-sheet {
  padding: 48px;
  text-align: center;
  color: var(--ink-secondary);
}

.detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.32fr) minmax(340px, 0.95fr);
  gap: 24px;
  align-items: start;
}

.profile-sheet {
  padding: 28px 30px;
}

.meta-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
}

.detail-title {
  margin: 0 0 10px;
  font-size: clamp(24px, 2.6vw, 32px);
  line-height: 1.3;
}

.detail-tagline {
  margin: 0 0 18px;
  font-size: 15.5px;
  color: var(--ink-secondary);
}

.author-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--paper-muted);
  font-size: 13.5px;
  margin-bottom: 24px;
}

.author-handle {
  margin-left: 8px;
  color: var(--ink-tertiary);
}

.author-stats {
  display: flex;
  gap: 8px;
  color: var(--ink-secondary);
}

.section-block {
  padding-top: 20px;
  margin-top: 20px;
  border-top: 1px solid var(--line-soft);
}

.block-heading {
  margin: 0 0 10px;
  font-size: 17px;
}

.overview-text {
  margin: 0 0 12px;
  white-space: pre-line;
  color: var(--ink-primary);
}

.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.attribution-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 8px;
  background: var(--paper-muted);
  border: 1px solid var(--line-soft);
}

.attr-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 13.5px;
}

.attr-label {
  min-width: 112px;
  color: var(--ink-tertiary);
  font-size: 12.5px;
}

.source-link {
  color: var(--cinnabar);
  text-decoration: underline;
  text-underline-offset: 3px;
  word-break: break-all;
  font-size: 12.5px;
}

.contact-note {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed var(--line-border);
}

.comparison-spread {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.spread-pane {
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--line-border);
  background: var(--paper-bg);
}

.spread-pane.is-after {
  border-color: color-mix(in srgb, var(--cinnabar) 38%, var(--line-border));
}

.pane-kicker {
  display: inline-block;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-tertiary);
}

.pane-kicker.is-accent {
  color: var(--cinnabar);
}

.spread-pane pre {
  margin: 0;
  white-space: pre-wrap;
  font-family: var(--font-serif);
  font-size: 13.8px;
  line-height: 1.8;
}

.contact-card-box {
  margin-top: 24px;
  padding: 18px 20px;
  border-radius: 9px;
  border: 1px dashed var(--line-border);
  background: var(--paper-muted);
}

.contact-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.contact-head h3 {
  margin: 0;
  font-size: 16px;
}

.contact-body {
  margin: 8px 0 0;
  font-size: 14px;
  color: var(--ink-secondary);
  white-space: pre-line;
}

.creator-quick-jump {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
}

.btn-small {
  min-height: 30px;
  padding: 4px 12px;
  font-size: 12.5px;
}

@media (max-width: 960px) {
  .detail-layout {
    grid-template-columns: 1fr;
  }
  .comparison-spread {
    grid-template-columns: 1fr;
  }
}
</style>
