<script setup lang="ts">
import { ref } from "vue";
import {
  EXPERT_STAGE_LABELS,
  EXPERT_WORKSPACE_LABELS,
  type ExpertPublicDetail,
  type LicenseKeyRecord
} from "../../shared/contracts";
import { apiFetch } from "../api";
import { navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";

const store = useMarketStore();

const keyCode = ref("");
const inspecting = ref(false);
const claiming = ref(false);
const result = ref<{
  license: LicenseKeyRecord;
  expert: ExpertPublicDetail;
} | null>(null);

const KEY_STATUS_TEXT: Record<LicenseKeyRecord["status"], string> = {
  unused: "待首次激活（周期卡尚未起算天数）",
  active: "生效使用中",
  expired: "已到期",
  revoked: "已被停用"
};

async function handleVerify(): Promise<void> {
  if (!keyCode.value.trim()) return;
  inspecting.value = true;
  try {
    result.value = await apiFetch<{
      license: LicenseKeyRecord;
      expert: ExpertPublicDetail;
    }>("/api/v1/keys/inspect", {
      method: "POST",
      body: { keyCode: keyCode.value.trim() }
    });
  } catch (error) {
    result.value = null;
    store.notify(
      error instanceof Error ? error.message : "卡密查验未通过",
      "error"
    );
  } finally {
    inspecting.value = false;
  }
}

async function handleClaim(): Promise<void> {
  if (!result.value) return;
  if (!store.user) {
    navigateTo(`/login?redirect=${encodeURIComponent("/workspace?tab=keys")}`);
    return;
  }
  claiming.value = true;
  try {
    await apiFetch("/api/v1/keys/bind", {
      method: "POST",
      body: {
        keyCode: result.value.license.keyCode,
        activateNow: false
      }
    });
    await store.refreshMyBoundKeys();
    store.notify("卡密已认领至您的个人书房保管箱！");
    navigateTo("/workspace?tab=keys");
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "认领卡密失败",
      "error"
    );
  } finally {
    claiming.value = false;
  }
}
</script>

<template>
  <main class="editorial-rail verify-page">
    <section class="verify-hero">
      <span class="seal-badge">公开真伪核验台</span>
      <h1 class="serif-heading">创作专家卡密真伪与余量查验</h1>
      <p>
        输入创作者发放的
        <code class="mono-code">WEXP-XXXX-XXXX-XXXX</code>
        授权卡密，即可零成本查验其对应的创作专家、卡种（永久买断 /
        周期天卡）、剩余天数与已绑定设备数量。<strong
          >仅查验不会消耗天数或触发周期卡首次激活。</strong
        >
      </p>

      <form class="verify-form paper-card" @submit.prevent="handleVerify">
        <input
          v-model="keyCode"
          type="text"
          class="field-input mono-code verify-input"
          placeholder="粘贴卡密，例如 WEXP-8K3M-9P2Q-4R7V"
          required
        />
        <button
          type="submit"
          class="btn-ink verify-submit"
          :disabled="inspecting"
        >
          {{ inspecting ? "正在核对……" : "立即查验真伪" }}
        </button>
      </form>
    </section>

    <section v-if="result" class="verify-result-wrap">
      <article class="paper-card result-card">
        <div class="result-top">
          <div class="badges-row">
            <span
              class="status-pill"
              :class="
                result.license.status === 'revoked' ||
                result.license.status === 'expired'
                  ? 'is-danger'
                  : 'is-ok'
              "
            >
              {{ KEY_STATUS_TEXT[result.license.status] }}
            </span>
            <span class="seal-badge">
              {{ EXPERT_WORKSPACE_LABELS[result.expert.workspaceType] }}
            </span>
            <span class="ink-tag">
              {{ EXPERT_STAGE_LABELS[result.expert.stageTag] }}
            </span>
          </div>
          <code class="mono-code key-chip">{{ result.license.keyCode }}</code>
        </div>

        <h2 class="serif-heading">{{ result.expert.title }}</h2>
        <p class="tagline">{{ result.expert.tagline }}</p>

        <dl class="spec-grid">
          <div>
            <dt>专家创作者</dt>
            <dd>
              {{ result.expert.authorName }} (@{{
                result.expert.authorUsername
              }})
            </dd>
          </div>
          <div>
            <dt>授权卡种</dt>
            <dd>
              {{
                result.license.planType === "lifetime"
                  ? "永久买断卡（不限期）"
                  : `${result.license.durationDays} 天周期卡`
              }}
            </dd>
          </div>
          <div>
            <dt>剩余有效时长</dt>
            <dd>
              {{
                result.license.planType === "lifetime"
                  ? "永久有效"
                  : result.license.remainingDays !== null
                    ? `${result.license.remainingDays} 天`
                    : `${result.license.durationDays} 天（首次调用起算）`
              }}
            </dd>
          </div>
          <div>
            <dt>设备席位占用</dt>
            <dd class="mono-code">
              {{ result.license.boundDeviceCount }} /
              {{ result.license.maxDevices }} 台设备
            </dd>
          </div>
        </dl>

        <div class="result-actions">
          <button
            type="button"
            class="btn-ink"
            @click="
              navigateTo(`/experts/${encodeURIComponent(result.expert.slug)}`)
            "
          >
            前往该专家试笔台体验 →
          </button>
          <button
            type="button"
            class="btn-ghost"
            :disabled="claiming"
            @click="handleClaim"
          >
            {{ store.user ? "认领存入我的个人书房" : "登录账号以认领长期保管" }}
          </button>
        </div>
      </article>
    </section>

    <section class="verify-faq-grid">
      <article class="paper-card faq-item">
        <span class="mono-code faq-no">01 / PRIVACY</span>
        <h3 class="serif-heading">为什么卡密在客户端也能直接使用？</h3>
        <p>
          打开《作家 · Writer》桌面端，填入本卡密与您自己的大模型接口（DeepSeek
          / Claude / Gemini 等），即可由云端安全注入专家秘技并流式返回改稿提案。
        </p>
      </article>
      <article class="paper-card faq-item">
        <span class="mono-code faq-no">02 / TIMER</span>
        <h3 class="serif-heading">周期卡什么时候开始计算到期时间？</h3>
        <p>
          创作者批量制卡或您在此页面查验真伪、认领入库时均<strong>不会起算时间</strong>；只有在首次实际发起模型执笔请求时才会正式激活倒计时。
        </p>
      </article>
      <article class="paper-card faq-item">
        <span class="mono-code faq-no">03 / CREATOR</span>
        <h3 class="serif-heading">我也有打磨成熟的写作 Skill 想发布？</h3>
        <p>
          免费注册作家账号后进入「个人书房」，即可一键导入
          <code class="mono-code">SKILL.md</code>
          加密入藏并自主批量铸造卡密分发，平台零抽成。
        </p>
      </article>
    </section>
  </main>
</template>

<style scoped>
.verify-page {
  padding-bottom: 68px;
}

.verify-hero {
  padding: 44px 36px 32px;
  border-bottom: 1px solid var(--line-border);
}

.verify-hero h1 {
  margin: 12px 0 12px;
  font-size: clamp(26px, 3.2vw, 38px);
}

.verify-hero p {
  margin: 0 0 24px;
  max-width: 760px;
  color: var(--ink-secondary);
  font-size: 15px;
  line-height: 1.75;
}

.verify-form {
  display: flex;
  gap: 12px;
  padding: 16px;
  max-width: 720px;
  flex-wrap: wrap;
}

.verify-input {
  flex: 1;
  min-width: 240px;
  font-size: 15px;
  letter-spacing: 0.04em;
}

.verify-submit {
  min-height: 42px;
  padding: 0 24px;
}

.verify-result-wrap {
  padding: 28px 36px 8px;
}

.result-card {
  padding: 26px 28px;
}

.result-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.badges-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

.key-chip {
  padding: 4px 10px;
  border-radius: 5px;
  background: var(--paper-muted);
  border: 1px solid var(--line-border);
  font-size: 13px;
}

.result-card h2 {
  margin: 0 0 6px;
  font-size: 24px;
}

.tagline {
  margin: 0 0 20px;
  color: var(--ink-secondary);
}

.spec-grid {
  margin: 0 0 22px;
  padding: 16px 18px;
  background: var(--paper-muted);
  border-radius: var(--radius-sm);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}

.spec-grid dt {
  font-size: 12px;
  color: var(--ink-tertiary);
  margin-bottom: 4px;
}

.spec-grid dd {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-primary);
}

.result-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.verify-faq-grid {
  padding: 28px 36px 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.faq-item {
  padding: 22px;
}

.faq-no {
  font-size: 11px;
  color: var(--ink-tertiary);
}

.faq-item h3 {
  margin: 8px 0 8px;
  font-size: 16.5px;
}

.faq-item p {
  margin: 0;
  font-size: 13.5px;
  color: var(--ink-secondary);
  line-height: 1.7;
}

@media (max-width: 900px) {
  .verify-hero,
  .verify-result-wrap,
  .verify-faq-grid {
    padding-left: 18px;
    padding-right: 18px;
  }

  .spec-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .verify-faq-grid {
    grid-template-columns: 1fr;
  }
}
</style>
