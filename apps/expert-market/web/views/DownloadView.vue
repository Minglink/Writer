<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { SoftwareRelease } from "../../shared/contracts";
import { apiFetch } from "../api";
import { useMarketStore } from "../stores/marketStore";
import { triggerBrowserDownload } from "../utils/download";
import { renderSafeMarkdown } from "../utils/markdown";

const store = useMarketStore();
const releases = ref<SoftwareRelease[]>([]);
const loading = ref(true);

const primaryRelease = computed(
  () =>
    releases.value.find((r) => r.isLatest) ??
    releases.value[0] ??
    store.latestRelease
);

async function loadReleases(): Promise<void> {
  loading.value = true;
  try {
    const res = await apiFetch<{ items: SoftwareRelease[] }>(
      "/api/v1/releases"
    );
    releases.value = res.items;
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "读取版本列表失败",
      "error"
    );
  } finally {
    loading.value = false;
  }
}

async function downloadPlatform(
  rel: SoftwareRelease,
  targetUrl: string
): Promise<void> {
  if (!targetUrl) return;
  triggerBrowserDownload(targetUrl);
  try {
    const res = await apiFetch<{ release: SoftwareRelease }>(
      `/api/v1/releases/${encodeURIComponent(rel.id)}/download`,
      { method: "POST" }
    );
    releases.value = releases.value.map((item) =>
      item.id === res.release.id ? res.release : item
    );
    if (store.latestRelease?.id === res.release.id) {
      store.latestRelease = res.release;
    }
  } catch {
    // Non-blocking download metric.
  }
}

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

onMounted(() => void loadReleases());
</script>

<template>
  <main class="editorial-rail download-page">
    <section v-if="primaryRelease" class="download-hero">
      <div class="hero-left">
        <div class="badge-row">
          <span class="seal-badge">官方正式版安装包</span>
          <span class="mono-code ink-tag">v{{ primaryRelease.version }}</span>
          <span class="mono-code ink-tag">
            累计下载 {{ primaryRelease.downloadCount }} 次
          </span>
        </div>

        <h1 class="serif-heading">下载《作家 · Writer》双端工作台</h1>
        <p class="hero-desc">
          本地优先存储、九大 AI
          订阅账号直连、百万字防吃书接续包与云端「专家市场」无缝一体。支持
          Windows 10/11 桌面端与 Android 手机版局域网扫码免流量协同。
        </p>

        <div class="platform-buttons">
          <button
            type="button"
            class="btn-ink btn-dl-main"
            @click="downloadPlatform(primaryRelease, primaryRelease.winX64Url)"
          >
            <span>Windows 10 / 11 (x64) 安装包</span>
            <small class="mono-code">
              {{ primaryRelease.fileSizeText || "EXE" }}
            </small>
          </button>

          <button
            v-if="primaryRelease.androidUrl"
            type="button"
            class="btn-ghost btn-dl-main"
            @click="downloadPlatform(primaryRelease, primaryRelease.androidUrl)"
          >
            <span>Android 手机版 APK</span>
            <small class="mono-code">APK</small>
          </button>

          <button
            v-if="primaryRelease.winArm64Url"
            type="button"
            class="btn-ghost"
            @click="
              downloadPlatform(primaryRelease, primaryRelease.winArm64Url)
            "
          >
            Windows ARM64
          </button>

          <button
            v-if="primaryRelease.macosUrl"
            type="button"
            class="btn-ghost"
            @click="downloadPlatform(primaryRelease, primaryRelease.macosUrl)"
          >
            macOS 安装包
          </button>
        </div>

        <p class="sha-note mono-code">
          发布日期：{{ formatDate(primaryRelease.publishedAt) }} · 校验说明：{{
            primaryRelease.sha256Text || "官方构建签名"
          }}
        </p>
      </div>

      <div class="paper-card quickstart-card">
        <h3 class="serif-heading">首次安装 · 三步开写</h3>
        <ol>
          <li>
            <strong>选定本地作品目录：</strong>所有书籍均以开放的
            <code class="mono-code">writer.json</code> + UTF-8 Markdown
            保存在您自己的电脑硬盘中。
          </li>
          <li>
            <strong>连接模型池：</strong>在「设置 → 订阅模型管理」一键直连已有
            AI 会员账号，或填入自定义大模型 API Key。
          </li>
          <li>
            <strong>开书或挂载云端专家：</strong
            >新建长篇/短篇蓝图，输入「专家市场」卡密即可请名家秘技为您执笔把关。
          </li>
        </ol>
        <div class="community-strip">
          <span v-if="store.siteSettings.qqGroup">
            官方 QQ 群：<strong class="mono-code">{{
              store.siteSettings.qqGroup
            }}</strong>
          </span>
          <a
            v-if="store.siteSettings.githubUrl"
            :href="store.siteSettings.githubUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub 开源主页 ↗
          </a>
          <a
            v-if="store.siteSettings.communityUrl"
            :href="store.siteSettings.communityUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            技术交流社区 ↗
          </a>
        </div>
      </div>
    </section>

    <div class="chapter-divider">
      <span>RELEASE CHRONICLE</span>
      <span>《作家 · Writer》版本演进志</span>
    </div>

    <section class="changelog-section">
      <div v-if="loading" class="paper-card empty-card">
        正在读取版本发布记录……
      </div>

      <div v-else-if="releases.length === 0" class="paper-card empty-card">
        暂无已发布的客户端版本记录。
      </div>

      <div v-else class="timeline-list">
        <article
          v-for="rel in releases"
          :key="rel.id"
          class="paper-card release-entry"
        >
          <div class="entry-meta">
            <span class="mono-code ver-tag">v{{ rel.version }}</span>
            <span v-if="rel.isLatest" class="seal-badge">当前最新推荐</span>
            <span class="ink-tag">{{
              rel.channel === "stable" ? "正式通道" : "预览通道"
            }}</span>
            <time class="mono-code pub-date">{{
              formatDate(rel.publishedAt)
            }}</time>
          </div>

          <div class="entry-body">
            <div class="entry-head">
              <h2 class="serif-heading">{{ rel.title }}</h2>
              <div class="entry-actions">
                <button
                  type="button"
                  class="btn-ghost btn-mini"
                  @click="downloadPlatform(rel, rel.winX64Url)"
                >
                  获取桌面版 ({{ rel.downloadCount }})
                </button>
                <button
                  v-if="rel.androidUrl"
                  type="button"
                  class="btn-ghost btn-mini"
                  @click="downloadPlatform(rel, rel.androidUrl)"
                >
                  Android APK
                </button>
              </div>
            </div>
            <div
              class="markdown-prose"
              v-html="renderSafeMarkdown(rel.releaseNotesMd)"
            />
          </div>
        </article>
      </div>
    </section>
  </main>
</template>

<style scoped>
.download-page {
  padding-bottom: 72px;
}

.download-hero {
  padding: 44px clamp(18px, 4vw, 44px);
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 30px;
  align-items: start;
}

.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.hero-left h1 {
  margin: 0 0 14px;
  font-size: clamp(25px, 2.75vw, 34px);
  line-height: 1.28;
  text-wrap: balance;
}

.hero-desc {
  margin: 0 0 24px;
  font-size: 15.5px;
  color: var(--ink-secondary);
  line-height: 1.75;
}

.platform-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}

.btn-dl-main {
  min-height: 46px;
  padding: 10px 22px;
  font-size: 15px;
  gap: 10px;
}

.btn-dl-main small {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 12px;
  line-height: 1.2;
  text-decoration: none;
  opacity: 0.92;
}

.sha-note {
  margin: 0;
  font-size: 12px;
  color: var(--ink-tertiary);
  word-break: break-all;
}

.quickstart-card {
  padding: 24px 26px;
}

.quickstart-card h3 {
  margin: 0 0 14px;
  font-size: 18px;
}

.quickstart-card ol {
  margin: 0 0 18px;
  padding-left: 18px;
  font-size: 13.8px;
  color: var(--ink-secondary);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.community-strip {
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  font-size: 13px;
}

.community-strip a {
  color: var(--cinnabar);
  font-weight: 500;
}

.changelog-section {
  padding: 30px clamp(18px, 4vw, 44px) 0;
}

.timeline-list {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.release-entry {
  padding: 24px 28px;
  display: grid;
  grid-template-columns: 200px 1fr;
  gap: 24px;
}

.entry-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.ver-tag {
  font-size: 20px;
  font-weight: 700;
  color: var(--ink-primary);
}

.pub-date {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.entry-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 8px;
}

.entry-head h2 {
  margin: 0;
  font-size: 20px;
}

.entry-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn-mini {
  min-height: 32px;
  padding: 4px 12px;
  font-size: 12.5px;
}

.empty-card {
  padding: 40px;
  text-align: center;
  color: var(--ink-secondary);
}

@media (max-width: 900px) {
  .download-hero,
  .release-entry {
    grid-template-columns: 1fr;
  }
  .entry-meta {
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
  }
}
</style>
