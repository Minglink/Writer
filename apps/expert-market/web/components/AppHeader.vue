<script setup lang="ts">
import { activeRoute, navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";
import WriterWordmark from "./WriterWordmark.vue";

const store = useMarketStore();

function handleAnnouncementClick(): void {
  const link = store.siteSettings.announcementLink.trim();
  if (!link) return;
  if (/^https?:\/\//iu.test(link)) {
    window.open(link, "_blank", "noopener,noreferrer");
  } else {
    navigateTo(link);
  }
}

async function handleSignOut(): Promise<void> {
  await store.signOut();
  if (activeRoute.value.name === "workspace") {
    navigateTo("/");
  }
}
</script>

<template>
  <div class="header-stack">
    <div
      v-if="
        store.siteSettings.announcementEnabled &&
        store.siteSettings.announcementText
      "
      class="announcement-ribbon"
      role="region"
      aria-label="全站公告"
    >
      <div class="folio-container ribbon-inner">
        <span class="ribbon-tag mono-code">RELEASE</span>
        <button
          type="button"
          class="ribbon-text"
          @click="handleAnnouncementClick"
        >
          {{ store.siteSettings.announcementText }}
          <span v-if="store.siteSettings.announcementLink" class="ribbon-arrow">
            →
          </span>
        </button>
      </div>
    </div>

    <header class="site-header">
      <div class="folio-container header-inner">
        <a href="/" class="brand-link" @click.prevent="navigateTo('/')">
          <img
            src="/app-icon.png"
            alt="作家 Writer 官方图标"
            class="brand-icon"
          />
          <span class="brand-lockup">
            <span class="brand-primary">
              <strong class="serif-heading cn-name">作家</strong>
              <span class="brand-dot">·</span>
              <WriterWordmark />
            </span>
            <small class="mono-code">LOCAL-FIRST BOOK DESK &amp; ATELIER</small>
          </span>
        </a>

        <nav class="main-nav" aria-label="主导航">
          <a
            href="/"
            :class="{ active: activeRoute.name === 'home' }"
            @click.prevent="navigateTo('/')"
          >
            作家官网
          </a>
          <a
            href="/market"
            :class="{
              active:
                activeRoute.name === 'market' ||
                activeRoute.name === 'expert-detail'
            }"
            @click.prevent="navigateTo('/market')"
          >
            专家市场
          </a>
          <a
            href="/teams"
            :class="{ active: activeRoute.name === 'teams' }"
            @click.prevent="navigateTo('/teams')"
          >
            智能体团队
          </a>
          <a
            href="/verify"
            :class="{ active: activeRoute.name === 'verify' }"
            @click.prevent="navigateTo('/verify')"
          >
            卡密查验
          </a>
          <a
            href="/download"
            :class="{ active: activeRoute.name === 'download' }"
            @click.prevent="navigateTo('/download')"
          >
            客户端下载
          </a>
        </nav>

        <div class="header-actions">
          <button
            type="button"
            class="theme-toggle"
            :title="
              store.theme === 'day'
                ? '切换为松烟夜间模式'
                : '切换为宣纸日间模式'
            "
            @click="store.toggleTheme()"
          >
            {{ store.theme === "day" ? "松烟夜" : "宣纸昼" }}
          </button>

          <template v-if="store.user">
            <button
              type="button"
              class="btn-ink btn-header-studio"
              :class="{ 'is-current': activeRoute.name === 'workspace' }"
              @click="navigateTo('/workspace')"
            >
              个人书房
            </button>
            <button
              type="button"
              class="user-chip"
              title="进入账号与个人书房"
              @click="navigateTo('/workspace?tab=security')"
            >
              <span class="user-dot" />
              <span>{{ store.user.displayName }}</span>
            </button>
            <button type="button" class="signout-link" @click="handleSignOut">
              退出
            </button>
          </template>

          <template v-else>
            <button
              type="button"
              class="btn-ghost btn-header-auth"
              :class="{
                'is-active':
                  activeRoute.name === 'auth' &&
                  activeRoute.authMode === 'login'
              }"
              @click="navigateTo('/login')"
            >
              登录
            </button>
            <button
              v-if="store.siteSettings.allowRegistration"
              type="button"
              class="btn-ink btn-header-auth"
              @click="navigateTo('/register')"
            >
              免费注册
            </button>
          </template>
        </div>
      </div>
    </header>
  </div>
</template>

<style scoped>
.header-stack {
  position: sticky;
  top: 0;
  z-index: 50;
}

.announcement-ribbon {
  background: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
  font-size: 12.5px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.ribbon-inner {
  min-height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding-top: 4px;
  padding-bottom: 4px;
}

.ribbon-tag {
  padding: 1px 6px;
  border-radius: 3px;
  border: 1px solid currentColor;
  opacity: 0.78;
  font-size: 10.5px;
}

.ribbon-text {
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.ribbon-text:hover {
  text-decoration: underline;
}

.ribbon-arrow {
  margin-left: 4px;
}

.site-header {
  background: color-mix(in srgb, var(--paper-bg) 92%, transparent);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--line-border);
}

.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 66px;
  flex-wrap: wrap;
  padding-top: 8px;
  padding-bottom: 8px;
}

.brand-link {
  display: inline-flex;
  align-items: center;
  gap: 11px;
}

.brand-icon {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  display: block;
  box-shadow: 0 2px 6px rgba(24, 22, 18, 0.14);
}

.brand-lockup {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.brand-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  line-height: 1;
}

.cn-name {
  font-size: 19px;
}

.brand-dot {
  color: var(--ink-tertiary);
}

.brand-lockup small {
  font-size: 9.5px;
  letter-spacing: 0.08em;
  color: var(--ink-tertiary);
}

.main-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.main-nav a {
  padding: 6px 13px;
  border-radius: 6px;
  font-size: 14px;
  color: var(--ink-secondary);
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.main-nav a:hover {
  color: var(--ink-primary);
  background: var(--paper-muted);
}

.main-nav a.active {
  color: var(--ink-primary);
  font-weight: 600;
  background: var(--paper-muted);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.theme-toggle {
  padding: 5px 11px;
  border-radius: 6px;
  border: 1px solid var(--line-border);
  background: var(--paper-card);
  color: var(--ink-secondary);
  font-size: 12.5px;
  cursor: pointer;
}

.theme-toggle:hover {
  background: var(--paper-hover);
  color: var(--ink-primary);
}

.btn-header-auth,
.btn-header-studio {
  min-height: 34px;
  padding: 5px 14px;
  font-size: 13px;
}

.btn-header-auth.is-active {
  border-color: var(--ink-primary);
  color: var(--ink-primary);
  font-weight: 600;
}

.user-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--line-border);
  background: var(--paper-card);
  font-size: 13px;
  cursor: pointer;
}

.user-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--jade-ok);
}

.signout-link {
  border: 0;
  background: transparent;
  color: var(--ink-tertiary);
  font-size: 13px;
  cursor: pointer;
  padding: 4px 6px;
}

.signout-link:hover {
  color: var(--cinnabar);
}

@media (max-width: 860px) {
  .main-nav {
    order: 3;
    width: 100%;
    justify-content: space-between;
    border-top: 1px solid var(--line-soft);
    padding-top: 6px;
  }
}
</style>
