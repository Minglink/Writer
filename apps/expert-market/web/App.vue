<script setup lang="ts">
import { onMounted } from "vue";
import AppHeader from "./components/AppHeader.vue";
import ToastHost from "./components/ToastHost.vue";
import WriterWordmark from "./components/WriterWordmark.vue";
import { activeRoute, navigateTo } from "./router";
import { useMarketStore } from "./stores/marketStore";
import AgentTeamsView from "./views/AgentTeamsView.vue";
import AuthView from "./views/AuthView.vue";
import DownloadView from "./views/DownloadView.vue";
import ExpertDetailView from "./views/ExpertDetailView.vue";
import GalleryView from "./views/GalleryView.vue";
import HomeView from "./views/HomeView.vue";
import VerifyKeyView from "./views/VerifyKeyView.vue";
import WebmasterView from "./views/WebmasterView.vue";
import WorkspaceView from "./views/WorkspaceView.vue";

const store = useMarketStore();

onMounted(() => {
  void store.restoreSession();
});
</script>

<template>
  <!-- Isolated Standalone Webmaster Admin Console (Zero Public Chrome) -->
  <div v-if="activeRoute.name === 'webmaster'" class="standalone-admin-root">
    <WebmasterView />
    <ToastHost />
  </div>

  <!-- Public Official Website & User Personal Workspace -->
  <div v-else class="app-shell">
    <AppHeader />

    <div class="app-body">
      <HomeView v-if="activeRoute.name === 'home'" />
      <GalleryView v-else-if="activeRoute.name === 'market'" />
      <AgentTeamsView v-else-if="activeRoute.name === 'teams'" />
      <VerifyKeyView v-else-if="activeRoute.name === 'verify'" />
      <DownloadView v-else-if="activeRoute.name === 'download'" />
      <ExpertDetailView
        v-else-if="activeRoute.name === 'expert-detail'"
        :slug-or-id="activeRoute.param ?? ''"
      />
      <WorkspaceView v-else-if="activeRoute.name === 'workspace'" />
      <AuthView v-else-if="activeRoute.name === 'auth'" />
    </div>

    <footer class="site-footer">
      <div class="folio-container footer-grid">
        <div class="colophon-main">
          <div class="footer-lockup">
            <img
              src="/app-icon.png"
              alt="Writer"
              class="footer-icon"
              aria-hidden="true"
            />
            <strong class="serif-heading">作家</strong>
            <span>·</span>
            <WriterWordmark />
          </div>
          <p>
            {{
              store.siteSettings.siteSubtitle
            }}。本地优先存储守护全书资产主权，云端专家市场守护创作者独门秘技。
          </p>
        </div>

        <div class="footer-col">
          <h4 class="mono-code">PRODUCT</h4>
          <a href="/" @click.prevent="navigateTo('/')">作家官网首页</a>
          <a href="/download" @click.prevent="navigateTo('/download')">
            客户端下载与版本志
          </a>
          <a
            v-if="store.siteSettings.githubUrl"
            :href="store.siteSettings.githubUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub 开源仓库 ↗
          </a>
        </div>

        <div class="footer-col">
          <h4 class="mono-code">EXPERT MARKET</h4>
          <a href="/market" @click.prevent="navigateTo('/market')">
            浏览专家市场
          </a>
          <a href="/teams" @click.prevent="navigateTo('/teams')">
            免费智能体团队广场
          </a>
          <a href="/verify" @click.prevent="navigateTo('/verify')">
            卡密真伪与余量查验
          </a>
          <a
            href="/workspace"
            @click.prevent="
              navigateTo(
                store.user ? '/workspace' : '/login?redirect=/workspace'
              )
            "
          >
            创作者入驻与批量制卡
          </a>
        </div>

        <div class="footer-col">
          <h4 class="mono-code">ACCOUNT &amp; COMMUNITY</h4>
          <template v-if="!store.user">
            <a href="/login" @click.prevent="navigateTo('/login')">用户登录</a>
            <a href="/register" @click.prevent="navigateTo('/register')">
              免费注册作家账号
            </a>
          </template>
          <span v-if="store.siteSettings.qqGroup">
            QQ 交流群：{{ store.siteSettings.qqGroup }}
          </span>
          <a
            v-if="store.siteSettings.communityUrl"
            :href="store.siteSettings.communityUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenOrigin 技术论坛 ↗
          </a>
        </div>
      </div>
    </footer>

    <ToastHost />
  </div>
</template>

<style scoped>
.standalone-admin-root {
  min-height: 100vh;
  background: var(--paper-bg);
}

.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-body {
  flex: 1;
}

.site-footer {
  border-top: 1px solid var(--line-border);
  background: var(--paper-card);
  padding: 40px 0 44px;
  font-size: 13.5px;
  color: var(--ink-secondary);
}

.footer-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr 1fr;
  gap: 28px;
}

.footer-lockup {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-primary);
  margin-bottom: 10px;
}

.footer-icon {
  width: 24px;
  height: 24px;
  border-radius: 5px;
}

.colophon-main p {
  margin: 0;
  max-width: 340px;
  font-size: 13px;
  color: var(--ink-tertiary);
  line-height: 1.7;
}

.footer-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.footer-col h4 {
  margin: 0 0 4px;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--ink-tertiary);
}

.footer-col a:hover {
  color: var(--cinnabar);
}

@media (max-width: 860px) {
  .footer-grid {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 520px) {
  .footer-grid {
    grid-template-columns: 1fr;
  }
}
</style>
