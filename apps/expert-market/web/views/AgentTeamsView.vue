<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiFetch } from "../api";
import { useMarketStore } from "../stores/marketStore";

interface AgentTeamMemberItem {
  id: string;
  name: string;
  description: string;
  agentMode: "standard" | "pure-read" | "pure-bare";
  webSearchMode: string;
  systemPrompt: string;
}

interface AgentTeamCatalogItem {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  overview: string;
  workspaceType: "long" | "short" | "script" | "mystery" | "academic";
  memberCount: number;
  members: AgentTeamMemberItem[];
  tags: string[];
  sourceLicense: string;
  sourceInspiration: string;
  version: number;
  ownerName: string;
  downloadCount: number;
  likeCount: number;
  packageUrl: string;
}

const store = useMarketStore();

const WORKSPACE_TABS = [
  { id: "all", label: "全部团队" },
  { id: "long", label: "长篇小说" },
  { id: "short", label: "爆款短篇" },
  { id: "script", label: "短剧与漫剧" },
  { id: "mystery", label: "剧本杀" },
  { id: "academic", label: "学术写作" }
] as const;

const WORKSPACE_LABELS: Record<AgentTeamCatalogItem["workspaceType"], string> =
  {
    long: "长篇小说",
    short: "爆款短篇",
    script: "短剧与漫剧",
    mystery: "剧本杀",
    academic: "学术写作"
  };

const AGENT_MODE_LABELS: Record<AgentTeamMemberItem["agentMode"], string> = {
  "pure-read": "只读策划/审计",
  "pure-bare": "物理隔离盲演",
  standard: "执笔/精修"
};

const items = ref<AgentTeamCatalogItem[]>([]);
const workspaceCounts = ref<Record<string, number>>({});
const catalogTotal = ref(0);
const loading = ref(true);
const searchQuery = ref("");
const selectedWorkspace = ref<string>("all");
const expandedTeamId = ref<string | null>(null);
const expandedPromptKey = ref<string | null>(null);

const filteredSummary = computed(
  () => `共 ${items.value.length} 支免费开源多角色写作团队`
);

async function loadTeams(): Promise<void> {
  loading.value = true;
  try {
    const params = new URLSearchParams();
    if (searchQuery.value.trim()) params.set("q", searchQuery.value.trim());
    if (selectedWorkspace.value !== "all") {
      params.set("workspaceType", selectedWorkspace.value);
    }
    const res = await apiFetch<{
      items: AgentTeamCatalogItem[];
      total: number;
      catalogTotal: number;
      workspaceCounts: Record<string, number>;
    }>(`/api/v1/agent-teams?${params.toString()}`);
    items.value = res.items;
    catalogTotal.value = res.catalogTotal;
    workspaceCounts.value = res.workspaceCounts;
  } catch (error) {
    store.notify(
      error instanceof Error ? error.message : "加载智能体团队广场失败",
      "error"
    );
  } finally {
    loading.value = false;
  }
}

function selectWorkspace(ws: string): void {
  selectedWorkspace.value = ws;
  void loadTeams();
}

function toggleExpand(teamId: string): void {
  expandedTeamId.value = expandedTeamId.value === teamId ? null : teamId;
}

function togglePrompt(teamId: string, memberId: string): void {
  const key = `${teamId}::${memberId}`;
  expandedPromptKey.value = expandedPromptKey.value === key ? null : key;
}

function downloadTeamPackage(item: AgentTeamCatalogItem): void {
  const link = document.createElement("a");
  link.href = item.packageUrl;
  link.download = `${item.slug}.writer-team.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  item.downloadCount += 1;
  store.notify(
    `已开始下载「${item.title}」团队包，可在 Writer 桌面端「智能体团队 → 导入团队」直接载入。`,
    "ok"
  );
}

onMounted(() => {
  void loadTeams();
});
</script>

<template>
  <main class="teams-page folio-container">
    <section class="teams-hero">
      <p class="mono-code hero-eyebrow">OPEN-SOURCE AGENT TEAM PLAZA</p>
      <h1 class="serif-heading">免费开源智能体团队广场</h1>
      <p class="hero-lead">
        整合全网 MIT / Apache-2.0
        高星写作方法论与多角色分工实践，覆盖长篇网文、爆款短篇、竖屏短剧/AI
        漫剧、剧本杀与学术写作五大空间。在 Writer
        桌面端「智能体团队广场」或手机端「资料库 →
        智能体团队」可直接一键安装，亦可下载
        <code>.writer-team.json</code> 离线导入。
      </p>

      <div class="hero-stats">
        <div class="stat-pill">
          <strong>{{ catalogTotal || 18 }}</strong>
          <span>套免费旗舰团队</span>
        </div>
        <div class="stat-pill">
          <strong>5</strong>
          <span>大创作空间全覆盖</span>
        </div>
        <div class="stat-pill">
          <strong>MIT / Apache-2.0</strong>
          <span>免费开源 · 双端通用</span>
        </div>
      </div>
    </section>

    <section class="filter-bar">
      <div class="ws-tabs" role="tablist">
        <button
          v-for="tab in WORKSPACE_TABS"
          :key="tab.id"
          type="button"
          class="ws-tab"
          :class="{ active: selectedWorkspace === tab.id }"
          @click="selectWorkspace(tab.id)"
        >
          <span>{{ tab.label }}</span>
          <small class="mono-code">
            {{
              tab.id === "all"
                ? catalogTotal || 18
                : (workspaceCounts[tab.id] ?? 0)
            }}
          </small>
        </button>
      </div>

      <form class="search-form" @submit.prevent="loadTeams">
        <input
          v-model="searchQuery"
          type="search"
          placeholder="搜索团队、题材或角色（如：番茄 / 剧本杀 / 短剧 / 盲演 / 学术）"
          class="search-input"
        />
        <button type="submit" class="btn-primary">检索</button>
      </form>
    </section>

    <p class="result-meta mono-code">{{ filteredSummary }}</p>

    <div v-if="loading" class="loading-box">正在载入开源智能体团队…</div>

    <div v-else-if="items.length === 0" class="empty-box">
      未找到匹配的智能体团队，试试切换创作空间或清空关键词。
    </div>

    <section v-else class="team-grid">
      <article v-for="item in items" :key="item.id" class="team-card">
        <header class="team-card-head">
          <div class="badge-row">
            <span class="ws-badge">
              {{ WORKSPACE_LABELS[item.workspaceType] }}
            </span>
            <span class="license-badge mono-code">
              免费 · {{ item.sourceLicense }}
            </span>
            <span class="member-badge mono-code">
              {{ item.memberCount }} 席分工
            </span>
          </div>
          <h2 class="serif-heading team-title">{{ item.title }}</h2>
          <p class="team-tagline">{{ item.tagline }}</p>
        </header>

        <p class="team-overview">{{ item.overview }}</p>

        <div class="tag-row">
          <span v-for="tag in item.tags" :key="tag" class="tag-chip">
            #{{ tag }}
          </span>
        </div>

        <div class="member-preview-strip">
          <span
            v-for="m in item.members"
            :key="m.id"
            class="member-pill"
            :title="m.description"
          >
            {{ m.name }}
          </span>
        </div>

        <p class="source-note">{{ item.sourceInspiration }}</p>

        <footer class="team-card-foot">
          <button
            type="button"
            class="btn-secondary"
            @click="toggleExpand(item.id)"
          >
            {{
              expandedTeamId === item.id
                ? "收起角色分工"
                : `查看 ${item.memberCount} 位成员职责`
            }}
          </button>
          <button
            type="button"
            class="btn-primary"
            @click="downloadTeamPackage(item)"
          >
            下载团队包 (.json)
          </button>
        </footer>

        <div v-if="expandedTeamId === item.id" class="members-drawer">
          <div v-for="m in item.members" :key="m.id" class="member-row">
            <div class="member-row-top">
              <strong>{{ m.name }}</strong>
              <span class="mode-pill mono-code">
                {{ AGENT_MODE_LABELS[m.agentMode] }}
              </span>
            </div>
            <p class="member-desc">{{ m.description }}</p>
            <button
              type="button"
              class="prompt-toggle"
              @click="togglePrompt(item.id, m.id)"
            >
              {{
                expandedPromptKey === `${item.id}::${m.id}`
                  ? "收起系统提示词"
                  : "预览完整系统提示词"
              }}
            </button>
            <pre
              v-if="expandedPromptKey === `${item.id}::${m.id}`"
              class="prompt-pre"
              >{{ m.systemPrompt }}</pre>
          </div>
        </div>
      </article>
    </section>
  </main>
</template>

<style scoped>
.teams-page {
  padding-top: 2.2rem;
  padding-bottom: 4rem;
}

.teams-hero {
  border-bottom: 1px solid var(--border-soft);
  padding-bottom: 1.8rem;
  margin-bottom: 1.6rem;
}

.hero-eyebrow {
  font-size: 0.78rem;
  letter-spacing: 0.14em;
  color: var(--accent-ink);
  margin: 0 0 0.5rem;
}

.teams-hero h1 {
  font-size: clamp(1.75rem, 3vw, 2.35rem);
  margin: 0 0 0.8rem;
}

.hero-lead {
  max-width: 52rem;
  color: var(--ink-muted);
  line-height: 1.75;
  margin: 0 0 1.2rem;
}

.hero-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.8rem;
}

.stat-pill {
  display: inline-flex;
  align-items: baseline;
  gap: 0.45rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  border: 1px solid var(--border-soft);
  background: var(--surface-card);
  font-size: 0.88rem;
}

.stat-pill strong {
  color: var(--accent-ink);
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.ws-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.ws-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border-soft);
  background: var(--surface-card);
  color: var(--ink-primary);
  cursor: pointer;
  font-size: 0.88rem;
}

.ws-tab.active {
  border-color: var(--accent-ink);
  background: var(--accent-soft, rgba(166, 56, 46, 0.1));
  color: var(--accent-ink);
  font-weight: 600;
}

.search-form {
  display: flex;
  gap: 0.5rem;
  flex: 1;
  min-width: 240px;
  max-width: 440px;
}

.search-input {
  flex: 1;
  padding: 0.5rem 0.8rem;
  border-radius: 8px;
  border: 1px solid var(--border-soft);
  background: var(--surface-card);
  color: var(--ink-primary);
}

.result-meta {
  font-size: 0.82rem;
  color: var(--ink-muted);
  margin: 0 0 1.1rem;
}

.team-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 1.25rem;
}

.team-card {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 1.25rem;
  border-radius: 14px;
  border: 1px solid var(--border-soft);
  background: var(--surface-card);
}

.badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.5rem;
}

.ws-badge,
.license-badge,
.member-badge {
  font-size: 0.74rem;
  padding: 0.18rem 0.55rem;
  border-radius: 6px;
  border: 1px solid var(--border-soft);
}

.ws-badge {
  background: var(--accent-soft, rgba(166, 56, 46, 0.1));
  color: var(--accent-ink);
  border-color: transparent;
  font-weight: 600;
}

.team-title {
  font-size: 1.18rem;
  margin: 0 0 0.3rem;
}

.team-tagline {
  font-size: 0.86rem;
  color: var(--accent-ink);
  margin: 0;
}

.team-overview {
  font-size: 0.9rem;
  line-height: 1.65;
  color: var(--ink-muted);
  margin: 0;
}

.tag-row,
.member-preview-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.tag-chip {
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.member-pill {
  font-size: 0.78rem;
  padding: 0.22rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--border-soft);
  background: var(--surface-subtle, rgba(0, 0, 0, 0.03));
}

.source-note {
  font-size: 0.78rem;
  color: var(--ink-muted);
  margin: 0;
}

.team-card-foot {
  display: flex;
  gap: 0.6rem;
  margin-top: auto;
  padding-top: 0.4rem;
}

.btn-primary,
.btn-secondary {
  padding: 0.52rem 0.95rem;
  border-radius: 8px;
  font-size: 0.86rem;
  cursor: pointer;
  border: 1px solid var(--border-soft);
}

.btn-primary {
  background: var(--ink-primary);
  color: var(--surface-paper, #fff);
  border-color: var(--ink-primary);
  font-weight: 600;
}

.btn-secondary {
  background: transparent;
  color: var(--ink-primary);
  flex: 1;
}

.members-drawer {
  border-top: 1px solid var(--border-soft);
  padding-top: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.member-row {
  padding: 0.7rem;
  border-radius: 9px;
  border: 1px solid var(--border-soft);
  background: var(--surface-subtle, rgba(0, 0, 0, 0.02));
}

.member-row-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
}

.mode-pill {
  font-size: 0.72rem;
  color: var(--accent-ink);
}

.member-desc {
  font-size: 0.83rem;
  color: var(--ink-muted);
  margin: 0 0 0.4rem;
  line-height: 1.55;
}

.prompt-toggle {
  background: none;
  border: none;
  padding: 0;
  color: var(--accent-ink);
  font-size: 0.8rem;
  cursor: pointer;
}

.prompt-pre {
  margin: 0.5rem 0 0;
  padding: 0.65rem;
  border-radius: 7px;
  background: var(--surface-card);
  border: 1px solid var(--border-soft);
  font-size: 0.78rem;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.55;
}

.loading-box,
.empty-box {
  padding: 3rem 1rem;
  text-align: center;
  color: var(--ink-muted);
}
</style>
