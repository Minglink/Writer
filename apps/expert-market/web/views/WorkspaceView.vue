<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import {
  EXPERT_STAGE_LABELS,
  EXPERT_WORKSPACE_LABELS,
  type DailyMetricPoint,
  type ExpertPublicDetail,
  type ExpertPublicSummary,
  type LicenseKeyRecord,
  type UserPublic,
  type UserSessionItem
} from "../../shared/contracts";
import { apiFetch } from "../api";
import CardKeyFoundryPanel from "../components/CardKeyFoundryPanel.vue";
import ExpertEditorModal from "../components/ExpertEditorModal.vue";
import { activeRoute, navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";

type StudioExpertItem = ExpertPublicSummary & {
  promptCharCount: number;
  totalKeyCount: number;
  activeKeyCount: number;
};

type WorkspaceSection =
  "overview" | "experts" | "foundry" | "keys" | "security";

const store = useMarketStore();

const VALID_SECTIONS = new Set<WorkspaceSection>([
  "overview",
  "experts",
  "foundry",
  "keys",
  "security"
]);

function resolveSubtab(raw: string | undefined): WorkspaceSection {
  if (raw && VALID_SECTIONS.has(raw as WorkspaceSection)) {
    return raw as WorkspaceSection;
  }
  return "overview";
}

const section = ref<WorkspaceSection>(resolveSubtab(activeRoute.value.subtab));
const myExperts = ref<StudioExpertItem[]>([]);
const series = ref<DailyMetricPoint[]>([]);
const sessions = ref<UserSessionItem[]>([]);
const loading = ref(false);

const editorOpen = ref(false);
const editingExpertId = ref<string | null>(null);
const selectedFoundryExpertId = ref("");

// Key inspect & claim
const inspectCode = ref("");
const inspecting = ref(false);
const claiming = ref(false);
const inspectedResult = ref<{
  license: LicenseKeyRecord;
  expert: ExpertPublicDetail;
} | null>(null);

// Profile & Password
const profileForm = reactive({
  displayName: "",
  bio: "",
  contactCard: ""
});
const pwdForm = reactive({
  currentPassword: "",
  newPassword: ""
});
const recoveryPwd = ref("");
const newlyIssuedRecoveryCode = ref("");
const savingProfile = ref(false);
const savingPwd = ref(false);
const rotatingRecovery = ref(false);

watch(
  () => activeRoute.value.subtab,
  (sub) => {
    section.value = resolveSubtab(sub);
  }
);

const maxChartRuns = computed(() =>
  Math.max(5, ...series.value.map((d) => d.runs + d.blocked))
);

const totalCreatorRuns = computed(() =>
  myExperts.value.reduce((sum, item) => sum + item.runCount, 0)
);
const totalCreatorActivations = computed(() =>
  myExperts.value.reduce((sum, item) => sum + item.activationCount, 0)
);
const freeExpertCount = computed(
  () => myExperts.value.filter((item) => item.isFree).length
);
const paidExpertCount = computed(
  () => myExperts.value.length - freeExpertCount.value
);

const KEY_STATUS_TEXT: Record<LicenseKeyRecord["status"], string> = {
  unused: "待首次激活（未起算）",
  active: "生效使用中",
  expired: "已到期",
  revoked: "已停用"
};

async function loadWorkspaceData(): Promise<void> {
  if (!store.user) return;
  loading.value = true;
  try {
    const [exRes, anRes, sesRes] = await Promise.all([
      apiFetch<{ items: StudioExpertItem[] }>("/api/v1/studio/experts"),
      apiFetch<{ series: DailyMetricPoint[] }>("/api/v1/studio/analytics"),
      apiFetch<{ items: UserSessionItem[] }>("/api/v1/auth/sessions")
    ]);
    myExperts.value = exRes.items;
    series.value = anRes.series;
    sessions.value = sesRes.items;
    await store.refreshMyBoundKeys();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "读取书房数据失败",
      "error"
    );
  } finally {
    loading.value = false;
  }
}

function openCreateExpert(): void {
  editingExpertId.value = null;
  editorOpen.value = true;
}

function openEditExpert(id: string): void {
  editingExpertId.value = id;
  editorOpen.value = true;
}

function jumpToMint(expertId: string): void {
  selectedFoundryExpertId.value = expertId;
  section.value = "foundry";
}

async function handleDeleteExpert(item: StudioExpertItem): Promise<void> {
  if (
    !window.confirm(`确定要删除专家《${item.title}》吗？关联卡密也将失效。`)
  ) {
    return;
  }
  try {
    await apiFetch(`/api/v1/studio/experts/${encodeURIComponent(item.id)}`, {
      method: "DELETE"
    });
    store.notify(`已移除专家《${item.title}》`);
    await loadWorkspaceData();
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "删除失败", "error");
  }
}

async function handleInspectKey(): Promise<void> {
  if (!inspectCode.value.trim()) return;
  inspecting.value = true;
  try {
    inspectedResult.value = await apiFetch<{
      license: LicenseKeyRecord;
      expert: ExpertPublicDetail;
    }>("/api/v1/keys/inspect", {
      method: "POST",
      body: { keyCode: inspectCode.value.trim() }
    });
  } catch (error) {
    inspectedResult.value = null;
    store.notify(
      error instanceof Error ? error.message : "卡密核验失败",
      "error"
    );
  } finally {
    inspecting.value = false;
  }
}

async function handleClaimKey(): Promise<void> {
  if (!store.user) {
    store.notify("请先登录作家通行证后再认领入库", "info");
    navigateTo("/auth");
    return;
  }
  const code =
    inspectedResult.value?.license.keyCode || inspectCode.value.trim();
  if (!code) return;
  claiming.value = true;
  try {
    await apiFetch("/api/v1/keys/bind", {
      method: "POST",
      body: { keyCode: code }
    });
    await store.refreshMyBoundKeys();
    store.notify("卡密已收入您的个人藏品阁");
    if (inspectedResult.value) await handleInspectKey();
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "认领失败", "error");
  } finally {
    claiming.value = false;
  }
}

async function copyKeyText(code: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(code);
    store.notify("已复制卡密编码，客户端同账号登录亦会自动同步");
  } catch {
    store.notify("请手动选中卡密编码复制", "info");
  }
}

async function saveProfile(): Promise<void> {
  savingProfile.value = true;
  try {
    const res = await apiFetch<{ user: UserPublic }>("/api/v1/auth/profile", {
      method: "PUT",
      body: profileForm
    });
    store.user = res.user;
    store.notify("署名与默认售卡联络帖已更新");
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "保存失败", "error");
  } finally {
    savingProfile.value = false;
  }
}

async function handleChangePassword(): Promise<void> {
  savingPwd.value = true;
  try {
    await apiFetch("/api/v1/auth/password", {
      method: "PUT",
      body: pwdForm
    });
    pwdForm.currentPassword = "";
    pwdForm.newPassword = "";
    store.notify("密码已更新，其余设备的旧登录态已自动解绑");
    await loadWorkspaceData();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "修改密码失败",
      "error"
    );
  } finally {
    savingPwd.value = false;
  }
}

async function revokeSession(item: UserSessionItem): Promise<void> {
  try {
    await apiFetch(`/api/v1/auth/sessions/${encodeURIComponent(item.id)}`, {
      method: "DELETE"
    });
    store.notify("已将该设备会话强制下线");
    await loadWorkspaceData();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "移除会话失败",
      "error"
    );
  }
}

async function handleRotateRecoveryCode(): Promise<void> {
  if (!recoveryPwd.value) return;
  rotatingRecovery.value = true;
  try {
    const res = await apiFetch<{ recoveryCode: string }>(
      "/api/v1/auth/recovery-code",
      {
        method: "POST",
        body: { currentPassword: recoveryPwd.value }
      }
    );
    newlyIssuedRecoveryCode.value = res.recoveryCode;
    recoveryPwd.value = "";
    store.notify("已为您重新签发 16 位安全恢复密钥，请立即备份保存");
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "重签恢复密钥失败",
      "error"
    );
  } finally {
    rotatingRecovery.value = false;
  }
}

onMounted(() => {
  if (store.user) {
    profileForm.displayName = store.user.displayName;
    profileForm.bio = store.user.bio;
    profileForm.contactCard = store.user.contactCard;
    void loadWorkspaceData();
  }
});

watch(
  () => store.user,
  (u) => {
    if (u) {
      profileForm.displayName = u.displayName;
      profileForm.bio = u.bio;
      profileForm.contactCard = u.contactCard;
      void loadWorkspaceData();
    }
  }
);
</script>

<template>
  <main class="editorial-rail workspace-shell">
    <!-- Loading session -->
    <div v-if="!store.authReady" class="guest-keys-wrap">
      <div class="paper-card empty-card">正在核验您的个人书房登录态……</div>
    </div>

    <!-- Unauthenticated Workspace Gate -->
    <div v-else-if="!store.user" class="guest-keys-wrap">
      <section class="paper-card auth-gate-card">
        <span class="seal-badge">作家与创作者个人书房</span>
        <h1 class="serif-heading">登录账号以开启完整个人书房</h1>
        <p>
          个人书房是您在《作家 ·
          Writer》官网的私密工作区，一个账号同时打通<strong>写手卡密保管</strong>与<strong>创作者秘技制卡</strong>全部能力：
        </p>

        <div class="gate-feature-grid">
          <div class="gate-feat">
            <strong>01 · 上传独家专家秘卷</strong>
            <span>支持一键导入本地 SKILL.md，服务端 AES-256 加密存储</span>
          </div>
          <div class="gate-feat">
            <strong>02 · 批量铸造授权卡密</strong>
            <span>自主签发永久买断卡或首次调用起算的周期卡，支持导出 CSV</span>
          </div>
          <div class="gate-feat">
            <strong>03 · 认领保管已购卡密</strong>
            <span>随时查看剩余有效天数、绑定设备席位并一键直达在线试笔</span>
          </div>
          <div class="gate-feat">
            <strong>04 · 调用遥测与设备安全</strong>
            <span>查看近 14 日名下专家云端执笔趋势，随时解绑其他登录设备</span>
          </div>
        </div>

        <div class="gate-actions">
          <button
            type="button"
            class="btn-ink"
            @click="navigateTo('/login?redirect=/workspace')"
          >
            登录已有作家账号
          </button>
          <button
            v-if="store.siteSettings.allowRegistration"
            type="button"
            class="btn-ghost"
            @click="navigateTo('/register?redirect=/workspace')"
          >
            免费注册新账号 →
          </button>
          <button
            type="button"
            class="btn-ghost"
            @click="navigateTo('/verify')"
          >
            免登录查验卡密真伪
          </button>
        </div>
      </section>
    </div>

    <!-- Authenticated Two-Column Studio & Reader Portal -->
    <div v-else class="portal-layout">
      <aside class="portal-sidebar">
        <div class="identity-card paper-card">
          <div class="avatar-seal serif-heading">
            {{ store.user.displayName.slice(0, 1) }}
          </div>
          <div>
            <strong>{{ store.user.displayName }}</strong>
            <small class="mono-code">@{{ store.user.username }}</small>
          </div>
        </div>

        <nav class="side-nav" aria-label="个人书房导航">
          <span class="nav-section-label mono-code">OVERVIEW</span>
          <button
            type="button"
            :class="{ active: section === 'overview' }"
            @click="
              editorOpen = false;
              section = 'overview';
            "
          >
            书房总览与趋势
          </button>

          <span class="nav-section-label mono-code">CREATOR STUDIO</span>
          <button
            type="button"
            :class="{ active: section === 'experts' }"
            @click="
              editorOpen = false;
              section = 'experts';
            "
          >
            我的专家秘卷 ({{ myExperts.length }})
          </button>
          <button
            type="button"
            :class="{ active: section === 'foundry' }"
            @click="
              editorOpen = false;
              section = 'foundry';
            "
          >
            批量制卡局与台账
          </button>

          <span class="nav-section-label mono-code">WRITER VAULT</span>
          <button
            type="button"
            :class="{ active: section === 'keys' }"
            @click="
              editorOpen = false;
              section = 'keys';
            "
          >
            卡密核验与已认领 ({{ store.myBoundKeys.length }})
          </button>

          <span class="nav-section-label mono-code"
            >PASSPORT &amp; SECURITY</span
          >
          <button
            type="button"
            :class="{ active: section === 'security' }"
            @click="
              editorOpen = false;
              section = 'security';
            "
          >
            名帖与设备会话安全
          </button>
        </nav>
      </aside>

      <div class="portal-main">
        <ExpertEditorModal
          v-if="editorOpen"
          :editing-expert-id="editingExpertId"
          :default-contact-card="store.user.contactCard"
          @close="editorOpen = false"
          @saved="
            editorOpen = false;
            section = 'experts';
            loadWorkspaceData();
          "
        />

        <!-- 1. Overview & 14-day Chart -->
        <section v-else-if="section === 'overview'" class="portal-stack">
          <header class="portal-head">
            <div>
              <span class="seal-badge">作家双面工作台</span>
              <h1 class="serif-heading">
                {{ store.user.displayName }} 的个人书房
              </h1>
            </div>
            <div class="head-btns">
              <button type="button" class="btn-ink" @click="openCreateExpert">
                + 新建创作专家
              </button>
              <button
                type="button"
                class="btn-ghost"
                @click="section = 'foundry'"
              >
                去批量制卡
              </button>
            </div>
          </header>

          <div class="kpi-grid">
            <div class="paper-card kpi-card">
              <span>我发布的专家</span>
              <strong class="serif-heading">{{ myExperts.length }}</strong>
              <small class="kpi-sub">
                免费 {{ freeExpertCount }} / 卡密 {{ paidExpertCount }}
              </small>
            </div>
            <div class="paper-card kpi-card">
              <span>名下专家被激活席位</span>
              <strong class="serif-heading">{{
                totalCreatorActivations
              }}</strong>
            </div>
            <div class="paper-card kpi-card">
              <span>名下专家云端执笔</span>
              <strong class="serif-heading">{{ totalCreatorRuns }}</strong>
            </div>
            <div class="paper-card kpi-card">
              <span>我认领的他人卡密</span>
              <strong class="serif-heading">{{
                store.myBoundKeys.length
              }}</strong>
            </div>
          </div>

          <div class="paper-card chart-card">
            <div class="chart-head">
              <div>
                <h3 class="serif-heading">近 14 日名下专家云端执笔遥测</h3>
                <p>仅统计脱敏调用频次与护栏拦截数，绝不记录写手小说正文。</p>
              </div>
              <span class="mono-code ink-tag">14-DAY TELEMETRY</span>
            </div>

            <div class="bar-chart">
              <div
                v-for="pt in series"
                :key="pt.date"
                class="bar-col"
                :title="`${pt.date}：成功执笔 ${pt.runs} 次，护栏拦截 ${pt.blocked} 次`"
              >
                <div class="bar-track">
                  <div
                    v-if="pt.runs + pt.blocked > 0"
                    class="bar-fill"
                    :style="{
                      height: `${Math.max(4, Math.round(((pt.runs + pt.blocked) / maxChartRuns) * 100))}%`
                    }"
                  />
                </div>
                <span class="mono-code bar-date">{{ pt.date.slice(5) }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- 2. My Published Experts -->
        <section v-else-if="section === 'experts'" class="portal-stack">
          <header class="portal-head">
            <div>
              <span class="seal-badge">AES-256-GCM 服务端秘卷库</span>
              <h1 class="serif-heading">我发布的创作专家</h1>
            </div>
            <button type="button" class="btn-ink" @click="openCreateExpert">
              + 上传新专家 / 导入 .md
            </button>
          </header>

          <div v-if="loading" class="paper-card empty-card">
            正在读取您的创作专家列表……
          </div>
          <div v-else-if="myExperts.length === 0" class="paper-card empty-card">
            <h3 class="serif-heading">尚未上传创作专家</h3>
            <p>
              支持直接粘贴提示词或一键导入本地 SKILL.md 文件，保存即加密入藏。
            </p>
            <button type="button" class="btn-ink" @click="openCreateExpert">
              立即创建第一位专家
            </button>
          </div>
          <div v-else class="expert-rows">
            <article
              v-for="item in myExperts"
              :key="item.id"
              class="paper-card studio-row"
            >
              <div class="row-info">
                <div class="row-tags">
                  <span
                    class="status-pill"
                    :class="item.isFree ? 'is-ok' : 'is-warn'"
                  >
                    {{ item.isFree ? "免费开源" : "卡密授权" }}
                  </span>
                  <span
                    class="status-pill"
                    :class="item.visibility === 'public' ? 'is-ok' : 'is-muted'"
                  >
                    {{
                      item.visibility === "public"
                        ? "公开上架"
                        : item.visibility === "unlisted"
                          ? "仅凭链接/卡密"
                          : "草稿"
                    }}
                  </span>
                  <span v-if="item.isFeatured" class="brass-badge">
                    站长精选
                  </span>
                  <span class="seal-badge">{{
                    EXPERT_WORKSPACE_LABELS[item.workspaceType]
                  }}</span>
                  <span class="ink-tag">{{
                    EXPERT_STAGE_LABELS[item.stageTag]
                  }}</span>
                  <span
                    v-if="item.isFree && item.sourceLicense"
                    class="ink-tag mono-code"
                  >
                    {{ item.sourceLicense }}
                  </span>
                  <span v-if="item.isFree && item.sourceAuthor" class="ink-tag">
                    原作：{{ item.sourceAuthor }}
                  </span>
                  <span class="mono-code ink-tag">
                    v{{ item.version }} · 秘卷 {{ item.promptCharCount }} 字
                  </span>
                </div>
                <h2 class="serif-heading">{{ item.title }}</h2>
                <p>{{ item.tagline }}</p>
                <small class="mono-code row-stats">
                  <template v-if="item.isFree && item.totalKeyCount === 0">
                    免卡密开放 · 执笔 {{ item.runCount }} 次
                  </template>
                  <template v-else>
                    已制卡 {{ item.totalKeyCount }} 张（可用
                    {{ item.activeKeyCount }}） · 激活
                    {{ item.activationCount }} 席 · 执笔 {{ item.runCount }} 次
                  </template>
                </small>
              </div>
              <div class="row-btns">
                <button
                  v-if="!item.isFree"
                  type="button"
                  class="btn-ink btn-sm"
                  @click="jumpToMint(item.id)"
                >
                  批量制卡
                </button>
                <button
                  type="button"
                  class="btn-ghost btn-sm"
                  @click="openEditExpert(item.id)"
                >
                  编辑秘卷
                </button>
                <button
                  type="button"
                  class="btn-ghost btn-sm"
                  @click="
                    navigateTo(`/experts/${encodeURIComponent(item.slug)}`)
                  "
                >
                  试笔台调试
                </button>
                <button
                  type="button"
                  class="btn-danger-outline"
                  @click="handleDeleteExpert(item)"
                >
                  删除
                </button>
              </div>
            </article>
          </div>
        </section>

        <!-- 3. Card Key Foundry -->
        <section v-else-if="section === 'foundry'" class="portal-stack">
          <CardKeyFoundryPanel
            :experts="myExperts"
            :initial-expert-id="selectedFoundryExpertId"
            @keys-changed="loadWorkspaceData"
          />
        </section>

        <!-- 4. Claimed Keys & Inspection -->
        <section v-else-if="section === 'keys'" class="portal-stack">
          <div class="paper-card verify-panel">
            <h2 class="serif-heading">
              专家卡密查验与认领入阁（双向同步客户端）
            </h2>
            <p>
              输入您获得的专家卡密认领后，在《作家 ·
              Writer》桌面客户端登录同一账号即可自动同步解锁，周期卡在首次实际执笔前绝不扣减有效天数。
            </p>
            <form class="verify-bar" @submit.prevent="handleInspectKey">
              <input
                v-model="inspectCode"
                type="text"
                class="field-input mono-code"
                placeholder="WEXP-XXXX-XXXX-XXXX"
              />
              <button type="submit" class="btn-ghost" :disabled="inspecting">
                查验状态
              </button>
              <button
                type="button"
                class="btn-ink"
                :disabled="claiming || !inspectCode.trim()"
                @click="handleClaimKey"
              >
                认领入我的藏品
              </button>
            </form>

            <div v-if="inspectedResult" class="inspect-card">
              <div class="inspect-head">
                <div>
                  <span class="status-pill is-ok">{{
                    KEY_STATUS_TEXT[inspectedResult.license.status]
                  }}</span>
                  <h3 class="serif-heading">
                    {{ inspectedResult.expert.title }}
                  </h3>
                  <p class="mono-code">
                    {{ inspectedResult.license.keyCode }} · 设备
                    {{ inspectedResult.license.boundDeviceCount }}/{{
                      inspectedResult.license.maxDevices
                    }}
                    台 · 已调用 {{ inspectedResult.license.usageCount }} 次
                  </p>
                </div>
                <button
                  type="button"
                  class="btn-ink btn-sm"
                  @click="
                    navigateTo(
                      `/experts/${encodeURIComponent(inspectedResult.expert.slug)}`
                    )
                  "
                >
                  去试笔台使用
                </button>
              </div>
            </div>
          </div>

          <h3 class="serif-heading sub-heading">
            我已认领保管的卡密（{{ store.myBoundKeys.length }}）
          </h3>
          <div
            v-if="store.myBoundKeys.length === 0"
            class="paper-card empty-card"
          >
            暂无已认领卡密，在上方粘贴卡密点击「认领入我的藏品」即可永久关联。
          </div>
          <div v-else class="claimed-grid">
            <article
              v-for="lic in store.myBoundKeys"
              :key="lic.id"
              class="paper-card claimed-card"
            >
              <div class="claimed-top">
                <span class="status-pill is-ok">{{
                  KEY_STATUS_TEXT[lic.status]
                }}</span>
                <span class="ink-tag">{{
                  lic.planType === "lifetime"
                    ? "永久买断"
                    : `${lic.durationDays} 天周期卡`
                }}</span>
              </div>
              <h4 class="serif-heading">{{ lic.expertTitle }}</h4>
              <code class="mono-code key-box">{{ lic.keyCode }}</code>
              <div class="claimed-foot">
                <span>
                  设备 {{ lic.boundDeviceCount }}/{{ lic.maxDevices }}
                  <template v-if="lic.remainingDays !== null">
                    · 剩 {{ lic.remainingDays }} 天
                  </template>
                </span>
                <div style="display: flex; gap: 6px">
                  <button
                    type="button"
                    class="btn-ghost btn-sm"
                    @click="copyKeyText(lic.keyCode)"
                  >
                    复制卡密
                  </button>
                  <button
                    type="button"
                    class="btn-ghost btn-sm"
                    @click="
                      navigateTo(
                        `/experts/${encodeURIComponent(lic.expertSlug)}`
                      )
                    "
                  >
                    打开专家
                  </button>
                </div>
              </div>
            </article>
          </div>
        </section>

        <!-- 5. Profile & Multi-Device Session Security -->
        <section v-else class="portal-stack">
          <div class="paper-card form-section-card">
            <h2 class="serif-heading">主理人署名与默认售卡名帖</h2>
            <form class="settings-form" @submit.prevent="saveProfile">
              <div>
                <label class="field-label">公开署名昵称</label>
                <input
                  v-model="profileForm.displayName"
                  type="text"
                  required
                  maxlength="48"
                  class="field-input"
                />
              </div>
              <div>
                <label class="field-label">创作者简介</label>
                <textarea
                  v-model="profileForm.bio"
                  rows="3"
                  maxlength="400"
                  class="field-textarea"
                  placeholder="介绍您的代表作领域或擅长技法方向……"
                />
              </div>
              <div>
                <label class="field-label"
                  >默认获取卡密联络说明（新建专家时自动带入）</label
                >
                <input
                  v-model="profileForm.contactCard"
                  type="text"
                  maxlength="300"
                  class="field-input"
                  placeholder="如：微信号 / 小红书号 / 发卡小店链接"
                />
              </div>
              <div>
                <button type="submit" class="btn-ink" :disabled="savingProfile">
                  保存名帖资料
                </button>
              </div>
            </form>
          </div>

          <div class="paper-card form-section-card">
            <h2 class="serif-heading">修改通行证密码</h2>
            <form
              class="settings-form two-col-pwd"
              @submit.prevent="handleChangePassword"
            >
              <div>
                <label class="field-label">当前密码</label>
                <input
                  v-model="pwdForm.currentPassword"
                  type="password"
                  required
                  class="field-input"
                />
              </div>
              <div>
                <label class="field-label">新密码（至少 8 位）</label>
                <input
                  v-model="pwdForm.newPassword"
                  type="password"
                  required
                  minlength="8"
                  class="field-input"
                />
              </div>
              <div class="full-span">
                <button type="submit" class="btn-ghost" :disabled="savingPwd">
                  更新密码并踢出其他设备
                </button>
              </div>
            </form>
          </div>

          <div class="paper-card form-section-card">
            <h2 class="serif-heading">账号安全恢复密钥（离线找回密码凭证）</h2>
            <p class="sub-hint">
              若您遗失了注册时保存的
              <code class="mono-code">WREC</code>
              安全恢复密钥，可输入当前登录密码重新签发一组新密钥（旧密钥随即作废）。
            </p>
            <form class="verify-bar" @submit.prevent="handleRotateRecoveryCode">
              <input
                v-model="recoveryPwd"
                type="password"
                required
                class="field-input"
                placeholder="输入当前登录密码以核验本人身份"
              />
              <button
                type="submit"
                class="btn-ghost"
                :disabled="rotatingRecovery"
              >
                重新签发恢复密钥
              </button>
            </form>
            <div v-if="newlyIssuedRecoveryCode" class="new-recovery-banner">
              <small class="mono-code"
                >新签发安全恢复密钥（请立即复制备份）：</small
              >
              <code class="mono-code">{{ newlyIssuedRecoveryCode }}</code>
            </div>
          </div>

          <div class="paper-card form-section-card">
            <h2 class="serif-heading">
              活跃登录设备会话（{{ sessions.length }}）
            </h2>
            <div class="session-list">
              <div v-for="ses in sessions" :key="ses.id" class="session-row">
                <div>
                  <strong>{{ ses.userAgent }}</strong>
                  <span v-if="ses.isCurrent" class="status-pill is-ok">
                    当前设备
                  </span>
                  <small class="mono-code block-meta">
                    IP: {{ ses.ipMasked || "本地网络" }} · 最近活跃：{{
                      ses.lastSeenAt.slice(0, 19).replace("T", " ")
                    }}
                  </small>
                </div>
                <button
                  v-if="!ses.isCurrent"
                  type="button"
                  class="btn-danger-outline"
                  @click="revokeSession(ses)"
                >
                  强制下线
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped>
.workspace-shell {
  padding-bottom: 72px;
}

.guest-keys-wrap {
  padding: 40px clamp(18px, 4vw, 44px);
}

.portal-layout {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  min-height: calc(100vh - 140px);
}

.portal-sidebar {
  padding: 28px 20px;
  border-right: 1px solid var(--line-soft);
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.identity-card {
  padding: 14px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar-seal {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  background: var(--cinnabar-soft);
  border: 1px solid color-mix(in srgb, var(--cinnabar) 35%, transparent);
  color: var(--cinnabar);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
}

.identity-card strong {
  display: block;
  font-size: 14.5px;
}

.identity-card small {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.side-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nav-section-label {
  margin: 12px 8px 4px;
  font-size: 10.5px;
  letter-spacing: 0.08em;
  color: var(--ink-tertiary);
}

.side-nav button {
  text-align: left;
  padding: 8px 12px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13.8px;
  cursor: pointer;
}

.side-nav button:hover {
  background: var(--paper-muted);
  color: var(--ink-primary);
}

.side-nav button.active {
  background: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
  font-weight: 500;
}

.portal-main {
  padding: 32px clamp(18px, 3.5vw, 38px);
}

.portal-stack {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.portal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
}

.portal-head h1 {
  margin: 8px 0 0;
  font-size: 25px;
}

.head-btns {
  display: flex;
  gap: 10px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.kpi-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-card span {
  font-size: 12.8px;
  color: var(--ink-secondary);
}

.kpi-card strong {
  font-size: 28px;
}

.kpi-sub {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.chart-card {
  padding: 22px 24px;
}

.chart-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}

.chart-head h3 {
  margin: 0 0 4px;
  font-size: 17px;
}

.chart-head p {
  margin: 0;
  font-size: 12.8px;
  color: var(--ink-secondary);
}

.bar-chart {
  display: grid;
  grid-template-columns: repeat(14, 1fr);
  gap: 8px;
  height: 150px;
  align-items: end;
}

.bar-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.bar-track {
  flex: 1;
  width: 100%;
  max-width: 24px;
  border-radius: 4px;
  background: var(--paper-muted);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}

.bar-fill {
  width: 100%;
  background: var(--cinnabar);
  border-radius: 4px 4px 0 0;
}

.bar-date {
  font-size: 10.5px;
  color: var(--ink-tertiary);
}

.expert-rows {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.studio-row {
  padding: 20px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
}

.row-info {
  flex: 1;
  min-width: 260px;
}

.row-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.row-info h2 {
  margin: 0 0 6px;
  font-size: 18.5px;
}

.row-info p {
  margin: 0 0 8px;
  font-size: 13.5px;
  color: var(--ink-secondary);
}

.row-stats {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.row-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn-sm {
  min-height: 33px;
  padding: 5px 12px;
  font-size: 13px;
}

.verify-panel {
  padding: 24px 26px;
}

.verify-panel h1,
.verify-panel h2 {
  margin: 8px 0 6px;
  font-size: 21px;
}

.verify-panel p {
  margin: 0 0 16px;
  font-size: 13.8px;
  color: var(--ink-secondary);
}

.verify-bar {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 10px;
}

.inspect-card {
  margin-top: 16px;
  padding: 16px 18px;
  border-radius: 8px;
  border: 1px solid var(--line-border);
  background: var(--paper-bg);
}

.inspect-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.inspect-head h3 {
  margin: 6px 0 4px;
  font-size: 18px;
}

.inspect-head p {
  margin: 0;
  font-size: 12.5px;
}

.sub-heading {
  margin: 6px 0 0;
  font-size: 18px;
}

.claimed-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 14px;
}

.claimed-card {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.claimed-top,
.claimed-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.claimed-card h4 {
  margin: 0;
  font-size: 17px;
}

.key-box {
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--paper-muted);
  font-size: 12.8px;
}

.form-section-card {
  padding: 24px 26px;
}

.form-section-card h2 {
  margin: 0 0 16px;
  font-size: 18.5px;
}

.settings-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 620px;
}

.two-col-pwd {
  display: grid;
  grid-template-columns: 1fr 1fr;
}

.full-span {
  grid-column: 1 / -1;
}

.session-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.session-row {
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--paper-bg);
  border: 1px solid var(--line-soft);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.session-row strong {
  margin-right: 8px;
  font-size: 14px;
}

.block-meta {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: var(--ink-tertiary);
}

.empty-card {
  padding: 40px 24px;
  text-align: center;
  color: var(--ink-secondary);
}

.auth-gate-card {
  padding: 36px 38px;
  max-width: 860px;
  margin: 0 auto;
}

.auth-gate-card h1 {
  margin: 12px 0 10px;
  font-size: clamp(24px, 3vw, 32px);
}

.auth-gate-card p {
  margin: 0 0 24px;
  font-size: 15px;
  color: var(--ink-secondary);
  line-height: 1.75;
}

.gate-feature-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 26px;
}

.gate-feat {
  padding: 15px 16px;
  border-radius: 8px;
  background: var(--paper-muted);
  border: 1px solid var(--line-soft);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.gate-feat strong {
  font-size: 14px;
  color: var(--ink-primary);
}

.gate-feat span {
  font-size: 13px;
  color: var(--ink-secondary);
}

.gate-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.sub-hint {
  margin: 0 0 14px;
  font-size: 13.5px;
  color: var(--ink-secondary);
  line-height: 1.65;
}

.new-recovery-banner {
  margin-top: 14px;
  padding: 12px 16px;
  border-radius: 7px;
  background: var(--paper-muted);
  border: 1px dashed var(--cinnabar);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.new-recovery-banner code {
  font-size: 16px;
  font-weight: 700;
  color: var(--cinnabar);
}

@media (max-width: 960px) {
  .gate-feature-grid {
    grid-template-columns: 1fr;
  }
  .portal-layout {
    grid-template-columns: 1fr;
  }
  .portal-sidebar {
    border-right: 0;
    border-bottom: 1px solid var(--line-border);
  }
  .kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .verify-bar,
  .two-col-pwd {
    grid-template-columns: 1fr;
  }
}
</style>
