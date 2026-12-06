<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from "vue";
import {
  EXPERT_PRICING_FILTERS,
  EXPERT_STAGE_LABELS,
  EXPERT_STAGE_TAGS,
  EXPERT_WORKSPACE_LABELS,
  EXPERT_WORKSPACE_TYPES,
  type ExpertPricingFilter,
  type ExpertPublicSummary
} from "../../shared/contracts";
import { apiFetch } from "../api";
import { navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";

const store = useMarketStore();

const items = ref<ExpertPublicSummary[]>([]);
const loading = ref(true);
const scopeFilter = ref<"all" | "favorites" | "claimed">("all");
const searchQuery = ref("");
const selectedWorkspace = ref("");
const selectedStage = ref("");
const selectedPricing = ref<ExpertPricingFilter>("all");
const sortBy = ref("featured");
const hasActiveFilters = computed(() =>
  Boolean(
    scopeFilter.value !== "all" ||
    searchQuery.value.trim() ||
    selectedWorkspace.value ||
    selectedStage.value ||
    selectedPricing.value !== "all"
  )
);

const displayedItems = computed(() => {
  if (scopeFilter.value === "favorites") {
    return items.value.filter((item) => store.isFavorited(item.id));
  }
  if (scopeFilter.value === "claimed") {
    return items.value.filter(
      (item) => item.isFree || Boolean(store.findUsableKeyForExpert(item.id))
    );
  }
  return items.value;
});

async function handleCardFavorite(item: ExpertPublicSummary): Promise<void> {
  if (!store.user) {
    navigateTo("/login?redirect=/market");
    return;
  }
  try {
    await store.toggleFavorite(item.id, item.title);
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "收藏操作失败",
      "error"
    );
  }
}

const PRICING_LABELS: Record<ExpertPricingFilter, string> = {
  all: "全部模式",
  free: "免费开源",
  paid: "付费卡密"
};

async function loadExperts(): Promise<void> {
  loading.value = true;
  try {
    const params = new URLSearchParams();
    if (searchQuery.value.trim()) params.set("q", searchQuery.value.trim());
    if (selectedWorkspace.value) {
      params.set("workspaceType", selectedWorkspace.value);
    }
    if (selectedStage.value) params.set("stageTag", selectedStage.value);
    if (selectedPricing.value !== "all") {
      params.set("pricing", selectedPricing.value);
    }
    if (sortBy.value) params.set("sort", sortBy.value);

    const res = await apiFetch<{ items: ExpertPublicSummary[] }>(
      `/api/v1/experts?${params.toString()}`
    );
    items.value = res.items;
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "加载专家市场失败",
      "error"
    );
  } finally {
    loading.value = false;
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;
let suppressFilterWatch = false;

function resetFilters(): void {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = undefined;
  }
  suppressFilterWatch = true;
  scopeFilter.value = "all";
  searchQuery.value = "";
  selectedWorkspace.value = "";
  selectedStage.value = "";
  selectedPricing.value = "all";
  void nextTick(() => {
    suppressFilterWatch = false;
  });
  void loadExperts();
}

watch([selectedWorkspace, selectedStage, selectedPricing, sortBy], () => {
  if (suppressFilterWatch) return;
  void loadExperts();
});

watch(searchQuery, () => {
  if (suppressFilterWatch) return;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    void loadExperts();
  }, 280);
});

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
});

onMounted(() => {
  void loadExperts();
});
</script>

<template>
  <main class="editorial-rail market-page">
    <section class="market-header">
      <div class="header-copy">
        <div class="kicker-line">
          <span class="seal-badge">EXPERT ATELIER · 专家市场</span>
          <span class="mono-code index-hint">SQLite FTS5 全文检索引擎驱动</span>
        </div>
        <h1 class="serif-heading">执名家云端秘卷，亦汇开源写作绝学</h1>
        <p>
          支持免卡密直接使用经许可审核的开源写作技能，也支持创作者将实战提示词加密入藏并自主铸造授权卡密；在线试笔台与《作家
          · Writer》客户端均在云端内存装配过流，算力自由直连您自选的大模型。
        </p>
      </div>

      <div class="header-actions-box paper-card">
        <strong class="serif-heading">创作者与写手快捷通道</strong>
        <p>
          支持发布免费开源专家或付费卡密秘卷——零抽成自主制卡，首用激活才起算时长。
        </p>
        <div class="quick-btns">
          <button
            type="button"
            class="btn-ink"
            @click="navigateTo(store.user ? '/workspace' : '/auth')"
          >
            上传专家 / 批量制卡
          </button>
          <button
            type="button"
            class="btn-ghost"
            @click="navigateTo('/my-keys')"
          >
            查验或认领卡密
          </button>
        </div>
      </div>
    </section>

    <div class="chapter-divider">
      <span>CATALOG &amp; FULL-TEXT SEARCH</span>
      <span>支持按标题、流派标签、主理人署名毫秒级匹配</span>
    </div>

    <section class="market-body">
      <div class="filter-panel paper-card">
        <form class="search-bar" @submit.prevent="loadExperts">
          <input
            v-model="searchQuery"
            type="search"
            class="field-input"
            placeholder="全文搜索：黄金三章、去AI味、女频拉扯、悬疑伏笔、主理人署名……"
          />
          <select v-model="sortBy" class="field-select" aria-label="排序方式">
            <option value="featured">站长精选优先</option>
            <option value="popular">云端执笔最热</option>
            <option value="latest">最新修撰上架</option>
          </select>
          <button type="submit" class="btn-ink">检索</button>
        </form>

        <div class="filter-pills-group">
          <span class="filter-group-label">频道文体：</span>
          <button
            type="button"
            class="pill-btn"
            :class="{ active: selectedWorkspace === '' }"
            @click="selectedWorkspace = ''"
          >
            全部
          </button>
          <button
            v-for="ws in EXPERT_WORKSPACE_TYPES"
            :key="ws"
            type="button"
            class="pill-btn"
            :class="{ active: selectedWorkspace === ws }"
            @click="selectedWorkspace = ws"
          >
            {{ EXPERT_WORKSPACE_LABELS[ws] }}
          </button>
        </div>

        <div class="filter-pills-group">
          <span class="filter-group-label">创作阶段：</span>
          <button
            type="button"
            class="pill-btn"
            :class="{ active: selectedStage === '' }"
            @click="selectedStage = ''"
          >
            全部阶段
          </button>
          <button
            v-for="st in EXPERT_STAGE_TAGS"
            :key="st"
            type="button"
            class="pill-btn"
            :class="{ active: selectedStage === st }"
            @click="selectedStage = st"
          >
            {{ EXPERT_STAGE_LABELS[st] }}
          </button>
        </div>
        <div class="filter-pills-group">
          <span class="filter-group-label">获取方式：</span>
          <button
            v-for="mode in EXPERT_PRICING_FILTERS"
            :key="mode"
            type="button"
            class="pill-btn"
            :class="{ active: selectedPricing === mode }"
            @click="selectedPricing = mode"
          >
            {{ PRICING_LABELS[mode] }}
          </button>
          <template v-if="store.user">
            <span class="filter-group-label" style="margin-left: 10px"
              >账号视图：</span
            >
            <button
              type="button"
              class="pill-btn"
              :class="{ active: scopeFilter === 'all' }"
              @click="scopeFilter = 'all'"
            >
              全部名录
            </button>
            <button
              type="button"
              class="pill-btn"
              :class="{ active: scopeFilter === 'favorites' }"
              @click="scopeFilter = 'favorites'"
            >
              ★ 我的收藏 ({{ store.favoriteIds.length }})
            </button>
            <button
              type="button"
              class="pill-btn"
              :class="{ active: scopeFilter === 'claimed' }"
              @click="scopeFilter = 'claimed'"
            >
              可用与已认领
            </button>
          </template>
        </div>
      </div>

      <div v-if="loading" class="empty-box paper-card">
        正在展卷读取专家市场名录……
      </div>

      <div v-else-if="displayedItems.length === 0" class="empty-box paper-card">
        <template v-if="hasActiveFilters">
          <p class="serif-heading">
            {{
              scopeFilter === "favorites"
                ? "您的云端收藏夹暂未添加创作专家"
                : "暂未检索到匹配的创作专家"
            }}
          </p>
          <button type="button" class="btn-ghost" @click="resetFilters">
            重置检索条件
          </button>
        </template>
        <template v-else>
          <p class="serif-heading">专家市场暂无公开上架的创作专家</p>
          <p class="empty-sub">
            欢迎创作者进入「个人书房」上传首发秘卷并自主批量铸造授权卡密。
          </p>
          <button
            type="button"
            class="btn-ink"
            @click="
              navigateTo(
                store.user
                  ? '/workspace?tab=experts'
                  : '/register?redirect=/workspace'
              )
            "
          >
            前往个人书房发布专家
          </button>
        </template>
      </div>

      <div v-else class="expert-grid">
        <article
          v-for="item in displayedItems"
          :key="item.id"
          class="paper-card expert-card"
          :class="{ 'is-featured': item.isFeatured }"
          @click="navigateTo(`/experts/${encodeURIComponent(item.slug)}`)"
        >
          <div class="card-top-meta">
            <span v-if="item.isFree" class="status-pill is-ok">免费开源</span>
            <span
              v-else-if="store.findUsableKeyForExpert(item.id)"
              class="status-pill is-ok"
              >已认领</span
            >
            <span v-else class="status-pill is-warn">付费卡密</span>
            <span v-if="item.isFeatured" class="brass-badge">站长精选</span>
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
            <button
              type="button"
              class="fav-chip"
              :class="{ 'is-active': store.isFavorited(item.id) }"
              :title="
                store.isFavorited(item.id) ? '取消收藏' : '收藏并同步至客户端'
              "
              @click.stop="handleCardFavorite(item)"
            >
              {{ store.isFavorited(item.id) ? "★ 已藏" : "☆ 收藏" }}
            </button>
          </div>

          <h2 class="serif-heading card-title">{{ item.title }}</h2>
          <p class="card-tagline">{{ item.tagline }}</p>

          <div v-if="item.tags.length > 0" class="tag-list">
            <span v-for="tag in item.tags" :key="tag" class="mini-tag">
              #{{ tag }}
            </span>
          </div>

          <footer class="card-footer">
            <div class="footer-authors">
              <span class="author-byline">主理人：{{ item.authorName }}</span>
              <span
                v-if="item.isFree && item.sourceAuthor"
                class="source-byline"
              >
                原作：{{ item.sourceAuthor }}
              </span>
            </div>
            <span class="stats-meta mono-code">
              {{ item.isFree ? "免卡密" : `${item.activationCount} 席` }} ·
              {{ item.runCount }} 次执笔
            </span>
          </footer>
        </article>
      </div>
    </section>
  </main>
</template>

<style scoped>
.market-page {
  padding-bottom: 72px;
}

.market-header {
  padding: 40px clamp(18px, 4vw, 44px);
  display: grid;
  grid-template-columns: 1.35fr 0.9fr;
  gap: 28px;
  align-items: center;
}

.kicker-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.index-hint {
  font-size: 11px;
  color: var(--ink-tertiary);
}

.header-copy h1 {
  margin: 0 0 12px;
  font-size: clamp(26px, 3.2vw, 36px);
  line-height: 1.26;
}

.header-copy p {
  margin: 0;
  font-size: 14.8px;
  color: var(--ink-secondary);
  line-height: 1.75;
}

.header-actions-box {
  padding: 22px 24px;
}

.header-actions-box strong {
  display: block;
  font-size: 17px;
  margin-bottom: 6px;
}

.header-actions-box p {
  margin: 0 0 16px;
  font-size: 13px;
  color: var(--ink-secondary);
}

.quick-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.market-body {
  padding: 28px clamp(18px, 4vw, 44px) 0;
}

.filter-panel {
  padding: 18px 20px;
  margin-bottom: 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.search-bar {
  display: grid;
  grid-template-columns: 1fr 165px auto;
  gap: 10px;
}

.filter-pills-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.filter-group-label {
  font-size: 13px;
  color: var(--ink-tertiary);
  margin-right: 4px;
}

.pill-btn {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 13px;
  cursor: pointer;
}

.pill-btn:hover {
  background: var(--paper-muted);
  color: var(--ink-primary);
}

.pill-btn.active {
  background: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
}

.expert-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(325px, 1fr));
  gap: 18px;
}

.expert-card {
  padding: 22px 24px;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  transition:
    transform 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.expert-card.is-featured {
  border-color: color-mix(in srgb, var(--brass) 45%, var(--line-border));
}

.expert-card:hover {
  transform: translateY(-2px);
  border-color: var(--cinnabar);
  box-shadow: var(--shadow-float);
}

.card-top-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.fav-chip {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--line-border);
  background: var(--paper-bg);
  color: var(--ink-secondary);
  font-size: 11.8px;
  cursor: pointer;
}

.fav-chip:hover {
  border-color: var(--cinnabar);
  color: var(--cinnabar);
}

.fav-chip.is-active {
  border-color: var(--cinnabar);
  background: color-mix(in srgb, var(--cinnabar) 12%, var(--paper-bg));
  color: var(--cinnabar);
  font-weight: 600;
}

.card-title {
  margin: 0 0 8px;
  font-size: 19px;
  line-height: 1.38;
}

.card-tagline {
  margin: 0 0 14px;
  color: var(--ink-secondary);
  font-size: 13.8px;
  line-height: 1.65;
  flex: 1;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.mini-tag {
  font-size: 12px;
  color: var(--ink-tertiary);
}

.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--line-soft);
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

.footer-authors {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.author-byline {
  color: var(--ink-secondary);
  font-weight: 500;
}

.source-byline {
  font-size: 11.8px;
  color: var(--ink-tertiary);
}

.empty-box {
  padding: 48px 24px;
  text-align: center;
  color: var(--ink-secondary);
}

.empty-sub {
  margin: 0 0 18px;
  font-size: 14px;
  color: var(--ink-tertiary);
}

@media (max-width: 920px) {
  .market-header,
  .search-bar {
    grid-template-columns: 1fr;
  }
}
</style>
