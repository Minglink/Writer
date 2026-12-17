<script setup lang="ts">
import { computed, ref } from "vue";
import {
  EXPERT_STAGE_LABELS,
  EXPERT_WORKSPACE_LABELS
} from "../../shared/contracts";
import { apiFetch } from "../api";
import { navigateTo } from "../router";
import { useMarketStore } from "../stores/marketStore";
import { triggerBrowserDownload } from "../utils/download";

const store = useMarketStore();

type StageTab =
  | "desk-home"
  | "long-notes"
  | "ai-audit"
  | "studios"
  | "diff-guard"
  | "night-desk";

type StudioSubtab = "brainhole" | "imitation" | "theater" | "graph";

const activeStage = ref<StageTab>("desk-home");
const activeStudio = ref<StudioSubtab>("brainhole");
const diffAccepted = ref<"pending" | "accepted" | "rejected">("pending");

const STUDIO_ITEMS: Record<
  StudioSubtab,
  { label: string; image: string; desc: string }
> = {
  brainhole: {
    label: "脑洞工坊",
    image: "/showcase/v020-brainhole-studio.png",
    desc: "输入一句参考导语或题材方向，支持「参考导语裂变 / 反套路设定破局 / 已有雏形加码反转」，看中即可一键新建作品。"
  },
  imitation: {
    label: "仿写工坊",
    image: "/showcase/v020-imitation-studio.png",
    desc: "拆解榜样作品的情绪曲线、冲突张力与文风指纹，重塑世界观与人物关系，内置连续 7 字查重与连续 2 句防雷同校验。"
  },
  theater: {
    label: "人物剧场",
    image: "/showcase/v020-character-theater.png",
    desc: "支持独白访谈、角色扮演、冲突小剧场与酒馆圆桌推演，可同步呈现人物内心潜台词并将精彩台词直接沉淀入书。"
  },
  graph: {
    label: "图谱与大纲",
    image: "/showcase/v020-story-graph.png",
    desc: "可视化梳理人物关系连线与未回收伏笔节点，配合五层雪花法由浅入深推演全书骨架，并自动诊断角色设定冲突。"
  }
};

const STAGE_META: Record<
  StageTab,
  {
    code: string;
    label: string;
    windowTitle: string;
    caption: string;
    image?: string;
  }
> = {
  "desk-home": {
    code: "01",
    label: "宣纸书案与 11 项工具台",
    windowTitle: "Writer v0.2.6 — 书案 · 从一句灵感到一部完本作品",
    caption:
      "开箱默认展开「灵感与工坊 / 拆书与精修 / 资源与同步」全部 11 项创作能力，配备 3 步开箱引导与男频爽文、女频拉扯、爆款短篇、反套路脑洞一键开书骨架。",
    image: "/showcase/v020-home-light.png"
  },
  "long-notes": {
    code: "02",
    label: "长篇精修与三层记忆",
    windowTitle:
      "Writer v0.2.6 — 雾海残灯录 · 第一章（章卡 / 正文 / 接续包 / 笔记与记忆）",
    caption:
      "顶部联动切换「章卡 · 正文 · 章末状态 · 下一章接续包」，内嵌本章笔记、本章记忆与本书记忆（AGENTS.md）三层记忆抽屉。",
    image: "/showcase/v020-editor-notes.png"
  },
  "ai-audit": {
    code: "03",
    label: "成稿体检 · 去 AI 味",
    windowTitle: "Writer v0.2.6 — 成稿体检（AI 味指数与高频微表情套话标亮）",
    caption:
      "本地即时扫描「嘴角勾起一抹」「总而言之」等高频 AI 套话、敏感词与个人禁用词，原文精准标亮并给出具体动作替词一键替换。",
    image: "/showcase/v020-editor-audit.png"
  },
  studios: {
    code: "04",
    label: "四大灵感与结构工坊",
    windowTitle: "Writer v0.2.6 — 脑洞工坊 · 仿写工坊 · 人物剧场 · 图谱与大纲",
    caption:
      "点击上方子页签实时预览四座内置创作工坊实机画面：从开书找脑洞、拆范文换皮、试演角色对白到伏笔关系图谱全链路闭环。"
  },
  "diff-guard": {
    code: "05",
    label: "Diff 审阅门与守恒锁",
    windowTitle: "Writer v0.2.6 — 智能体改稿对照差异审阅（先审后存原子落盘）",
    caption:
      "智能体每次改稿均先生成红绿对照差异，底层数字守恒锁自动核对时刻、银两与物资锚点不被顺手误删，由你审阅确认后再落盘。"
  },
  "night-desk": {
    code: "06",
    label: "炭黑护眼夜间书案",
    windowTitle: "Writer v0.2.6 — 深色炭黑书案主题（长夜码字低反差调校）",
    caption:
      "告别刺眼纯白与死黑对比，温暖宣纸昼与沉稳炭黑夜双主题无缝切换，盯屏日更万字依旧温润舒适。",
    image: "/showcase/v020-home-dark.png"
  }
};

const currentMeta = computed(() => STAGE_META[activeStage.value]);

async function triggerLatestDownload(): Promise<void> {
  const rel = store.latestRelease;
  if (!rel || !rel.winX64Url) {
    navigateTo("/download");
    return;
  }
  triggerBrowserDownload(rel.winX64Url);
  try {
    const res = await apiFetch<{ release: typeof rel }>(
      `/api/v1/releases/${encodeURIComponent(rel.id)}/download`,
      { method: "POST" }
    );
    store.latestRelease = res.release;
  } catch {
    // Non-blocking download counter.
  }
}
</script>

<template>
  <main class="editorial-rail flagship-home">
    <!-- Chapter 00: Grand Editorial Hero -->
    <section class="hero-folio">
      <div class="hero-top-kicker">
        <span class="seal-badge">作家 · WRITER OFFICIAL</span>
        <span class="mono-code kicker-divider">/</span>
        <span class="mono-code kicker-meta">
          LOCAL-FIRST MARKDOWN · 6-ROLE WRITERS' ROOM · CLOUD EXPERT ATELIER
        </span>
      </div>

      <h1 class="serif-heading hero-display">
        不替你喧宾夺主，<br />
        只陪你稳驭百万字连载的<span class="cinnabar-em">每一处伏笔。</span>
      </h1>

      <p class="hero-lead">
        <strong>《作家 · Writer》</strong>
        是一套专为长篇网文作家与严肃创作者锻造的桌面级 AI
        写作工程台。你的每一章手稿皆以纯净
        <code class="mono-code">UTF-8 Markdown</code>
        留在本机硬盘；而全网名家打磨的独门技法，则通过<strong>「专家市场」</strong>在云端安全过流助阵——既守住创作者秘技绝不外泄，又让每一次动笔皆经红绿
        Diff 审阅由你亲自拍板。
      </p>

      <div class="hero-actions">
        <button
          type="button"
          class="btn-ink btn-hero-primary"
          @click="triggerLatestDownload"
        >
          <span>
            下载作家客户端
            {{ store.latestRelease ? `v${store.latestRelease.version}` : "" }}
          </span>
          <small class="mono-code btn-sub">Windows x64</small>
        </button>

        <button
          type="button"
          class="btn-ghost btn-hero-secondary"
          @click="navigateTo('/market')"
        >
          步入专家市场 →
        </button>

        <button
          type="button"
          class="text-action-link"
          @click="navigateTo('/download')"
        >
          Android 手机版与全部版本
        </button>
      </div>

      <dl class="hero-metrics">
        <div>
          <dt class="mono-code">ARCHITECTURE</dt>
          <dd>Electron 五进程安全隔离</dd>
        </div>
        <div>
          <dt class="mono-code">MEMORY ENGINE</dt>
          <dd>限知防剧透 · 倒金字塔接续包</dd>
        </div>
        <div>
          <dt class="mono-code">MODEL ACCESS</dt>
          <dd>9 大订阅直连 + 全协议 BYOK</dd>
        </div>
        <div>
          <dt class="mono-code">EXPERT ATELIER</dt>
          <dd>AES-256 秘技云端过流零泄露</dd>
        </div>
      </dl>
    </section>

    <!-- Chapter 01: Interactive Workbench Stage -->
    <div class="chapter-divider">
      <span>01 / WORKBENCH EXHIBITION</span>
      <span
        >Writer v{{
          store.latestRelease?.version || "0.2.6"
        }}
        六维实机工作台展演</span
      >
    </div>

    <section class="stage-section">
      <div class="stage-tabs" role="tablist" aria-label="工作台能力切换">
        <button
          v-for="(meta, key) in STAGE_META"
          :key="key"
          type="button"
          role="tab"
          :aria-selected="activeStage === key"
          class="stage-tab-btn"
          :class="{ active: activeStage === key }"
          @click="activeStage = key"
        >
          <span class="mono-code tab-code">{{ meta.code }}</span>
          <span>{{ meta.label }}</span>
        </button>
      </div>

      <div class="window-frame paper-card">
        <div class="window-titlebar">
          <div class="window-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div class="window-title mono-code">
            {{ currentMeta.windowTitle }}
          </div>
          <div class="window-badge mono-code">WRITER ENGINE</div>
        </div>

        <div v-if="activeStage === 'diff-guard'" class="interactive-diff-demo">
          <div class="diff-demo-header">
            <div>
              <span class="seal-badge">实时交互演示 · 数字锚点守恒门禁</span>
              <h3 class="serif-heading">
                当智能体润色正文时，如何防止误删关键时间与银两设定？
              </h3>
            </div>
            <div class="diff-status-box">
              <span
                v-if="diffAccepted === 'pending'"
                class="status-pill is-warn"
              >
                待作家审阅拍板
              </span>
              <span
                v-else-if="diffAccepted === 'accepted'"
                class="status-pill is-ok"
              >
                已通过 Core 原子版本锁落盘
              </span>
              <span v-else class="status-pill is-danger">
                已驳回提案 · 原稿纹丝不动
              </span>
            </div>
          </div>

          <div class="diff-columns">
            <div class="diff-card is-deleted">
              <span class="diff-label mono-code"
                >- 选区原稿（去除 AI 腔前）</span
              >
              <p>
                子时三刻（<mark>23:45</mark>），林渊摸了摸怀里仅剩的
                <mark>五十两碎银</mark
                >，眼中闪过一丝不易察觉的凝重，心中暗想这不仅意味着退路断绝，空气仿佛都凝固了。
              </p>
            </div>
            <div class="diff-card is-added">
              <span class="diff-label mono-code"
                >+ 智能体精修提案（守恒锁校验通过）</span
              >
              <p>
                更鼓刚敲过<mark>二十三点四十五分</mark>。林渊隔着湿透的棉襟按住那包<mark>五十两碎银</mark>，棱角硌进掌心，指节寸寸收紧，再没往城门方向多看一眼。
              </p>
            </div>
          </div>

          <div class="guard-check-strip mono-code">
            <span>✓ 时刻锚点等价放行 (23:45 == 二十三点四十五分)</span>
            <span>✓ 银两数量守恒 (五十两碎银)</span>
            <span>✓ 引号闭合门禁通过</span>
          </div>

          <div class="diff-demo-actions">
            <button
              type="button"
              class="btn-ink"
              @click="diffAccepted = 'accepted'"
            >
              接受 Diff 提案并原子落盘
            </button>
            <button
              type="button"
              class="btn-ghost"
              @click="diffAccepted = 'rejected'"
            >
              驳回修改保留原稿
            </button>
            <button
              v-if="diffAccepted !== 'pending'"
              type="button"
              class="text-action-link"
              @click="diffAccepted = 'pending'"
            >
              重置演示状态
            </button>
          </div>
        </div>

        <div v-else-if="activeStage === 'studios'" class="studios-stage-wrap">
          <div class="studio-subbar">
            <div class="studio-pills">
              <button
                v-for="(st, stKey) in STUDIO_ITEMS"
                :key="stKey"
                type="button"
                :class="{ active: activeStudio === stKey }"
                @click="activeStudio = stKey"
              >
                {{ st.label }}
              </button>
            </div>
            <span class="studio-subdesc">{{
              STUDIO_ITEMS[activeStudio].desc
            }}</span>
          </div>
          <div class="window-screenshot-wrap">
            <img
              :src="STUDIO_ITEMS[activeStudio].image"
              :alt="STUDIO_ITEMS[activeStudio].label"
              class="window-screenshot"
            />
          </div>
        </div>

        <div v-else class="window-screenshot-wrap">
          <img
            :src="currentMeta.image"
            :alt="currentMeta.label"
            class="window-screenshot"
          />
        </div>

        <footer class="window-caption">
          <span class="mono-code">FIG. {{ currentMeta.code }}</span>
          <p>{{ currentMeta.caption }}</p>
        </footer>
      </div>
    </section>

    <!-- Chapter 02: Asymmetric Editorial Bento Grid -->
    <div class="chapter-divider">
      <span>02 / CRAFT INFRASTRUCTURE</span>
      <span>专为长篇连载锻造的四重工程底座</span>
    </div>

    <section class="bento-section">
      <div class="bento-grid">
        <article class="paper-card bento-tile span-7">
          <div class="tile-top">
            <span class="mono-code tile-index">02.A / SPOILER FIREWALL</span>
            <span class="seal-badge">告别连载吃书</span>
          </div>
          <h2 class="serif-heading">百万字连续性账本与「限知视角防火墙」</h2>
          <p>
            站在第 80 章回改第 18 章铺垫时，取证引擎自动按第 18
            章时间线严格截断后文真相，彻底杜绝 AI 开“上帝视角”提前写破底牌；配合
            <code class="mono-code">&lt;=1,000</code>
            字倒金字塔下一章接续包，跨卷暗线永不遗失。
          </p>
          <div class="pipeline-graphic">
            <img
              src="/showcase/agent-pipeline.svg"
              alt="百万字网文连载防吃书与共创管线"
            />
          </div>
        </article>

        <article class="paper-card bento-tile span-5">
          <div class="tile-top">
            <span class="mono-code tile-index">02.B / FIVE GENRES</span>
            <span class="brass-badge">一键开书骨架</span>
          </div>
          <h2 class="serif-heading">五大创作空间与快速开书预设</h2>
          <p>
            原生内置<strong>短篇、剧本、长篇、学术写作、剧本杀</strong>五套独立工程结构，配备番茄男频爽文、晋江情感拉扯、爆款反转短篇与反套路脑洞预设，自动生成本书专属
            <code class="mono-code">AGENTS.md</code>。
          </p>
          <img
            src="/showcase/v020-create-dialog.png"
            alt="Writer 五大创作空间与新手快速开书预设实机截图"
            class="tile-thumb"
          />
        </article>

        <article class="paper-card bento-tile span-5">
          <div class="tile-top">
            <span class="mono-code tile-index">02.C / LOCAL SOVEREIGNTY</span>
            <span class="ink-tag">纯文本永不过时</span>
          </div>
          <h2 class="serif-heading">100% 本地优先资产主权</h2>
          <p>
            作品在硬盘上就是干干净净的
            <code class="mono-code">writer.json</code> + 标准
            <code class="mono-code">UTF-8 Markdown</code>
            文件夹。不绑架私有格式，随时可用 Git、网盘或资源管理器备份；API
            密钥经系统级 <code class="mono-code">SafeStorage</code> 加密隔离。
          </p>
          <pre class="mono-code folder-tree">
my-novel/
├── writer.json          # 作品清单与乐观锁版本
├── AGENTS.md            # 赛道红线与连载总纲
├── worldbuilding/       # 七维世界观与势力账本
└── chapters/            # 章卡 · 正文 · 接续包</pre>
        </article>

        <article class="paper-card bento-tile span-7 is-atelier-highlight">
          <div class="tile-top">
            <span class="mono-code tile-index"
              >02.D / CLOUD EXPERT ATELIER</span
            >
            <span class="seal-badge">软件 × 官网核心联动</span>
          </div>
          <h2 class="serif-heading">为什么《作家》内置了云端「专家市场」？</h2>
          <p>
            写好小说的灵魂在于名家千锤百炼的<strong
              >创作专家（Skill 秘技）</strong
            >。在《作家》官网生态中，开源写作技能与创作者独家秘卷并行共荣：
          </p>
          <ul class="atelier-points">
            <li>
              <strong>开源免费技能免卡直用，完整保留署名与协议：</strong
              >收录来自 MIT、Apache-2.0
              等宽松开源仓库的精选写作技能，写手无需卡密即可在网页试笔台与客户端零门槛调用。
            </li>
            <li>
              <strong>创作者加密入藏，自主制卡变现：</strong>上传独门
              <code class="mono-code">SKILL.md</code>，服务端 AES-256-GCM
              加密存储；一键铸造永久买断卡或周期月卡自由售卖，平台零抽成，写手持卡云端内存装配、秘技零字节落地。
            </li>
          </ul>
          <div class="tile-cta-row">
            <button
              type="button"
              class="btn-ink"
              @click="navigateTo('/market')"
            >
              浏览全部云端创作专家
            </button>
            <button
              type="button"
              class="btn-ghost"
              @click="
                navigateTo(
                  store.user ? '/workspace' : '/register?redirect=/workspace'
                )
              "
            >
              免费注册入驻并批量制卡
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- Chapter 03: Curated Featured Experts -->
    <div class="chapter-divider">
      <span>03 / CURATED MONOGRAPHS</span>
      <span>站长精选 · 云端创作专家名录</span>
    </div>

    <section class="featured-section">
      <div class="featured-head">
        <div>
          <h2 class="serif-heading">名家秘卷陈列席</h2>
          <p>
            每一席专家均附实测改稿前后对照卷，开源免费专家免卡密即可直接在线试笔，付费专家亦支持凭卡试笔或接入《作家》桌面端长期执笔。
          </p>
        </div>
        <button type="button" class="btn-ghost" @click="navigateTo('/market')">
          进入专家市场检索全部 →
        </button>
      </div>

      <div
        v-if="store.featuredExperts.length === 0"
        class="paper-card monograph-empty"
      >
        <div>
          <span class="seal-badge">真实创作者生态</span>
          <h3 class="serif-heading">名家秘卷虚席以待</h3>
          <p>
            当前暂无公开上架的精选创作专家。注册登录进入「个人书房」，即可上传您的独家
            <code class="mono-code">SKILL.md</code>
            秘卷、开启 AES-256 加密托管并自主铸造授权卡密。
          </p>
        </div>
        <div class="monograph-empty-actions">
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
            入驻个人书房发布专家
          </button>
          <button
            type="button"
            class="btn-ghost"
            @click="navigateTo('/market')"
          >
            浏览专家市场
          </button>
        </div>
      </div>

      <div v-else class="monograph-grid">
        <article
          v-for="(item, idx) in store.featuredExperts.slice(0, 3)"
          :key="item.id"
          class="paper-card monograph-card"
          @click="navigateTo(`/experts/${encodeURIComponent(item.slug)}`)"
        >
          <div class="monograph-top">
            <span class="mono-code plate-no"> PLATE 0{{ idx + 1 }} </span>
            <span
              class="status-pill"
              :class="item.isFree ? 'is-ok' : 'is-warn'"
            >
              {{ item.isFree ? "免费开源" : "卡密授权" }}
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
          </div>

          <h3 class="serif-heading">{{ item.title }}</h3>
          <p>{{ item.tagline }}</p>

          <div class="monograph-foot">
            <span>
              {{
                item.isFree && item.sourceAuthor
                  ? `原作：${item.sourceAuthor}`
                  : `主理人：${item.authorName}`
              }}
            </span>
            <span class="mono-code">
              {{ item.isFree ? "免卡密" : `${item.activationCount} 席` }} ·
              {{ item.runCount }} 次执笔
            </span>
          </div>
        </article>
      </div>
    </section>

    <!-- Chapter 04: Industrial Five-Process Architecture -->
    <div class="chapter-divider">
      <span>04 / SYSTEM ARCHITECTURE</span>
      <span>Electron 五进程安全隔离 × DeepSeek Harness 内核</span>
    </div>

    <section class="arch-section">
      <div class="arch-intro">
        <h2 class="serif-heading">
          拒绝网页套壳，以工业级进程边界守护长篇工程
        </h2>
        <p>
          渲染界面通过编译期边界门禁（<code class="mono-code"
            >lint:boundary</code
          >），零 Node、零数据库、零明文密钥暴露；唯一存储写入者 Core Utility
          以临时文件原子重命名配合版本乐观锁落盘，断电亦不损毁半页手稿。
        </p>
      </div>

      <div class="paper-card arch-diagram-box">
        <img
          src="/showcase/system-architecture.svg"
          alt="作家 Writer 五进程安全隔离架构图"
        />
      </div>

      <div class="closing-banner paper-card">
        <div>
          <span class="seal-badge">开启你的下一部百万字代表作</span>
          <h2 class="serif-heading">
            现在安装《作家 · Writer》，或将你的独门技法铸为云端专家
          </h2>
          <p>
            支持 Windows 10 / 11 (x64) 桌面端与 Android
            手机版协同，内置一键在线检查更新。
          </p>
        </div>
        <div class="closing-btns">
          <button type="button" class="btn-ink" @click="triggerLatestDownload">
            立即下载客户端
            {{ store.latestRelease ? `v${store.latestRelease.version}` : "" }}
          </button>
          <button
            type="button"
            class="btn-ghost"
            @click="navigateTo(store.user ? '/workspace' : '/register')"
          >
            {{ store.user ? "进入我的个人书房" : "免费注册作家账号" }}
          </button>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.studio-subbar {
  padding: 12px 18px;
  background: var(--paper-card);
  border-bottom: 1px solid var(--line-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.studio-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.studio-pills button {
  padding: 5px 13px;
  border-radius: 999px;
  border: 1px solid var(--line-border);
  background: var(--paper-muted);
  color: var(--ink-secondary);
  font-size: 13px;
  cursor: pointer;
}

.studio-pills button.active {
  background: var(--cinnabar);
  border-color: var(--cinnabar);
  color: #fffaf5;
  font-weight: 600;
}

.studio-subdesc {
  font-size: 13px;
  color: var(--ink-secondary);
}
.flagship-home {
  padding-bottom: 64px;
}

.hero-folio {
  padding: clamp(42px, 6vw, 76px) clamp(18px, 4vw, 44px) 48px;
}

.hero-top-kicker {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 22px;
}

.kicker-divider,
.kicker-meta {
  font-size: 11.5px;
  letter-spacing: 0.07em;
  color: var(--ink-tertiary);
}

.hero-display {
  margin: 0 0 22px;
  font-size: clamp(32px, 4.5vw, 54px);
  line-height: 1.18;
  max-width: 920px;
}

.cinnabar-em {
  color: var(--cinnabar);
}

.hero-lead {
  margin: 0 0 30px;
  max-width: 780px;
  font-size: 16.5px;
  line-height: 1.8;
  color: var(--ink-secondary);
}

.hero-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 42px;
}

.btn-hero-primary {
  min-height: 46px;
  padding: 10px 22px;
  font-size: 15px;
  gap: 10px;
}

.btn-sub {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.14);
  font-size: 11.5px;
}

[data-theme="night"] .btn-sub {
  background: rgba(0, 0, 0, 0.14);
}

.btn-hero-secondary {
  min-height: 46px;
  padding: 10px 20px;
  font-size: 15px;
}

.text-action-link {
  border: 0;
  background: transparent;
  color: var(--ink-secondary);
  font-size: 14px;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}

.text-action-link:hover {
  color: var(--cinnabar);
}

.hero-metrics {
  margin: 0;
  padding-top: 24px;
  border-top: 1px solid var(--line-border);
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 18px;
}

.hero-metrics dt {
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--ink-tertiary);
  margin-bottom: 4px;
}

.hero-metrics dd {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-primary);
}

/* Stage Section */
.stage-section {
  padding: 28px clamp(18px, 4vw, 44px) 48px;
}

.stage-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.stage-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 7px;
  border: 1px solid var(--line-border);
  background: var(--paper-card);
  color: var(--ink-secondary);
  font-size: 13.5px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.stage-tab-btn:hover {
  background: var(--paper-hover);
  color: var(--ink-primary);
}

.stage-tab-btn.active {
  background: var(--btn-solid-bg);
  color: var(--btn-solid-fg);
  border-color: var(--btn-solid-bg);
}

.tab-code {
  font-size: 11px;
  opacity: 0.72;
}

.window-frame {
  overflow: hidden;
  box-shadow: var(--shadow-float);
}

.window-titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  background: var(--paper-muted);
  border-bottom: 1px solid var(--line-border);
}

.window-dots {
  display: flex;
  gap: 6px;
}

.window-dots span {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid var(--line-border);
  background: var(--paper-card);
}

.window-title {
  font-size: 12px;
  color: var(--ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.window-badge {
  font-size: 10.5px;
  color: var(--ink-tertiary);
}

.window-screenshot-wrap {
  background: var(--paper-bg);
  line-height: 0;
}

.window-screenshot {
  width: 100%;
  height: auto;
  display: block;
}

.interactive-diff-demo {
  padding: 28px 30px;
  background: var(--paper-card);
}

.diff-demo-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
}

.diff-demo-header h3 {
  margin: 8px 0 0;
  font-size: 20px;
}

.diff-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 14px;
}

.diff-card {
  padding: 16px 18px;
  border-radius: 8px;
  border: 1px solid var(--line-border);
  font-family: var(--font-serif);
  font-size: 14.5px;
  line-height: 1.85;
}

.diff-card p {
  margin: 8px 0 0;
}

.diff-card.is-deleted {
  background: color-mix(in srgb, var(--cinnabar) 6%, var(--paper-bg));
  border-color: color-mix(in srgb, var(--cinnabar) 32%, var(--line-border));
}

.diff-card.is-added {
  background: color-mix(in srgb, var(--jade-ok) 7%, var(--paper-bg));
  border-color: color-mix(in srgb, var(--jade-ok) 35%, var(--line-border));
}

.diff-card mark {
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--brass-soft);
  color: inherit;
  font-weight: 600;
}

.diff-label {
  font-size: 11.5px;
  color: var(--ink-secondary);
}

.guard-check-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  padding: 10px 14px;
  border-radius: 6px;
  background: var(--paper-muted);
  color: var(--jade-ok);
  font-size: 12px;
  margin-bottom: 18px;
}

.diff-demo-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.window-caption {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  border-top: 1px solid var(--line-soft);
  background: var(--paper-card);
  font-size: 13px;
  color: var(--ink-secondary);
}

.window-caption span {
  color: var(--cinnabar);
  font-weight: 600;
  flex-shrink: 0;
}

.window-caption p {
  margin: 0;
}

/* Bento Grid */
.bento-section {
  padding: 32px clamp(18px, 4vw, 44px) 48px;
}

.bento-grid {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  gap: 18px;
}

.bento-tile {
  padding: 26px 28px;
  display: flex;
  flex-direction: column;
}

.span-7 {
  grid-column: span 7;
}

.span-5 {
  grid-column: span 5;
}

.tile-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 14px;
}

.tile-index {
  font-size: 11.5px;
  color: var(--ink-tertiary);
}

.bento-tile h2 {
  margin: 0 0 10px;
  font-size: 21px;
  line-height: 1.35;
}

.bento-tile p {
  margin: 0 0 16px;
  color: var(--ink-secondary);
  font-size: 14.2px;
  line-height: 1.72;
}

.pipeline-graphic {
  margin-top: auto;
  padding: 12px;
  border-radius: 8px;
  background: var(--paper-bg);
  border: 1px solid var(--line-soft);
}

.pipeline-graphic img,
.tile-thumb {
  width: 100%;
  height: auto;
  display: block;
  border-radius: 6px;
}

.tile-thumb {
  margin-top: auto;
  border: 1px solid var(--line-border);
}

.folder-tree {
  margin: auto 0 0;
  padding: 14px 16px;
  border-radius: 8px;
  background: var(--paper-muted);
  border: 1px solid var(--line-soft);
  font-size: 12.5px;
  line-height: 1.65;
  overflow-x: auto;
}

.is-atelier-highlight {
  border-color: color-mix(in srgb, var(--cinnabar) 35%, var(--line-border));
}

.atelier-points {
  margin: 0 0 20px;
  padding-left: 18px;
  color: var(--ink-secondary);
  font-size: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tile-cta-row {
  margin-top: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

/* Featured Section */
.featured-section {
  padding: 32px clamp(18px, 4vw, 44px) 48px;
}

.featured-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 20px;
}

.featured-head h2 {
  margin: 0 0 4px;
  font-size: 24px;
}

.featured-head p {
  margin: 0;
  color: var(--ink-secondary);
  font-size: 14px;
}

.monograph-empty {
  padding: 28px 32px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;
}

.monograph-empty h3 {
  margin: 10px 0 6px;
  font-size: 20px;
}

.monograph-empty p {
  margin: 0;
  max-width: 680px;
  font-size: 14px;
  color: var(--ink-secondary);
  line-height: 1.7;
}

.monograph-empty-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.monograph-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
}

.monograph-card {
  padding: 22px 24px;
  display: flex;
  flex-direction: column;
  cursor: pointer;
  transition:
    transform 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.monograph-card:hover {
  transform: translateY(-2px);
  border-color: var(--cinnabar);
  box-shadow: var(--shadow-float);
}

.monograph-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.plate-no {
  font-size: 11px;
  color: var(--ink-tertiary);
  margin-right: auto;
}

.monograph-card h3 {
  margin: 0 0 8px;
  font-size: 19px;
}

.monograph-card p {
  margin: 0 0 18px;
  font-size: 13.8px;
  color: var(--ink-secondary);
  flex: 1;
}

.monograph-foot {
  padding-top: 12px;
  border-top: 1px solid var(--line-soft);
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
  color: var(--ink-tertiary);
}

/* Arch Section */
.arch-section {
  padding: 32px clamp(18px, 4vw, 44px) 0;
}

.arch-intro {
  max-width: 760px;
  margin-bottom: 20px;
}

.arch-intro h2 {
  margin: 0 0 8px;
  font-size: 24px;
}

.arch-intro p {
  margin: 0;
  color: var(--ink-secondary);
  font-size: 14.5px;
}

.arch-diagram-box {
  padding: 20px;
  margin-bottom: 32px;
}

.arch-diagram-box img {
  width: 100%;
  height: auto;
  display: block;
}

.closing-banner {
  padding: 30px 34px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;
  border-color: color-mix(in srgb, var(--cinnabar) 35%, var(--line-border));
}

.closing-banner h2 {
  margin: 10px 0 6px;
  font-size: 22px;
}

.closing-banner p {
  margin: 0;
  color: var(--ink-secondary);
  font-size: 14px;
}

.closing-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

@media (max-width: 980px) {
  .hero-metrics {
    grid-template-columns: repeat(2, 1fr);
  }
  .span-7,
  .span-5 {
    grid-column: span 12;
  }
  .monograph-grid,
  .diff-columns {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .hero-metrics {
    grid-template-columns: 1fr;
  }
}
</style>
