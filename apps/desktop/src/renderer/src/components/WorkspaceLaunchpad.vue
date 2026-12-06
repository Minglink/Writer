<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { locale } from "../i18n";
import {
  ensureActiveCloudExpertHydrated,
  expertMarketAccount,
  openExpertMarketAuthDialog
} from "../stores/activeCloudExpert";
import { useLayoutStore, type WorkspaceMainView } from "../stores/layoutStore";
import { triggerCreateBookFromLaunchpad } from "../stores/createBookLaunchIntent";
import AppIcon from "./AppIcon.vue";

defineProps<{
  rightPaneCollapsed?: boolean | undefined;
}>();

const emit = defineEmits<{
  toggleRight: [];
}>();

const layoutStore = useLayoutStore();
const isEn = computed(() => locale.value.startsWith("en"));

interface RecentBookItem {
  id: string;
  title: string;
  badge: string;
}

const recentBooks = ref<RecentBookItem[]>([]);

async function loadRecentBooks(): Promise<void> {
  const api = window.writer;
  if (!api) return;
  const items: RecentBookItem[] = [];
  try {
    const longList = await api.long.list();
    for (const book of longList.books.slice(0, 4)) {
      items.push({
        id: book.id,
        title: book.title,
        badge: isEn.value ? "Novel" : "长篇"
      });
    }
  } catch {
    // Ignore read failures on empty workspace.
  }
  try {
    const snap = await api.catalog.snapshot();
    for (const book of (snap.books ?? []).slice(0, 4)) {
      items.push({
        id: book.id,
        title: book.title,
        badge:
          book.bookType === "academic"
            ? isEn.value
              ? "Academic"
              : "学术"
            : book.bookType === "script"
              ? isEn.value
                ? "Script"
                : "剧本"
              : isEn.value
                ? "Short"
                : "短篇"
      });
    }
  } catch {
    // Ignore read failures on empty workspace.
  }
  recentBooks.value = items.slice(0, 6);
}

onMounted(() => {
  ensureActiveCloudExpertHydrated();
  void loadRecentBooks();
});

const copy = computed(() =>
  isEn.value
    ? {
        eyebrow: "WRITER STUDIO · LOCAL-FIRST ATELIER",
        title: "Start from a spark, finish a complete work",
        subtitle:
          "All manuscripts stay on your machine as open UTF-8 Markdown. Every AI edit arrives as a clear diff for your review before saving.",
        openAgent: "Open AI co-writer",
        passportSignIn: "Sign in · Cloud Sync",
        passportSignedIn: (username: string) => `Synced · @${username}`,
        step1Title: "1. Connect models",
        step1Desc: "One-click account sign-in, local LLM, or custom API keys",
        step1Action: "Set up →",
        step2Title: "2. Pick a blueprint",
        step2Desc: "Start with proven pacing presets or import full TXT novels",
        step3Title: "3. Team & Cloud Market",
        step3Desc:
          "Starter team ready + 76+ free open-source writing specialists",
        step3Action: "Expert Market →",
        quickCreateTitle: "Create a new work with ready-made pacing",
        quickCreateDesc:
          "Pick a starter template to pre-configure channel, genre, and chapter rhythm—or create blank Short, Long, Script, Academic, or Mystery works.",
        customCreateBtn: "New custom work",
        presets: [
          {
            id: "fanqie-male-fast",
            label: "Fast-Paced Male Fantasy",
            tag: "Long · Hook every chapter"
          },
          {
            id: "jinjiang-female-romance",
            label: "Character-Driven Romance",
            tag: "Long · Emotional tension"
          },
          {
            id: "viral-short-twist",
            label: "High-Twist Short Story",
            tag: "Short · Sharp reversal"
          },
          {
            id: "comedy-brainhole",
            label: "Anti-Trope Brainhole",
            tag: "Long · Light comedic twist"
          }
        ],
        studiosHeading: "Zero-to-one creative studios",
        studios: [
          {
            view: "brainhole-studio" as WorkspaceMainView,
            icon: "sparkles" as const,
            title: "Brainhole Studio",
            desc: "Turn a rough trope or viral hook into fresh, anti-cliché story leads and save directly as a short book.",
            cta: "Spark ideas →"
          },
          {
            view: "imitation-writing" as WorkspaceMainView,
            icon: "wand" as const,
            title: "Imitation Studio",
            desc: "Break down a reference story's pacing and emotional curve, rebuild world & cast, and verify originality.",
            cta: "Decompose & adapt →"
          },
          {
            view: "character-theater" as WorkspaceMainView,
            icon: "user" as const,
            title: "Character Theater",
            desc: "Interview characters in first person or put rivals at one table to test dialogue chemistry before drafting.",
            cta: "Rehearse cast →"
          },
          {
            view: "story-studio" as WorkspaceMainView,
            icon: "outline" as const,
            title: "Story Graph & Outline",
            desc: "Map character & foreshadowing links, expand a 5-layer Snowflake outline, and check character prompts.",
            cta: "Open graph →"
          }
        ],
        recentHeading: "Continue recent works"
      }
    : {
        eyebrow: "WRITER 书案 · 本地优先创作工坊",
        title: "从一句灵感到一部完本作品",
        subtitle:
          "全部文稿以开放 Markdown 保存在本机；智能体每次改稿都会先生成对照差异，由你审阅确认后再落盘。",
        openAgent: "展开智能体共创栏",
        passportSignIn: "登录官网同步卡密与收藏",
        passportSignedIn: (username: string) => `官网已同步 · @${username}`,
        step1Title: "① 连接模型",
        step1Desc: "支持订阅账号免配 Key、本地模型或自定义接口",
        step1Action: "去连接 →",
        step2Title: "② 选骨架或导旧书",
        step2Desc: "套用网文节奏预设，或导入整本 TXT / 章节续写仿写",
        step3Title: "③ 写文团与专家市场",
        step3Desc: "内置通用写文团就绪，另含 76+ 免费开源写作专家一键执笔",
        step3Action: "逛专家市场 →",
        quickCreateTitle: "一键套用题材骨架新建作品",
        quickCreateDesc:
          "点选下方预设自动配好频道、题材与开篇节奏，填书名即可开写；也支持短篇、长篇、剧本、学术与剧本杀。",
        customCreateBtn: "自定义新建作品",
        presets: [
          {
            id: "fanqie-male-fast",
            label: "男频快节奏爽文",
            tag: "长篇 · 强钩子高频爽点"
          },
          {
            id: "jinjiang-female-romance",
            label: "女频情感拉扯",
            tag: "长篇 · 细腻人设与张力"
          },
          {
            id: "viral-short-twist",
            label: "强反转爆款短篇",
            tag: "短篇 · 开篇直入冲突"
          },
          {
            id: "comedy-brainhole",
            label: "反套路脑洞长篇",
            tag: "长篇 · 反差轻松不压抑"
          }
        ],
        studiosHeading: "从 0 到 1 创作工坊直达",
        studios: [
          {
            view: "brainhole-studio" as WorkspaceMainView,
            icon: "sparkles" as const,
            title: "脑洞工坊",
            desc: "还没有点子？输入一句参考导语或题材方向，批量裂变反套路新导语并一键建短篇。",
            cta: "去找灵感 →"
          },
          {
            view: "imitation-writing" as WorkspaceMainView,
            icon: "wand" as const,
            title: "仿写工坊",
            desc: "有喜欢的榜样作品？拆解情绪曲线与爽点结构，重塑世界观与人物，自带连续 7 字查重校验。",
            cta: "拆解换皮 →"
          },
          {
            view: "character-theater" as WorkspaceMainView,
            icon: "user" as const,
            title: "人物剧场",
            desc: "不确定角色怎么说话？用独白访谈、多角色对戏与圆桌推演把人设立稳，精彩台词直接沉淀。",
            cta: "试演角色 →"
          },
          {
            view: "story-studio" as WorkspaceMainView,
            icon: "outline" as const,
            title: "图谱与大纲",
            desc: "可视化梳理人物与未回收伏笔，用五层雪花法推演全书骨架，并诊断角色设定提示词。",
            cta: "梳理结构 →"
          }
        ],
        recentHeading: "继续最近创作"
      }
);

function openStudio(view: WorkspaceMainView): void {
  layoutStore.currentView = "workspace";
  layoutStore.workspaceMainView = view;
}

function openModelSetup(): void {
  layoutStore.settingsInitialCategory = "subscription-models";
  layoutStore.currentView = "settings";
}

function openRecentBook(title: string): void {
  layoutStore.leftCollapsed = false;
  requestAnimationFrame(() => {
    const row = [...document.querySelectorAll<HTMLElement>(".tree-row")].find(
      (node) => node.textContent?.includes(title)
    );
    row?.click();
  });
}
</script>

<template>
  <div class="launchpad-scroll transient-scrollbar">
    <div class="launchpad-shell">
      <header class="launchpad-hero">
        <div class="launchpad-eyebrow-row">
          <span class="launchpad-eyebrow">
            <AppIcon name="logo" :size="14" />
            {{ copy.eyebrow }}
          </span>
          <div class="launchpad-eyebrow-actions">
            <button
              type="button"
              class="launchpad-agent-pill"
              @click="openExpertMarketAuthDialog"
            >
              <AppIcon name="user" :size="14" />
              <span>{{
                expertMarketAccount
                  ? copy.passportSignedIn(expertMarketAccount.username)
                  : copy.passportSignIn
              }}</span>
            </button>
            <button
              v-if="rightPaneCollapsed"
              type="button"
              class="launchpad-agent-pill"
              @click="emit('toggleRight')"
            >
              <AppIcon name="message" :size="14" />
              <span>{{ copy.openAgent }}</span>
            </button>
          </div>
        </div>
        <h1 class="launchpad-title">{{ copy.title }}</h1>
        <p class="launchpad-subtitle">{{ copy.subtitle }}</p>
      </header>

      <section class="launchpad-steps" aria-label="Onboarding steps">
        <div class="launchpad-step">
          <div class="launchpad-step-head">
            <strong>{{ copy.step1Title }}</strong>
            <button
              type="button"
              class="launchpad-inline-link"
              @click="openModelSetup"
            >
              {{ copy.step1Action }}
            </button>
          </div>
          <p>{{ copy.step1Desc }}</p>
        </div>
        <div class="launchpad-step">
          <div class="launchpad-step-head">
            <strong>{{ copy.step2Title }}</strong>
          </div>
          <p>{{ copy.step2Desc }}</p>
        </div>
        <div class="launchpad-step">
          <div class="launchpad-step-head">
            <strong>{{ copy.step3Title }}</strong>
            <button
              type="button"
              class="launchpad-inline-link"
              @click="openStudio('marketplace')"
            >
              {{ copy.step3Action }}
            </button>
          </div>
          <p>{{ copy.step3Desc }}</p>
        </div>
      </section>

      <section class="launchpad-featured-card">
        <div class="launchpad-featured-head">
          <div>
            <h2>{{ copy.quickCreateTitle }}</h2>
            <p>{{ copy.quickCreateDesc }}</p>
          </div>
          <button
            type="button"
            class="dialog-primary-button launchpad-create-btn"
            @click="triggerCreateBookFromLaunchpad()"
          >
            <AppIcon name="plus" :size="15" />
            <span>{{ copy.customCreateBtn }}</span>
          </button>
        </div>
        <div class="launchpad-preset-grid">
          <button
            v-for="preset in copy.presets"
            :key="preset.id"
            type="button"
            class="launchpad-preset-card"
            @click="triggerCreateBookFromLaunchpad(preset.id)"
          >
            <strong>{{ preset.label }}</strong>
            <small>{{ preset.tag }}</small>
          </button>
        </div>
      </section>

      <section v-if="recentBooks.length" class="launchpad-section">
        <h3 class="launchpad-section-title">{{ copy.recentHeading }}</h3>
        <div class="launchpad-recent-list">
          <button
            v-for="book in recentBooks"
            :key="book.id"
            type="button"
            class="launchpad-recent-chip"
            @click="openRecentBook(book.title)"
          >
            <AppIcon name="book" :size="14" />
            <span class="launchpad-recent-name">{{ book.title }}</span>
            <span class="launchpad-recent-badge">{{ book.badge }}</span>
          </button>
        </div>
      </section>

      <section class="launchpad-section">
        <h3 class="launchpad-section-title">{{ copy.studiosHeading }}</h3>
        <div class="launchpad-studio-grid">
          <button
            v-for="studio in copy.studios"
            :key="studio.view"
            type="button"
            class="launchpad-studio-card"
            @click="openStudio(studio.view)"
          >
            <div class="launchpad-studio-top">
              <span class="launchpad-studio-icon" aria-hidden="true">
                <AppIcon :name="studio.icon" :size="17" />
              </span>
              <strong>{{ studio.title }}</strong>
              <span class="launchpad-studio-cta">{{ studio.cta }}</span>
            </div>
            <p>{{ studio.desc }}</p>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.launchpad-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: clamp(24px, 4vh, 44px) clamp(24px, 5vw, 64px) 48px;
  container-type: inline-size;
}

.launchpad-shell {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 880px;
  margin: 0 auto;
}

.launchpad-hero {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 4px;
}

.launchpad-eyebrow-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.launchpad-eyebrow-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.launchpad-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--accent);
  font-size: 0.714286rem;
  font-weight: 650;
  letter-spacing: 0.09em;
}

.launchpad-agent-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--theme-line);
  border-radius: 999px;
  background: var(--surface-raised);
  color: var(--text-secondary);
  font-size: 0.785714rem;
  font-weight: 540;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    color 140ms ease,
    border-color 140ms ease;
}

.launchpad-agent-pill:hover {
  border-color: color-mix(in srgb, var(--accent) 36%, var(--theme-line));
  background: var(--surface-hover);
  color: var(--text-primary);
}

.launchpad-title {
  color: var(--text-primary);
  font-family: var(--editor-font);
  font-size: clamp(1.5rem, 2.4vw, 1.928571rem);
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.28;
}

.launchpad-subtitle {
  max-width: 680px;
  color: var(--text-secondary);
  font-size: 0.928571rem;
  line-height: 1.6;
}

.launchpad-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.launchpad-step {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 11px 14px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 11px;
  background: var(--surface-raised);
}

.launchpad-step-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.launchpad-step-head strong {
  color: var(--text-primary);
  font-size: 0.857143rem;
  font-weight: 620;
}

.launchpad-step p {
  color: var(--text-tertiary);
  font-size: 0.785714rem;
  line-height: 1.45;
}

.launchpad-inline-link {
  padding: 0;
  background: transparent;
  color: var(--accent);
  font-size: 0.785714rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.launchpad-inline-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.launchpad-featured-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--theme-line));
  border-radius: 13px;
  background: color-mix(in srgb, var(--accent) 4%, var(--surface-raised));
}

.launchpad-featured-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.launchpad-featured-head > div {
  flex: 1 1 320px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.launchpad-featured-head h2 {
  color: var(--text-primary);
  font-size: 1.071429rem;
  font-weight: 640;
}

.launchpad-featured-head p {
  color: var(--text-secondary);
  font-size: 0.857143rem;
  line-height: 1.55;
}

.launchpad-create-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.launchpad-preset-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 9px;
}

.launchpad-preset-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 10px 12px;
  border: 1px solid var(--theme-line);
  border-radius: 10px;
  background: var(--surface-main);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    transform 140ms ease;
}

.launchpad-preset-card:hover {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--theme-line));
  background: var(--surface-hover);
}

.launchpad-preset-card strong {
  color: var(--text-primary);
  font-size: 0.857143rem;
  font-weight: 610;
  line-height: 1.35;
}

.launchpad-preset-card small {
  color: var(--text-tertiary);
  font-size: 0.75rem;
  line-height: 1.35;
}

.launchpad-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.launchpad-section-title {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.821429rem;
  font-weight: 640;
  letter-spacing: 0.02em;
}

.launchpad-recent-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.launchpad-recent-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 34px;
  max-width: 260px;
  padding: 0 11px;
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  background: var(--surface-raised);
  color: var(--text-primary);
  font-size: 0.857143rem;
  cursor: pointer;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}

.launchpad-recent-chip:hover {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--theme-line));
  background: var(--surface-hover);
}

.launchpad-recent-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 560;
}

.launchpad-recent-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--text-tertiary);
  font-size: 0.678571rem;
}

.launchpad-studio-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.launchpad-studio-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 7px;
  padding: 14px 16px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 12px;
  background: var(--surface-raised);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease;
}

.launchpad-studio-card:hover {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--theme-line));
  background: color-mix(
    in srgb,
    var(--surface-hover) 55%,
    var(--surface-raised)
  );
}

.launchpad-studio-top {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.launchpad-studio-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
}

.launchpad-studio-top strong {
  flex: 1;
  min-width: 0;
  color: var(--text-primary);
  font-size: 0.964286rem;
  font-weight: 620;
}

.launchpad-studio-cta {
  flex-shrink: 0;
  color: var(--accent);
  font-size: 0.785714rem;
  font-weight: 580;
}

.launchpad-studio-card p {
  color: var(--text-secondary);
  font-size: 0.821429rem;
  line-height: 1.55;
}

@container (max-width: 720px) {
  .launchpad-steps {
    grid-template-columns: 1fr;
  }

  .launchpad-preset-grid,
  .launchpad-studio-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (max-width: 480px) {
  .launchpad-preset-grid,
  .launchpad-studio-grid {
    grid-template-columns: 1fr;
  }
}
</style>
