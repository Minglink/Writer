<script setup lang="ts">
import { computed, ref } from "vue";
import type {
  SubscriptionInteractiveAuthMethod,
  SubscriptionProviderOverview
} from "@writer/contracts/renderer";
import { locale } from "../../i18n";
import AgentTeamSwitch from "../AgentTeamSwitch.vue";
import SubscriptionAccountList from "./SubscriptionAccountList.vue";
import SubscriptionAuthDialog from "./SubscriptionAuthDialog.vue";
import SubscriptionLocalScanDialog from "./SubscriptionLocalScanDialog.vue";
import SubscriptionManualTokenDialog from "./SubscriptionManualTokenDialog.vue";
import SubscriptionRemoveAccountDialog from "./SubscriptionRemoveAccountDialog.vue";
import { formatContextWindow, subT } from "./subscriptionLabels";
import { useSubscriptionModelSettings } from "./useSubscriptionModelSettings";

const props = defineProps<{
  runtimeAvailable: boolean;
}>();

const emit = defineEmits<{
  modelsChanged: [];
}>();

const c = useSubscriptionModelSettings({
  onModelsChanged: () => emit("modelsChanged")
});

const isEn = computed(() => locale.value.startsWith("en"));
const networkCopy = computed(() =>
  isEn.value
    ? {
        diagnoseBtn: "Network & Proxy Check",
        diagnosingBtn: "Checking...",
        proxyActive: "System proxy active",
        proxyDirect:
          "Direct mode (enable System Proxy in General settings if overseas providers time out)",
        close: "Dismiss",
        ok: "Reachable",
        fail: "Unreachable"
      }
    : {
        diagnoseBtn: "网络与代理自检",
        diagnosingBtn: "自检中...",
        proxyActive: "已自动穿透代理",
        proxyDirect:
          "当前直连模式（访问 Google/OpenAI/Claude 超时请在「设置 → 通用」开启使用系统代理）",
        close: "收起",
        ok: "连通",
        fail: "超时/不可达"
      }
);

const providerNames = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {};
  for (const item of c.providers.value) {
    map[item.provider] = item.name;
  }
  return map;
});

const activeProviderHasEnabledAccount = computed(
  () =>
    c.activeProvider.value?.accounts.some((account) => account.enabled) ?? false
);

function interactiveMethods(
  provider: SubscriptionProviderOverview
): SubscriptionInteractiveAuthMethod[] {
  return provider.supportedAuthMethods.filter(
    (method): method is SubscriptionInteractiveAuthMethod =>
      method === "oauth" || method === "device_flow"
  );
}

function supportsLocalImport(provider: SubscriptionProviderOverview): boolean {
  return provider.supportedAuthMethods.includes("local_import");
}

function supportsManualToken(provider: SubscriptionProviderOverview): boolean {
  return provider.supportedAuthMethods.includes("manual_token");
}

const scope = ref<"provider" | "all" | "trash">("provider");
const allAccounts = computed(() =>
  c.implementedProviders.value.flatMap((p) => p.accounts)
);
const liveAccounts = computed(() =>
  allAccounts.value.filter((a) => !a.trashed)
);
const trash = computed(() => allAccounts.value.filter((a) => a.trashed));
const visibleAccounts = computed(() =>
  scope.value === "all"
    ? liveAccounts.value
    : scope.value === "trash"
      ? trash.value
      : liveAccounts.value.filter(
          (a) => a.provider === c.selectedProviderId.value
        )
);
</script>

<template>
  <section class="settings-group sub-model-panel">
    <div class="sub-model-header">
      <p class="sub-model-intro">{{ subT("intro") }}</p>
      <div class="sub-model-header-actions">
        <button
          type="button"
          class="sub-model-btn"
          :disabled="!props.runtimeAvailable || c.scanDialog.value.scanning"
          @click="c.openScanDialog()"
        >
          {{
            c.scanDialog.value.scanning
              ? subT("scanningLocal")
              : subT("scanLocalButton")
          }}
        </button>
        <button
          type="button"
          class="sub-model-btn"
          :disabled="!props.runtimeAvailable || c.diagnosingNetwork.value"
          @click="c.runNetworkDiagnosis()"
        >
          {{
            c.diagnosingNetwork.value
              ? networkCopy.diagnosingBtn
              : networkCopy.diagnoseBtn
          }}
        </button>
        <button
          type="button"
          class="sub-model-btn"
          :disabled="
            !props.runtimeAvailable || !c.loaded.value || c.isQuotaPending()
          "
          @click="c.refreshQuota()"
        >
          {{
            c.isPending("refresh:all")
              ? subT("refreshingQuota")
              : subT("refreshQuotaButton")
          }}
        </button>
      </div>
    </div>

    <div v-if="c.networkDiagnosis.value" class="sub-model-network-card">
      <div class="sub-model-network-head">
        <div class="sub-model-network-proxy">
          <span
            class="sub-model-status-pill"
            :class="
              c.networkDiagnosis.value.proxyUrl ? 'is-success' : 'is-warning'
            "
          >
            {{
              c.networkDiagnosis.value.proxyUrl
                ? `${networkCopy.proxyActive}: ${c.networkDiagnosis.value.proxyUrl}`
                : networkCopy.proxyDirect
            }}
          </span>
        </div>
        <button
          type="button"
          class="sub-model-btn"
          @click="c.clearNetworkDiagnosis()"
        >
          {{ networkCopy.close }}
        </button>
      </div>
      <div class="sub-model-network-probes">
        <div
          v-for="probe in c.networkDiagnosis.value.probes"
          :key="probe.id"
          class="sub-model-network-probe"
          :class="probe.reachable ? 'is-ok' : 'is-fail'"
          :title="probe.error || probe.host"
        >
          <span class="sub-model-network-probe-label">{{ probe.label }}</span>
          <span class="sub-model-network-probe-meta">
            {{
              probe.reachable
                ? `${networkCopy.ok} · ${probe.latencyMs}ms`
                : `${networkCopy.fail} · ${probe.latencyMs}ms`
            }}
          </span>
        </div>
      </div>
    </div>

    <div v-if="!props.runtimeAvailable" class="sub-model-card">
      <div class="sub-model-empty">
        <p>{{ subT("runtimeUnavailable") }}</p>
      </div>
    </div>

    <div
      v-else-if="c.initialLoading.value && !c.loaded.value"
      class="sub-model-card"
    >
      <div class="sub-model-empty">
        <p>{{ subT("loadingState") }}</p>
      </div>
    </div>

    <div
      v-else-if="c.loadError.value && !c.loaded.value"
      class="sub-model-card"
    >
      <div class="sub-model-empty">
        <strong>{{ c.loadError.value }}</strong>
        <div class="sub-model-empty-actions">
          <button type="button" class="sub-model-btn" @click="c.load()">
            {{ subT("reloadButton") }}
          </button>
        </div>
      </div>
    </div>

    <template v-else-if="c.activeProvider.value">
      <div
        class="sub-model-provider-bar"
        role="tablist"
        :aria-label="subT('accountPoolTitle')"
      >
        <button
          type="button"
          role="tab"
          class="sub-model-provider-tab"
          :class="{ 'is-active': scope === 'all' }"
          :aria-selected="scope === 'all'"
          @click="scope = 'all'"
        >
          {{ subT("allAccounts")
          }}<span class="sub-model-provider-count">{{
            liveAccounts.length
          }}</span>
        </button>
        <button
          v-for="provider in c.implementedProviders.value"
          :key="provider.provider"
          type="button"
          role="tab"
          class="sub-model-provider-tab"
          :class="{
            'is-active':
              scope === 'provider' &&
              c.selectedProviderId.value === provider.provider
          }"
          :aria-selected="
            scope === 'provider' &&
            c.selectedProviderId.value === provider.provider
          "
          @click="
            scope = 'provider';
            c.selectedProviderId.value = provider.provider;
          "
        >
          <span>{{ provider.name }}</span>
          <span
            v-if="provider.accounts.some((a) => !a.trashed)"
            class="sub-model-provider-count"
            >{{ provider.accounts.filter((a) => !a.trashed).length }}</span
          >
        </button>
        <button
          type="button"
          role="tab"
          class="sub-model-provider-tab"
          :class="{ 'is-active': scope === 'trash' }"
          :aria-selected="scope === 'trash'"
          @click="scope = 'trash'"
        >
          {{ subT("recycleBin")
          }}<span class="sub-model-provider-count">{{ trash.length }}</span>
        </button>
      </div>
      <template v-if="scope === 'provider'">
        <div
          v-if="c.upcomingProviders.value.length > 0"
          class="sub-model-upcoming-block"
        >
          <button
            type="button"
            class="sub-model-upcoming-toggle"
            :aria-expanded="c.showUpcomingProviders.value"
            @click="
              c.showUpcomingProviders.value = !c.showUpcomingProviders.value
            "
          >
            <span
              class="sub-model-upcoming-chevron"
              :class="{ 'is-open': c.showUpcomingProviders.value }"
              aria-hidden="true"
              >▸</span
            >
            <span>{{
              subT("upcomingToggle", {
                count: c.upcomingProviders.value.length
              })
            }}</span>
          </button>
          <div
            v-if="c.showUpcomingProviders.value"
            class="sub-model-upcoming-list"
          >
            <span
              v-for="provider in c.upcomingProviders.value"
              :key="provider.provider"
              class="sub-model-upcoming-chip"
              :title="provider.description"
            >
              <span>{{ provider.name }}</span>
              <span class="sub-model-pill is-muted">{{
                subT("comingSoonBadge")
              }}</span>
            </span>
          </div>
        </div>

        <div
          v-if="c.activeProvider.value.unofficialWarning"
          class="sub-model-unofficial-notice"
          role="note"
        >
          <span class="sub-model-unofficial-dot" aria-hidden="true" />
          <span>{{ c.activeProvider.value.unofficialWarning }}</span>
        </div>

        <div class="sub-model-section-head">
          <div class="sub-model-section-title-wrap">
            <h2 class="sub-model-section-title">
              {{ subT("accountPoolTitle") }}
            </h2>
            <small class="sub-model-section-hint">{{
              c.activeProvider.value.provider === "google-gemini-cli"
                ? subT("geminiCliAccountHint")
                : c.activeProvider.value.provider === "google-antigravity"
                  ? subT("antigravityAccountHint")
                  : subT("accountPoolHint")
            }}</small>
          </div>
          <div class="sub-model-section-actions">
            <button
              v-for="(method, idx) in interactiveMethods(
                c.activeProvider.value
              )"
              :key="method"
              type="button"
              class="sub-model-btn"
              :class="{ 'is-primary': idx === 0 }"
              :disabled="c.startingAuth.value"
              @click="c.startAuth(c.activeProvider.value, method)"
            >
              {{
                c.startingAuth.value
                  ? subT("startingAuth")
                  : method === "device_flow"
                    ? subT("deviceFlowLoginButton")
                    : subT("oauthLoginButton")
              }}
            </button>
            <button
              v-if="c.activeProvider.value.provider === 'windsurf'"
              type="button"
              class="sub-model-btn is-primary"
              @click="c.openManualImportDialog(c.activeProvider.value, true)"
            >
              {{ subT("oauthLoginButton") }}
            </button>
            <button
              v-if="supportsLocalImport(c.activeProvider.value)"
              type="button"
              class="sub-model-btn"
              :class="{
                'is-primary':
                  c.activeProvider.value.provider !== 'windsurf' &&
                  interactiveMethods(c.activeProvider.value).length === 0
              }"
              :disabled="c.scanDialog.value.scanning"
              @click="c.openScanDialog(c.activeProvider.value.provider)"
            >
              {{ subT("importLocalButton") }}
            </button>
            <button
              v-if="supportsManualToken(c.activeProvider.value)"
              type="button"
              class="sub-model-btn"
              @click="c.openManualImportDialog(c.activeProvider.value)"
            >
              {{ subT("manualTokenButton") }}
            </button>
          </div>
        </div>
      </template>
      <SubscriptionAccountList
        :key="scope === 'provider' ? c.selectedProviderId.value : scope"
        :c="c"
        :scope="scope"
        :provider="c.activeProvider.value"
        :accounts="visibleAccounts"
        :provider-names="providerNames"
      />

      <template v-if="scope === 'provider'">
        <div class="sub-model-section-head">
          <div class="sub-model-section-title-wrap">
            <h2 class="sub-model-section-title">
              {{ subT("modelsSectionTitle") }}
            </h2>
            <small class="sub-model-section-hint">{{
              activeProviderHasEnabledAccount
                ? subT("modelsSectionHint")
                : subT("modelsRequireAccountHint")
            }}</small>
          </div>
          <div class="sub-model-section-actions">
            <button
              type="button"
              class="sub-model-btn"
              :disabled="
                !props.runtimeAvailable ||
                !activeProviderHasEnabledAccount ||
                c.isQuotaPending(c.activeProvider.value.provider)
              "
              @click="c.refreshModels(c.activeProvider.value.provider)"
            >
              {{
                c.isPending(`refreshModels:${c.activeProvider.value.provider}`)
                  ? subT("refreshingModels")
                  : subT("refreshModelsButton")
              }}
            </button>
          </div>
        </div>

        <div class="sub-model-card">
          <div
            v-if="c.activeProvider.value.models.length === 0"
            class="sub-model-empty"
          >
            <p>{{ subT("emptyModelsDesc") }}</p>
          </div>

          <template v-else>
            <div
              v-for="model in c.activeProvider.value.models"
              :key="model.id"
              class="sub-model-row"
              :class="{
                'is-default': c.snapshot.value?.defaultModelId === model.id
              }"
            >
              <div class="sub-model-row-info">
                <div class="sub-model-row-title">
                  <strong :title="model.label">{{ model.label }}</strong>
                  <span
                    v-if="c.snapshot.value?.defaultModelId === model.id"
                    class="sub-model-pill is-accent"
                  >
                    {{ subT("currentDefaultBadge") }}
                  </span>
                  <span
                    v-else-if="model.recommended"
                    class="sub-model-pill is-muted"
                  >
                    {{ subT("recommendedBadge") }}
                  </span>
                </div>
                <small class="sub-model-row-meta" :title="model.id">
                  <code class="sub-model-inline-code">{{ model.modelId }}</code>
                  <template v-if="model.contextWindow">
                    ·
                    {{
                      subT("contextWindowMeta", {
                        size: formatContextWindow(model.contextWindow)
                      })
                    }}
                  </template>
                  <template v-if="model.reasoning">
                    · {{ subT("reasoningMeta") }}
                  </template>
                </small>
              </div>

              <div class="sub-model-row-actions">
                <button
                  type="button"
                  class="sub-model-btn is-compact sub-model-sizer-btn"
                  :class="{
                    'is-default-active':
                      c.snapshot.value?.defaultModelId === model.id
                  }"
                  :disabled="
                    !activeProviderHasEnabledAccount ||
                    c.snapshot.value?.defaultModelId === model.id ||
                    c.pendingDefaultModelId.value === model.id
                  "
                  @click="c.setDefaultModel(model)"
                >
                  <span class="sub-model-sizer-ghost" aria-hidden="true">{{
                    subT("setAsDefaultAction")
                  }}</span>
                  <span class="sub-model-sizer-ghost" aria-hidden="true">{{
                    subT("currentDefaultBadge")
                  }}</span>
                  <span class="sub-model-sizer-ghost" aria-hidden="true">{{
                    subT("settingDefault")
                  }}</span>
                  <span>{{
                    c.pendingDefaultModelId.value === model.id
                      ? subT("settingDefault")
                      : c.snapshot.value?.defaultModelId === model.id
                        ? subT("currentDefaultBadge")
                        : subT("setAsDefaultAction")
                  }}</span>
                </button>

                <button
                  type="button"
                  class="sub-model-btn is-compact"
                  :disabled="
                    !activeProviderHasEnabledAccount ||
                    c.testingModelId.value !== null
                  "
                  @click="c.testModel(model)"
                >
                  {{
                    c.testingModelId.value === model.id
                      ? subT("testingAction")
                      : subT("testAction")
                  }}
                </button>

                <AgentTeamSwitch
                  :model-value="model.enabled"
                  :label="subT('toggleModelAria', { label: model.label })"
                  @update:model-value="c.toggleModel(model, $event)"
                />
              </div>
            </div>
          </template>
        </div>
      </template>
    </template>

    <SubscriptionAuthDialog
      :session="c.authSession.value"
      :now-ms="c.nowMs.value"
      :cancelling="
        Boolean(
          c.authSession.value &&
          c.isPending(`cancelAuth:${c.authSession.value.authSessionId}`)
        )
      "
      :submitting-callback="c.submittingCallback.value"
      @close="c.closeAuthDialog"
      @submit-callback="c.submitAuthCallback"
    />

    <SubscriptionLocalScanDialog
      :state="c.scanDialog.value"
      :provider-names="providerNames"
      @close="c.closeScanDialog"
      @rescan="c.openScanDialog"
      @import-selected="c.importSelectedCandidates"
    />

    <SubscriptionRemoveAccountDialog
      :account="c.removeConfirmAccount.value"
      :pending="
        Boolean(
          c.removeConfirmAccount.value &&
          c.isPending(`remove:${c.removeConfirmAccount.value.id}`)
        )
      "
      @close="c.cancelRemoveAccount"
      @confirm="c.confirmRemoveAccount"
    />

    <SubscriptionManualTokenDialog
      :provider="c.manualImportProvider.value"
      :login-uri="c.manualLoginUri.value"
      :submitting="c.manualImportSubmitting.value"
      @close="c.closeManualImportDialog"
      @submit="c.submitManualImport"
    />
  </section>
</template>

<style src="./subscription-models.css"></style>
