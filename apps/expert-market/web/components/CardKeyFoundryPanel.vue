<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type {
  ExpertPublicSummary,
  LicenseKeyRecord
} from "../../shared/contracts";
import { apiFetch } from "../api";
import { useMarketStore } from "../stores/marketStore";

const props = defineProps<{
  experts: ExpertPublicSummary[];
  initialExpertId?: string;
}>();

const emit = defineEmits<{
  keysChanged: [];
}>();

const store = useMarketStore();

const targetExpertId = ref(props.initialExpertId || props.experts[0]?.id || "");
const planPreset = ref<"lifetime" | "7" | "30" | "90" | "365" | "custom">(
  "lifetime"
);
const customDays = ref(30);
const mintCount = ref(10);
const maxDevices = ref(2);
const batchNote = ref("");
const minting = ref(false);
const newlyMinted = ref<LicenseKeyRecord[]>([]);

const filterExpertId = ref(props.initialExpertId || "");
const filterStatus = ref("");
const filterQuery = ref("");
const ledgerItems = ref<LicenseKeyRecord[]>([]);
const ledgerLoading = ref(false);

const selectedTargetExpert = computed(
  () => props.experts.find((exp) => exp.id === targetExpertId.value) ?? null
);

watch(
  () => props.initialExpertId,
  (val) => {
    if (val) {
      targetExpertId.value = val;
      filterExpertId.value = val;
    }
  }
);

watch(
  () => props.experts,
  (list) => {
    if (!targetExpertId.value && list[0]) {
      targetExpertId.value = list[0].id;
    }
  },
  { immediate: true }
);

const STATUS_LABELS: Record<LicenseKeyRecord["status"], string> = {
  unused: "未激活",
  active: "使用中",
  expired: "已到期",
  revoked: "已封禁"
};

function statusBadgeClass(status: LicenseKeyRecord["status"]): string {
  if (status === "active") return "is-ok";
  if (status === "unused") return "is-warn";
  return "is-danger";
}

function planDescription(lic: LicenseKeyRecord): string {
  if (lic.planType === "lifetime") return "永久买断";
  if (lic.status === "active" && lic.remainingDays !== null) {
    return `${lic.durationDays}天卡 (余${lic.remainingDays}天)`;
  }
  return `${lic.durationDays}天卡 (首用起算)`;
}

async function loadLedger(): Promise<void> {
  ledgerLoading.value = true;
  try {
    const params = new URLSearchParams();
    if (filterExpertId.value) params.set("expertId", filterExpertId.value);
    if (filterStatus.value) params.set("status", filterStatus.value);
    if (filterQuery.value.trim()) params.set("q", filterQuery.value.trim());

    const res = await apiFetch<{ items: LicenseKeyRecord[] }>(
      `/api/v1/studio/keys?${params.toString()}`
    );
    ledgerItems.value = res.items;
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "加载卡密台账失败",
      "error"
    );
  } finally {
    ledgerLoading.value = false;
  }
}

async function handleMintBatch(): Promise<void> {
  if (!targetExpertId.value) {
    store.notify("请先选择要制卡的创作专家", "error");
    return;
  }
  const isLifetime = planPreset.value === "lifetime";
  const durationDays = isLifetime
    ? null
    : planPreset.value === "custom"
      ? customDays.value
      : Number(planPreset.value);

  minting.value = true;
  try {
    const res = await apiFetch<{ items: LicenseKeyRecord[] }>(
      "/api/v1/studio/keys/batch",
      {
        method: "POST",
        body: {
          expertId: targetExpertId.value,
          planType: isLifetime ? "lifetime" : "days",
          durationDays,
          count: mintCount.value,
          maxDevices: maxDevices.value,
          batchNote: batchNote.value.trim()
        }
      }
    );
    newlyMinted.value = res.items;
    store.notify(`成功铸造 ${res.items.length} 张专家卡密！`);
    emit("keysChanged");
    await loadLedger();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "生成卡密失败",
      "error"
    );
  } finally {
    minting.value = false;
  }
}

async function copyMintedFormatted(): Promise<void> {
  if (newlyMinted.value.length === 0) return;
  const first = newlyMinted.value[0]!;
  const planStr =
    first.planType === "lifetime"
      ? "永久买断授权"
      : `${first.durationDays} 天有效（首次调用起算）`;
  const lines = [
    `【Writer · 专家市场授权卡密】`,
    `适用专家：《${first.expertTitle}》`,
    `授权类型：${planStr}（限绑 ${first.maxDevices} 台设备）`,
    `使用地址：${window.location.origin}/experts/${first.expertSlug}`,
    `卡密列表：`,
    ...newlyMinted.value.map((item) => item.keyCode)
  ];
  await navigator.clipboard.writeText(lines.join("\n"));
  store.notify("已复制完整发货文案，可直接粘贴发给买家！");
}

async function copyMintedRaw(): Promise<void> {
  if (newlyMinted.value.length === 0) return;
  await navigator.clipboard.writeText(
    newlyMinted.value.map((k) => k.keyCode).join("\n")
  );
  store.notify("已复制纯卡密列表（每行一张，可直接导入自动发卡网）");
}

function exportLedgerCsv(): void {
  const source =
    newlyMinted.value.length > 0 ? newlyMinted.value : ledgerItems.value;
  if (source.length === 0) return;
  const header =
    "卡密编号,适用专家,授权类型,状态,设备上限,累计调用,批次备注,创建时间";
  const rows = source.map((k) =>
    [
      k.keyCode,
      `"${k.expertTitle.replace(/"/gu, '""')}"`,
      k.planType === "lifetime" ? "永久买断" : `${k.durationDays}天卡`,
      STATUS_LABELS[k.status],
      k.maxDevices,
      k.usageCount,
      `"${k.batchNote.replace(/"/gu, '""')}"`,
      k.createdAt
    ].join(",")
  );
  const blob = new Blob(["\uFEFF" + [header, ...rows].join("\n")], {
    type: "text/csv;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `writer-expert-keys-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function copySingleKey(code: string): Promise<void> {
  await navigator.clipboard.writeText(code);
  store.notify(`已复制卡密 ${code}`);
}

async function toggleRevoke(item: LicenseKeyRecord): Promise<void> {
  const action = item.status === "revoked" ? "restore" : "revoke";
  try {
    await apiFetch(
      `/api/v1/studio/keys/${encodeURIComponent(item.id)}/${action}`,
      {
        method: "POST"
      }
    );
    store.notify(action === "revoke" ? "该卡密已立即停用" : "该卡密已恢复可用");
    emit("keysChanged");
    await loadLedger();
  } catch (error) {
    store.notify(error instanceof Error ? error.message : "操作失败", "error");
  }
}

async function resetDevices(item: LicenseKeyRecord): Promise<void> {
  try {
    await apiFetch(
      `/api/v1/studio/keys/${encodeURIComponent(item.id)}/reset-devices`,
      { method: "POST" }
    );
    store.notify("已清空该卡密的已绑设备记录，买家可在新电脑重新激活");
    await loadLedger();
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "重置设备失败",
      "error"
    );
  }
}

watch([filterExpertId, filterStatus], () => {
  void loadLedger();
});

onMounted(() => {
  void loadLedger();
});
</script>

<template>
  <div class="foundry-stack">
    <section class="paper-card mint-card">
      <div class="mint-head">
        <span class="seal-badge">零抽成自由分发 · 首用自动激活计时</span>
        <h2 class="serif-heading">批量铸造专家卡密</h2>
        <p>
          为您名下的创作专家一键生成永久买断卡或周期卡密，生成后可直接发给微信/小红书客户，或粘贴进自动发卡小店售卖。
        </p>
      </div>

      <div v-if="experts.length === 0" class="empty-tip">
        请先在「我发布的专家」页签创建至少一位创作专家，随后即可在此无限铸造卡密。
      </div>

      <form v-else class="mint-form" @submit.prevent="handleMintBatch">
        <div class="mint-grid">
          <div class="span-2">
            <label class="field-label" for="mint-expert"
              >选择目标创作专家</label
            >
            <select
              id="mint-expert"
              v-model="targetExpertId"
              class="field-select"
            >
              <option v-for="exp in experts" :key="exp.id" :value="exp.id">
                {{ exp.title }}（{{ exp.isFree ? "免费免卡密" : "卡密授权" }}）
              </option>
            </select>
            <div v-if="selectedTargetExpert?.isFree" class="free-foundry-hint">
              当前选中的专家已设为「免费免卡密」模式，用户无需卡密即可直接使用；如您为其铸造卡密，卡密仍会入库保存，待日后切回卡密授权模式即可启用。
            </div>
          </div>

          <div>
            <label class="field-label" for="mint-plan">卡密契约类型</label>
            <select id="mint-plan" v-model="planPreset" class="field-select">
              <option value="lifetime">永久买断卡（终身有效）</option>
              <option value="30">30 天月卡（首用起算）</option>
              <option value="7">7 天周卡 / 体验卡</option>
              <option value="90">90 天季卡</option>
              <option value="365">365 天年卡</option>
              <option value="custom">自定义有效天数</option>
            </select>
          </div>

          <div v-if="planPreset === 'custom'">
            <label class="field-label" for="mint-custom-days">有效天数</label>
            <input
              id="mint-custom-days"
              v-model.number="customDays"
              type="number"
              min="1"
              max="3650"
              class="field-input"
            />
          </div>

          <div>
            <label class="field-label" for="mint-count"
              >本次制卡张数（1~200）</label
            >
            <input
              id="mint-count"
              v-model.number="mintCount"
              type="number"
              min="1"
              max="200"
              class="field-input"
            />
          </div>

          <div>
            <label class="field-label" for="mint-devices">单卡限绑设备数</label>
            <input
              id="mint-devices"
              v-model.number="maxDevices"
              type="number"
              min="1"
              max="10"
              class="field-input"
            />
          </div>

          <div class="span-2">
            <label class="field-label" for="mint-note"
              >渠道或批次备注（选填，仅自己可见）</label
            >
            <input
              id="mint-note"
              v-model="batchNote"
              type="text"
              maxlength="120"
              class="field-input"
              placeholder="如：闲鱼买断批次 / 小红书粉丝月卡"
            />
          </div>
        </div>

        <div class="mint-submit-bar">
          <button type="submit" class="btn-ink" :disabled="minting">
            {{ minting ? "正在铸造卡密……" : `立即铸造 ${mintCount} 张卡密` }}
          </button>
        </div>
      </form>

      <div v-if="newlyMinted.length > 0" class="minted-result-box">
        <div class="minted-head">
          <strong>刚铸造完成 {{ newlyMinted.length }} 张新卡密</strong>
          <div class="minted-actions">
            <button
              type="button"
              class="btn-ink btn-mini"
              @click="copyMintedFormatted"
            >
              复制完整发货文案
            </button>
            <button
              type="button"
              class="btn-ghost btn-mini"
              @click="copyMintedRaw"
            >
              仅复制纯卡密（发卡网格式）
            </button>
            <button
              type="button"
              class="btn-ghost btn-mini"
              @click="exportLedgerCsv"
            >
              导出 CSV
            </button>
          </div>
        </div>
        <pre class="mono-code minted-list">{{
          newlyMinted.map((k) => k.keyCode).join("\n")
        }}</pre>
      </div>
    </section>

    <section class="paper-card ledger-card">
      <div class="ledger-head">
        <h3 class="serif-heading">已发卡密总台账（支持一键封禁或解绑设备）</h3>
        <button
          type="button"
          class="btn-ghost btn-mini"
          @click="exportLedgerCsv"
        >
          导出当前列表 CSV
        </button>
      </div>

      <form class="ledger-filters" @submit.prevent="loadLedger">
        <select v-model="filterExpertId" class="field-select">
          <option value="">全部专家</option>
          <option v-for="exp in experts" :key="exp.id" :value="exp.id">
            {{ exp.title }}（{{ exp.isFree ? "免费免卡密" : "卡密授权" }}）
          </option>
        </select>

        <select v-model="filterStatus" class="field-select">
          <option value="">全部状态</option>
          <option value="unused">未激活</option>
          <option value="active">使用中</option>
          <option value="expired">已到期</option>
          <option value="revoked">已封禁</option>
        </select>

        <input
          v-model="filterQuery"
          type="search"
          class="field-input"
          placeholder="搜卡密尾号或批次备注……"
        />
        <button type="submit" class="btn-ghost">筛选</button>
      </form>

      <div v-if="ledgerLoading" class="empty-tip">正在读取卡密台账……</div>
      <div v-else-if="ledgerItems.length === 0" class="empty-tip">
        暂无符合条件的卡密记录。
      </div>

      <div v-else class="table-wrap">
        <table class="ledger-table">
          <thead>
            <tr>
              <th>卡密编号</th>
              <th>适用专家</th>
              <th>契约与余量</th>
              <th>状态</th>
              <th>设备 / 调用</th>
              <th>批次备注</th>
              <th>管控操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in ledgerItems" :key="row.id">
              <td class="mono-code key-cell">{{ row.keyCode }}</td>
              <td>{{ row.expertTitle }}</td>
              <td>{{ planDescription(row) }}</td>
              <td>
                <span class="status-pill" :class="statusBadgeClass(row.status)">
                  {{ STATUS_LABELS[row.status] }}
                </span>
              </td>
              <td>
                {{ row.boundDeviceCount }}/{{ row.maxDevices }} 台 ·
                {{ row.usageCount }} 次
              </td>
              <td class="note-cell">{{ row.batchNote || "—" }}</td>
              <td>
                <div class="row-actions">
                  <button
                    type="button"
                    class="link-btn"
                    @click="copySingleKey(row.keyCode)"
                  >
                    复制
                  </button>
                  <button
                    v-if="row.boundDeviceCount > 0"
                    type="button"
                    class="link-btn"
                    @click="resetDevices(row)"
                  >
                    解绑设备
                  </button>
                  <button
                    type="button"
                    class="link-btn is-danger"
                    @click="toggleRevoke(row)"
                  >
                    {{ row.status === "revoked" ? "恢复" : "封禁" }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.foundry-stack {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.mint-card,
.ledger-card {
  padding: 24px 26px;
}

.mint-head h2 {
  margin: 8px 0 6px;
  font-size: 21px;
}

.mint-head p {
  margin: 0 0 18px;
  font-size: 13.5px;
  color: var(--ink-secondary);
}

.mint-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.span-2 {
  grid-column: span 2;
}

.free-foundry-hint {
  margin-top: 8px;
  padding: 8px 11px;
  border-radius: 6px;
  background: var(--amber-warn-soft);
  color: var(--amber-warn);
  font-size: 12.5px;
  line-height: 1.5;
}

.mint-submit-bar {
  margin-top: 16px;
}

.minted-result-box {
  margin-top: 20px;
  padding: 16px 18px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--jade-ok) 45%, var(--line-border));
  background: var(--paper-bg);
}

.minted-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}

.minted-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn-mini {
  min-height: 30px;
  padding: 4px 11px;
  font-size: 12.5px;
}

.minted-list {
  margin: 0;
  max-height: 200px;
  overflow-y: auto;
  padding: 10px 12px;
  border-radius: 6px;
  background: var(--paper-muted);
  font-size: 13px;
  line-height: 1.65;
}

.ledger-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.ledger-head h3 {
  margin: 0;
  font-size: 18px;
}

.ledger-filters {
  display: grid;
  grid-template-columns: 200px 140px 1fr auto;
  gap: 10px;
  margin-bottom: 16px;
}

.table-wrap {
  overflow-x: auto;
}

.ledger-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.ledger-table th,
.ledger-table td {
  text-align: left;
  padding: 10px 10px;
  border-bottom: 1px solid var(--line-soft);
  white-space: nowrap;
}

.ledger-table th {
  font-size: 12px;
  color: var(--ink-tertiary);
  font-weight: 600;
}

.key-cell {
  font-weight: 600;
}

.note-cell {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-secondary);
}

.row-actions {
  display: flex;
  gap: 10px;
}

.link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13px;
  cursor: pointer;
}

.link-btn:hover {
  color: var(--ink-primary);
  text-decoration: underline;
}

.link-btn.is-danger {
  color: var(--cinnabar);
}

.empty-tip {
  padding: 28px;
  text-align: center;
  color: var(--ink-secondary);
}

@media (max-width: 860px) {
  .mint-grid {
    grid-template-columns: 1fr 1fr;
  }
  .ledger-filters {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .mint-grid {
    grid-template-columns: 1fr;
  }
  .span-2 {
    grid-column: span 1;
  }
}
</style>
