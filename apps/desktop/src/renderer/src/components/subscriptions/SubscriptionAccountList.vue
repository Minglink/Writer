<script setup lang="ts">
import { computed, ref } from "vue";
import type {
  SubscriptionAccountSummary,
  SubscriptionProviderOverview
} from "@writer/contracts/renderer";
import { locale } from "../../i18n";
import SubscriptionAccountQuota from "./SubscriptionAccountQuota.vue";
import { formatCountdown, subT } from "./subscriptionLabels";
import type { useSubscriptionModelSettings } from "./useSubscriptionModelSettings";

const props = defineProps<{
  c: ReturnType<typeof useSubscriptionModelSettings>;
  scope: "all" | "trash" | "provider";
  provider: SubscriptionProviderOverview;
  accounts: SubscriptionAccountSummary[];
  providerNames: Record<string, string>;
}>();
const query = ref("");
const group = ref("");
const status = ref("");
const draft = ref<{ id: string; group: string; note: string } | null>(null);
const groups = computed(() => [
  ...new Set(props.accounts.flatMap((a) => (a.group ? [a.group] : [])))
]);
function stateOf(account: SubscriptionAccountSummary) {
  if (!account.enabled) return "disabled";
  return account.status === "active" ? "active" : "attention";
}
const matches = computed(() => {
  const needle = query.value.trim().toLowerCase();
  return props.accounts.filter((a) => {
    if (group.value && a.group !== group.value) return false;
    if (status.value && stateOf(a) !== status.value) return false;
    return (
      !needle ||
      [
        a.email,
        a.displayName,
        a.planTier,
        a.group,
        a.note,
        props.providerNames[a.provider]
      ].some((value) => value?.toLowerCase().includes(needle))
    );
  });
});
const stats = computed(() => ({
  total: matches.value.length,
  active: matches.value.filter((a) => stateOf(a) === "active").length,
  attention: matches.value.filter((a) => stateOf(a) === "attention").length,
  disabled: matches.value.filter((a) => !a.enabled).length
}));
function clearFilters() {
  query.value = group.value = status.value = "";
}
function editProfile(account: SubscriptionAccountSummary) {
  draft.value =
    draft.value?.id === account.id
      ? null
      : {
          id: account.id,
          group: account.group ?? "",
          note: account.note ?? ""
        };
}
async function saveProfile(account: SubscriptionAccountSummary) {
  const editing = draft.value;
  if (!editing) return;
  const saved = await props.c.updateAccount({
    provider: account.provider,
    accountId: account.id,
    action: "profile",
    group: editing.group,
    note: editing.note
  });
  if (saved && draft.value === editing) {
    draft.value = null;
    clearFilters();
  }
}

function accountStatusText(account: SubscriptionAccountSummary): string {
  if (!account.enabled || account.status === "disabled") {
    return subT("statusDisabled");
  }
  if (account.status === "active") return subT("statusActive");
  if (account.status === "cooldown") {
    const remaining = formatCountdown(
      account.cooldownUntil,
      props.c.nowMs.value
    );
    return remaining
      ? subT("statusCooldownWithTime", { time: remaining })
      : subT("statusCooldown");
  }
  if (account.status === "quota_exhausted") {
    const remaining = formatCountdown(
      account.cooldownUntil,
      props.c.nowMs.value
    );
    return remaining
      ? `${subT("statusQuotaExhausted")} · ${remaining}`
      : subT("statusQuotaExhausted");
  }
  return subT("statusExpired");
}

function accountStatusTone(
  account: SubscriptionAccountSummary
): "is-success" | "is-warning" | "is-danger" | "is-muted" {
  if (!account.enabled || account.status === "disabled") return "is-muted";
  if (account.status === "active") return "is-success";
  if (account.status === "expired") return "is-danger";
  return "is-warning";
}

function sourceLabel(source: SubscriptionAccountSummary["source"]): string {
  if (source === "oauth") return subT("sourceOAuth");
  if (source === "device_flow") return subT("sourceDeviceFlow");
  if (source === "manual_token") return subT("sourceManualToken");
  return subT("sourceLocalImport");
}
</script>

<template>
  <div v-if="accounts.length" class="sub-model-account-tools">
    <input
      v-model="query"
      type="search"
      :aria-label="subT('searchAccounts')"
      :placeholder="subT('searchAccounts')"
    />
    <select
      v-if="scope !== 'trash'"
      v-model="status"
      :aria-label="subT('allStates')"
    >
      <option value="">{{ subT("allStates") }}</option>
      <option value="active">{{ subT("statusActive") }}</option>
      <option value="attention">{{ subT("needsAttention") }}</option>
      <option value="disabled">{{ subT("statusDisabled") }}</option>
    </select>
    <select
      v-if="groups.length || group"
      v-model="group"
      :aria-label="subT('allGroups')"
    >
      <option value="">{{ subT("allGroups") }}</option>
      <option v-for="name in groups" :key="name" :value="name">
        {{ name }}
      </option>
    </select>
    <button
      v-if="query || status || group"
      type="button"
      class="sub-model-btn"
      @click="clearFilters"
    >
      {{ subT("clearFilters") }}
    </button>
  </div>
  <p
    v-if="scope === 'trash' || accounts.length"
    class="sub-model-account-count"
  >
    {{ scope === "trash" ? subT("recycleHint") : subT("accountStats", stats) }}
  </p>
  <div class="sub-model-card">
    <div
      v-if="!accounts.length && scope === 'provider'"
      class="sub-model-empty"
    >
      <strong>{{
        subT("emptyAccountsTitle", {
          provider: provider.name
        })
      }}</strong>
      <p>{{ subT("emptyAccountsDesc") }}</p>
    </div>

    <div v-else-if="!matches.length" class="sub-model-empty">
      <strong>{{
        !accounts.length && scope === "trash"
          ? subT("emptyTrash")
          : subT("noMatches")
      }}</strong>
      <button
        v-if="query || group || status"
        type="button"
        class="sub-model-btn"
        @click="clearFilters"
      >
        {{ subT("clearFilters") }}
      </button>
    </div>
    <template v-else>
      <div
        v-for="account in matches"
        :key="account.id"
        class="sub-model-account-row"
        :class="{ 'is-disabled': !account.enabled }"
      >
        <div class="sub-model-account-top">
          <div class="sub-model-account-identity">
            <span
              class="sub-model-status-dot"
              :class="`is-${account.enabled ? account.status : 'disabled'}`"
              aria-hidden="true"
            />
            <span
              class="sub-model-account-name"
              :title="account.email || account.displayName"
              >{{ account.email || account.displayName }}</span
            >
            <div class="sub-model-account-badges">
              <span v-if="scope !== 'provider'" class="sub-model-pill">{{
                providerNames[account.provider]
              }}</span>
              <span
                v-if="account.group"
                class="sub-model-pill sub-model-account-group"
                >{{ account.group }}</span
              >
              <span v-if="account.planTier" class="sub-model-pill">{{
                account.planTier
              }}</span>
              <span v-if="account.isPrimary" class="sub-model-pill is-accent">
                {{ subT("primaryBadge") }}
              </span>
              <span class="sub-model-pill" :class="accountStatusTone(account)">
                {{ accountStatusText(account) }}
              </span>
              <span class="sub-model-pill is-muted">{{
                sourceLabel(account.source)
              }}</span>
            </div>
          </div>

          <div class="sub-model-account-actions">
            <template v-if="!account.trashed">
              <button
                type="button"
                class="sub-model-btn is-compact"
                :aria-expanded="draft?.id === account.id"
                @click="editProfile(account)"
              >
                {{ subT("profileAction") }}
              </button>
              <button
                v-if="!account.isPrimary && account.enabled"
                type="button"
                class="sub-model-btn is-compact"
                :disabled="c.isPending(`primary:${account.id}`)"
                @click="c.setPrimaryAccount(account.provider, account.id)"
              >
                {{ subT("setPrimaryAction") }}
              </button>
              <button
                type="button"
                class="sub-model-btn is-compact"
                :disabled="c.isPending(`accountEnabled:${account.id}`)"
                @click="c.toggleAccountEnabled(account, !account.enabled)"
              >
                {{
                  account.enabled ? subT("disableAction") : subT("enableAction")
                }}
              </button>
              <button
                type="button"
                class="sub-model-btn is-compact is-danger"
                :disabled="c.isPending(`update:${account.id}`)"
                @click="
                  c.updateAccount({
                    provider: account.provider,
                    accountId: account.id,
                    action: 'trash'
                  })
                "
              >
                {{ subT("trashAction") }}
              </button>
            </template>
            <template v-else>
              <button
                type="button"
                class="sub-model-btn is-compact"
                :disabled="c.isPending(`update:${account.id}`)"
                @click="
                  c.updateAccount({
                    provider: account.provider,
                    accountId: account.id,
                    action: 'restore'
                  })
                "
              >
                {{ subT("restoreAction") }}
              </button>
              <button
                type="button"
                class="sub-model-btn is-compact is-danger"
                :disabled="c.isPending(`remove:${account.id}`)"
                @click="c.requestRemoveAccount(account)"
              >
                {{ subT("removeAction") }}
              </button>
            </template>
          </div>
        </div>

        <form
          v-if="draft && draft.id === account.id && !account.trashed"
          class="sub-model-account-tools sub-model-profile"
          @submit.prevent="saveProfile(account)"
          @keydown.esc.stop="draft = null"
        >
          <input
            v-model="draft.group"
            maxlength="32"
            :placeholder="subT('profileGroup')"
            :aria-label="subT('profileGroup')"
          />
          <input
            v-model="draft.note"
            maxlength="160"
            :placeholder="subT('profileNote')"
            :aria-label="subT('profileNote')"
          />
          <button
            type="submit"
            class="sub-model-btn is-primary"
            :disabled="c.isPending(`update:${account.id}`)"
          >
            {{ subT("saveProfile") }}
          </button>
          <button type="button" class="sub-model-btn" @click="draft = null">
            {{ subT("cancelButton") }}
          </button>
        </form>
        <p
          v-if="account.note || account.lastUsedAt"
          class="sub-model-account-msg"
        >
          {{
            [
              account.note,
              account.lastUsedAt &&
                subT("lastUsed", {
                  time: new Date(account.lastUsedAt).toLocaleString(locale)
                })
            ]
              .filter(Boolean)
              .join(" · ")
          }}
        </p>
        <p v-if="account.statusMessage" class="sub-model-account-msg">
          {{ account.statusMessage }}
        </p>

        <SubscriptionAccountQuota
          v-if="!account.trashed"
          :account="account"
          :now="c.nowMs.value"
          :refreshing="c.isQuotaPending(account.provider, account.id)"
          :refresh-error="c.quotaErrors.value[account.id] ?? ''"
          @refresh="
            (quiet) => c.refreshQuota(account.provider, account.id, quiet)
          "
        />
      </div>
    </template>
  </div>
</template>
