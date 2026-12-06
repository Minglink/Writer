<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  EXPERT_MARKET_PRICING_FILTERS,
  EXPERT_MARKET_STAGE_TAGS,
  EXPERT_MARKET_WORKSPACE_TYPES,
  ErrorPayloadSchema,
  type AgentTeamCatalogSnapshot,
  type ExpertMarketDetail,
  type ExpertMarketInspectResult,
  type ExpertMarketPricingFilter,
  type ExpertMarketSnapshot,
  type ExpertMarketSortMode,
  type ExpertMarketSummary,
  type ExpertMarketVaultItem
} from "@writer/contracts";
import {
  applyExpertMarketSnapshot,
  expertMarketAccount,
  openExpertMarketAuthDialog
} from "../../stores/activeCloudExpert";
import { uiMessage } from "../../ui-feedback";
import AppIcon from "../AppIcon.vue";
import PopupSelect, {
  type PopupSelectOption,
  type PopupSelectValue
} from "../PopupSelect.vue";
import ExpertMarketTeamPresetsView from "./ExpertMarketTeamPresetsView.vue";
import { resolveExpertMarketCopy } from "./expertMarketCopy";
import { GENRE_TEAM_PRESETS } from "./genreTeamPresets";

const props = defineProps<{
  initialTab?: "skills" | "teams" | undefined;
  catalog?: AgentTeamCatalogSnapshot | null | undefined;
}>();

const emit = defineEmits<{
  catalogChange: [catalog: AgentTeamCatalogSnapshot];
}>();

const { locale } = useI18n();
const copy = computed(() => resolveExpertMarketCopy(locale.value));

const marketTab = ref<"skills" | "teams">(
  props.initialTab === "teams" ? "teams" : "skills"
);
const localTeamCatalog = ref<AgentTeamCatalogSnapshot | null>(
  props.catalog ?? null
);
const teamPresetCount = GENRE_TEAM_PRESETS.length;

const snapshot = ref<ExpertMarketSnapshot | null>(null);
const loading = ref(true);
const syncingAccount = ref(false);
const scopeMode = ref<"all" | "favorites" | "unlocked" | "mine">("all");
const searchQuery = ref("");
const selectedPricing = ref<ExpertMarketPricingFilter>("all");
const selectedWorkspace = ref("");
const selectedStage = ref("");
const sortBy = ref<ExpertMarketSortMode>("featured");
function handleSortChange(nextSort: PopupSelectValue): void {
  sortBy.value = String(nextSort) as ExpertMarketSortMode;
}
const sortOptions = computed<PopupSelectOption[]>(() => [
  { value: "featured", label: copy.value.sortFeatured },
  { value: "popular", label: copy.value.sortPopular },
  { value: "latest", label: copy.value.sortLatest }
]);
const hasActiveFilters = computed(() =>
  Boolean(
    searchQuery.value.trim() ||
    selectedPricing.value !== "all" ||
    selectedWorkspace.value ||
    selectedStage.value
  )
);

const detailOpen = ref(false);
const detailLoading = ref(false);
const activeDetail = ref<ExpertMarketDetail | null>(null);

const vaultOpen = ref(false);
const vaultTab = ref<"bind" | "inspect">("bind");
const keyInput = ref("");
const activateImmediately = ref(false);
const keyBusy = ref(false);
const inspectResult = ref<ExpertMarketInspectResult | null>(null);
const actionBusyId = ref<string | null>(null);

let searchTimer: ReturnType<typeof setTimeout> | undefined;

const validVaultByExpertId = computed(() => {
  const map = new Map<string, ExpertMarketVaultItem>();
  for (const item of snapshot.value?.vaultItems ?? []) {
    if (item.status === "unused" || item.status === "active") {
      if (!map.has(item.expertId)) {
        map.set(item.expertId, item);
      }
    }
  }
  return map;
});

const favoriteIdSet = computed(
  () => new Set(snapshot.value?.favoriteExpertIds ?? [])
);

const myExpertIdSet = computed(() => {
  const set = new Set<string>();
  const myUserId = snapshot.value?.account?.user?.id;
  for (const item of snapshot.value?.myExperts ?? []) {
    set.add(item.id);
  }
  if (myUserId) {
    for (const item of snapshot.value?.items ?? []) {
      if (item.authorId === myUserId) set.add(item.id);
    }
  }
  return set;
});

function matchesClientFilters(item: ExpertMarketSummary): boolean {
  const q = searchQuery.value.trim().toLowerCase();
  if (q) {
    const haystack = [
      item.title,
      item.tagline,
      item.overview,
      item.authorName,
      item.sourceAuthor ?? "",
      ...item.tags
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (selectedPricing.value === "free" && !item.isFree) return false;
  if (selectedPricing.value === "paid" && item.isFree) return false;
  if (
    selectedWorkspace.value &&
    item.workspaceType !== selectedWorkspace.value
  ) {
    return false;
  }
  if (selectedStage.value && item.stageTag !== selectedStage.value) {
    return false;
  }
  return true;
}

const mergedCatalogItems = computed(() => {
  const seen = new Set<string>();
  const merged: ExpertMarketSummary[] = [];
  for (const item of snapshot.value?.myExperts ?? []) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  for (const item of snapshot.value?.items ?? []) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
});

const unlockedCount = computed(
  () => mergedCatalogItems.value.filter((item) => canUseExpert(item)).length
);

const displayedItems = computed(() => {
  if (!snapshot.value) return [];
  if (scopeMode.value === "mine") {
    return (snapshot.value.myExperts ?? []).filter(matchesClientFilters);
  }
  if (scopeMode.value === "favorites") {
    return mergedCatalogItems.value.filter(
      (item) => favoriteIdSet.value.has(item.id) && matchesClientFilters(item)
    );
  }
  if (scopeMode.value === "unlocked") {
    return mergedCatalogItems.value.filter(
      (item) => canUseExpert(item) && matchesClientFilters(item)
    );
  }
  return snapshot.value.items;
});

function extractErrorMessage(error: unknown, fallback: string): string {
  const payload = ErrorPayloadSchema.safeParse(error);
  if (payload.success && payload.data.message.trim()) {
    return payload.data.message.trim();
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  return fallback;
}

function requireWriterApi() {
  if (!window.writer) {
    throw new Error(copy.value.offlineStatus);
  }
  return window.writer;
}

function currentFilter() {
  return {
    ...(searchQuery.value.trim() ? { query: searchQuery.value.trim() } : {}),
    ...(selectedPricing.value !== "all"
      ? { pricing: selectedPricing.value }
      : {}),
    ...(selectedWorkspace.value
      ? { workspaceType: selectedWorkspace.value }
      : {}),
    ...(selectedStage.value ? { stageTag: selectedStage.value } : {}),
    sort: sortBy.value
  };
}

async function loadSnapshot(): Promise<void> {
  loading.value = true;
  try {
    const next =
      await requireWriterApi().expertMarket.snapshot(currentFilter());
    snapshot.value = next;
    applyExpertMarketSnapshot(next);
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    loading.value = false;
  }
}

async function refreshListOnly(): Promise<void> {
  if (!snapshot.value?.connected) {
    await loadSnapshot();
    return;
  }
  loading.value = true;
  try {
    const items = await requireWriterApi().expertMarket.list(currentFilter());
    if (snapshot.value) {
      snapshot.value = { ...snapshot.value, items };
    }
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    loading.value = false;
  }
}

async function handleSyncAccount(): Promise<void> {
  if (!expertMarketAccount.value) {
    openExpertMarketAuthDialog();
    return;
  }
  if (syncingAccount.value) return;
  syncingAccount.value = true;
  try {
    const next = await requireWriterApi().expertMarket.syncAccount();
    snapshot.value = next;
    applyExpertMarketSnapshot(next);
    uiMessage.success(copy.value.toastSynced);
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    syncingAccount.value = false;
  }
}

async function handleToggleFavorite(item: {
  id: string;
  title: string;
}): Promise<void> {
  if (!expertMarketAccount.value) {
    uiMessage.info(copy.value.signInToFavoriteToast);
    openExpertMarketAuthDialog();
    return;
  }
  if (actionBusyId.value) return;
  actionBusyId.value = item.id;
  const nextFavorited = !favoriteIdSet.value.has(item.id);
  try {
    const next = await requireWriterApi().expertMarket.toggleFavorite({
      expertId: item.id,
      favorited: nextFavorited
    });
    snapshot.value = next;
    applyExpertMarketSnapshot(next);
    uiMessage.success(
      nextFavorited
        ? copy.value.toastFavorited(item.title)
        : copy.value.toastUnfavorited(item.title)
    );
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    actionBusyId.value = null;
  }
}

watch(
  () => expertMarketAccount.value?.id ?? null,
  (nextId, prevId) => {
    if (nextId !== prevId) {
      if (
        !nextId &&
        (scopeMode.value === "favorites" || scopeMode.value === "mine")
      ) {
        scopeMode.value = "all";
      }
      void loadSnapshot();
    }
  }
);

watch([selectedPricing, selectedWorkspace, selectedStage, sortBy], () => {
  void refreshListOnly();
});

watch(searchQuery, () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    void refreshListOnly();
  }, 280);
});

function handleModalEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  if (detailOpen.value) {
    detailOpen.value = false;
  } else if (vaultOpen.value) {
    vaultOpen.value = false;
  }
}

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
  if (typeof document !== "undefined") {
    document.removeEventListener("keydown", handleModalEscape);
  }
});

watch(
  () => props.initialTab,
  (nextTab) => {
    if (nextTab === "skills" || nextTab === "teams") {
      marketTab.value = nextTab;
    }
  }
);

watch(
  () => props.catalog,
  (nextCatalog) => {
    if (nextCatalog !== undefined) {
      localTeamCatalog.value = nextCatalog;
    }
  }
);

async function ensureTeamCatalogLoaded(): Promise<void> {
  if (
    localTeamCatalog.value ||
    props.catalog !== undefined ||
    !window.writer?.agentTeams
  ) {
    return;
  }
  try {
    const loaded = await window.writer.agentTeams.list();
    if (!localTeamCatalog.value && props.catalog === undefined) {
      localTeamCatalog.value = loaded;
    }
  } catch {
    // Non-fatal in browser-only test harnesses without preload bridge.
  }
}

watch(marketTab, (nextTab) => {
  if (nextTab === "teams") {
    void ensureTeamCatalogLoaded();
  }
});

function selectMarketTab(nextTab: "skills" | "teams"): void {
  marketTab.value = nextTab;
  if (nextTab === "teams") {
    void ensureTeamCatalogLoaded();
  }
}

function handleViewTabKeydown(event: KeyboardEvent): void {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const nextTab =
    event.key === "Home"
      ? "skills"
      : event.key === "End"
        ? "teams"
        : marketTab.value === "skills"
          ? "teams"
          : "skills";
  selectMarketTab(nextTab);
  if (typeof document !== "undefined") {
    document.getElementById(`em-view-tab-${nextTab}`)?.focus?.();
  }
}

function handleTeamCatalogChange(nextCatalog: AgentTeamCatalogSnapshot): void {
  localTeamCatalog.value = nextCatalog;
  emit("catalogChange", nextCatalog);
}

onMounted(() => {
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", handleModalEscape);
  }
  void loadSnapshot();
  if (marketTab.value === "teams") {
    void ensureTeamCatalogLoaded();
  }
});

function isMyExpert(expert: {
  id: string;
  authorId?: string | undefined;
}): boolean {
  const uid = snapshot.value?.account?.user?.id;
  if (uid && expert.authorId === uid) return true;
  return myExpertIdSet.value.has(expert.id);
}

function isFavorited(expertId: string): boolean {
  return favoriteIdSet.value.has(expertId);
}

function unlockLabelFor(expertId: string): string | null {
  const vault = validVaultByExpertId.value.get(expertId);
  if (!vault) return null;
  if (vault.planType === "lifetime") return copy.value.unlockedLifetime;
  if (vault.status === "unused") {
    return copy.value.unlockedUnused(vault.durationDays);
  }
  return copy.value.unlockedRemaining(vault.remainingDays);
}

function isExpertActiveNow(expertId: string): boolean {
  return snapshot.value?.activeExpert?.expertId === expertId;
}

function canUseExpert(expert: {
  id: string;
  isFree?: boolean;
  authorId?: string | undefined;
}): boolean {
  return (
    Boolean(expert.isFree) ||
    validVaultByExpertId.value.has(expert.id) ||
    isMyExpert(expert)
  );
}

function safeExternalUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

async function openDetail(item: ExpertMarketSummary): Promise<void> {
  detailOpen.value = true;
  detailLoading.value = true;
  activeDetail.value = null;
  try {
    activeDetail.value = await requireWriterApi().expertMarket.detail(
      item.slug || item.id
    );
  } catch (error: unknown) {
    detailOpen.value = false;
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    detailLoading.value = false;
  }
}

function openVault(mode: "bind" | "inspect"): void {
  vaultTab.value = mode;
  inspectResult.value = null;
  vaultOpen.value = true;
}

async function handleBindKey(): Promise<void> {
  const code = keyInput.value.trim();
  if (!code || keyBusy.value) return;
  keyBusy.value = true;
  try {
    const prevIds = new Set(
      (snapshot.value?.vaultItems ?? []).map((v) => v.id)
    );
    const next = await requireWriterApi().expertMarket.addKey({
      keyCode: code,
      activateNow: activateImmediately.value
    });
    snapshot.value = next;
    applyExpertMarketSnapshot(next);
    const added =
      next.vaultItems.find((v) => !prevIds.has(v.id)) ?? next.vaultItems[0];
    keyInput.value = "";
    if (added) {
      uiMessage.success(copy.value.toastKeyBound(added.expertTitle));
    }
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    keyBusy.value = false;
  }
}

async function handleInspectKey(): Promise<void> {
  const code = keyInput.value.trim();
  if (!code || keyBusy.value) return;
  keyBusy.value = true;
  try {
    inspectResult.value =
      await requireWriterApi().expertMarket.inspectKey(code);
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    keyBusy.value = false;
  }
}

async function handleRemoveKey(licenseId: string): Promise<void> {
  if (keyBusy.value) return;
  keyBusy.value = true;
  try {
    const next = await requireWriterApi().expertMarket.removeKey(licenseId);
    snapshot.value = next;
    applyExpertMarketSnapshot(next);
    uiMessage.success(copy.value.toastKeyRemoved);
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    keyBusy.value = false;
  }
}

async function toggleActiveExpert(
  expertId: string,
  expertTitle: string
): Promise<void> {
  if (actionBusyId.value) return;
  actionBusyId.value = expertId;
  try {
    const nextTarget = isExpertActiveNow(expertId) ? null : expertId;
    const next =
      await requireWriterApi().expertMarket.setActiveExpert(nextTarget);
    snapshot.value = next;
    applyExpertMarketSnapshot(next);
    if (nextTarget) {
      uiMessage.success(copy.value.toastActiveSet(expertTitle));
    } else {
      uiMessage.info(copy.value.toastActiveCleared);
    }
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    actionBusyId.value = null;
  }
}

async function handleMountToTeam(
  expertId: string,
  expertTitle: string
): Promise<void> {
  if (actionBusyId.value) return;
  actionBusyId.value = expertId;
  try {
    const result = await requireWriterApi().expertMarket.mountToTeam({
      expertId
    });
    const refreshedTeams = await requireWriterApi().agentTeams.list();
    handleTeamCatalogChange(refreshedTeams);
    uiMessage.success(
      copy.value.toastMountedToTeam(expertTitle, result.teamName)
    );
  } catch (error: unknown) {
    uiMessage.error(extractErrorMessage(error, copy.value.offlineStatus));
  } finally {
    actionBusyId.value = null;
  }
}

function formatCleanGuide(raw: string): string {
  return raw.replace(/\*\*(.+?)\*\*/gu, "「$1」");
}

function statusLabelOf(status: string): string {
  if (status === "unused") return copy.value.statusUnused;
  if (status === "active") return copy.value.statusActive;
  if (status === "expired") return copy.value.statusExpired;
  return copy.value.statusRevoked;
}
</script>

<template>
  <section class="expert-market-view">
    <header class="em-hero">
      <div class="em-hero-copy">
        <span class="em-eyebrow">{{ copy.eyebrow }}</span>
        <div class="em-title-row">
          <h1 class="em-title">{{ copy.title }}</h1>
          <span
            class="em-status-pill"
            :class="snapshot?.connected ? 'is-online' : 'is-offline'"
          >
            <span class="em-status-dot" />
            {{
              snapshot?.connected
                ? copy.onlineLatency(snapshot.latencyMs)
                : copy.offlineStatus
            }}
          </span>
        </div>
        <p class="em-subtitle">{{ copy.subtitle }}</p>
      </div>

      <div class="em-hero-actions">
        <button
          v-if="snapshot && !snapshot.connected"
          type="button"
          class="em-btn em-btn-secondary"
          @click="loadSnapshot"
        >
          {{ copy.retryConnect }}
        </button>
        <button
          type="button"
          class="em-btn"
          :class="
            expertMarketAccount ? 'em-btn-active-outline' : 'em-btn-secondary'
          "
          @click="openExpertMarketAuthDialog"
        >
          <AppIcon name="user" :size="15" />
          <span>{{
            expertMarketAccount
              ? copy.accountSyncedBtn(expertMarketAccount.username)
              : copy.accountSignInBtn
          }}</span>
        </button>
        <button
          v-if="expertMarketAccount"
          type="button"
          class="em-btn em-btn-ghost"
          :disabled="syncingAccount"
          @click="handleSyncAccount"
        >
          {{ copy.syncNowBtn }}
        </button>
        <button
          type="button"
          class="em-btn em-btn-secondary"
          @click="openVault('inspect')"
        >
          {{ copy.verifyKeyBtn }}
        </button>
        <button
          type="button"
          class="em-btn em-btn-primary"
          @click="openVault('bind')"
        >
          <AppIcon name="sparkles" :size="15" />
          <span>{{ copy.keyVaultBtn(snapshot?.vaultItems.length ?? 0) }}</span>
        </button>
      </div>
    </header>

    <div v-if="snapshot?.activeExpert" class="em-active-banner">
      <div class="em-active-banner-text">
        <span class="em-active-dot" />
        <span>{{ copy.activeBannerLabel }}</span>
        <strong>{{ snapshot.activeExpert.expertTitle }}</strong>
      </div>
      <button
        type="button"
        class="em-btn em-btn-ghost"
        @click="
          toggleActiveExpert(
            snapshot.activeExpert.expertId,
            snapshot.activeExpert.expertTitle
          )
        "
      >
        {{ copy.clearActiveBtn }}
      </button>
    </div>

    <div class="em-view-switch-row">
      <nav
        class="em-view-switch"
        :aria-label="copy.viewNavLabel"
        role="tablist"
        @keydown="handleViewTabKeydown"
      >
        <button
          id="em-view-tab-skills"
          type="button"
          role="tab"
          class="em-view-tab"
          :class="{ 'is-selected': marketTab === 'skills' }"
          :aria-selected="marketTab === 'skills'"
          aria-controls="em-view-panel-skills"
          :tabindex="marketTab === 'skills' ? 0 : -1"
          @click="selectMarketTab('skills')"
        >
          <AppIcon name="sparkles" :size="15" />
          <span>{{ copy.viewTabSkills }}</span>
          <span v-if="mergedCatalogItems.length" class="em-view-tab-pill">
            {{ mergedCatalogItems.length }}
          </span>
        </button>
        <button
          id="em-view-tab-teams"
          type="button"
          role="tab"
          class="em-view-tab"
          :class="{ 'is-selected': marketTab === 'teams' }"
          :aria-selected="marketTab === 'teams'"
          aria-controls="em-view-panel-teams"
          :tabindex="marketTab === 'teams' ? 0 : -1"
          @click="selectMarketTab('teams')"
        >
          <AppIcon name="model" :size="15" />
          <span>{{ copy.viewTabTeams }}</span>
          <span class="em-view-tab-pill is-accent">
            {{ copy.viewTabTeamsBadge(teamPresetCount) }}
          </span>
        </button>
      </nav>
    </div>

    <div
      v-if="marketTab === 'teams'"
      id="em-view-panel-teams"
      role="tabpanel"
      aria-labelledby="em-view-tab-teams"
    >
      <ExpertMarketTeamPresetsView
        :catalog="localTeamCatalog"
        :copy="copy"
        @catalog-change="handleTeamCatalogChange"
      />
    </div>

    <div
      v-else
      id="em-view-panel-skills"
      role="tabpanel"
      aria-labelledby="em-view-tab-skills"
    >
      <div class="em-filter-card">
        <div class="em-scope-bar">
          <button
            type="button"
            class="em-scope-tab"
            :class="{ 'is-selected': scopeMode === 'all' }"
            @click="scopeMode = 'all'"
          >
            {{ copy.scopeAll }}
          </button>
          <button
            type="button"
            class="em-scope-tab"
            :class="{ 'is-selected': scopeMode === 'unlocked' }"
            @click="scopeMode = 'unlocked'"
          >
            {{ copy.scopeUnlocked(unlockedCount) }}
          </button>
          <button
            type="button"
            class="em-scope-tab"
            :class="{ 'is-selected': scopeMode === 'favorites' }"
            @click="
              expertMarketAccount
                ? (scopeMode = 'favorites')
                : openExpertMarketAuthDialog()
            "
          >
            {{ copy.scopeFavorites(favoriteIdSet.size) }}
          </button>
          <button
            v-if="expertMarketAccount"
            type="button"
            class="em-scope-tab"
            :class="{ 'is-selected': scopeMode === 'mine' }"
            @click="scopeMode = 'mine'"
          >
            {{ copy.scopeMine(snapshot?.myExperts.length ?? 0) }}
          </button>
        </div>

        <div class="em-search-row">
          <div class="em-search-input-wrap">
            <AppIcon name="search" :size="15" />
            <input
              v-model="searchQuery"
              type="search"
              class="em-search-input"
              :placeholder="copy.searchPlaceholder"
            />
            <button
              v-if="searchQuery"
              type="button"
              class="em-clear-btn"
              :aria-label="copy.clearSearch"
              @click="searchQuery = ''"
            >
              ×
            </button>
          </div>

          <PopupSelect
            :model-value="sortBy"
            :options="sortOptions"
            :accessible-label="copy.sortLabel"
            variant="compact"
            :menu-min-width="156"
            @update:model-value="handleSortChange"
          />
        </div>

        <div class="em-pill-row">
          <span class="em-pill-label">{{ copy.pricingLabel }}</span>
          <button
            v-for="pr in EXPERT_MARKET_PRICING_FILTERS"
            :key="pr"
            type="button"
            class="em-pill"
            :class="{ 'is-selected': selectedPricing === pr }"
            @click="selectedPricing = pr"
          >
            {{ copy.pricingLabels[pr] }}
          </button>
        </div>

        <div class="em-pill-row">
          <span class="em-pill-label">{{ copy.channelLabel }}</span>
          <button
            type="button"
            class="em-pill"
            :class="{ 'is-selected': selectedWorkspace === '' }"
            @click="selectedWorkspace = ''"
          >
            {{ copy.channelAll }}
          </button>
          <button
            v-for="ws in EXPERT_MARKET_WORKSPACE_TYPES"
            :key="ws"
            type="button"
            class="em-pill"
            :class="{ 'is-selected': selectedWorkspace === ws }"
            @click="selectedWorkspace = ws"
          >
            {{ copy.workspaceLabels[ws] ?? ws }}
          </button>
        </div>

        <div class="em-pill-row">
          <span class="em-pill-label">{{ copy.stageLabel }}</span>
          <button
            type="button"
            class="em-pill"
            :class="{ 'is-selected': selectedStage === '' }"
            @click="selectedStage = ''"
          >
            {{ copy.stageAll }}
          </button>
          <button
            v-for="st in EXPERT_MARKET_STAGE_TAGS"
            :key="st"
            type="button"
            class="em-pill"
            :class="{ 'is-selected': selectedStage === st }"
            @click="selectedStage = st"
          >
            {{ copy.stageLabels[st] ?? st }}
          </button>
        </div>
      </div>

      <div v-if="loading && !displayedItems.length" class="em-empty-box">
        <p>{{ copy.loadingExperts }}</p>
      </div>

      <div v-else-if="!displayedItems.length" class="em-empty-box">
        <p>
          {{
            !snapshot?.connected
              ? snapshot?.errorMessage || copy.offlineEmptyHint
              : scopeMode === "favorites" && !hasActiveFilters
                ? copy.emptyFavorites
                : scopeMode === "mine" && !hasActiveFilters
                  ? copy.emptyMine
                  : hasActiveFilters || scopeMode !== "all"
                    ? copy.emptyExperts
                    : copy.emptyMarket
          }}
        </p>
        <button
          v-if="
            snapshot?.connected && (hasActiveFilters || scopeMode !== 'all')
          "
          type="button"
          class="em-btn em-btn-secondary"
          @click="
            scopeMode = 'all';
            searchQuery = '';
            selectedPricing = 'all';
            selectedWorkspace = '';
            selectedStage = '';
          "
        >
          {{ copy.resetFiltersBtn }}
        </button>
      </div>

      <div v-else class="em-grid">
        <article
          v-for="item in displayedItems"
          :key="item.id"
          class="em-card"
          :class="{ 'is-active-expert': isExpertActiveNow(item.id) }"
        >
          <div class="em-card-top">
            <div class="em-badges">
              <span v-if="item.isFeatured" class="em-tag em-tag-accent">
                {{ copy.featuredBadge }}
              </span>
              <span
                v-if="item.visibility === 'draft'"
                class="em-tag em-tag-accent"
              >
                {{ copy.draftBadge }}
              </span>
              <span v-else-if="item.visibility === 'unlisted'" class="em-tag">
                {{ copy.unlistedBadge }}
              </span>
              <span class="em-tag">
                {{
                  copy.workspaceLabels[item.workspaceType] ?? item.workspaceType
                }}
              </span>
              <span class="em-tag">
                {{ copy.stageLabels[item.stageTag] ?? item.stageTag }}
              </span>
            </div>

            <div class="em-card-top-right">
              <button
                type="button"
                class="em-fav-btn"
                :class="{ 'is-favorited': isFavorited(item.id) }"
                :disabled="actionBusyId === item.id"
                :title="
                  isFavorited(item.id) ? copy.favoritedBtn : copy.favoriteBtn
                "
                @click="handleToggleFavorite(item)"
              >
                {{
                  isFavorited(item.id) ? copy.favoritedBtn : copy.favoriteBtn
                }}
              </button>
              <span
                class="em-unlock-chip"
                :class="{
                  'is-free': item.isFree,
                  'is-unlocked':
                    !item.isFree &&
                    (Boolean(unlockLabelFor(item.id)) || isMyExpert(item))
                }"
              >
                {{
                  item.isFree
                    ? copy.freeBadge
                    : isMyExpert(item)
                      ? copy.ownerDirectBadge
                      : (unlockLabelFor(item.id) ?? copy.lockedBadge)
                }}
              </span>
            </div>
          </div>

          <h2 class="em-card-title">{{ item.title }}</h2>
          <p class="em-card-tagline">{{ item.tagline }}</p>
          <p class="em-card-overview">{{ item.overview }}</p>

          <div
            v-if="
              item.sourceAuthor ||
              item.sourceLicense ||
              safeExternalUrl(item.sourceRepoUrl)
            "
            class="em-card-attribution"
          >
            <span v-if="item.sourceAuthor" class="em-attribution-author">
              {{ copy.sourceAuthorLabel }}: {{ item.sourceAuthor }}
            </span>
            <span v-if="item.sourceLicense" class="em-license-pill">
              {{ item.sourceLicense }}
            </span>
            <a
              v-if="safeExternalUrl(item.sourceRepoUrl)"
              :href="safeExternalUrl(item.sourceRepoUrl) ?? undefined"
              target="_blank"
              rel="noopener noreferrer"
              class="em-attribution-link"
            >
              {{ copy.sourceRepoLinkLabel }}
            </a>
          </div>

          <div class="em-card-meta">
            <span>{{ copy.authorByline(item.authorName) }}</span>
            <span>{{ copy.runCountStat(item.runCount) }}</span>
            <span>{{ copy.tempStat(item.recommendedTemperature) }}</span>
            <span v-if="item.antiExtractEnabled" class="em-shield-label">
              {{ copy.antiExtractBadge }}
            </span>
          </div>

          <div class="em-card-actions">
            <button
              type="button"
              class="em-btn em-btn-ghost"
              @click="openDetail(item)"
            >
              {{ copy.viewDetailBtn }}
            </button>

            <template v-if="canUseExpert(item)">
              <button
                type="button"
                class="em-btn em-btn-secondary"
                :disabled="actionBusyId === item.id"
                @click="handleMountToTeam(item.id, item.title)"
              >
                {{ copy.mountTeamBtn }}
              </button>
              <button
                type="button"
                class="em-btn"
                :class="
                  isExpertActiveNow(item.id)
                    ? 'em-btn-active-outline'
                    : 'em-btn-primary'
                "
                :disabled="actionBusyId === item.id"
                @click="toggleActiveExpert(item.id, item.title)"
              >
                {{
                  isExpertActiveNow(item.id)
                    ? copy.activeNowBtn
                    : copy.setActiveBtn
                }}
              </button>
            </template>

            <button
              v-else
              type="button"
              class="em-btn em-btn-primary"
              @click="openVault('bind')"
            >
              {{ copy.bindUnlockBtn }}
            </button>
          </div>
        </article>
      </div>
    </div>

    <!-- Expert Detail & Sample Modal -->
    <Teleport to="body">
      <div
        v-if="detailOpen"
        class="em-modal-backdrop"
        @click.self="detailOpen = false"
      >
        <div
          class="em-modal em-modal-wide"
          role="dialog"
          aria-modal="true"
          :aria-label="copy.detailModalTitle"
        >
          <header class="em-modal-header">
            <div class="em-modal-header-main">
              <div class="em-modal-title-row">
                <h3 class="em-modal-title">
                  {{ activeDetail?.title ?? copy.detailModalTitle }}
                </h3>
                <span
                  v-if="activeDetail?.isFree"
                  class="em-unlock-chip is-free"
                >
                  {{ copy.freeBadge }}
                </span>
              </div>
              <p v-if="activeDetail" class="em-modal-sub">
                {{ copy.authorByline(activeDetail.authorName) }} ·
                {{
                  copy.workspaceLabels[activeDetail.workspaceType] ??
                  activeDetail.workspaceType
                }}
                ·
                {{
                  copy.stageLabels[activeDetail.stageTag] ??
                  activeDetail.stageTag
                }}
              </p>
            </div>
            <button
              type="button"
              class="em-close-btn"
              :aria-label="copy.closeBtn"
              @click="detailOpen = false"
            >
              ×
            </button>
          </header>

          <div class="em-modal-body">
            <p v-if="detailLoading">{{ copy.loadingExperts }}</p>
            <template v-else-if="activeDetail">
              <p class="em-detail-lead">{{ activeDetail.overview }}</p>

              <div v-if="activeDetail.usageGuide" class="em-detail-block">
                <h4>{{ copy.usageGuideHeading }}</h4>
                <p class="em-prewrap">
                  {{ formatCleanGuide(activeDetail.usageGuide) }}
                </p>
              </div>

              <div
                v-if="activeDetail.sampleBefore || activeDetail.sampleAfter"
                class="em-detail-block"
              >
                <h4>{{ copy.sampleComparisonHeading }}</h4>
                <div class="em-sample-grid">
                  <div class="em-sample-col">
                    <span class="em-sample-tag">{{
                      copy.sampleBeforeLabel
                    }}</span>
                    <pre class="em-sample-pre">{{
                      activeDetail.sampleBefore
                    }}</pre>
                  </div>
                  <div class="em-sample-col is-after">
                    <span class="em-sample-tag">{{
                      copy.sampleAfterLabel
                    }}</span>
                    <pre class="em-sample-pre">{{
                      activeDetail.sampleAfter
                    }}</pre>
                  </div>
                </div>
              </div>

              <div
                v-if="
                  activeDetail.sourceAuthor ||
                  activeDetail.sourceLicense ||
                  safeExternalUrl(activeDetail.sourceRepoUrl) ||
                  safeExternalUrl(activeDetail.sourceFileUrl)
                "
                class="em-detail-block em-attribution-box"
              >
                <h4>{{ copy.sourceAttributionHeading }}</h4>
                <div class="em-attribution-details">
                  <span v-if="activeDetail.sourceAuthor">
                    {{ copy.sourceAuthorLabel }}:
                    {{ activeDetail.sourceAuthor }}
                  </span>
                  <span v-if="activeDetail.sourceLicense">
                    {{ copy.sourceLicenseLabel }}:
                    {{ activeDetail.sourceLicense }}
                  </span>
                  <a
                    v-if="safeExternalUrl(activeDetail.sourceRepoUrl)"
                    :href="
                      safeExternalUrl(activeDetail.sourceRepoUrl) ?? undefined
                    "
                    target="_blank"
                    rel="noopener noreferrer"
                    class="em-attribution-link"
                  >
                    {{ copy.sourceRepoLinkLabel }}
                  </a>
                  <a
                    v-if="safeExternalUrl(activeDetail.sourceFileUrl)"
                    :href="
                      safeExternalUrl(activeDetail.sourceFileUrl) ?? undefined
                    "
                    target="_blank"
                    rel="noopener noreferrer"
                    class="em-attribution-link"
                  >
                    {{ copy.sourceFileLinkLabel }}
                  </a>
                </div>
              </div>

              <div class="em-detail-meta-strip">
                <span>
                  {{ copy.recommendedParamsHeading }}：{{
                    copy.tempStat(activeDetail.recommendedTemperature)
                  }}
                  /
                  {{
                    copy.thinkingLabels[activeDetail.recommendedThinking] ??
                    activeDetail.recommendedThinking
                  }}
                </span>
                <span v-if="activeDetail.contactInfo">
                  {{ copy.contactHeading }}：{{ activeDetail.contactInfo }}
                </span>
              </div>
            </template>
          </div>

          <footer class="em-modal-footer">
            <button
              type="button"
              class="em-btn em-btn-ghost"
              @click="detailOpen = false"
            >
              {{ copy.closeBtn }}
            </button>
            <button
              v-if="activeDetail"
              type="button"
              class="em-btn"
              :class="
                isFavorited(activeDetail.id)
                  ? 'em-btn-active-outline'
                  : 'em-btn-secondary'
              "
              :disabled="actionBusyId === activeDetail.id"
              @click="handleToggleFavorite(activeDetail)"
            >
              {{
                isFavorited(activeDetail.id)
                  ? copy.favoritedBtn
                  : copy.favoriteBtn
              }}
            </button>
            <template v-if="activeDetail && canUseExpert(activeDetail)">
              <button
                type="button"
                class="em-btn em-btn-secondary"
                @click="
                  handleMountToTeam(activeDetail.id, activeDetail.title);
                  detailOpen = false;
                "
              >
                {{ copy.mountTeamBtn }}
              </button>
              <button
                type="button"
                class="em-btn em-btn-primary"
                @click="
                  toggleActiveExpert(activeDetail.id, activeDetail.title);
                  detailOpen = false;
                "
              >
                {{
                  isExpertActiveNow(activeDetail.id)
                    ? copy.activeNowBtn
                    : copy.setActiveBtn
                }}
              </button>
            </template>
            <button
              v-else-if="activeDetail"
              type="button"
              class="em-btn em-btn-primary"
              @click="
                detailOpen = false;
                openVault('bind');
              "
            >
              {{ copy.bindUnlockBtn }}
            </button>
          </footer>
        </div>
      </div>
    </Teleport>

    <!-- Key Vault & Inspector Modal -->
    <Teleport to="body">
      <div
        v-if="vaultOpen"
        class="em-modal-backdrop"
        @click.self="vaultOpen = false"
      >
        <div
          class="em-modal"
          role="dialog"
          aria-modal="true"
          :aria-label="copy.vaultModalTitle"
        >
          <header class="em-modal-header">
            <h3 class="em-modal-title">{{ copy.vaultModalTitle }}</h3>
            <button
              type="button"
              class="em-close-btn"
              :aria-label="copy.closeBtn"
              @click="vaultOpen = false"
            >
              ×
            </button>
          </header>

          <div class="em-modal-body">
            <div class="em-seg-tabs">
              <button
                type="button"
                :class="{ 'is-selected': vaultTab === 'bind' }"
                @click="vaultTab = 'bind'"
              >
                {{ copy.vaultTabBind }}
              </button>
              <button
                type="button"
                :class="{ 'is-selected': vaultTab === 'inspect' }"
                @click="vaultTab = 'inspect'"
              >
                {{ copy.vaultTabInspect }}
              </button>
            </div>

            <form
              class="em-key-form"
              @submit.prevent="
                vaultTab === 'bind' ? handleBindKey() : handleInspectKey()
              "
            >
              <input
                v-model="keyInput"
                type="text"
                class="em-key-input"
                :placeholder="copy.keyInputPlaceholder"
              />
              <button
                type="submit"
                class="em-btn em-btn-primary"
                :disabled="keyBusy || keyInput.trim().length < 8"
              >
                {{
                  vaultTab === "bind"
                    ? keyBusy
                      ? copy.bindingBtn
                      : copy.bindSubmitBtn
                    : keyBusy
                      ? copy.inspectingBtn
                      : copy.inspectSubmitBtn
                }}
              </button>
            </form>

            <template v-if="vaultTab === 'bind'">
              <label class="em-check-row">
                <input v-model="activateImmediately" type="checkbox" />
                <span>{{ copy.activateImmediatelyLabel }}</span>
              </label>
              <p class="em-hint-text">{{ copy.lazyActivateHint }}</p>
            </template>

            <div
              v-if="vaultTab === 'inspect' && inspectResult"
              class="em-inspect-box"
            >
              <strong>{{ copy.inspectResultHeading }}</strong>
              <div class="em-vault-row">
                <div>
                  <div class="em-vault-title">
                    {{ inspectResult.license.expertTitle }}
                  </div>
                  <div class="em-vault-meta">
                    <span>{{ inspectResult.license.keyCodeMasked }}</span>
                    <span>
                      {{
                        inspectResult.license.planType === "lifetime"
                          ? copy.planLifetime
                          : copy.planDays(inspectResult.license.durationDays)
                      }}
                    </span>
                    <span>{{
                      statusLabelOf(inspectResult.license.status)
                    }}</span>
                    <span>{{
                      copy.deviceQuota(
                        inspectResult.license.boundDeviceCount,
                        inspectResult.license.maxDevices
                      )
                    }}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="em-vault-list-section">
              <h4>{{ copy.savedKeysHeading }}</h4>
              <p v-if="!snapshot?.vaultItems.length" class="em-hint-text">
                {{ copy.noSavedKeys }}
              </p>
              <div v-else class="em-vault-list">
                <div
                  v-for="v in snapshot.vaultItems"
                  :key="v.id"
                  class="em-vault-row"
                >
                  <div class="em-vault-info">
                    <div class="em-vault-title">{{ v.expertTitle }}</div>
                    <div class="em-vault-meta">
                      <code>{{ v.keyCodeMasked }}</code>
                      <span>
                        {{
                          v.planType === "lifetime"
                            ? copy.planLifetime
                            : copy.planDays(v.durationDays)
                        }}
                      </span>
                      <span>{{ statusLabelOf(v.status) }}</span>
                      <span>{{
                        copy.deviceQuota(v.boundDeviceCount, v.maxDevices)
                      }}</span>
                      <span>{{ copy.usageTotal(v.usageCount) }}</span>
                    </div>
                  </div>

                  <div class="em-vault-actions">
                    <button
                      v-if="v.status === 'unused' || v.status === 'active'"
                      type="button"
                      class="em-btn em-btn-ghost"
                      @click="toggleActiveExpert(v.expertId, v.expertTitle)"
                    >
                      {{
                        isExpertActiveNow(v.expertId)
                          ? copy.activeNowBtn
                          : copy.setActiveBtn
                      }}
                    </button>
                    <button
                      type="button"
                      class="em-btn em-btn-danger-ghost"
                      :disabled="keyBusy"
                      @click="handleRemoveKey(v.id)"
                    >
                      {{ copy.removeKeyBtn }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <footer class="em-modal-footer">
            <button
              type="button"
              class="em-btn em-btn-ghost"
              @click="vaultOpen = false"
            >
              {{ copy.closeBtn }}
            </button>
          </footer>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.expert-market-view {
  height: 100%;
  overflow-y: auto;
  padding: 24px clamp(20px, 4vw, 48px) 48px;
  background: var(--surface-main);
  color: var(--text-primary);
}

.em-hero,
.em-active-banner,
.em-view-switch-row,
.em-filter-card,
.em-grid,
.em-empty-box {
  max-width: 1080px;
  margin-left: auto;
  margin-right: auto;
}

.em-view-switch-row {
  display: flex;
  align-items: center;
  margin-bottom: 16px;
}

.em-view-switch {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  max-width: 100%;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-hover);
}

.em-view-tab {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  gap: 7px;
  min-height: 34px;
  padding: 0 14px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.84375rem;
  font-weight: 560;
  cursor: pointer;
}

.em-view-tab:hover {
  color: var(--text-primary);
}

.em-view-tab.is-selected {
  border-color: var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-primary);
  font-weight: 640;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.06);
}

.em-view-tab-pill {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.em-view-tab-pill.is-accent {
  background: var(--accent-soft);
  color: var(--accent);
}

.em-hero {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 18px;
}

.em-hero-copy {
  flex: 1 1 440px;
  min-width: 0;
}

.em-eyebrow {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--text-tertiary);
  margin-bottom: 4px;
}

.em-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 6px;
}

.em-title {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.3;
}

.em-subtitle {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.65;
  color: var(--text-secondary);
}

.em-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  color: var(--text-secondary);
}

.em-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-tertiary);
}

.em-status-pill.is-online .em-status-dot {
  background: var(--success);
}

.em-status-pill.is-offline .em-status-dot {
  background: var(--warning);
}

.em-hero-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.em-active-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  margin-bottom: 16px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--theme-line));
  background: color-mix(in srgb, var(--accent-soft) 55%, var(--surface-raised));
  font-size: 0.875rem;
}

.em-active-banner-text {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.em-active-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
  flex-shrink: 0;
}

.em-filter-card {
  padding: 16px 18px;
  margin-bottom: 20px;
  border-radius: 12px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.em-search-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.em-search-input-wrap {
  flex: 1 1 260px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  min-height: 36px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-tertiary);
}

.em-search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: 0.875rem;
  outline: none;
}

.em-clear-btn {
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  font-size: 1rem;
  padding: 0 4px;
}

.em-scope-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--theme-line-soft);
}

.em-scope-tab {
  min-height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 560;
  cursor: pointer;
}

.em-scope-tab:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.em-scope-tab.is-selected {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--theme-line));
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 640;
}

.em-card-top-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.em-fav-btn {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.75rem;
  cursor: pointer;
}

.em-fav-btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--theme-line));
  color: var(--text-primary);
}

.em-fav-btn.is-favorited {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--theme-line));
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.em-pill-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.em-pill-label {
  font-size: 0.8125rem;
  color: var(--text-tertiary);
  margin-right: 4px;
}

.em-pill {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}

.em-pill:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.em-pill.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 600;
}

.em-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.em-card {
  display: flex;
  flex-direction: column;
  padding: 18px;
  border-radius: 12px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  gap: 10px;
}

.em-card.is-active-expert {
  border-color: var(--accent);
}

.em-card-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.em-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.em-tag {
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.75rem;
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.em-tag-accent {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.em-unlock-chip {
  font-size: 0.75rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--text-tertiary);
}

.em-unlock-chip.is-free {
  background: color-mix(in srgb, var(--accent) 14%, var(--surface-raised));
  color: var(--accent);
  border: 1px solid
    color-mix(in srgb, var(--accent) 30%, var(--theme-line-soft));
  font-weight: 600;
}

.em-unlock-chip.is-unlocked {
  background: color-mix(in srgb, var(--success) 14%, var(--surface-raised));
  color: var(--success);
  font-weight: 600;
}

.em-card-attribution {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.em-attribution-author {
  min-width: 0;
  overflow-wrap: anywhere;
}

.em-license-pill {
  padding: 1px 6px;
  border-radius: 5px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.em-attribution-link {
  color: var(--accent);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.em-attribution-link:hover {
  text-decoration: underline;
}

.em-card-title {
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 650;
  line-height: 1.35;
}

.em-card-tagline {
  margin: 0;
  font-size: 0.84375rem;
  font-weight: 500;
  color: var(--text-primary);
}

.em-card-overview {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}

.em-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--theme-line-soft);
  font-size: 0.75rem;
  color: var(--text-tertiary);
}

.em-shield-label {
  color: var(--accent);
}

.em-card-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

.em-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 5px 12px;
  border-radius: 8px;
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
}

.em-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.em-btn-primary {
  background: var(--neutral-solid);
  color: var(--surface-main);
}

:global(html[data-theme="dark"]) .em-btn-primary {
  background: var(--accent);
  color: var(--accent-contrast, #ffffff);
}

.em-btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.em-btn-secondary {
  border-color: var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
}

.em-btn-secondary:hover:not(:disabled),
.em-btn-ghost:hover:not(:disabled) {
  background: var(--surface-hover);
}

.em-btn-ghost {
  border-color: var(--theme-line-soft);
  background: transparent;
  color: var(--text-secondary);
}

.em-btn-active-outline {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 600;
}

.em-btn-danger-ghost {
  border-color: var(--theme-line-soft);
  background: transparent;
  color: var(--danger);
}

.em-empty-box {
  padding: 40px 24px;
  text-align: center;
  border-radius: 12px;
  border: 1px dashed var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.em-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(0, 0, 0, 0.42);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.em-modal {
  width: min(560px, 100vw - 48px);
  max-height: min(720px, 100vh - 60px);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.22);
}

.em-modal-wide {
  width: min(820px, 100vw - 48px);
}

.em-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--theme-line-soft);
}

.em-modal-header-main {
  min-width: 0;
}

.em-modal-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.em-modal-title {
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 650;
}

.em-modal-sub {
  margin: 4px 0 0;
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.em-close-btn {
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  padding: 2px 6px;
}

.em-modal-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.em-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  border-top: 1px solid var(--theme-line-soft);
}

.em-detail-lead {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.7;
  color: var(--text-primary);
}

.em-detail-block h4,
.em-vault-list-section h4 {
  margin: 0 0 8px;
  font-size: 0.875rem;
  font-weight: 600;
}

.em-prewrap {
  margin: 0;
  white-space: pre-wrap;
  font-size: 0.8125rem;
  line-height: 1.65;
  color: var(--text-secondary);
}

.em-sample-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.em-sample-col {
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
}

.em-sample-col.is-after {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--theme-line-soft));
}

.em-sample-tag {
  display: inline-block;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text-tertiary);
  margin-bottom: 6px;
}

.em-sample-pre {
  margin: 0;
  font: inherit;
  font-size: 0.8125rem;
  line-height: 1.65;
  white-space: pre-wrap;
  color: var(--text-primary);
}

.em-attribution-box {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-muted);
}

.em-attribution-details {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  min-width: 0;
  font-size: 0.8125rem;
  color: var(--text-secondary);
  overflow-wrap: anywhere;
}

.em-detail-meta-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding-top: 10px;
  border-top: 1px solid var(--theme-line-soft);
  font-size: 0.8125rem;
  color: var(--text-secondary);
}

.em-seg-tabs {
  display: inline-flex;
  align-self: flex-start;
  padding: 3px;
  border-radius: 8px;
  background: var(--surface-hover);
  gap: 4px;
}

.em-seg-tabs button {
  border: 0;
  border-radius: 6px;
  padding: 5px 12px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8125rem;
  cursor: pointer;
}

.em-seg-tabs button.is-selected {
  background: var(--surface-main);
  color: var(--text-primary);
  font-weight: 600;
}

.em-key-form {
  display: flex;
  gap: 8px;
}

.em-key-input {
  flex: 1;
  min-width: 0;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--theme-line);
  background: var(--surface-raised);
  color: var(--text-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.875rem;
}

.em-check-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.8125rem;
  color: var(--text-primary);
  cursor: pointer;
}

.em-hint-text {
  margin: 0;
  font-size: 0.78125rem;
  line-height: 1.55;
  color: var(--text-tertiary);
}

.em-inspect-box {
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  font-size: 0.8125rem;
}

.em-vault-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.em-vault-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
}

.em-vault-title {
  font-size: 0.875rem;
  font-weight: 600;
}

.em-vault-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 3px;
  font-size: 0.75rem;
  color: var(--text-secondary);
}

.em-vault-actions {
  display: flex;
  gap: 6px;
}
</style>
