<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { ExpertMarketSnapshot } from "@writer/contracts";
import {
  applyExpertMarketSnapshot,
  expertMarketAccount,
  expertMarketConnected,
  expertMarketFavoriteCount,
  expertMarketMyExpertCount,
  expertMarketPortalUrl,
  expertMarketVaultCount
} from "../../stores/activeCloudExpert";
import { uiMessage } from "../../ui-feedback";
import AppIcon from "../AppIcon.vue";

const emit = defineEmits<{
  close: [];
  synced: [snapshot: ExpertMarketSnapshot];
}>();

const { locale } = useI18n();
const isEn = computed(() => locale.value.startsWith("en"));

const copy = computed(() =>
  isEn.value
    ? {
        eyebrow: "OFFICIAL WEBSITE & CLOUD SYNERGY",
        signedInTitle: "Official Website Account Connected",
        signedOutTitle: "Sign in to Writer Official Account",
        closeLabel: "Close",
        tabLogin: "Sign In",
        tabRegister: "Create Account",
        signedOutLead:
          "One account syncs your redeemed WEXP license keys, starred cloud experts, and your own published/draft skills across the Official Website and Desktop App.",
        identifierLabel: "Username or Email",
        identifierPlaceholder: "Enter username or email",
        usernameLabel: "Unique Username",
        usernamePlaceholder: "3-36 letters, digits, _ or -",
        displayNameLabel: "Public Pen Name",
        displayNamePlaceholder: "Shown on published skills",
        emailLabel: "Email Address",
        emailPlaceholder: "author@example.com",
        passwordLabel: "Password",
        passwordPlaceholder: "At least 8 characters",
        confirmPasswordLabel: "Confirm Password",
        confirmPasswordPlaceholder: "Re-enter password",
        passwordMismatch: "Passwords do not match.",
        showPwd: "Show",
        hidePwd: "Hide",
        captchaLabel: "Security Captcha",
        captchaPlaceholder: "4-char code",
        captchaAlt: "Security captcha",
        captchaLoading: "Loading…",
        captchaRetry: "Tap to retry",
        captchaRefresh: "Refresh",
        rememberLabel: "Keep signed in for 30 days (encrypted locally)",
        submitLogin: "Sign In & Sync Cloud Assets",
        submitRegister: "Register & Enable Sync",
        submittingText: "Verifying…",
        recoveryHeading: "Save Your 16-Character Recovery Key",
        recoveryHint:
          "Shown only once. Store this WREC recovery key safely to reset your password offline without phone verification.",
        copyRecoveryBtn: "Copy Recovery Key",
        finishRecoveryBtn: "Saved Safely · Done",
        copiedToast: "Copied recovery key to clipboard.",
        syncedBadge: "DPAPI Encrypted · Cloud Synced",
        offlineBadge: "Offline Cache Active",
        roleAdmin: "Webmaster",
        roleCreator: "Author & Creator",
        statKeysLabel: "Synced Keys",
        statKeysUnit: "keys",
        statFavsLabel: "Starred Experts",
        statFavsUnit: "saved",
        statMineLabel: "My Experts",
        statMineUnit: "skills",
        syncHint:
          "Local WEXP keys and website-claimed keys are merged bi-directionally. Your own draft/published experts can be invoked directly without a license key.",
        syncNowBtn: "Sync Cloud Assets Now",
        syncingBtn: "Syncing…",
        openPortalBtn: "Open Website Studio",
        logoutBtn: "Sign Out",
        openWebsiteLink: "Visit Official Website & Expert Market",
        toastLoggedIn: (name: string) =>
          `Signed in as ${name}. Cloud keys & favorites synced.`,
        toastSynced: "Cloud keys, favorites, and creator skills synchronized.",
        toastLoggedOut: "Signed out of official website account.",
        offlineError: "Cannot reach cloud server right now."
      }
    : {
        eyebrow: "OFFICIAL PASSPORT · 官网与桌面端账号协同",
        signedInTitle: "已连接《作家 · Writer》官网通行证",
        signedOutTitle: "登录 / 注册官网作家通行证",
        closeLabel: "关闭",
        tabLogin: "账号登录",
        tabRegister: "免费注册",
        signedOutLead:
          "同一账号双向打通官网「个人书房」与桌面端：自动同步已认领 WEXP 卡密、云端收藏专家，并支持免卡密直连调试自己发布的专家与草稿。",
        identifierLabel: "用户名或注册邮箱",
        identifierPlaceholder: "输入官网用户名或电子邮箱",
        usernameLabel: "唯一登录账号名",
        usernamePlaceholder: "3-36 位字母、数字或下划线",
        displayNameLabel: "公开作家笔名",
        displayNamePlaceholder: "展示在专家名录上的署名",
        emailLabel: "电子邮箱",
        emailPlaceholder: "name@example.com",
        passwordLabel: "登录密码",
        passwordPlaceholder: "至少 8 位字符",
        confirmPasswordLabel: "确认登录密码",
        confirmPasswordPlaceholder: "再次输入上方密码",
        passwordMismatch: "两次输入的密码不一致",
        showPwd: "显示",
        hidePwd: "隐藏",
        captchaLabel: "图形安全验证码",
        captchaPlaceholder: "输入右侧 4 位字符",
        captchaAlt: "图形安全验证码",
        captchaLoading: "加载中…",
        captchaRetry: "点击重试",
        captchaRefresh: "换一张",
        rememberLabel: "30 天保持登录（会话令牌经本机系统级加密存储）",
        submitLogin: "立即登录并同步云端资产",
        submitRegister: "完成注册并开启多端同步",
        submittingText: "正在安全核验…",
        recoveryHeading: "注册成功 · 请立即备份 16 位安全恢复密钥",
        recoveryHint:
          "平台不强制绑定手机号。以下 WREC 安全恢复密钥仅展示这一次，忘记密码时可凭此密钥在官网自助重置：",
        copyRecoveryBtn: "复制恢复密钥",
        finishRecoveryBtn: "我已妥善保存，完成协同",
        copiedToast: "已复制安全恢复密钥到剪贴板。",
        syncedBadge: "本机加密凭证 · 云端已同步",
        offlineBadge: "离线缓存可用",
        roleAdmin: "站长",
        roleCreator: "作家与创作者",
        statKeysLabel: "双向同步卡密",
        statKeysUnit: "张",
        statFavsLabel: "云端收藏专家",
        statFavsUnit: "位",
        statMineLabel: "我发布的专家",
        statMineUnit: "席",
        syncHint:
          "本机保管箱绑定的卡密与官网「个人书房」认领的卡密会自动双向合并；您本人发布的正式或草稿专家可在客户端免卡密直接设为执笔。",
        syncNowBtn: "立即同步云端资产",
        syncingBtn: "正在同步…",
        openPortalBtn: "前往官网个人书房",
        logoutBtn: "退出账号",
        openWebsiteLink: "在浏览器打开官方网站与专家市场",
        toastLoggedIn: (name: string) =>
          `欢迎回来，${name}！卡密、收藏与名下专家已完成云端同步。`,
        toastSynced: "已完成官网账号卡密、收藏与名下专家双向同步。",
        toastLoggedOut: "已安全退出官网作家账号，本机文稿与本地设置不受影响。",
        offlineError: "当前无法连接官网云端服务，请检查网络后重试。"
      }
);

const authTab = ref<"login" | "register">("login");
const identifier = ref("");
const username = ref("");
const displayName = ref("");
const email = ref("");
const password = ref("");
const confirmPassword = ref("");
const rememberMe = ref(true);
const showPassword = ref(false);

const captchaToken = ref("");
const captchaSvgDataUrl = ref("");
const captchaAnswer = ref("");
const loadingCaptcha = ref(false);
const captchaError = ref<string | null>(null);

const busy = ref(false);
const issuedRecoveryCode = ref<string | null>(null);
const issuedUsername = ref("");

const confirmMismatch = computed(
  () =>
    authTab.value === "register" &&
    confirmPassword.value.length > 0 &&
    confirmPassword.value !== password.value
);

const safePortalHref = computed(() => {
  const raw = expertMarketPortalUrl.value.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href.replace(/\/+$/u, "");
    }
    return null;
  } catch {
    return null;
  }
});

const workspacePortalHref = computed(() =>
  safePortalHref.value ? `${safePortalHref.value}/workspace` : null
);

function requireExpertMarketApi() {
  const api = window.writer?.expertMarket;
  if (!api) {
    throw new Error(copy.value.offlineError);
  }
  return api;
}

function normalizeAuthError(error: unknown): string {
  const raw =
    error instanceof Error && error.message.trim()
      ? error.message.trim()
      : copy.value.offlineError;
  return raw.replace(
    /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/u,
    ""
  );
}

async function loadCaptcha(): Promise<void> {
  if (expertMarketAccount.value) return;
  loadingCaptcha.value = true;
  captchaError.value = null;
  captchaAnswer.value = "";
  try {
    const res = await requireExpertMarketApi().captcha();
    captchaToken.value = res.captchaToken;
    captchaSvgDataUrl.value = res.svgDataUrl;
  } catch (error: unknown) {
    captchaToken.value = "";
    captchaSvgDataUrl.value = "";
    captchaError.value = normalizeAuthError(error);
  } finally {
    loadingCaptcha.value = false;
  }
}

function switchTab(next: "login" | "register"): void {
  authTab.value = next;
  password.value = "";
  confirmPassword.value = "";
  captchaAnswer.value = "";
  void loadCaptcha();
}

async function handleSubmit(): Promise<void> {
  if (busy.value || confirmMismatch.value) return;
  busy.value = true;
  try {
    const api = requireExpertMarketApi();
    if (authTab.value === "login") {
      const res = await api.login({
        identifier: identifier.value.trim(),
        password: password.value,
        rememberMe: rememberMe.value,
        ...(captchaToken.value ? { captchaToken: captchaToken.value } : {}),
        ...(captchaAnswer.value.trim()
          ? { captchaAnswer: captchaAnswer.value.trim() }
          : {})
      });
      applyExpertMarketSnapshot(res.snapshot);
      emit("synced", res.snapshot);
      uiMessage.success(
        copy.value.toastLoggedIn(
          res.snapshot.account.user?.displayName ?? identifier.value.trim()
        )
      );
      emit("close");
    } else {
      const res = await api.register({
        username: username.value.trim(),
        displayName: displayName.value.trim(),
        email: email.value.trim(),
        password: password.value,
        agreedTerms: true,
        ...(captchaToken.value ? { captchaToken: captchaToken.value } : {}),
        ...(captchaAnswer.value.trim()
          ? { captchaAnswer: captchaAnswer.value.trim() }
          : {})
      });
      applyExpertMarketSnapshot(res.snapshot);
      emit("synced", res.snapshot);
      if (res.recoveryCode) {
        issuedUsername.value =
          res.snapshot.account.user?.username ?? username.value.trim();
        issuedRecoveryCode.value = res.recoveryCode;
      } else {
        uiMessage.success(
          copy.value.toastLoggedIn(
            res.snapshot.account.user?.displayName ?? displayName.value.trim()
          )
        );
        emit("close");
      }
    }
  } catch (error: unknown) {
    uiMessage.error(normalizeAuthError(error));
    await loadCaptcha();
  } finally {
    busy.value = false;
  }
}

async function handleSyncNow(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    const snap = await requireExpertMarketApi().syncAccount();
    applyExpertMarketSnapshot(snap);
    emit("synced", snap);
    uiMessage.success(copy.value.toastSynced);
  } catch (error: unknown) {
    uiMessage.error(
      error instanceof Error ? error.message : copy.value.offlineError
    );
  } finally {
    busy.value = false;
  }
}

async function handleLogout(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    const snap = await requireExpertMarketApi().logout();
    applyExpertMarketSnapshot(snap);
    emit("synced", snap);
    uiMessage.info(copy.value.toastLoggedOut);
    await loadCaptcha();
  } catch (error: unknown) {
    uiMessage.error(
      error instanceof Error ? error.message : copy.value.offlineError
    );
  } finally {
    busy.value = false;
  }
}

async function copyRecoveryCode(): Promise<void> {
  if (!issuedRecoveryCode.value) return;
  try {
    await navigator.clipboard.writeText(issuedRecoveryCode.value);
    uiMessage.success(copy.value.copiedToast);
  } catch {
    // User can still manually copy from <code>.
  }
}

function finishRecovery(): void {
  issuedRecoveryCode.value = null;
  emit("close");
}

function requestClose(): void {
  if (busy.value) return;
  if (issuedRecoveryCode.value) {
    issuedRecoveryCode.value = null;
  }
  emit("close");
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.stopPropagation();
    requestClose();
  }
}

onMounted(() => {
  document.addEventListener("keydown", handleKeydown);
  if (!expertMarketAccount.value) {
    void loadCaptcha();
  } else {
    void window.writer?.expertMarket
      ?.snapshot()
      .then((snap) => {
        applyExpertMarketSnapshot(snap);
      })
      .catch(() => undefined);
  }
});

onBeforeUnmount(() => {
  document.removeEventListener("keydown", handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div class="dialog-backdrop" @mousedown.self="requestClose">
      <section
        class="workspace-dialog em-auth-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="em-auth-dialog-title"
      >
        <header>
          <div>
            <span class="dialog-eyebrow">{{ copy.eyebrow }}</span>
            <h2 id="em-auth-dialog-title">
              {{
                expertMarketAccount ? copy.signedInTitle : copy.signedOutTitle
              }}
            </h2>
          </div>
          <button
            type="button"
            class="dialog-close"
            :aria-label="copy.closeLabel"
            :disabled="busy"
            @click="requestClose"
          >
            ×
          </button>
        </header>

        <div class="dialog-content em-auth-content">
          <!-- Post-registration one-time recovery key view -->
          <div v-if="issuedRecoveryCode" class="em-recovery-card">
            <strong>{{ copy.recoveryHeading }}</strong>
            <p>{{ copy.recoveryHint }}</p>
            <div class="em-recovery-code-wrap">
              <small>@{{ issuedUsername }}</small>
              <code>{{ issuedRecoveryCode }}</code>
            </div>
            <div class="em-recovery-actions">
              <button
                type="button"
                class="em-auth-secondary-btn"
                @click="copyRecoveryCode"
              >
                {{ copy.copyRecoveryBtn }}
              </button>
              <button
                type="button"
                class="dialog-primary-button"
                @click="finishRecovery"
              >
                {{ copy.finishRecoveryBtn }}
              </button>
            </div>
          </div>

          <!-- Signed-in Cloud Synergy Overview -->
          <template v-else-if="expertMarketAccount">
            <div class="em-account-card">
              <div class="em-account-avatar">
                {{
                  Array.from(expertMarketAccount.displayName.trim())[0] ?? "W"
                }}
              </div>
              <div class="em-account-meta">
                <div class="em-account-name-row">
                  <strong>{{ expertMarketAccount.displayName }}</strong>
                  <span class="em-role-tag">
                    {{
                      expertMarketAccount.role === "admin"
                        ? copy.roleAdmin
                        : copy.roleCreator
                    }}
                  </span>
                </div>
                <span class="em-account-handle"
                  >@{{ expertMarketAccount.username }}</span
                >
              </div>
              <span
                class="em-sync-pill"
                :class="{ 'is-online': expertMarketConnected }"
              >
                <span class="em-sync-dot" />
                {{
                  expertMarketConnected ? copy.syncedBadge : copy.offlineBadge
                }}
              </span>
            </div>

            <div class="em-stat-grid">
              <div class="em-stat-box">
                <span>{{ copy.statKeysLabel }}</span>
                <strong>
                  {{ expertMarketVaultCount }}
                  <small>{{ copy.statKeysUnit }}</small>
                </strong>
              </div>
              <div class="em-stat-box">
                <span>{{ copy.statFavsLabel }}</span>
                <strong>
                  {{ expertMarketFavoriteCount }}
                  <small>{{ copy.statFavsUnit }}</small>
                </strong>
              </div>
              <div class="em-stat-box">
                <span>{{ copy.statMineLabel }}</span>
                <strong>
                  {{ expertMarketMyExpertCount }}
                  <small>{{ copy.statMineUnit }}</small>
                </strong>
              </div>
            </div>

            <p class="em-sync-desc">{{ copy.syncHint }}</p>

            <div class="em-account-actions">
              <button
                type="button"
                class="dialog-primary-button"
                :disabled="busy"
                @click="handleSyncNow"
              >
                <AppIcon name="sparkles" :size="15" />
                <span>{{ busy ? copy.syncingBtn : copy.syncNowBtn }}</span>
              </button>

              <a
                v-if="workspacePortalHref"
                :href="workspacePortalHref"
                target="_blank"
                rel="noopener noreferrer"
                class="em-auth-secondary-btn"
              >
                <span>{{ copy.openPortalBtn }}</span>
                <AppIcon name="external" :size="13" />
              </a>

              <button
                type="button"
                class="em-auth-danger-btn"
                :disabled="busy"
                @click="handleLogout"
              >
                {{ copy.logoutBtn }}
              </button>
            </div>
          </template>

          <!-- Signed-out Login / Register Form -->
          <template v-else>
            <p class="em-lead">{{ copy.signedOutLead }}</p>

            <div class="em-auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                :aria-selected="authTab === 'login'"
                :class="{ 'is-active': authTab === 'login' }"
                @click="switchTab('login')"
              >
                {{ copy.tabLogin }}
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="authTab === 'register'"
                :class="{ 'is-active': authTab === 'register' }"
                @click="switchTab('register')"
              >
                {{ copy.tabRegister }}
              </button>
            </div>

            <form class="em-auth-form" @submit.prevent="handleSubmit">
              <div v-if="authTab === 'login'" class="em-field">
                <label for="em-auth-id">{{ copy.identifierLabel }}</label>
                <input
                  id="em-auth-id"
                  v-model="identifier"
                  type="text"
                  required
                  autocomplete="username"
                  :placeholder="copy.identifierPlaceholder"
                />
              </div>

              <template v-else>
                <div class="em-field-grid">
                  <div class="em-field">
                    <label for="em-reg-user">{{ copy.usernameLabel }}</label>
                    <input
                      id="em-reg-user"
                      v-model="username"
                      type="text"
                      required
                      minlength="3"
                      maxlength="36"
                      pattern="[a-zA-Z0-9_-]+"
                      autocomplete="username"
                      :placeholder="copy.usernamePlaceholder"
                    />
                  </div>
                  <div class="em-field">
                    <label for="em-reg-name">{{ copy.displayNameLabel }}</label>
                    <input
                      id="em-reg-name"
                      v-model="displayName"
                      type="text"
                      required
                      maxlength="48"
                      :placeholder="copy.displayNamePlaceholder"
                    />
                  </div>
                </div>

                <div class="em-field">
                  <label for="em-reg-email">{{ copy.emailLabel }}</label>
                  <input
                    id="em-reg-email"
                    v-model="email"
                    type="email"
                    required
                    autocomplete="email"
                    :placeholder="copy.emailPlaceholder"
                  />
                </div>
              </template>

              <div class="em-field">
                <div class="em-label-row">
                  <label for="em-auth-pwd">{{ copy.passwordLabel }}</label>
                  <button
                    type="button"
                    class="em-inline-link"
                    @click="showPassword = !showPassword"
                  >
                    {{ showPassword ? copy.hidePwd : copy.showPwd }}
                  </button>
                </div>
                <input
                  id="em-auth-pwd"
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  :minlength="authTab === 'register' ? 8 : 6"
                  :autocomplete="
                    authTab === 'login' ? 'current-password' : 'new-password'
                  "
                  :placeholder="copy.passwordPlaceholder"
                />
              </div>

              <div v-if="authTab === 'register'" class="em-field">
                <label for="em-auth-pwd2">{{
                  copy.confirmPasswordLabel
                }}</label>
                <input
                  id="em-auth-pwd2"
                  v-model="confirmPassword"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  minlength="8"
                  autocomplete="new-password"
                  :placeholder="copy.confirmPasswordPlaceholder"
                />
                <small v-if="confirmMismatch" class="em-error-text">
                  {{ copy.passwordMismatch }}
                </small>
              </div>

              <div class="em-field">
                <label for="em-auth-captcha">{{ copy.captchaLabel }}</label>
                <div class="em-captcha-row">
                  <input
                    id="em-auth-captcha"
                    v-model="captchaAnswer"
                    type="text"
                    required
                    maxlength="8"
                    autocomplete="off"
                    :placeholder="copy.captchaPlaceholder"
                  />
                  <button
                    type="button"
                    class="em-captcha-img-btn"
                    :title="copy.captchaRefresh"
                    :disabled="loadingCaptcha"
                    @click="loadCaptcha"
                  >
                    <img
                      v-if="captchaSvgDataUrl"
                      :src="captchaSvgDataUrl"
                      :alt="copy.captchaAlt"
                    />
                    <span v-else-if="loadingCaptcha">{{
                      copy.captchaLoading
                    }}</span>
                    <span v-else>{{ copy.captchaRetry }}</span>
                  </button>
                  <button
                    type="button"
                    class="em-auth-secondary-btn em-captcha-refresh-btn"
                    :disabled="loadingCaptcha"
                    @click="loadCaptcha"
                  >
                    {{ copy.captchaRefresh }}
                  </button>
                </div>
                <small v-if="captchaError" class="em-error-text">
                  {{ captchaError }}
                </small>
              </div>

              <label v-if="authTab === 'login'" class="em-check-label">
                <input v-model="rememberMe" type="checkbox" />
                <span>{{ copy.rememberLabel }}</span>
              </label>

              <div class="em-submit-row">
                <a
                  v-if="safePortalHref"
                  :href="safePortalHref"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="em-portal-link"
                >
                  <span>{{ copy.openWebsiteLink }}</span>
                  <AppIcon name="external" :size="12" />
                </a>
                <button
                  type="submit"
                  class="dialog-primary-button"
                  :disabled="busy || confirmMismatch"
                >
                  {{
                    busy
                      ? copy.submittingText
                      : authTab === "login"
                        ? copy.submitLogin
                        : copy.submitRegister
                  }}
                </button>
              </div>
            </form>
          </template>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.em-auth-dialog {
  width: min(540px, calc(100vw - 40px));
  border-color: var(--theme-line);
  background: var(--surface-main);
}

.em-auth-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.em-lead,
.em-sync-desc {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.857143rem;
  line-height: 1.6;
}

.em-auth-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
}

.em-auth-tabs button {
  min-height: 32px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.857143rem;
  font-weight: 560;
  cursor: pointer;
}

.em-auth-tabs button.is-active {
  background: var(--surface-main);
  color: var(--text-primary);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  font-weight: 630;
}

.em-auth-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.em-field-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.em-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.em-field label,
.em-label-row label {
  color: var(--text-secondary);
  font-size: 0.785714rem;
  font-weight: 580;
}

.em-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.em-inline-link {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 0.75rem;
  cursor: pointer;
}

.em-field input {
  min-height: 36px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.857143rem;
}

.em-field input:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--accent) 52%, transparent);
  outline-offset: 1px;
}

.em-captcha-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 122px auto;
  gap: 8px;
  align-items: center;
}

.em-captcha-img-btn {
  height: 36px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-tertiary);
  font-size: 0.75rem;
  overflow: hidden;
  cursor: pointer;
  display: grid;
  place-items: center;
}

.em-captcha-img-btn img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.em-check-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 0.785714rem;
  cursor: pointer;
}

.em-error-text {
  color: var(--danger);
  font-size: 0.75rem;
}

.em-submit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 4px;
}

.em-portal-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--accent);
  font-size: 0.785714rem;
  text-decoration: none;
}

.em-portal-link:hover {
  text-decoration: underline;
}

.em-account-card {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 16px;
  border-radius: 11px;
  border: 1px solid var(--theme-line);
  background: var(--surface-raised);
}

.em-account-avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
  font-size: 1.071429rem;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.em-account-meta {
  flex: 1 1 180px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.em-account-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.em-account-name-row strong {
  color: var(--text-primary);
  font-size: 0.964286rem;
}

.em-role-tag {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 0.714286rem;
}

.em-account-handle {
  color: var(--text-tertiary);
  font-size: 0.785714rem;
}

.em-sync-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.em-sync-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warning);
}

.em-sync-pill.is-online .em-sync-dot {
  background: var(--success);
}

.em-stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.em-stat-box {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.em-stat-box span {
  color: var(--text-tertiary);
  font-size: 0.75rem;
}

.em-stat-box strong {
  color: var(--text-primary);
  font-size: 1.285714rem;
  font-weight: 700;
}

.em-stat-box small {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--text-secondary);
}

.em-account-actions,
.em-recovery-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}

.em-auth-secondary-btn,
.em-auth-danger-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 13px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.857143rem;
  text-decoration: none;
  cursor: pointer;
}

.em-auth-secondary-btn:hover:not(:disabled) {
  background: var(--surface-hover);
}

.em-auth-danger-btn {
  margin-left: auto;
  border-color: var(--theme-line-soft);
  background: transparent;
  color: var(--danger);
}

.em-recovery-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 11px;
  border: 1px solid color-mix(in srgb, var(--accent) 36%, var(--theme-line));
  background: var(--surface-raised);
}

.em-recovery-card strong {
  font-size: 0.964286rem;
  color: var(--text-primary);
}

.em-recovery-card p {
  margin: 0;
  font-size: 0.821429rem;
  line-height: 1.55;
  color: var(--text-secondary);
}

.em-recovery-code-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--surface-main);
  border: 1px dashed var(--theme-line);
}

.em-recovery-code-wrap small {
  color: var(--text-tertiary);
  font-size: 0.75rem;
}

.em-recovery-code-wrap code {
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--accent);
  user-select: all;
}
</style>
