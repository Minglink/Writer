<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type { UserPublic } from "../../shared/contracts";
import { apiFetch } from "../api";
import WriterWordmark from "../components/WriterWordmark.vue";
import { activeRoute, navigateTo, type AuthRouteMode } from "../router";
import { useMarketStore } from "../stores/marketStore";

const store = useMarketStore();

const mode = ref<AuthRouteMode>(activeRoute.value.authMode ?? "login");
const identifier = ref("");
const username = ref("");
const email = ref("");
const displayName = ref("");
const password = ref("");
const confirmPassword = ref("");
const recoveryCodeInput = ref("");
const rememberMe = ref(true);
const agreedTerms = ref(true);
const showPassword = ref(false);
const termsModalOpen = ref(false);
const submitting = ref(false);

const captchaToken = ref("");
const captchaSvgUrl = ref("");
const captchaAnswer = ref("");
const loadingCaptcha = ref(false);

// Post-registration or post-recovery modal state
const issuedRecovery = ref<{
  title: string;
  subtitle: string;
  username: string;
  recoveryCode: string;
  nextActionLabel: string;
  isRegistration: boolean;
} | null>(null);

watch(
  () => activeRoute.value.authMode,
  (nextMode) => {
    if (nextMode && nextMode !== mode.value) {
      mode.value = nextMode;
      void refreshCaptcha();
    }
  }
);

function switchMode(target: AuthRouteMode): void {
  mode.value = target;
  password.value = "";
  confirmPassword.value = "";
  captchaAnswer.value = "";
  const redirectQuery = activeRoute.value.redirect
    ? `?redirect=${encodeURIComponent(activeRoute.value.redirect)}`
    : "";
  const basePath =
    target === "login"
      ? "/login"
      : target === "register"
        ? "/register"
        : "/forgot-password";
  navigateTo(`${basePath}${redirectQuery}`);
  void refreshCaptcha();
}

const passwordStrength = computed(() => {
  const val = password.value;
  if (!val) return { score: 0, label: "至少 8 位字符", level: "empty" };
  let score = 0;
  if (val.length >= 8) score++;
  if (val.length >= 12) score++;
  if (/[A-Z]/u.test(val) && /[a-z]/u.test(val)) score++;
  if (/\d/u.test(val) && /[^A-Za-z0-9]/u.test(val)) score++;
  const capped = Math.max(1, Math.min(4, score));
  const labels = ["", "强度偏弱", "强度适中", "强度良好", "极高强度"];
  const levels = ["empty", "weak", "fair", "good", "strong"];
  return {
    score: capped,
    label: val.length < 8 ? "长度不足 8 位" : labels[capped]!,
    level: val.length < 8 ? "weak" : levels[capped]!
  };
});

const confirmMismatch = computed(
  () =>
    (mode.value === "register" || mode.value === "forgot") &&
    confirmPassword.value.length > 0 &&
    confirmPassword.value !== password.value
);

async function refreshCaptcha(): Promise<void> {
  loadingCaptcha.value = true;
  captchaAnswer.value = "";
  try {
    const res = await apiFetch<{
      captchaToken: string;
      svgDataUrl: string;
    }>("/api/v1/auth/captcha");
    captchaToken.value = res.captchaToken;
    captchaSvgUrl.value = res.svgDataUrl;
  } catch {
    // Keep UI responsive even if offline.
  } finally {
    loadingCaptcha.value = false;
  }
}

async function submitForm(): Promise<void> {
  if (mode.value === "register" || mode.value === "forgot") {
    if (password.value !== confirmPassword.value) {
      store.notify("两次输入的密码不一致，请核对", "error");
      return;
    }
  }
  if (mode.value === "register" && !agreedTerms.value) {
    store.notify("请先阅读并勾选同意服务协议与知识产权保护公约", "error");
    return;
  }

  submitting.value = true;
  try {
    if (mode.value === "login") {
      const res = await apiFetch<{ user: UserPublic; token: string }>(
        "/api/v1/auth/login",
        {
          method: "POST",
          body: {
            identifier: identifier.value.trim(),
            password: password.value,
            rememberMe: rememberMe.value,
            captchaToken: captchaToken.value,
            captchaAnswer: captchaAnswer.value.trim()
          }
        }
      );
      store.applyAuthenticated(res.user, res.token, rememberMe.value);
      store.notify(`欢迎回来，${res.user.displayName}`);
      navigateTo(activeRoute.value.redirect ?? "/workspace");
    } else if (mode.value === "register") {
      const res = await apiFetch<{
        user: UserPublic;
        token: string;
        recoveryCode: string;
      }>("/api/v1/auth/register", {
        method: "POST",
        body: {
          username: username.value.trim(),
          email: email.value.trim(),
          displayName: displayName.value.trim(),
          password: password.value,
          confirmPassword: confirmPassword.value,
          agreedTerms: agreedTerms.value,
          captchaToken: captchaToken.value,
          captchaAnswer: captchaAnswer.value.trim()
        }
      });
      store.applyAuthenticated(res.user, res.token, true);
      issuedRecovery.value = {
        title: "账号注册成功 · 请保存您的安全恢复密钥",
        subtitle:
          "为保护创作者资产与隐私，平台不强制绑定手机号。以下 16 位安全恢复密钥仅展示这一次，日后若忘记密码可凭此密钥自助重置：",
        username: res.user.username,
        recoveryCode: res.recoveryCode,
        nextActionLabel: "我已妥善保存，进入个人书房 →",
        isRegistration: true
      };
    } else {
      const res = await apiFetch<{
        username: string;
        nextRecoveryCode: string;
      }>("/api/v1/auth/reset-password", {
        method: "POST",
        body: {
          identifier: identifier.value.trim(),
          recoveryCode: recoveryCodeInput.value.trim(),
          newPassword: password.value,
          captchaToken: captchaToken.value,
          captchaAnswer: captchaAnswer.value.trim()
        }
      });
      issuedRecovery.value = {
        title: "密码已重置 · 已为您轮换新恢复密钥",
        subtitle:
          "旧密码与历史设备登录态已全部失效。原恢复密钥已作废，请立即保存下方为您新生成的下一次安全恢复密钥：",
        username: res.username,
        recoveryCode: res.nextRecoveryCode,
        nextActionLabel: "保存完毕，使用新密码登录 →",
        isRegistration: false
      };
    }
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "核验未通过，请检查输入",
      "error"
    );
    await refreshCaptcha();
  } finally {
    submitting.value = false;
  }
}

async function copyRecoveryCode(): Promise<void> {
  if (!issuedRecovery.value) return;
  try {
    await navigator.clipboard.writeText(issuedRecovery.value.recoveryCode);
    store.notify("已复制安全恢复密钥到剪贴板");
  } catch {
    store.notify("请手动选中密钥文本复制", "info");
  }
}

function downloadRecoveryCard(): void {
  if (!issuedRecovery.value) return;
  const content = [
    "==========================================",
    "《作家 · Writer》官方网站与专家市场 · 账号安全凭证卡",
    "==========================================",
    `登录账号名：${issuedRecovery.value.username}`,
    `安全恢复密钥：${issuedRecovery.value.recoveryCode}`,
    `签发时间：${new Date().toISOString()}`,
    "",
    "重要提示：请妥善保管本文件。忘记登录密码时，可在「找回密码」页面凭此恢复密钥自助设置新密码。"
  ].join("\r\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `writer-recovery-${issuedRecovery.value.username}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function finishRecoveryModal(): void {
  const wasReg = issuedRecovery.value?.isRegistration ?? false;
  const savedUser = issuedRecovery.value?.username ?? "";
  issuedRecovery.value = null;
  if (wasReg) {
    navigateTo(activeRoute.value.redirect ?? "/workspace");
  } else {
    identifier.value = savedUser;
    switchMode("login");
  }
}

onMounted(() => {
  if (store.user) {
    navigateTo(activeRoute.value.redirect ?? "/workspace");
    return;
  }
  void refreshCaptcha();
});

watch(
  () => store.user,
  (u) => {
    if (u && !issuedRecovery.value && !submitting.value) {
      navigateTo(activeRoute.value.redirect ?? "/workspace");
    }
  }
);
</script>

<template>
  <main class="folio-container passport-page">
    <section class="passport-spread paper-card">
      <!-- Left Folio: Literary Bookplate & Dual-Role Architecture -->
      <aside class="manifesto-leaf">
        <div class="leaf-top">
          <div class="leaf-brand">
            <img src="/app-icon.png" alt="Writer" class="leaf-icon" />
            <span class="serif-heading leaf-cn">作家</span>
            <span>·</span>
            <WriterWordmark />
          </div>
          <span class="mono-code leaf-serial"
            >ACCOUNT CENTER · v{{
              store.latestRelease?.version || "0.2.6"
            }}</span
          >
        </div>

        <div>
          <blockquote class="serif-heading leaf-quote">
            “从一句灵感到一部完本作品——文稿留在本机书案，名家秘技安全流转于云端。”
          </blockquote>

          <ul class="pledge-list">
            <li>
              <span class="mono-code pledge-no">01</span>
              <div>
                <strong>写手与创作者一体通行</strong>
                <p>
                  一个账号既可认领保管购买的
                  <code>WEXP</code>
                  专家卡密，亦可上传独家写作专家并自主批量制卡分发。
                </p>
              </div>
            </li>
            <li>
              <span class="mono-code pledge-no">02</span>
              <div>
                <strong>AES-256-GCM 知识产权隔离</strong>
                <p>
                  创作者发布的提示词经独立主密钥加密落盘，调用全程在服务端内存完成，零字节明文外泄。
                </p>
              </div>
            </li>
            <li>
              <span class="mono-code pledge-no">03</span>
              <div>
                <strong>离线恢复码与多端会话可控</strong>
                <p>
                  配备专属 16
                  位账号恢复密钥与设备会话看板，支持自助找回密码与异常设备一键下线。
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div class="leaf-foot mono-code">
          <span>SCRYPT HASHED</span>
          <span>·</span>
          <span>RECOVERY KEY PROTECTED</span>
        </div>
      </aside>

      <!-- Right Folio: Complete Login / Register / Password Reset Form -->
      <div class="form-leaf">
        <div class="mode-tabs" role="tablist" aria-label="账号功能切换">
          <button
            type="button"
            role="tab"
            :aria-selected="mode === 'login'"
            :class="{ active: mode === 'login' }"
            @click="switchMode('login')"
          >
            账号登录
          </button>
          <button
            v-if="store.siteSettings.allowRegistration"
            type="button"
            role="tab"
            :aria-selected="mode === 'register'"
            :class="{ active: mode === 'register' }"
            @click="switchMode('register')"
          >
            免费注册
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="mode === 'forgot'"
            :class="{ active: mode === 'forgot' }"
            @click="switchMode('forgot')"
          >
            找回密码
          </button>
        </div>

        <div class="form-head">
          <h1 class="serif-heading">
            {{
              mode === "login"
                ? "登录您的作家账号"
                : mode === "register"
                  ? "注册作家与创作者账号"
                  : "凭安全恢复密钥重置密码"
            }}
          </h1>
          <p>
            {{
              mode === "login"
                ? "登录后即可进入个人书房管理已认领卡密、上传创作专家或批量制卡。"
                : mode === "register"
                  ? "零门槛免费开户，注册成功后系统将签发您专属的 16 位安全恢复密钥。"
                  : "输入注册时保存的 WREC 安全恢复密钥即可立即设置新密码；若遗失恢复密钥可联系站长重置。"
            }}
          </p>
        </div>

        <form class="passport-form" @submit.prevent="submitForm">
          <!-- Login Fields -->
          <template v-if="mode === 'login'">
            <div>
              <label class="field-label" for="login-id"
                >用户名或注册邮箱 *</label
              >
              <input
                id="login-id"
                v-model="identifier"
                type="text"
                required
                autocomplete="username"
                class="field-input"
                placeholder="请输入用户名或电子邮箱"
              />
            </div>
          </template>

          <!-- Register Fields -->
          <template v-else-if="mode === 'register'">
            <div class="two-fields">
              <div>
                <label class="field-label" for="reg-username"
                  >唯一登录账号名 *</label
                >
                <input
                  id="reg-username"
                  v-model="username"
                  type="text"
                  required
                  minlength="3"
                  maxlength="36"
                  pattern="[a-zA-Z0-9_-]+"
                  autocomplete="username"
                  class="field-input mono-code"
                  placeholder="3-36位字母/数字/下划线"
                />
              </div>
              <div>
                <label class="field-label" for="reg-display"
                  >公开作家笔名 *</label
                >
                <input
                  id="reg-display"
                  v-model="displayName"
                  type="text"
                  required
                  maxlength="48"
                  class="field-input"
                  placeholder="展示在专家名录上的署名"
                />
              </div>
            </div>

            <div>
              <label class="field-label" for="reg-email">电子邮箱 *</label>
              <input
                id="reg-email"
                v-model="email"
                type="email"
                required
                autocomplete="email"
                class="field-input"
                placeholder="name@example.com"
              />
            </div>
          </template>

          <!-- Forgot Password Fields -->
          <template v-else>
            <div>
              <label class="field-label" for="forgot-id"
                >用户名或注册邮箱 *</label
              >
              <input
                id="forgot-id"
                v-model="identifier"
                type="text"
                required
                class="field-input"
                placeholder="输入要找回的用户名或邮箱"
              />
            </div>
            <div>
              <label class="field-label" for="forgot-rec"
                >16 位账号安全恢复密钥 *</label
              >
              <input
                id="forgot-rec"
                v-model="recoveryCodeInput"
                type="text"
                required
                class="field-input mono-code"
                placeholder="例如 WREC-8K3M-9P2Q-4R7V-6N5X"
              />
            </div>
          </template>

          <!-- Password Input -->
          <div>
            <div class="pwd-label-row">
              <label class="field-label" for="auth-pwd">
                {{ mode === "forgot" ? "设置新登录密码 *" : "登录密码 *" }}
              </label>
              <button
                type="button"
                class="pwd-toggle"
                @click="showPassword = !showPassword"
              >
                {{ showPassword ? "隐藏密码" : "显示密码" }}
              </button>
            </div>
            <input
              id="auth-pwd"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              required
              minlength="8"
              :autocomplete="
                mode === 'login' ? 'current-password' : 'new-password'
              "
              class="field-input"
              placeholder="至少 8 位字符，建议包含字母与数字"
            />

            <!-- Real-time Password Strength Meter on Register / Reset -->
            <div
              v-if="mode !== 'login'"
              class="strength-meter"
              aria-live="polite"
            >
              <div class="strength-bars">
                <span
                  v-for="idx in 4"
                  :key="idx"
                  :class="[
                    { filled: idx <= passwordStrength.score },
                    `is-${passwordStrength.level}`
                  ]"
                />
              </div>
              <small :class="`text-${passwordStrength.level}`">
                {{ passwordStrength.label }}
              </small>
            </div>
          </div>

          <!-- Confirm Password on Register / Reset -->
          <div v-if="mode !== 'login'">
            <label class="field-label" for="auth-pwd-confirm"
              >确认登录密码 *</label
            >
            <input
              id="auth-pwd-confirm"
              v-model="confirmPassword"
              :type="showPassword ? 'text' : 'password'"
              required
              minlength="8"
              autocomplete="new-password"
              class="field-input"
              :class="{ 'is-invalid': confirmMismatch }"
              placeholder="请再次输入上方密码"
            />
            <small v-if="confirmMismatch" class="error-hint">
              两次输入的密码不一致
            </small>
          </div>

          <!-- Self-Hosted SVG Graphic Captcha -->
          <div>
            <label class="field-label" for="auth-captcha"
              >图形安全验证码 *</label
            >
            <div class="captcha-row">
              <input
                id="auth-captcha"
                v-model="captchaAnswer"
                type="text"
                required
                maxlength="6"
                autocomplete="off"
                class="field-input mono-code captcha-input"
                placeholder="输入右侧 4 位字符"
              />
              <button
                type="button"
                class="captcha-box"
                title="看不清？点击切换验证码"
                @click="refreshCaptcha"
              >
                <img
                  v-if="captchaSvgUrl"
                  :src="captchaSvgUrl"
                  alt="安全验证码"
                />
                <span v-else class="mono-code">加载中…</span>
              </button>
              <button
                type="button"
                class="captcha-refresh"
                :disabled="loadingCaptcha"
                @click="refreshCaptcha"
              >
                换一张
              </button>
            </div>
          </div>

          <!-- Login Options: Remember Me & Forgot Link -->
          <div v-if="mode === 'login'" class="login-aux-row">
            <label class="check-row">
              <input v-model="rememberMe" type="checkbox" />
              <span>30 天内保持登录状态</span>
            </label>
            <button
              type="button"
              class="link-btn"
              @click="switchMode('forgot')"
            >
              忘记密码？
            </button>
          </div>

          <!-- Register Terms Consent -->
          <div v-if="mode === 'register'" class="terms-row">
            <label class="check-row">
              <input v-model="agreedTerms" type="checkbox" required />
              <span>我已阅读并同意</span>
            </label>
            <button
              type="button"
              class="link-btn"
              @click="termsModalOpen = true"
            >
              《作家 · 专家市场服务协议与知识产权保护公约》
            </button>
          </div>

          <button
            type="submit"
            class="btn-ink submit-btn"
            :disabled="submitting || confirmMismatch"
          >
            {{
              submitting
                ? "正在安全核验……"
                : mode === "login"
                  ? "立即登录进入个人书房"
                  : mode === "register"
                    ? "完成注册并领取恢复密钥"
                    : "确认重置密码"
            }}
          </button>
        </form>

        <div class="form-footer-note">
          <template v-if="mode === 'login'">
            <span>还没有作家账号？</span>
            <button
              type="button"
              class="link-btn"
              @click="switchMode('register')"
            >
              立即免费注册 →
            </button>
          </template>
          <template v-else>
            <span>想起密码了？</span>
            <button type="button" class="link-btn" @click="switchMode('login')">
              返回账号登录 →
            </button>
          </template>
        </div>
      </div>
    </section>

    <!-- Terms & IP Protection Charter Modal -->
    <div
      v-if="termsModalOpen"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="服务协议与知识产权保护公约"
      @click.self="termsModalOpen = false"
    >
      <div class="paper-card modal-box">
        <h2 class="serif-heading">
          《作家 · 专家市场》服务协议与知识产权保护公约
        </h2>
        <div class="terms-scroll">
          <p>
            <strong>一、创作者知识产权归属与加密保护：</strong
            >创作者上传至专家市场的系统提示词（<code>SKILL.md</code>）著作权归原创作者所有。服务端采用
            <code>AES-256-GCM</code>
            独立密钥加密存储，承诺绝不在任何公开页面、浏览器接口或客户端缓存中下发明文提示词。
          </p>
          <p>
            <strong>二、严禁逆向套取秘技：</strong
            >用户在调用他人创作专家时，不得利用越狱指令、伪造系统角色或自建非授信抓包节点试图套取创作者提示词；触发网关防提取护栏的异常请求将被实时拦截并记入风控审计，严重违规卡密将被封禁。
          </p>
          <p>
            <strong>三、写手稿件与模型密钥隐私：</strong
            >写手调用专家时传入的小说手稿与自备大模型 API Key
            仅用于当次内存流式转发，服务器绝不持久化保存用户 API Key
            与小说正文。
          </p>
          <p>
            <strong>四、自主制卡与合规内容准则：</strong
            >创作者自主铸造并向读者发放授权卡密，平台不介入双方线下交易与分成；严禁上传违反法律法规、侵犯他人著作权或含恶意指令的内容。
          </p>
        </div>
        <div class="modal-actions">
          <button
            type="button"
            class="btn-ink"
            @click="
              agreedTerms = true;
              termsModalOpen = false;
            "
          >
            我已阅读并同意
          </button>
        </div>
      </div>
    </div>

    <!-- Recovery Key Issuance Modal -->
    <div
      v-if="issuedRecovery"
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="保存账号安全恢复密钥"
    >
      <div class="paper-card modal-box recovery-modal">
        <span class="seal-badge">一次性安全凭证 · 务必妥善备份</span>
        <h2 class="serif-heading">{{ issuedRecovery.title }}</h2>
        <p class="recovery-desc">{{ issuedRecovery.subtitle }}</p>

        <div class="recovery-code-box">
          <small class="mono-code"
            >账号 @{{ issuedRecovery.username }} 专属恢复密钥</small
          >
          <code class="mono-code recovery-value">{{
            issuedRecovery.recoveryCode
          }}</code>
        </div>

        <div class="recovery-tools">
          <button type="button" class="btn-ghost" @click="copyRecoveryCode">
            复制恢复密钥
          </button>
          <button type="button" class="btn-ghost" @click="downloadRecoveryCard">
            下载 .txt 安全凭证卡
          </button>
        </div>

        <button
          type="button"
          class="btn-ink submit-btn"
          @click="finishRecoveryModal"
        >
          {{ issuedRecovery.nextActionLabel }}
        </button>
      </div>
    </div>
  </main>
</template>

<style scoped>
.passport-page {
  padding-top: 32px;
  padding-bottom: 68px;
}

.passport-spread {
  display: grid;
  grid-template-columns: 0.92fr 1.08fr;
  overflow: hidden;
  box-shadow: var(--shadow-float);
}

.manifesto-leaf {
  background: #181714;
  color: #e8e1d3;
  padding: 38px 36px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 28px;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
}

.leaf-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.leaf-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #f4efe4;
}

.leaf-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.leaf-cn {
  font-size: 17px;
}

.leaf-serial {
  font-size: 11px;
  color: #9e9688;
}

.leaf-quote {
  margin: 0 0 26px;
  padding: 0;
  font-size: clamp(19px, 2.1vw, 24px);
  line-height: 1.5;
  color: #f6f1e7;
}

.pledge-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.pledge-list li {
  display: grid;
  grid-template-columns: 28px 1fr;
  gap: 10px;
  align-items: start;
}

.pledge-no {
  color: #d4a459;
  font-size: 12px;
  font-weight: 700;
  padding-top: 2px;
}

.pledge-list strong {
  display: block;
  font-size: 14px;
  color: #f4efe4;
  margin-bottom: 3px;
}

.pledge-list p {
  margin: 0;
  font-size: 12.8px;
  color: #aba394;
  line-height: 1.65;
}

.pledge-list code {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: #e6c68a;
}

.leaf-foot {
  display: flex;
  gap: 8px;
  font-size: 11px;
  color: #847d70;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  padding-top: 16px;
}

.form-leaf {
  padding: 34px 40px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.mode-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 4px;
  border-radius: 8px;
  background: var(--paper-muted);
  border: 1px solid var(--line-border);
  margin-bottom: 20px;
}

.mode-tabs button {
  padding: 8px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13.5px;
  cursor: pointer;
}

.mode-tabs button.active {
  background: var(--paper-card);
  color: var(--ink-primary);
  font-weight: 600;
  box-shadow: var(--shadow-card);
}

.form-head h1 {
  margin: 0 0 6px;
  font-size: 24px;
}

.form-head p {
  margin: 0 0 18px;
  font-size: 13.5px;
  color: var(--ink-secondary);
  line-height: 1.6;
}

.passport-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.two-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.pwd-label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.pwd-toggle {
  border: 0;
  background: transparent;
  font-size: 12px;
  color: var(--ink-tertiary);
  cursor: pointer;
  padding: 0;
}

.pwd-toggle:hover {
  color: var(--cinnabar);
}

.strength-meter {
  margin-top: 7px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.strength-bars {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}

.strength-bars span {
  height: 4px;
  border-radius: 999px;
  background: var(--line-border);
}

.strength-bars span.filled.is-weak {
  background: var(--cinnabar);
}

.strength-bars span.filled.is-fair {
  background: var(--brass);
}

.strength-bars span.filled.is-good,
.strength-bars span.filled.is-strong {
  background: var(--jade-ok);
}

.strength-meter small {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.text-weak {
  color: var(--cinnabar) !important;
}

.text-good,
.text-strong {
  color: var(--jade-ok) !important;
}

.field-input.is-invalid {
  border-color: var(--cinnabar);
}

.error-hint {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--cinnabar);
}

.captcha-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.captcha-input {
  flex: 1;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.captcha-box {
  padding: 0;
  border: 1px solid var(--line-border);
  border-radius: 6px;
  background: #efe9dc;
  height: 40px;
  width: 126px;
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.captcha-box img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.captcha-refresh {
  border: 0;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 12.5px;
  cursor: pointer;
  padding: 4px 6px;
  white-space: nowrap;
}

.captcha-refresh:hover {
  color: var(--cinnabar);
}

.login-aux-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}

.terms-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12.8px;
}

.check-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-secondary);
  cursor: pointer;
}

.link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--cinnabar);
  font-size: inherit;
  font-weight: 600;
  cursor: pointer;
}

.link-btn:hover {
  text-decoration: underline;
}

.submit-btn {
  width: 100%;
  min-height: 44px;
  margin-top: 4px;
  font-size: 14.5px;
}

.form-footer-note {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
  font-size: 13px;
  color: var(--ink-tertiary);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(18, 16, 13, 0.56);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.modal-box {
  width: min(560px, 100%);
  padding: 28px 30px;
  box-shadow: var(--shadow-float);
}

.modal-box h2 {
  margin: 10px 0 12px;
  font-size: 21px;
}

.terms-scroll {
  max-height: 300px;
  overflow-y: auto;
  padding: 14px 16px;
  border-radius: 6px;
  background: var(--paper-muted);
  border: 1px solid var(--line-border);
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--ink-secondary);
  margin-bottom: 18px;
}

.terms-scroll p {
  margin: 0 0 10px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
}

.recovery-desc {
  margin: 0 0 16px;
  font-size: 13.5px;
  color: var(--ink-secondary);
  line-height: 1.7;
}

.recovery-code-box {
  padding: 16px 18px;
  border-radius: 8px;
  background: var(--paper-muted);
  border: 1px dashed var(--cinnabar);
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}

.recovery-code-box small {
  color: var(--ink-tertiary);
  font-size: 11.5px;
}

.recovery-value {
  font-size: 19px;
  font-weight: 700;
  color: var(--cinnabar);
  letter-spacing: 0.06em;
  word-break: break-all;
}

.recovery-tools {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 14px;
}

@media (max-width: 880px) {
  .passport-spread {
    grid-template-columns: 1fr;
  }

  .form-leaf {
    padding: 28px 22px;
  }

  .two-fields,
  .recovery-tools {
    grid-template-columns: 1fr;
  }
}
</style>
