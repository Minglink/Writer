<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import type {
  DailyMetricPoint,
  DatabaseHealthReport,
  ExpertPublicSummary,
  LicenseKeyRecord,
  SecurityAuditLogItem,
  SiteSettings,
  SoftwareRelease,
  SoftwareReleaseUpsertInput,
  UserPublic
} from "../../shared/contracts";
import { adminApiFetch, apiFetch, setStoredAdminToken } from "../api";
import WriterWordmark from "../components/WriterWordmark.vue";
import { navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";

interface OverviewStats {
  userCount: number;
  expertCount: number;
  publicExpertCount: number;
  featuredExpertCount: number;
  freeExpertCount: number;
  totalKeyCount: number;
  activeKeyCount: number;
  totalRunCount: number;
  totalDownloadCount: number;
  guardrailBlockCount: number;
}

interface DomainItem {
  domain: string;
  providerLabel: string;
  enabled: boolean;
  isBuiltin: boolean;
}

type AdminUserItem = UserPublic & {
  status: "active" | "disabled";
  expertCount: number;
  keyCount: number;
};

type AdminSection =
  | "dashboard"
  | "cms"
  | "releases"
  | "experts"
  | "users-keys"
  | "security-db"
  | "credentials";

const store = useMarketStore();
const section = ref<AdminSection>("dashboard");

const adminUser = ref<UserPublic | null>(null);
const adminAuthChecked = ref(false);
const isLocalPreview =
  window.location.hostname === "127.0.0.1" ||
  window.location.hostname === "localhost";

const adminLoginForm = reactive({
  identifier: "",
  password: "",
  captchaAnswer: ""
});
const captchaToken = ref("");
const captchaSvgUrl = ref("");
const showAdminPwd = ref(false);
const loggingInAdmin = ref(false);

const adminCredsForm = reactive({
  username: "",
  displayName: "",
  currentPassword: "",
  newPassword: ""
});
const savingAdminCreds = ref(false);

const stats = ref<OverviewStats | null>(null);
const series = ref<DailyMetricPoint[]>([]);
const auditLogs = ref<SecurityAuditLogItem[]>([]);
const releases = ref<SoftwareRelease[]>([]);
const experts = ref<ExpertPublicSummary[]>([]);
const users = ref<AdminUserItem[]>([]);
const globalKeys = ref<LicenseKeyRecord[]>([]);
const domains = ref<DomainItem[]>([]);
const dbHealth = ref<DatabaseHealthReport | null>(null);

const expertQuery = ref("");
const userQuery = ref("");
const keyQuery = ref("");
const usersSubtab = ref<"users" | "keys">("users");

const cmsForm = reactive<SiteSettings>({ ...store.siteSettings });
const savingCms = ref(false);

const editingReleaseId = ref<string | null>(null);
const releaseFormOpen = ref(false);
const releaseForm = reactive<SoftwareReleaseUpsertInput>({
  version: "",
  title: "",
  channel: "stable",
  winX64Url: "",
  winArm64Url: "",
  macosUrl: "",
  androidUrl: "",
  fileSizeText: "",
  sha256Text: "",
  releaseNotesMd: "",
  isLatest: true,
  publishedAt: ""
});

const newDomain = ref("");
const newDomainLabel = ref("");

const maxRuns = computed(() =>
  Math.max(5, ...series.value.map((d) => d.runs + d.blocked))
);

async function refreshAdminCaptcha(): Promise<void> {
  adminLoginForm.captchaAnswer = "";
  try {
    const res = await apiFetch<{ captchaToken: string; svgDataUrl: string }>(
      "/api/v1/auth/captcha"
    );
    captchaToken.value = res.captchaToken;
    captchaSvgUrl.value = res.svgDataUrl;
  } catch {
    // Ignore transient offline error.
  }
}

async function restoreAdminSession(): Promise<void> {
  try {
    const res = await adminApiFetch<{
      authenticated: boolean;
      admin: UserPublic | null;
    }>("/api/v1/admin/auth/me");
    adminUser.value = res.authenticated ? res.admin : null;
    if (adminUser.value) {
      adminCredsForm.username = adminUser.value.username;
      adminCredsForm.displayName = adminUser.value.displayName;
      await loadDashboardAndAll();
    } else {
      await refreshAdminCaptcha();
    }
  } catch {
    adminUser.value = null;
    await refreshAdminCaptcha();
  } finally {
    adminAuthChecked.value = true;
  }
}

async function submitAdminLogin(): Promise<void> {
  loggingInAdmin.value = true;
  try {
    const res = await adminApiFetch<{
      admin: UserPublic;
      token: string;
    }>("/api/v1/admin/auth/login", {
      method: "POST",
      body: {
        identifier: adminLoginForm.identifier.trim(),
        password: adminLoginForm.password,
        captchaToken: captchaToken.value,
        captchaAnswer: adminLoginForm.captchaAnswer.trim()
      }
    });
    setStoredAdminToken(res.token);
    adminUser.value = res.admin;
    adminCredsForm.username = res.admin.username;
    adminCredsForm.displayName = res.admin.displayName;
    adminLoginForm.password = "";
    store.notify(
      `站长身份核验通过，欢迎进入总控中心（@${res.admin.username}）`
    );
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "站长身份核验失败",
      "error"
    );
    await refreshAdminCaptcha();
  } finally {
    loggingInAdmin.value = false;
  }
}

async function signOutWebmaster(): Promise<void> {
  try {
    await adminApiFetch("/api/v1/admin/auth/logout", { method: "POST" });
  } catch {
    // Ignore expired session.
  }
  setStoredAdminToken(null);
  adminUser.value = null;
  store.notify("已安全退出站长管理后台", "info");
  await refreshAdminCaptcha();
}

async function updateWebmasterCredentials(): Promise<void> {
  savingAdminCreds.value = true;
  try {
    const res = await adminApiFetch<{ admin: UserPublic }>(
      "/api/v1/admin/auth/credentials",
      {
        method: "PUT",
        body: {
          username: adminCredsForm.username.trim(),
          displayName: adminCredsForm.displayName.trim(),
          currentPassword: adminCredsForm.currentPassword,
          ...(adminCredsForm.newPassword.trim()
            ? { newPassword: adminCredsForm.newPassword.trim() }
            : {})
        }
      }
    );
    adminUser.value = res.admin;
    adminCredsForm.currentPassword = "";
    adminCredsForm.newPassword = "";
    store.notify("站长登录账号与安全口令已更新生效");
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "更新站长凭据失败",
      "error"
    );
  } finally {
    savingAdminCreds.value = false;
  }
}

async function loadDashboardAndAll(): Promise<void> {
  if (!adminUser.value) return;
  try {
    const [
      ov,
      settingsRes,
      relRes,
      exRes,
      usRes,
      keyRes,
      dmRes,
      audRes,
      dbRes
    ] = await Promise.all([
      adminApiFetch<{
        stats: OverviewStats;
        series: DailyMetricPoint[];
        recentAudits: SecurityAuditLogItem[];
      }>("/api/v1/admin/overview"),
      adminApiFetch<{ settings: SiteSettings }>("/api/v1/admin/site-settings"),
      adminApiFetch<{ items: SoftwareRelease[] }>("/api/v1/admin/releases"),
      adminApiFetch<{ items: ExpertPublicSummary[] }>(
        `/api/v1/admin/experts?q=${encodeURIComponent(expertQuery.value)}`
      ),
      adminApiFetch<{ items: AdminUserItem[] }>(
        `/api/v1/admin/users?q=${encodeURIComponent(userQuery.value)}`
      ),
      adminApiFetch<{ items: LicenseKeyRecord[] }>(
        `/api/v1/admin/keys?q=${encodeURIComponent(keyQuery.value)}`
      ),
      adminApiFetch<{ items: DomainItem[] }>("/api/v1/admin/domains"),
      adminApiFetch<{ items: SecurityAuditLogItem[] }>(
        "/api/v1/admin/audit-logs"
      ),
      adminApiFetch<{ health: DatabaseHealthReport }>("/api/v1/admin/db-health")
    ]);

    stats.value = ov.stats;
    series.value = ov.series;
    Object.assign(cmsForm, settingsRes.settings);
    releases.value = relRes.items;
    experts.value = exRes.items;
    users.value = usRes.items;
    globalKeys.value = keyRes.items;
    domains.value = dmRes.items;
    auditLogs.value = audRes.items;
    dbHealth.value = dbRes.health;
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "读取站长总控台失败",
      "error"
    );
  }
}

async function saveCmsSettings(): Promise<void> {
  savingCms.value = true;
  try {
    const res = await adminApiFetch<{ settings: SiteSettings }>(
      "/api/v1/admin/site-settings",
      { method: "PUT", body: cmsForm }
    );
    store.siteSettings = res.settings;
    store.notify("官网全局配置与顶部公告条已即时生效");
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "保存站点配置失败",
      "error"
    );
  } finally {
    savingCms.value = false;
  }
}

function startNewRelease(): void {
  editingReleaseId.value = null;
  releaseForm.version = "";
  releaseForm.title = "";
  releaseForm.channel = "stable";
  releaseForm.winX64Url = "";
  releaseForm.winArm64Url = "";
  releaseForm.macosUrl = "";
  releaseForm.androidUrl = "";
  releaseForm.fileSizeText = "";
  releaseForm.sha256Text = "";
  releaseForm.releaseNotesMd = "";
  releaseForm.isLatest = true;
  releaseForm.publishedAt = "";
  releaseFormOpen.value = true;
}

function startEditRelease(rel: SoftwareRelease): void {
  editingReleaseId.value = rel.id;
  releaseForm.version = rel.version;
  releaseForm.title = rel.title;
  releaseForm.channel = rel.channel;
  releaseForm.winX64Url = rel.winX64Url;
  releaseForm.winArm64Url = rel.winArm64Url;
  releaseForm.macosUrl = rel.macosUrl;
  releaseForm.androidUrl = rel.androidUrl;
  releaseForm.fileSizeText = rel.fileSizeText;
  releaseForm.sha256Text = rel.sha256Text;
  releaseForm.releaseNotesMd = rel.releaseNotesMd;
  releaseForm.isLatest = rel.isLatest;
  releaseForm.publishedAt = rel.publishedAt;
  releaseFormOpen.value = true;
}

async function submitReleaseForm(): Promise<void> {
  try {
    if (editingReleaseId.value) {
      await adminApiFetch(
        `/api/v1/admin/releases/${encodeURIComponent(editingReleaseId.value)}`,
        { method: "PUT", body: releaseForm }
      );
      store.notify("客户端版本信息已更新");
    } else {
      await adminApiFetch("/api/v1/admin/releases", {
        method: "POST",
        body: releaseForm
      });
      store.notify("新客户端版本已发布上线");
    }
    releaseFormOpen.value = false;
    await store.loadBootstrap();
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "保存版本失败",
      "error"
    );
  }
}

async function deleteRelease(rel: SoftwareRelease): Promise<void> {
  if (!window.confirm(`确定要删除版本记录 v${rel.version} 吗？`)) return;
  try {
    await adminApiFetch(
      `/api/v1/admin/releases/${encodeURIComponent(rel.id)}`,
      {
        method: "DELETE"
      }
    );
    store.notify("已删除版本记录");
    await store.loadBootstrap();
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "删除版本失败",
      "error"
    );
  }
}

async function toggleFeatured(ex: ExpertPublicSummary): Promise<void> {
  try {
    await adminApiFetch(
      `/api/v1/admin/experts/${encodeURIComponent(ex.id)}/feature`,
      {
        method: "PUT",
        body: { isFeatured: !ex.isFeatured, featuredRank: ex.featuredRank }
      }
    );
    store.notify(
      !ex.isFeatured ? "已置顶至官网首页「站长精选」" : "已移出站长精选"
    );
    await store.loadBootstrap();
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "设置精选失败",
      "error"
    );
  }
}

async function changeVisibility(
  ex: ExpertPublicSummary,
  visibility: ExpertPublicSummary["visibility"]
): Promise<void> {
  try {
    await adminApiFetch(
      `/api/v1/admin/experts/${encodeURIComponent(ex.id)}/visibility`,
      { method: "PUT", body: { visibility } }
    );
    store.notify("已更新专家可见状态");
    await store.loadBootstrap();
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "操作失败", "error");
  }
}

async function toggleFreePricing(ex: ExpertPublicSummary): Promise<void> {
  try {
    await adminApiFetch(
      `/api/v1/admin/experts/${encodeURIComponent(ex.id)}/pricing`,
      { method: "PUT", body: { isFree: !ex.isFree } }
    );
    store.notify(
      !ex.isFree ? "已设为免费免卡密开放使用" : "已恢复为付费卡密授权模式"
    );
    await store.loadBootstrap();
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "更新定价模式失败",
      "error"
    );
  }
}

function formatVisibility(
  visibility: ExpertPublicSummary["visibility"]
): string {
  if (visibility === "public") return "公开上架";
  if (visibility === "unlisted") return "私密链接";
  return "草稿隐藏";
}

async function toggleUserStatus(u: AdminUserItem): Promise<void> {
  const next = u.status === "active" ? "disabled" : "active";
  try {
    await adminApiFetch(
      `/api/v1/admin/users/${encodeURIComponent(u.id)}/status`,
      {
        method: "PUT",
        body: { status: next }
      }
    );
    store.notify(next === "disabled" ? "已停用该账户" : "已恢复该账户");
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "状态修改失败",
      "error"
    );
  }
}

async function toggleUserRole(u: AdminUserItem): Promise<void> {
  const next = u.role === "admin" ? "user" : "admin";
  try {
    await adminApiFetch(
      `/api/v1/admin/users/${encodeURIComponent(u.id)}/role`,
      {
        method: "PUT",
        body: { role: next }
      }
    );
    store.notify("已更新账号角色权限");
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "角色修改失败",
      "error"
    );
  }
}

async function resetUserPassword(u: AdminUserItem): Promise<void> {
  const tempPwd = window.prompt(
    `请为用户 @${u.username}（${u.displayName}）输入新的临时密码（至少 8 位）：`,
    ""
  );
  if (!tempPwd) return;
  try {
    await adminApiFetch(
      `/api/v1/admin/users/${encodeURIComponent(u.id)}/reset-password`,
      {
        method: "POST",
        body: { newPassword: tempPwd }
      }
    );
    store.notify(`已重置 @${u.username} 的登录密码并清理旧设备会话`);
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "重置密码失败",
      "error"
    );
  }
}

async function toggleGlobalKeyRevoke(lic: LicenseKeyRecord): Promise<void> {
  const action = lic.status === "revoked" ? "restore" : "revoke";
  try {
    await adminApiFetch(
      `/api/v1/admin/keys/${encodeURIComponent(lic.id)}/${action}`,
      {
        method: "POST"
      }
    );
    store.notify(action === "revoke" ? "已全局强制封禁该卡密" : "已恢复该卡密");
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "操作卡密失败",
      "error"
    );
  }
}

async function addTrustedDomain(): Promise<void> {
  if (!newDomain.value.trim() || !newDomainLabel.value.trim()) return;
  try {
    await adminApiFetch("/api/v1/admin/domains", {
      method: "POST",
      body: {
        domain: newDomain.value.trim().toLowerCase(),
        providerLabel: newDomainLabel.value.trim()
      }
    });
    newDomain.value = "";
    newDomainLabel.value = "";
    store.notify("已添加受信任大模型接口域名");
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "添加域名失败",
      "error"
    );
  }
}

async function toggleDomain(d: DomainItem): Promise<void> {
  try {
    await adminApiFetch(
      `/api/v1/admin/domains/${encodeURIComponent(d.domain)}/toggle`,
      { method: "PUT", body: { enabled: !d.enabled } }
    );
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "切换失败", "error");
  }
}

async function removeDomain(d: DomainItem): Promise<void> {
  try {
    await adminApiFetch(
      `/api/v1/admin/domains/${encodeURIComponent(d.domain)}`,
      {
        method: "DELETE"
      }
    );
    store.notify("已移除自定义域名");
    await loadDashboardAndAll();
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "移除失败", "error");
  }
}

async function triggerDbOptimize(): Promise<void> {
  try {
    const res = await adminApiFetch<{ health: DatabaseHealthReport }>(
      "/api/v1/admin/db-optimize",
      { method: "POST" }
    );
    dbHealth.value = res.health;
    store.notify("已完成 SQLite PRAGMA optimize 索引统计校准");
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "执行优化失败",
      "error"
    );
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

onMounted(() => void restoreAdminSession());
</script>

<template>
  <!-- Checking session -->
  <div v-if="!adminAuthChecked" class="wm-gate-screen">
    <div class="paper-card wm-loading-card">正在连接站长独立管理网关……</div>
  </div>

  <!-- Standalone Webmaster Security Login Gate (Isolated from Public Website) -->
  <div v-else-if="!adminUser" class="wm-gate-screen">
    <section class="paper-card wm-login-card">
      <div class="wm-login-head">
        <div class="wm-brand-row">
          <img src="/app-icon.png" alt="Writer" class="wm-brand-icon" />
          <span class="serif-heading wm-cn">作家</span>
          <span>·</span>
          <WriterWordmark />
          <span class="seal-badge">RESTRICTED CONSOLE</span>
        </div>
        <h1 class="serif-heading">站长总控中心 · 独立登录门禁</h1>
        <p>
          本管理后台不在前台导航公开暴露，采用独立管理员会话令牌，所有登录尝试均记录安全审计日志。
        </p>
      </div>

      <div v-if="isLocalPreview" class="wm-local-hint mono-code">
        本地预览初始站长账号：<strong>webmaster</strong> ·
        初始口令：<strong>WriterMaster2026!</strong>（登录后可在后台修改）
      </div>

      <form class="wm-login-form" @submit.prevent="submitAdminLogin">
        <div>
          <label class="field-label" for="wm-id">站长管理账号 *</label>
          <input
            id="wm-id"
            v-model="adminLoginForm.identifier"
            type="text"
            required
            autocomplete="username"
            class="field-input mono-code"
            placeholder="请输入站长账号名"
          />
        </div>

        <div>
          <div class="wm-pwd-head">
            <label class="field-label" for="wm-pwd">站长安全口令 *</label>
            <button
              type="button"
              class="wm-text-btn"
              @click="showAdminPwd = !showAdminPwd"
            >
              {{ showAdminPwd ? "隐藏口令" : "显示口令" }}
            </button>
          </div>
          <input
            id="wm-pwd"
            v-model="adminLoginForm.password"
            :type="showAdminPwd ? 'text' : 'password'"
            required
            autocomplete="current-password"
            class="field-input"
            placeholder="请输入站长口令"
          />
        </div>

        <div>
          <label class="field-label" for="wm-captcha">图形安全核验码 *</label>
          <div class="wm-captcha-row">
            <input
              id="wm-captcha"
              v-model="adminLoginForm.captchaAnswer"
              type="text"
              required
              maxlength="6"
              autocomplete="off"
              class="field-input mono-code wm-captcha-input"
              placeholder="输入右侧 4 位字符"
            />
            <button
              type="button"
              class="wm-captcha-img"
              title="点击刷新验证码"
              @click="refreshAdminCaptcha"
            >
              <img v-if="captchaSvgUrl" :src="captchaSvgUrl" alt="验证码" />
            </button>
          </div>
        </div>

        <button
          type="submit"
          class="btn-ink wm-login-submit"
          :disabled="loggingInAdmin"
        >
          {{
            loggingInAdmin ? "正在核验站长权限……" : "核验身份并进入站长总控台"
          }}
        </button>
      </form>

      <div class="wm-login-foot">
        <a href="/" @click.prevent="navigateTo('/')"
          >← 返回《作家 · Writer》前台官网</a
        >
      </div>
    </section>
  </div>

  <!-- Authenticated Full-Screen Webmaster Console -->
  <div v-else class="wm-console-wrapper">
    <header class="wm-topbar">
      <div class="folio-container wm-topbar-inner">
        <div class="wm-topbar-left">
          <img src="/app-icon.png" alt="Writer" class="wm-top-icon" />
          <strong class="serif-heading">作家 · 站长总控中心</strong>
          <span class="seal-badge">ADMIN ISOLATED</span>
        </div>

        <div class="wm-topbar-right">
          <span class="mono-code wm-admin-tag">
            当前站长：{{ adminUser.displayName }} (@{{ adminUser.username }})
          </span>
          <button
            type="button"
            class="btn-ghost btn-sm"
            @click="store.toggleTheme()"
          >
            {{ store.theme === "day" ? "松烟夜" : "宣纸昼" }}
          </button>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            class="btn-ghost btn-sm"
          >
            新窗口预览前台官网 ↗
          </a>
          <button
            type="button"
            class="btn-danger-outline"
            @click="signOutWebmaster"
          >
            安全退出后台
          </button>
        </div>
      </div>
    </header>

    <main class="editorial-rail webmaster-shell">
      <div class="wm-layout">
        <aside class="wm-sidebar">
          <div class="wm-badge-box">
            <span class="seal-badge">WEBMASTER CONSOLE</span>
            <h2 class="serif-heading">全站治理菜单</h2>
            <small class="mono-code">门户 · 发版 · 审核 · 风控 · 索引</small>
          </div>

          <nav class="wm-nav" aria-label="站长后台菜单">
            <button
              type="button"
              :class="{ active: section === 'dashboard' }"
              @click="section = 'dashboard'"
            >
              01 · 全站态势大盘
            </button>
            <button
              type="button"
              :class="{ active: section === 'cms' }"
              @click="section = 'cms'"
            >
              02 · 官网配置与公告栏
            </button>
            <button
              type="button"
              :class="{ active: section === 'releases' }"
              @click="section = 'releases'"
            >
              03 · 客户端版本发布 ({{ releases.length }})
            </button>
            <button
              type="button"
              :class="{ active: section === 'experts' }"
              @click="section = 'experts'"
            >
              04 · 专家精选与内容巡检
            </button>
            <button
              type="button"
              :class="{ active: section === 'users-keys' }"
              @click="section = 'users-keys'"
            >
              05 · 全局用户与卡密监管
            </button>
            <button
              type="button"
              :class="{ active: section === 'security-db' }"
              @click="section = 'security-db'"
            >
              06 · 模型白名单与数据库索引
            </button>
            <button
              type="button"
              :class="{ active: section === 'credentials' }"
              @click="section = 'credentials'"
            >
              07 · 站长账号与安全口令
            </button>
          </nav>
        </aside>

        <div class="wm-main">
          <!-- 01. Dashboard -->
          <section v-if="section === 'dashboard'" class="wm-stack">
            <h1 class="serif-heading wm-title">
              《作家 · Writer》全站运行态势
            </h1>

            <div v-if="stats" class="wm-kpi-grid">
              <div class="paper-card wm-kpi">
                <span>注册作家账户</span>
                <strong class="serif-heading">{{ stats.userCount }}</strong>
              </div>
              <div class="paper-card wm-kpi">
                <span>客户端总下载</span>
                <strong class="serif-heading">{{
                  stats.totalDownloadCount
                }}</strong>
              </div>
              <div class="paper-card wm-kpi">
                <span>在库专家 / 精选席</span>
                <strong class="serif-heading">
                  {{ stats.publicExpertCount }} /
                  {{ stats.featuredExpertCount }}
                </strong>
                <small class="kpi-sub">
                  免费开源 {{ stats.freeExpertCount }} 席 · 全库共
                  {{ stats.expertCount }} 席
                </small>
              </div>
              <div class="paper-card wm-kpi">
                <span>铸造卡密 / 生效中</span>
                <strong class="serif-heading">
                  {{ stats.totalKeyCount }} / {{ stats.activeKeyCount }}
                </strong>
              </div>
              <div class="paper-card wm-kpi">
                <span>云端执笔总计</span>
                <strong class="serif-heading">{{ stats.totalRunCount }}</strong>
              </div>
              <div class="paper-card wm-kpi">
                <span>防套词与假域名拦截</span>
                <strong class="serif-heading is-cinnabar">{{
                  stats.guardrailBlockCount
                }}</strong>
              </div>
            </div>

            <div class="paper-card wm-panel">
              <div class="panel-top">
                <div>
                  <h3 class="serif-heading">近 14 日全站云端专家执笔趋势</h3>
                  <p>
                    实时聚合
                    <code class="mono-code">expert_run_logs</code>
                    索引分区（红柱代表安全护栏拦截事件）。
                  </p>
                </div>
                <span class="mono-code ink-tag">INDEXED AGGREGATION</span>
              </div>

              <div class="wm-chart">
                <div
                  v-for="pt in series"
                  :key="pt.date"
                  class="wm-bar-col"
                  :title="`${pt.date}：正常执笔 ${pt.runs} 次，拦截 ${pt.blocked} 次`"
                >
                  <div class="wm-bar-track">
                    <div
                      v-if="pt.blocked > 0"
                      class="wm-bar-blocked"
                      :style="{
                        height: `${Math.max(4, Math.round((pt.blocked / maxRuns) * 100))}%`
                      }"
                    />
                    <div
                      v-if="pt.runs > 0"
                      class="wm-bar-ok"
                      :style="{
                        height: `${Math.max(3, Math.round((pt.runs / maxRuns) * 100))}%`
                      }"
                    />
                  </div>
                  <span class="mono-code bar-day">{{ pt.date.slice(5) }}</span>
                </div>
              </div>
            </div>

            <div class="paper-card wm-panel">
              <h3 class="serif-heading">最新全站安全与站长审计动态</h3>
              <div v-if="auditLogs.length === 0" class="muted-empty">
                暂无异常或管理事件记录。
              </div>
              <div v-else class="audit-mini-list">
                <div
                  v-for="log in auditLogs.slice(0, 8)"
                  :key="log.id"
                  class="audit-row"
                >
                  <span
                    class="mono-code audit-tag"
                    :class="{
                      'is-alert': log.eventType.startsWith('guardrail.')
                    }"
                  >
                    {{ log.eventType }}
                  </span>
                  <span class="audit-text">{{ log.summary }}</span>
                  <span class="mono-code audit-time">
                    {{ log.actorName }} ·
                    {{ log.createdAt.slice(0, 19).replace("T", " ") }}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <!-- 02. Site CMS -->
          <section v-else-if="section === 'cms'" class="wm-stack">
            <h1 class="serif-heading wm-title">官网全局配置与顶部公告栏</h1>

            <form
              class="paper-card wm-panel cms-form"
              @submit.prevent="saveCmsSettings"
            >
              <div class="two-col">
                <div>
                  <label class="field-label">站点主标题</label>
                  <input
                    v-model="cmsForm.siteTitle"
                    type="text"
                    class="field-input"
                  />
                </div>
                <div>
                  <label class="field-label">单次批量制卡上限（张）</label>
                  <input
                    v-model.number="cmsForm.maxKeysPerBatch"
                    type="number"
                    min="1"
                    max="500"
                    class="field-input"
                  />
                </div>
              </div>

              <div>
                <label class="field-label">官网副标题 / 核心定位语</label>
                <input
                  v-model="cmsForm.siteSubtitle"
                  type="text"
                  class="field-input"
                />
              </div>

              <div class="switch-group">
                <label class="check-line">
                  <input
                    v-model="cmsForm.announcementEnabled"
                    type="checkbox"
                  />
                  <strong>启用全站顶部黑底公告横幅（BULLETIN）</strong>
                </label>
                <label class="check-line">
                  <input v-model="cmsForm.allowRegistration" type="checkbox" />
                  <strong
                    >允许新用户公开注册通行证（关闭后仅已有账号可登录）</strong
                  >
                </label>
              </div>

              <div class="two-col">
                <div>
                  <label class="field-label">顶部横幅公告内容</label>
                  <input
                    v-model="cmsForm.announcementText"
                    type="text"
                    class="field-input"
                  />
                </div>
                <div>
                  <label class="field-label">点击公告跳转链接或站内路径</label>
                  <input
                    v-model="cmsForm.announcementLink"
                    type="text"
                    class="field-input mono-code"
                    placeholder="/download 或 https://..."
                  />
                </div>
              </div>

              <div class="three-col">
                <div>
                  <label class="field-label">官方 QQ 交流群号</label>
                  <input
                    v-model="cmsForm.qqGroup"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
                <div>
                  <label class="field-label">GitHub 仓库主页</label>
                  <input
                    v-model="cmsForm.githubUrl"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
                <div>
                  <label class="field-label">技术交流社区地址</label>
                  <input
                    v-model="cmsForm.communityUrl"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
              </div>

              <div>
                <button type="submit" class="btn-ink" :disabled="savingCms">
                  {{ savingCms ? "保存中……" : "保存并同步至全站前台" }}
                </button>
              </div>
            </form>
          </section>

          <!-- 03. Software Releases Manager -->
          <section v-else-if="section === 'releases'" class="wm-stack">
            <div class="head-split">
              <h1 class="serif-heading wm-title">
                《作家 · Writer》客户端版本发布管理
              </h1>
              <button
                v-if="!releaseFormOpen"
                type="button"
                class="btn-ink"
                @click="startNewRelease"
              >
                + 发布新客户端版本
              </button>
            </div>

            <form
              v-if="releaseFormOpen"
              class="paper-card wm-panel cms-form"
              @submit.prevent="submitReleaseForm"
            >
              <h3 class="serif-heading">
                {{ editingReleaseId ? "编辑客户端版本" : "发布新客户端版本" }}
              </h3>
              <div class="three-col">
                <div>
                  <label class="field-label">版本号 *</label>
                  <input
                    v-model="releaseForm.version"
                    type="text"
                    required
                    class="field-input mono-code"
                    placeholder="0.1.9"
                  />
                </div>
                <div>
                  <label class="field-label">版本标题 *</label>
                  <input
                    v-model="releaseForm.title"
                    type="text"
                    required
                    class="field-input"
                    placeholder="作家 Writer 0.1.9 正式版"
                  />
                </div>
                <div>
                  <label class="field-label">发布通道</label>
                  <select v-model="releaseForm.channel" class="field-select">
                    <option value="stable">stable（正式版）</option>
                    <option value="beta">beta（预览版）</option>
                  </select>
                </div>
              </div>

              <div>
                <label class="field-label">Windows x64 安装包直链 *</label>
                <input
                  v-model="releaseForm.winX64Url"
                  type="text"
                  required
                  class="field-input mono-code"
                />
              </div>

              <div class="two-col">
                <div>
                  <label class="field-label"
                    >Windows ARM64 下载链接（选填）</label
                  >
                  <input
                    v-model="releaseForm.winArm64Url"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
                <div>
                  <label class="field-label">macOS 下载链接（选填）</label>
                  <input
                    v-model="releaseForm.macosUrl"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
              </div>

              <div>
                <label class="field-label">Android APK 下载链接（选填）</label>
                <input
                  v-model="releaseForm.androidUrl"
                  type="text"
                  class="field-input mono-code"
                />
              </div>

              <div class="two-col">
                <div>
                  <label class="field-label">安装包体积展示</label>
                  <input
                    v-model="releaseForm.fileSizeText"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
                <div>
                  <label class="field-label">SHA256 或签名说明</label>
                  <input
                    v-model="releaseForm.sha256Text"
                    type="text"
                    class="field-input mono-code"
                  />
                </div>
              </div>

              <div>
                <label class="field-label"
                  >版本更新说明（支持 Markdown） *</label
                >
                <textarea
                  v-model="releaseForm.releaseNotesMd"
                  rows="5"
                  required
                  class="field-textarea"
                />
              </div>

              <label class="check-line">
                <input v-model="releaseForm.isLatest" type="checkbox" />
                <strong>设为官网首页主下载按钮推荐的「当前最新版」</strong>
              </label>

              <div class="btn-pair">
                <button type="submit" class="btn-ink">保存并发布版本</button>
                <button
                  type="button"
                  class="btn-ghost"
                  @click="releaseFormOpen = false"
                >
                  取消
                </button>
              </div>
            </form>

            <div class="paper-card wm-panel">
              <div class="table-wrap">
                <table class="wm-table">
                  <thead>
                    <tr>
                      <th>版本号</th>
                      <th>版本标题</th>
                      <th>通道</th>
                      <th>累计下载</th>
                      <th>发布日期</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="releases.length === 0">
                      <td colspan="6" class="muted-empty">
                        暂无客户端版本记录。
                      </td>
                    </tr>
                    <tr v-for="rel in releases" :key="rel.id">
                      <td class="mono-code">
                        <strong>v{{ rel.version }}</strong>
                        <span v-if="rel.isLatest" class="seal-badge ml-tag">
                          最新
                        </span>
                      </td>
                      <td>{{ rel.title }}</td>
                      <td>{{ rel.channel }}</td>
                      <td class="mono-code">{{ rel.downloadCount }} 次</td>
                      <td class="mono-code">
                        {{ rel.publishedAt.slice(0, 10) }}
                      </td>
                      <td>
                        <div class="op-row">
                          <button
                            type="button"
                            class="op-btn"
                            @click="startEditRelease(rel)"
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            class="op-btn is-danger"
                            @click="deleteRelease(rel)"
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <!-- 04. Expert Curation -->
          <section v-else-if="section === 'experts'" class="wm-stack">
            <h1 class="serif-heading wm-title">专家精选编排与内容巡检</h1>

            <div class="paper-card wm-panel">
              <form class="filter-bar" @submit.prevent="loadDashboardAndAll">
                <input
                  v-model="expertQuery"
                  type="search"
                  class="field-input"
                  placeholder="按专家名称或创作者署名检索……"
                />
                <button type="submit" class="btn-ghost">检索</button>
              </form>

              <div class="table-wrap">
                <table class="wm-table">
                  <thead>
                    <tr>
                      <th>专家名称</th>
                      <th>主理人</th>
                      <th>授权模式</th>
                      <th>精选推荐</th>
                      <th>激活 / 执笔</th>
                      <th>状态</th>
                      <th>管控</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="experts.length === 0">
                      <td colspan="7" class="muted-empty">
                        当前暂无创作者上传的专家记录。
                      </td>
                    </tr>
                    <tr v-for="ex in experts" :key="ex.id">
                      <td>
                        <a
                          :href="`/experts/${encodeURIComponent(ex.slug)}`"
                          class="accent-link"
                          @click.prevent="
                            navigateTo(
                              `/experts/${encodeURIComponent(ex.slug)}`
                            )
                          "
                        >
                          {{ ex.title }}
                        </a>
                      </td>
                      <td>{{ ex.authorName }} (@{{ ex.authorUsername }})</td>
                      <td>
                        <span
                          class="status-pill"
                          :class="ex.isFree ? 'is-ok' : 'is-warn'"
                        >
                          {{ ex.isFree ? "免费免卡密" : "付费卡密" }}
                        </span>
                        <span
                          v-if="ex.isFree && ex.sourceLicense"
                          class="ink-tag mono-code ml-tag"
                        >
                          {{ ex.sourceLicense }}
                        </span>
                        <div
                          v-if="ex.isFree && ex.sourceAuthor"
                          class="sub-author"
                        >
                          原作：{{ ex.sourceAuthor }}
                        </div>
                      </td>
                      <td>
                        <span v-if="ex.isFeatured" class="brass-badge">
                          首页精选
                        </span>
                        <span v-else class="muted-txt">常规</span>
                      </td>
                      <td class="mono-code">
                        {{ ex.activationCount }} / {{ ex.runCount }}
                      </td>
                      <td>{{ formatVisibility(ex.visibility) }}</td>
                      <td>
                        <div class="op-row">
                          <button
                            type="button"
                            class="op-btn"
                            @click="toggleFreePricing(ex)"
                          >
                            {{ ex.isFree ? "改为卡密" : "设为免费" }}
                          </button>
                          <button
                            type="button"
                            class="op-btn"
                            @click="toggleFeatured(ex)"
                          >
                            {{ ex.isFeatured ? "取消精选" : "设为精选" }}
                          </button>
                          <button
                            v-if="ex.visibility !== 'public'"
                            type="button"
                            class="op-btn"
                            @click="changeVisibility(ex, 'public')"
                          >
                            公开上架
                          </button>
                          <button
                            v-else
                            type="button"
                            class="op-btn is-danger"
                            @click="changeVisibility(ex, 'draft')"
                          >
                            下架隐藏
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <!-- 05. Global Users & Keys -->
          <section v-else-if="section === 'users-keys'" class="wm-stack">
            <div class="head-split">
              <h1 class="serif-heading wm-title">全站作家账户与全局卡密监管</h1>
              <div class="seg-switch">
                <button
                  type="button"
                  :class="{ active: usersSubtab === 'users' }"
                  @click="usersSubtab = 'users'"
                >
                  用户名录 ({{ users.length }})
                </button>
                <button
                  type="button"
                  :class="{ active: usersSubtab === 'keys' }"
                  @click="usersSubtab = 'keys'"
                >
                  全局卡密检索 ({{ globalKeys.length }})
                </button>
              </div>
            </div>

            <div v-if="usersSubtab === 'users'" class="paper-card wm-panel">
              <form class="filter-bar" @submit.prevent="loadDashboardAndAll">
                <input
                  v-model="userQuery"
                  type="search"
                  class="field-input"
                  placeholder="搜用户名、邮箱或笔名……"
                />
                <button type="submit" class="btn-ghost">检索</button>
              </form>

              <div class="table-wrap">
                <table class="wm-table">
                  <thead>
                    <tr>
                      <th>署名与账号</th>
                      <th>邮箱</th>
                      <th>权限</th>
                      <th>专家 / 制卡数</th>
                      <th>状态</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="users.length === 0">
                      <td colspan="6" class="muted-empty">
                        暂无符合条件的作家账户。
                      </td>
                    </tr>
                    <tr v-for="u in users" :key="u.id">
                      <td>{{ u.displayName }} (@{{ u.username }})</td>
                      <td class="mono-code">{{ u.email }}</td>
                      <td>
                        <span v-if="u.role === 'admin'" class="seal-badge">
                          站长
                        </span>
                        <span v-else>作家/创作者</span>
                      </td>
                      <td class="mono-code">
                        {{ u.expertCount }} 席 / {{ u.keyCount }} 张
                      </td>
                      <td>
                        <span
                          class="status-pill"
                          :class="u.status === 'active' ? 'is-ok' : 'is-danger'"
                        >
                          {{ u.status === "active" ? "正常" : "已停用" }}
                        </span>
                      </td>
                      <td>
                        <div v-if="u.id !== adminUser.id" class="op-row">
                          <button
                            type="button"
                            class="op-btn"
                            @click="resetUserPassword(u)"
                          >
                            重置密码
                          </button>
                          <button
                            type="button"
                            class="op-btn"
                            @click="toggleUserRole(u)"
                          >
                            {{ u.role === "admin" ? "撤销站长" : "设为站长" }}
                          </button>
                          <button
                            type="button"
                            class="op-btn is-danger"
                            @click="toggleUserStatus(u)"
                          >
                            {{ u.status === "active" ? "停用" : "启用" }}
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div v-else class="paper-card wm-panel">
              <form class="filter-bar" @submit.prevent="loadDashboardAndAll">
                <input
                  v-model="keyQuery"
                  type="search"
                  class="field-input mono-code"
                  placeholder="输入卡密编号 WEXP-... 或创作者账号名……"
                />
                <button type="submit" class="btn-ghost">检索卡密</button>
              </form>

              <div class="table-wrap">
                <table class="wm-table">
                  <thead>
                    <tr>
                      <th>卡密编号</th>
                      <th>适用专家 / 主理人</th>
                      <th>类型</th>
                      <th>状态</th>
                      <th>设备 / 调用</th>
                      <th>强制管控</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-if="globalKeys.length === 0">
                      <td colspan="6" class="muted-empty">
                        当前暂无已铸造的卡密记录。
                      </td>
                    </tr>
                    <tr v-for="k in globalKeys" :key="k.id">
                      <td class="mono-code">{{ k.keyCode }}</td>
                      <td>{{ k.expertTitle }} ({{ k.authorName }})</td>
                      <td>
                        {{
                          k.planType === "lifetime"
                            ? "永久买断"
                            : `${k.durationDays}天卡`
                        }}
                      </td>
                      <td>{{ k.status }}</td>
                      <td class="mono-code">
                        {{ k.boundDeviceCount }}/{{ k.maxDevices }} ·
                        {{ k.usageCount }} 次
                      </td>
                      <td>
                        <button
                          type="button"
                          class="op-btn is-danger"
                          @click="toggleGlobalKeyRevoke(k)"
                        >
                          {{ k.status === "revoked" ? "解除封禁" : "强制封禁" }}
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <!-- 06. Trusted Domains, Security Audit & DB Index Health -->
          <section v-else-if="section === 'security-db'" class="wm-stack">
            <h1 class="serif-heading wm-title">
              网关白名单、安全风控流水与数据库索引健康
            </h1>

            <div v-if="dbHealth" class="paper-card wm-panel">
              <div class="panel-top">
                <div>
                  <h3 class="serif-heading">
                    SQLite 存储引擎与复合索引巡检（{{
                      dbHealth.journalMode.toUpperCase()
                    }}
                    模式）
                  </h3>
                  <p class="mono-code">
                    库体积 {{ formatBytes(dbHealth.dbSizeBytes) }} · 页大小
                    {{ dbHealth.pageSize }}B · 总页数 {{ dbHealth.pageCount }} ·
                    已激活索引 {{ dbHealth.indexes.length }} 项 + FTS5 虚拟表
                  </p>
                </div>
                <button
                  type="button"
                  class="btn-ink btn-sm"
                  @click="triggerDbOptimize"
                >
                  执行 PRAGMA optimize 校准
                </button>
              </div>

              <div class="index-badges">
                <span class="brass-badge mono-code">
                  VIRTUAL: experts_fts (unicode61 CJK phrase)
                </span>
                <span
                  v-for="idx in dbHealth.indexes"
                  :key="idx.name"
                  class="ink-tag mono-code"
                >
                  {{ idx.name }} → {{ idx.tableName
                  }}{{ idx.isPartial ? " [PARTIAL]" : "" }}
                </span>
              </div>
            </div>

            <div class="paper-card wm-panel">
              <h3 class="serif-heading">
                受信任大模型接口域名白名单（防抓包偷提示词）
              </h3>
              <form class="domain-form" @submit.prevent="addTrustedDomain">
                <input
                  v-model="newDomain"
                  type="text"
                  class="field-input mono-code"
                  placeholder="纯域名，如 api.my-relay.com"
                />
                <input
                  v-model="newDomainLabel"
                  type="text"
                  class="field-input"
                  placeholder="平台名称备注"
                />
                <button type="submit" class="btn-ink">+ 加入白名单</button>
              </form>

              <div class="table-wrap">
                <table class="wm-table">
                  <thead>
                    <tr>
                      <th>域名</th>
                      <th>说明</th>
                      <th>状态</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="d in domains" :key="d.domain">
                      <td class="mono-code">{{ d.domain }}</td>
                      <td>{{ d.providerLabel }}</td>
                      <td>
                        <span
                          class="status-pill"
                          :class="d.enabled ? 'is-ok' : 'is-muted'"
                        >
                          {{ d.enabled ? "已放行" : "已禁用" }}
                        </span>
                      </td>
                      <td>
                        <div class="op-row">
                          <button
                            type="button"
                            class="op-btn"
                            @click="toggleDomain(d)"
                          >
                            {{ d.enabled ? "禁用" : "启用" }}
                          </button>
                          <button
                            v-if="!d.isBuiltin"
                            type="button"
                            class="op-btn is-danger"
                            @click="removeDomain(d)"
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="paper-card wm-panel">
              <h3 class="serif-heading">完整安全风控与管理操作审计日志</h3>
              <div v-if="auditLogs.length === 0" class="muted-empty">
                暂无安全风控或管理操作审计记录。
              </div>
              <div v-else class="audit-mini-list">
                <div v-for="log in auditLogs" :key="log.id" class="audit-row">
                  <span
                    class="mono-code audit-tag"
                    :class="{
                      'is-alert': log.eventType.startsWith('guardrail.')
                    }"
                  >
                    {{ log.eventType }}
                  </span>
                  <span class="audit-text">{{ log.summary }}</span>
                  <span class="mono-code audit-time">
                    {{ log.actorName }} · {{ log.ipMasked || "内部" }} ·
                    {{ log.createdAt.slice(0, 19).replace("T", " ") }}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <!-- 07. Webmaster Credentials & Security -->
          <section v-else class="wm-stack">
            <h1 class="serif-heading wm-title">站长管理账号与独立口令设置</h1>

            <form
              class="paper-card wm-panel wm-form"
              @submit.prevent="updateWebmasterCredentials"
            >
              <p class="wm-cred-note">
                修改后将立即更新站长总控中心登录账号或口令。站长账号与前台普通作家账号体系物理隔离，不会出现在公开市场创作者列表中。
              </p>
              <div class="two-col">
                <div>
                  <label class="field-label">站长登录账号名 *</label>
                  <input
                    v-model="adminCredsForm.username"
                    type="text"
                    required
                    minlength="3"
                    maxlength="36"
                    class="field-input mono-code"
                  />
                </div>
                <div>
                  <label class="field-label">站长后台署名 *</label>
                  <input
                    v-model="adminCredsForm.displayName"
                    type="text"
                    required
                    maxlength="48"
                    class="field-input"
                  />
                </div>
              </div>
              <div class="two-col">
                <div>
                  <label class="field-label">当前站长口令（必填核验）*</label>
                  <input
                    v-model="adminCredsForm.currentPassword"
                    type="password"
                    required
                    class="field-input"
                    placeholder="输入当前正在使用的站长口令"
                  />
                </div>
                <div>
                  <label class="field-label"
                    >新站长口令（留空则保持原口令不变）</label
                  >
                  <input
                    v-model="adminCredsForm.newPassword"
                    type="password"
                    minlength="8"
                    class="field-input"
                    placeholder="如需修改口令请输入至少 8 位新口令"
                  />
                </div>
              </div>
              <div>
                <button
                  type="submit"
                  class="btn-ink"
                  :disabled="savingAdminCreds"
                >
                  {{ savingAdminCreds ? "正在保存……" : "保存站长账号与口令" }}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.wm-gate-screen {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 20px;
  background: radial-gradient(
    circle at 50% 0%,
    var(--paper-card) 0%,
    var(--paper-bg) 72%
  );
}

.wm-loading-card {
  padding: 32px 44px;
  font-size: 15px;
  color: var(--ink-secondary);
}

.wm-login-card {
  width: min(490px, 100%);
  padding: 36px 38px;
  box-shadow: var(--shadow-float);
}

.wm-brand-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.wm-brand-icon {
  width: 30px;
  height: 30px;
  border-radius: 7px;
}

.wm-cn {
  font-size: 18px;
}

.wm-login-head h1 {
  margin: 0 0 8px;
  font-size: 24px;
}

.wm-login-head p {
  margin: 0 0 18px;
  font-size: 13.5px;
  color: var(--ink-secondary);
  line-height: 1.65;
}

.wm-local-hint {
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--paper-muted);
  border: 1px dashed var(--line-strong);
  font-size: 12px;
  color: var(--ink-secondary);
  margin-bottom: 16px;
  line-height: 1.6;
}

.wm-login-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.wm-pwd-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.wm-text-btn {
  border: 0;
  padding: 0;
  background: transparent;
  font-size: 12px;
  color: var(--ink-tertiary);
  cursor: pointer;
}

.wm-captcha-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.wm-captcha-input {
  flex: 1;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.wm-captcha-img {
  width: 128px;
  height: 40px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--line-border);
  overflow: hidden;
  cursor: pointer;
  background: #efe9dc;
  flex-shrink: 0;
}

.wm-captcha-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.wm-login-submit {
  width: 100%;
  min-height: 44px;
  margin-top: 4px;
  font-size: 14.5px;
}

.wm-login-foot {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
  font-size: 13px;
  color: var(--ink-tertiary);
  text-align: center;
}

.wm-login-foot a:hover {
  color: var(--cinnabar);
}

.wm-topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background: color-mix(in srgb, var(--paper-card) 94%, transparent);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--line-border);
}

.wm-topbar-inner {
  min-height: 58px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 8px;
  padding-bottom: 8px;
}

.wm-topbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.wm-top-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.wm-topbar-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.wm-admin-tag {
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.wm-cred-note {
  margin: 0;
  font-size: 13.5px;
  color: var(--ink-secondary);
  line-height: 1.65;
}

.webmaster-shell {
  padding-bottom: 72px;
}

.wm-layout {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  min-height: calc(100vh - 140px);
}

.wm-sidebar {
  padding: 28px 18px;
  border-right: 1px solid var(--line-soft);
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.wm-badge-box h2 {
  margin: 8px 0 2px;
  font-size: 19px;
}

.wm-badge-box small {
  font-size: 11px;
  color: var(--ink-tertiary);
}

.wm-nav {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.wm-nav button {
  text-align: left;
  padding: 9px 12px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13.5px;
  cursor: pointer;
}

.wm-nav button:hover {
  background: var(--paper-muted);
  color: var(--ink-primary);
}

.wm-nav button.active {
  background: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
  font-weight: 500;
}

.wm-main {
  padding: 32px clamp(18px, 3.5vw, 38px);
}

.wm-stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.wm-title {
  margin: 0;
  font-size: 24px;
}

.head-split {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.wm-kpi-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.wm-kpi {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.wm-kpi span {
  font-size: 12.8px;
  color: var(--ink-secondary);
}

.wm-kpi strong {
  font-size: 27px;
}

.kpi-sub {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.is-cinnabar {
  color: var(--cinnabar);
}

.wm-panel {
  padding: 22px 24px;
}

.wm-panel h3 {
  margin: 0 0 12px;
  font-size: 17.5px;
}

.panel-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.panel-top h3 {
  margin: 0 0 4px;
}

.panel-top p {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-secondary);
}

.wm-chart {
  display: grid;
  grid-template-columns: repeat(14, 1fr);
  gap: 8px;
  height: 150px;
  align-items: end;
}

.wm-bar-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.wm-bar-track {
  flex: 1;
  width: 100%;
  max-width: 24px;
  border-radius: 4px;
  background: var(--paper-muted);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  overflow: hidden;
}

.wm-bar-ok {
  width: 100%;
  background: var(--jade-ok);
}

.wm-bar-blocked {
  width: 100%;
  background: var(--cinnabar);
}

.bar-day {
  font-size: 10.5px;
  color: var(--ink-tertiary);
}

.audit-mini-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.audit-row {
  padding: 9px 12px;
  border-radius: 6px;
  background: var(--paper-bg);
  border: 1px solid var(--line-soft);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 13px;
}

.audit-tag {
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--paper-muted);
  font-size: 11.5px;
}

.audit-tag.is-alert {
  background: var(--cinnabar-soft);
  color: var(--cinnabar);
}

.audit-text {
  flex: 1;
  min-width: 200px;
}

.audit-time {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.cms-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.three-col {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.switch-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 8px;
  background: var(--paper-muted);
}

.check-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.8px;
  cursor: pointer;
}

.btn-pair {
  display: flex;
  gap: 10px;
}

.filter-bar {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  margin-bottom: 14px;
}

.domain-form {
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  gap: 10px;
  margin-bottom: 14px;
}

.table-wrap {
  overflow-x: auto;
}

.wm-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.wm-table th,
.wm-table td {
  text-align: left;
  padding: 10px;
  border-bottom: 1px solid var(--line-soft);
  white-space: nowrap;
}

.wm-table th {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.ml-tag {
  margin-left: 6px;
}

.sub-author {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.accent-link {
  color: var(--cinnabar);
  font-weight: 600;
}

.muted-txt,
.muted-empty {
  color: var(--ink-tertiary);
  font-size: 13px;
}

.op-row {
  display: flex;
  gap: 10px;
}

.op-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13px;
  cursor: pointer;
}

.op-btn:hover {
  color: var(--ink-primary);
  text-decoration: underline;
}

.op-btn.is-danger {
  color: var(--cinnabar);
}

.seg-switch {
  display: flex;
  padding: 3px;
  border-radius: 7px;
  background: var(--paper-muted);
}

.seg-switch button {
  padding: 6px 14px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13px;
  cursor: pointer;
}

.seg-switch button.active {
  background: var(--paper-card);
  color: var(--ink-primary);
  font-weight: 600;
}

.index-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn-sm {
  min-height: 32px;
  padding: 5px 12px;
  font-size: 12.8px;
}

@media (max-width: 960px) {
  .wm-layout {
    grid-template-columns: 1fr;
  }
  .wm-sidebar {
    border-right: 0;
    border-bottom: 1px solid var(--line-border);
  }
  .wm-kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .two-col,
  .three-col,
  .domain-form {
    grid-template-columns: 1fr;
  }
}
</style>
