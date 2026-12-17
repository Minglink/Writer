<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS,
  PUBLISH_ASSISTANT_DEFAULT_SCHEDULE,
  type PublishBookSummary,
  type PublishChapterSource,
  type PublishCleanOptions,
  type PublishLedgerEntry,
  type PublishPlatformAdapter,
  type PublishPortalInspectResult,
  type PublishPreflightItem,
  type PublishRunState,
  type PublishScheduleConfig,
  type PublishWarningCode
} from "@writer/contracts/renderer";
import { locale } from "../../i18n";
import { getPublishAssistantCopy } from "./publishAssistantCopy";
import "./publish-assistant.css";

type ActiveTab = "publish" | "ledger" | "platforms";

const copy = computed(() =>
  getPublishAssistantCopy(locale.value.startsWith("en"))
);

const activeTab = ref<ActiveTab>("publish");
const platforms = ref<PublishPlatformAdapter[]>([]);
const selectedPlatformId = ref("fanqie");
const books = ref<PublishBookSummary[]>([]);
const selectedBookId = ref("");
const chapters = ref<PublishChapterSource[]>([]);
const selectedChapterIds = ref<string[]>([]);
const preflightItems = ref<PublishPreflightItem[]>([]);
const expandedPreviewId = ref<string | null>(null);
const ledgerEntries = ref<PublishLedgerEntry[]>([]);
const runState = ref<PublishRunState | null>(null);
const inspectResult = ref<PublishPortalInspectResult | null>(null);

const cleanOptions = ref<PublishCleanOptions>({
  ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS
});
const scheduleConfig = ref<PublishScheduleConfig>({
  ...PUBLISH_ASSISTANT_DEFAULT_SCHEDULE,
  startDate: new Date().toISOString().slice(0, 10)
});
const dailySlotsInput = ref("08:00, 20:00");
const minDelaySec = ref(3);
const maxDelaySec = ref(6);

const busy = ref(false);
const notice = ref<{
  kind: "info" | "success" | "warning" | "danger";
  text: string;
} | null>(null);

const editingAdapter = ref<PublishPlatformAdapter | null>(null);
const pauseIndicatorsText = ref("");
const loginHintsText = ref("");

let pollTimer: ReturnType<typeof setInterval> | null = null;

function api() {
  return window.writer?.publishAssistant;
}

const currentPlatform = computed(
  () =>
    platforms.value.find((item) => item.id === selectedPlatformId.value) ??
    platforms.value[0] ??
    null
);

const currentBook = computed(
  () => books.value.find((item) => item.id === selectedBookId.value) ?? null
);

function parseDailySlots(): string[] {
  const parts = dailySlotsInput.value
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{2}:\d{2}$/.test(s));
  return parts.length > 0 ? parts : ["08:00", "20:00"];
}

function buildSchedulePayload(): PublishScheduleConfig {
  return {
    mode: scheduleConfig.value.mode,
    startDate: scheduleConfig.value.startDate,
    dailySlots: parseDailySlots(),
    minDelayMs: Math.max(1, minDelaySec.value) * 1000,
    maxDelayMs: Math.max(minDelaySec.value, maxDelaySec.value) * 1000
  };
}

function warningLabel(code: PublishWarningCode): string {
  switch (code) {
    case "empty_title":
      return "标题为空";
    case "empty_body":
      return "正文为空";
    case "below_min_words":
      return "字数低于平台建议";
    case "above_max_words":
      return "字数超出平台上限";
    case "unclosed_quotes":
      return "引号未闭合";
    case "already_published":
      return "台账显示已发布";
  }
}

function ledgerStatusLabel(
  status: PublishChapterSource["ledgerStatus"]
): string {
  if (status === "published") return "已发布";
  if (status === "modified") return "已修改待更新";
  return "未发布";
}

function runStatusLabel(status: PublishRunState["status"]): string {
  switch (status) {
    case "running":
      return "执行中";
    case "paused_for_user":
      return "等待人工处理";
    case "completed":
      return "已完成";
    case "stopped":
      return "已停止";
    case "failed":
      return "执行异常";
    default:
      return "就绪";
  }
}

function itemStatusLabel(status: string): string {
  switch (status) {
    case "running":
      return "填充中";
    case "paused_for_user":
      return "等待确认";
    case "done":
      return "已完成";
    case "skipped":
      return "已跳过";
    case "failed":
      return "失败";
    default:
      return "排队中";
  }
}

function bookKindLabel(kind: PublishBookSummary["kind"]): string {
  if (kind === "long") return copy.value.kindLong;
  if (kind === "short") return copy.value.kindShort;
  return copy.value.kindScript;
}

function setNotice(
  kind: "info" | "success" | "warning" | "danger",
  text: string
): void {
  notice.value = { kind, text };
}

async function loadInitial(): Promise<void> {
  const client = api();
  if (!client) {
    setNotice("warning", "平台发布接口尚未就绪，请在桌面端运行环境中使用。");
    return;
  }
  busy.value = true;
  try {
    const [platRes, bookRes, ledgerRes, stateRes] = await Promise.all([
      client.request({ action: "list-platforms" }),
      client.request({ action: "list-books" }),
      client.request({ action: "get-ledger" }),
      client.request({ action: "get-run-state" })
    ]);
    if (platRes.action === "list-platforms") {
      platforms.value = platRes.platforms;
      if (
        !platforms.value.some((p) => p.id === selectedPlatformId.value) &&
        platforms.value[0]
      ) {
        selectedPlatformId.value = platforms.value[0].id;
      }
      if (platforms.value[0] && !editingAdapter.value) {
        selectAdapterForEdit(platforms.value[0]);
      }
    }
    if (bookRes.action === "list-books") {
      books.value = bookRes.books;
      if (!selectedBookId.value && bookRes.books[0]) {
        selectedBookId.value = bookRes.books[0].id;
      }
    }
    if (ledgerRes.action === "get-ledger") {
      ledgerEntries.value = ledgerRes.entries;
    }
    if (stateRes.action === "get-run-state") {
      runState.value = stateRes.state;
    }
    if (selectedBookId.value) {
      await loadChapters();
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "加载平台发布数据失败。"
    );
  } finally {
    busy.value = false;
  }
}

async function loadChapters(): Promise<void> {
  const client = api();
  const book = currentBook.value;
  if (!client || !book) {
    chapters.value = [];
    selectedChapterIds.value = [];
    return;
  }
  busy.value = true;
  try {
    const res = await client.request({
      action: "load-book-chapters",
      bookId: book.id,
      bookKind: book.kind,
      platformId: selectedPlatformId.value
    });
    if (res.action === "load-book-chapters") {
      chapters.value = res.chapters;
      selectedChapterIds.value = res.chapters
        .filter((c) => c.ledgerStatus !== "published")
        .slice(0, 10)
        .map((c) => c.chapterId);
      preflightItems.value = [];
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "加载章节列表失败。"
    );
  } finally {
    busy.value = false;
  }
}

function toggleChapter(chapterId: string): void {
  const idx = selectedChapterIds.value.indexOf(chapterId);
  if (idx >= 0) {
    selectedChapterIds.value = selectedChapterIds.value.filter(
      (id) => id !== chapterId
    );
  } else {
    selectedChapterIds.value = [...selectedChapterIds.value, chapterId];
  }
}

function selectAllChapters(): void {
  selectedChapterIds.value = chapters.value.map((c) => c.chapterId);
}

function selectPendingChapters(): void {
  selectedChapterIds.value = chapters.value
    .filter((c) => c.ledgerStatus !== "published")
    .map((c) => c.chapterId);
}

function clearSelection(): void {
  selectedChapterIds.value = [];
}

async function previewPlan(): Promise<void> {
  const client = api();
  const book = currentBook.value;
  if (!client || !book || selectedChapterIds.value.length === 0) {
    setNotice("warning", "请先选择作品与至少一个章节。");
    return;
  }
  busy.value = true;
  try {
    const res = await client.request({
      action: "preview-plan",
      platformId: selectedPlatformId.value,
      bookId: book.id,
      bookKind: book.kind,
      chapterIds: [...selectedChapterIds.value],
      cleanOptions: { ...cleanOptions.value },
      schedule: buildSchedulePayload()
    });
    if (res.action === "preview-plan") {
      preflightItems.value = res.items;
      setNotice(
        "success",
        `已生成 ${res.items.length} 章净化与排期预检结果，可直接打开作家后台或开始批量填充。`
      );
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "生成预检计划失败。"
    );
  } finally {
    busy.value = false;
  }
}

async function openPortalWindow(): Promise<void> {
  const client = api();
  if (!client) return;
  busy.value = true;
  try {
    const res = await client.request({
      action: "open-portal",
      platformId: selectedPlatformId.value
    });
    if (res.action === "open-portal") {
      runState.value = res.state;
      setNotice(
        "info",
        `已打开「${currentPlatform.value?.name ?? selectedPlatformId.value}」可见作家后台窗口（登录态持久保存）。`
      );
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "打开平台窗口失败。"
    );
  } finally {
    busy.value = false;
  }
}

async function startPublishRun(): Promise<void> {
  const client = api();
  const book = currentBook.value;
  if (!client || !book || selectedChapterIds.value.length === 0) {
    setNotice("warning", "请先选择作品与至少一个章节。");
    return;
  }
  busy.value = true;
  try {
    const res = await client.request({
      action: "start-run",
      platformId: selectedPlatformId.value,
      bookId: book.id,
      bookKind: book.kind,
      bookTitle: book.title,
      chapterIds: [...selectedChapterIds.value],
      cleanOptions: { ...cleanOptions.value },
      schedule: buildSchedulePayload()
    });
    if (res.action === "start-run") {
      runState.value = res.state;
      setNotice(
        "info",
        "已启动串行防风控发布队列；若遇登录页、滑块验证或弹窗会自动暂停交由人工处理。"
      );
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "启动发布任务失败。"
    );
  } finally {
    busy.value = false;
  }
}

async function controlRun(
  action: "resume-run" | "skip-current" | "stop-run"
): Promise<void> {
  const client = api();
  if (!client) return;
  try {
    const res = await client.request({ action });
    if (
      res.action === "resume-run" ||
      res.action === "skip-current" ||
      res.action === "stop-run"
    ) {
      runState.value = res.state;
      await refreshLedger();
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "控制发布任务失败。"
    );
  }
}

async function copyCleanedText(item: PublishPreflightItem): Promise<void> {
  try {
    await navigator.clipboard.writeText(`${item.title}\n\n${item.cleanedBody}`);
    setNotice("success", `已复制「${item.title}」的净化标题与正文。`);
  } catch {
    setNotice("warning", "复制失败，请检查系统剪贴板权限。");
  }
}

async function markItemPublished(item: PublishPreflightItem): Promise<void> {
  const client = api();
  const book = currentBook.value;
  if (!client || !book) return;
  try {
    const res = await client.request({
      action: "mark-ledger-entry",
      platformId: selectedPlatformId.value,
      bookId: book.id,
      bookTitle: book.title,
      chapterId: item.chapterId,
      chapterTitle: item.title,
      contentSha256: item.contentSha256,
      wordCount: item.wordCount,
      mode: scheduleConfig.value.mode,
      ...(item.scheduledAt ? { scheduledAt: item.scheduledAt } : {})
    });
    if (res.action === "mark-ledger-entry") {
      ledgerEntries.value = res.entries;
      await loadChapters();
      setNotice("success", `已将「${item.title}」登记到发布台账。`);
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "登记台账失败。"
    );
  }
}

async function refreshLedger(): Promise<void> {
  const client = api();
  if (!client) return;
  const res = await client.request({ action: "get-ledger" });
  if (res.action === "get-ledger") {
    ledgerEntries.value = res.entries;
  }
}

async function clearLedgerEntry(entryId: string): Promise<void> {
  const client = api();
  if (!client) return;
  const res = await client.request({ action: "clear-ledger-entry", entryId });
  if (res.action === "clear-ledger-entry") {
    ledgerEntries.value = res.entries;
    if (selectedBookId.value) {
      await loadChapters();
    }
  }
}

function selectAdapterForEdit(adapter: PublishPlatformAdapter): void {
  editingAdapter.value = JSON.parse(
    JSON.stringify(adapter)
  ) as PublishPlatformAdapter;
  pauseIndicatorsText.value = adapter.selectors.pauseIndicators.join("\n");
  loginHintsText.value = adapter.loginUrlHints.join(", ");
  inspectResult.value = null;
}

function createNewCustomAdapter(): void {
  const suffix = Date.now().toString(36).slice(-4);
  selectAdapterForEdit({
    id: `custom-${suffix}`,
    name: "自定义小说站",
    builtin: false,
    portalUrl: "https://author.example.test/",
    loginUrlHints: ["/login"],
    minWordCount: 1000,
    maxWordCount: 20000,
    defaultCleanOptions: { ...PUBLISH_ASSISTANT_DEFAULT_CLEAN_OPTIONS },
    selectors: {
      createChapterButton: "",
      titleInput: "input[placeholder*='标题']",
      bodyEditor: "textarea, [contenteditable='true']",
      saveDraftButton: "button[type='button']",
      scheduleToggle: "",
      scheduleTimeInput: "",
      publishButton: "button[type='submit']",
      confirmModalButton: "",
      pauseIndicators: ["[class*='captcha']", "[class*='slider']"]
    },
    notes: ""
  });
}

function cloneAdapterAsCustom(): void {
  if (!editingAdapter.value) return;
  const suffix = Date.now().toString(36).slice(-4);
  selectAdapterForEdit({
    ...editingAdapter.value,
    id: `${editingAdapter.value.id}-custom-${suffix}`,
    name: `${editingAdapter.value.name}（自定义）`,
    builtin: false
  });
}

async function saveEditingAdapter(): Promise<void> {
  const client = api();
  if (!client || !editingAdapter.value) return;
  const draft: PublishPlatformAdapter = JSON.parse(
    JSON.stringify({
      ...editingAdapter.value,
      builtin: false,
      loginUrlHints: loginHintsText.value
        .split(/[,，\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
      selectors: {
        ...editingAdapter.value.selectors,
        pauseIndicators: pauseIndicatorsText.value
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
      }
    })
  ) as PublishPlatformAdapter;
  busy.value = true;
  try {
    const res = await client.request({
      action: "save-custom-platform",
      adapter: draft
    });
    if (res.action === "save-custom-platform") {
      platforms.value = res.platforms;
      selectedPlatformId.value = draft.id;
      selectAdapterForEdit(draft);
      setNotice("success", `已保存自定义站点规则「${draft.name}」。`);
    }
  } catch (error) {
    setNotice(
      "danger",
      error instanceof Error ? error.message : "保存自定义站点规则失败。"
    );
  } finally {
    busy.value = false;
  }
}

async function deleteEditingAdapter(): Promise<void> {
  const client = api();
  if (!client || !editingAdapter.value) return;
  busy.value = true;
  try {
    const res = await client.request({
      action: "delete-custom-platform",
      platformId: editingAdapter.value.id
    });
    if (res.action === "delete-custom-platform") {
      platforms.value = res.platforms;
      if (platforms.value[0]) {
        selectedPlatformId.value = platforms.value[0].id;
        selectAdapterForEdit(platforms.value[0]);
      }
      setNotice("success", "已删除自定义站点规则。");
    }
  } catch (error) {
    setNotice("danger", error instanceof Error ? error.message : "删除失败。");
  } finally {
    busy.value = false;
  }
}

async function inspectCurrentPortal(): Promise<void> {
  const client = api();
  if (!client || !editingAdapter.value) return;
  busy.value = true;
  try {
    const res = await client.request({
      action: "inspect-portal",
      platformId: editingAdapter.value.id
    });
    if (res.action === "inspect-portal") {
      inspectResult.value = res.result;
      setNotice(
        "info",
        `已探测页面：${res.result.pageTitle || res.result.url}`
      );
    }
  } catch (error) {
    setNotice(
      "warning",
      error instanceof Error ? error.message : "页面探测失败。"
    );
  } finally {
    busy.value = false;
  }
}

async function exportAdapterJson(): Promise<void> {
  if (!editingAdapter.value) return;
  try {
    await navigator.clipboard.writeText(
      JSON.stringify(editingAdapter.value, null, 2)
    );
    setNotice("success", "已复制当前站点规则 JSON，可导入到其他设备或手机端。");
  } catch {
    setNotice("warning", "复制 JSON 失败。");
  }
}

watch([selectedBookId, selectedPlatformId], () => {
  if (selectedBookId.value) {
    void loadChapters();
  }
});

onMounted(() => {
  void loadInitial();
  pollTimer = setInterval(async () => {
    const client = api();
    if (!client) return;
    if (
      runState.value &&
      (runState.value.status === "running" ||
        runState.value.status === "paused_for_user")
    ) {
      try {
        const res = await client.request({ action: "get-run-state" });
        if (res.action === "get-run-state") {
          const prevStatus = runState.value.status;
          runState.value = res.state;
          if (
            prevStatus !== res.state.status &&
            res.state.status === "completed"
          ) {
            await refreshLedger();
            await loadChapters();
          }
        }
      } catch {
        // Ignore transient poll error.
      }
    }
  }, 1500);
});

onBeforeUnmount(() => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
});
</script>

<template>
  <div class="publish-page">
    <header class="publish-header">
      <div class="publish-header-title">
        <h1>{{ copy.title }}</h1>
        <p>{{ copy.subtitle }}</p>
      </div>
      <div class="publish-tabs" role="tablist">
        <button
          type="button"
          class="publish-tab"
          :class="{ active: activeTab === 'publish' }"
          @click="activeTab = 'publish'"
        >
          {{ copy.tabPublish }}
        </button>
        <button
          type="button"
          class="publish-tab"
          :class="{ active: activeTab === 'ledger' }"
          @click="activeTab = 'ledger'"
        >
          {{ `${copy.tabLedger} (${ledgerEntries.length})` }}
        </button>
        <button
          type="button"
          class="publish-tab"
          :class="{ active: activeTab === 'platforms' }"
          @click="activeTab = 'platforms'"
        >
          {{ copy.tabPlatforms }}
        </button>
      </div>
    </header>

    <div
      v-if="runState && runState.status === 'paused_for_user'"
      class="publish-banner warning"
      role="alert"
    >
      <div>
        <strong>{{ copy.pausedPrefix }}</strong>
        {{ runState.pauseReason || copy.pausedFallback }}
      </div>
      <div class="publish-row">
        <button
          type="button"
          class="publish-btn primary"
          @click="controlRun('resume-run')"
        >
          {{ copy.resume }}
        </button>
        <button
          type="button"
          class="publish-btn"
          @click="controlRun('skip-current')"
        >
          {{ copy.skip }}
        </button>
        <button
          type="button"
          class="publish-btn danger"
          @click="controlRun('stop-run')"
        >
          {{ copy.stop }}
        </button>
      </div>
    </div>

    <div
      v-else-if="notice"
      class="publish-banner"
      :class="notice.kind"
      role="status"
    >
      <span>{{ notice.text }}</span>
      <button type="button" class="publish-btn" @click="notice = null">
        {{ copy.dismiss }}
      </button>
    </div>

    <div class="publish-body">
      <section v-if="activeTab === 'publish'" class="publish-grid">
        <div class="publish-card">
          <div class="publish-card-title">
            <span>{{ copy.step1 }}</span>
            <span class="publish-badge">
              {{ runState?.portalOpen ? copy.portalOpen : copy.portalClosed }}
            </span>
          </div>

          <div class="publish-field">
            <label for="publish-platform-select">
              {{ copy.targetPlatform }}
            </label>
            <select
              id="publish-platform-select"
              v-model="selectedPlatformId"
              class="publish-select"
            >
              <option v-for="item in platforms" :key="item.id" :value="item.id">
                {{
                  `${item.name}${item.builtin ? copy.builtinTag : copy.customTag}`
                }}
              </option>
            </select>
          </div>

          <p v-if="currentPlatform?.notes" class="publish-muted">
            {{ currentPlatform.notes }}
          </p>

          <div class="publish-row">
            <button
              type="button"
              class="publish-btn"
              :disabled="busy"
              @click="openPortalWindow"
            >
              {{ copy.openPortal }}
            </button>
            <button
              type="button"
              class="publish-btn"
              :disabled="busy"
              @click="loadInitial"
            >
              {{ copy.refreshBooks }}
            </button>
          </div>

          <div class="publish-field">
            <label for="publish-book-select">{{ copy.localBook }}</label>
            <select
              id="publish-book-select"
              v-model="selectedBookId"
              class="publish-select"
            >
              <option value="" disabled>{{ copy.selectBook }}</option>
              <option v-for="book in books" :key="book.id" :value="book.id">
                {{
                  `${book.title} (${bookKindLabel(book.kind)} · ${book.chapterCount} ${copy.chaptersUnit})`
                }}
              </option>
            </select>
          </div>

          <div class="publish-row">
            <button
              type="button"
              class="publish-btn"
              @click="selectPendingChapters"
            >
              {{ copy.selectPending }}
            </button>
            <button
              type="button"
              class="publish-btn"
              @click="selectAllChapters"
            >
              {{ copy.selectAll }}
            </button>
            <button type="button" class="publish-btn" @click="clearSelection">
              {{ copy.clearSelection }}
            </button>
            <span class="publish-muted">
              {{
                copy.selectedCount(selectedChapterIds.length, chapters.length)
              }}
            </span>
          </div>

          <div class="publish-chapter-list">
            <div v-if="chapters.length === 0" class="publish-muted">
              {{ copy.noChapters }}
            </div>
            <label
              v-for="chapter in chapters"
              :key="chapter.chapterId"
              class="publish-chapter-item"
              :class="{
                selected: selectedChapterIds.includes(chapter.chapterId)
              }"
            >
              <input
                type="checkbox"
                :checked="selectedChapterIds.includes(chapter.chapterId)"
                @change="toggleChapter(chapter.chapterId)"
              />
              <div class="publish-chapter-meta">
                <div class="publish-chapter-title">{{ chapter.title }}</div>
                <div class="publish-chapter-sub">
                  {{
                    `${chapter.volumeTitle ? `${chapter.volumeTitle} · ` : ""}${chapter.wordCount} ${copy.wordsUnit}`
                  }}
                </div>
              </div>
              <span
                class="publish-badge"
                :class="
                  chapter.ledgerStatus === 'published'
                    ? 'ok'
                    : chapter.ledgerStatus === 'modified'
                      ? 'warn'
                      : ''
                "
              >
                {{ ledgerStatusLabel(chapter.ledgerStatus) }}
              </span>
            </label>
          </div>
        </div>

        <div
          style="display: flex; flex-direction: column; gap: 16px; min-width: 0"
        >
          <div class="publish-card">
            <div class="publish-card-title">
              <span>{{ copy.step2 }}</span>
              <span
                v-if="runState && runState.status !== 'idle'"
                class="publish-badge"
              >
                {{ runStatusLabel(runState.status) }}
              </span>
            </div>

            <div class="publish-checkbox-group">
              <label>
                <input v-model="cleanOptions.stripMarkdown" type="checkbox" />
                {{ copy.stripMarkdown }}
              </label>
              <label>
                <input
                  v-model="cleanOptions.indentParagraphs"
                  type="checkbox"
                />
                {{ copy.indentParagraphs }}
              </label>
              <label>
                <input
                  v-model="cleanOptions.collapseBlankLines"
                  type="checkbox"
                />
                {{ copy.collapseBlankLines }}
              </label>
              <label>
                <input v-model="cleanOptions.trimLines" type="checkbox" />
                {{ copy.trimLines }}
              </label>
            </div>

            <div class="publish-row-2">
              <div class="publish-field">
                <label for="publish-mode-select">{{ copy.publishMode }}</label>
                <select
                  id="publish-mode-select"
                  v-model="scheduleConfig.mode"
                  class="publish-select"
                >
                  <option value="draft">{{ copy.modeDraft }}</option>
                  <option value="scheduled">{{ copy.modeScheduled }}</option>
                </select>
              </div>
              <div class="publish-field">
                <label>{{ copy.delayLabel }}</label>
                <div class="publish-row">
                  <input
                    v-model.number="minDelaySec"
                    type="number"
                    min="1"
                    max="60"
                    class="publish-input"
                    style="width: 78px"
                  />
                  <span>{{ copy.to }}</span>
                  <input
                    v-model.number="maxDelaySec"
                    type="number"
                    min="1"
                    max="120"
                    class="publish-input"
                    style="width: 78px"
                  />
                  <span>{{ copy.seconds }}</span>
                </div>
              </div>
            </div>

            <div
              v-if="scheduleConfig.mode === 'scheduled'"
              class="publish-row-2"
            >
              <div class="publish-field">
                <label for="publish-start-date">{{ copy.startDate }}</label>
                <input
                  id="publish-start-date"
                  v-model="scheduleConfig.startDate"
                  type="date"
                  class="publish-input"
                />
              </div>
              <div class="publish-field">
                <label for="publish-daily-slots">{{ copy.dailySlots }}</label>
                <input
                  id="publish-daily-slots"
                  v-model="dailySlotsInput"
                  type="text"
                  class="publish-input"
                  placeholder="08:00, 12:00, 20:00"
                />
              </div>
            </div>

            <div class="publish-row">
              <button
                type="button"
                class="publish-btn"
                :disabled="busy || selectedChapterIds.length === 0"
                @click="previewPlan"
              >
                {{ copy.previewBtn }}
              </button>
              <button
                type="button"
                class="publish-btn primary"
                :disabled="
                  busy ||
                  selectedChapterIds.length === 0 ||
                  runState?.status === 'running'
                "
                @click="startPublishRun"
              >
                {{ copy.startBtn }}
              </button>
              <button
                v-if="runState && runState.status === 'running'"
                type="button"
                class="publish-btn danger"
                @click="controlRun('stop-run')"
              >
                {{ copy.stop }}
              </button>
            </div>
          </div>

          <div
            v-if="runState && runState.items.length > 0"
            class="publish-card"
          >
            <div class="publish-card-title">
              <span>
                {{
                  copy.queueTitle(runState.currentIndex, runState.items.length)
                }}
              </span>
              <span class="publish-badge">
                {{ runStatusLabel(runState.status) }}
              </span>
            </div>
            <div class="publish-table-wrap">
              <table class="publish-table">
                <thead>
                  <tr>
                    <th>{{ copy.colChapter }}</th>
                    <th>{{ copy.colWords }}</th>
                    <th>{{ copy.colSchedule }}</th>
                    <th>{{ copy.colStatus }}</th>
                    <th>{{ copy.colNote }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in runState.items" :key="item.chapterId">
                    <td>{{ item.title }}</td>
                    <td>{{ item.wordCount }}</td>
                    <td>{{ item.scheduledAt || copy.draftModeShort }}</td>
                    <td>
                      <span
                        class="publish-badge"
                        :class="
                          item.status === 'done'
                            ? 'ok'
                            : item.status === 'paused_for_user'
                              ? 'warn'
                              : item.status === 'failed'
                                ? 'danger'
                                : ''
                        "
                      >
                        {{ itemStatusLabel(item.status) }}
                      </span>
                    </td>
                    <td class="publish-muted">{{ item.message || "-" }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="publish-card">
            <div class="publish-card-title">
              <span>{{ copy.step3 }}</span>
              <span class="publish-muted">
                {{ copy.preflightCount(preflightItems.length) }}
              </span>
            </div>
            <div v-if="preflightItems.length === 0" class="publish-muted">
              {{ copy.preflightEmpty }}
            </div>
            <div v-else class="publish-table-wrap">
              <table class="publish-table">
                <thead>
                  <tr>
                    <th>{{ copy.colChapter }}</th>
                    <th>{{ copy.colCleanedWords }}</th>
                    <th>{{ copy.colSchedule }}</th>
                    <th>{{ copy.colWarnings }}</th>
                    <th>{{ copy.colActions }}</th>
                  </tr>
                </thead>
                <tbody>
                  <template
                    v-for="item in preflightItems"
                    :key="item.chapterId"
                  >
                    <tr>
                      <td>{{ item.title }}</td>
                      <td>{{ item.wordCount }}</td>
                      <td>{{ item.scheduledAt || copy.draftModeShort }}</td>
                      <td>
                        <div class="publish-row">
                          <span
                            v-if="item.warnings.length === 0"
                            class="publish-badge ok"
                          >
                            {{ copy.passed }}
                          </span>
                          <span
                            v-for="w in item.warnings"
                            :key="w"
                            class="publish-badge warn"
                          >
                            {{ warningLabel(w) }}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div class="publish-row">
                          <button
                            type="button"
                            class="publish-btn"
                            @click="
                              expandedPreviewId =
                                expandedPreviewId === item.chapterId
                                  ? null
                                  : item.chapterId
                            "
                          >
                            {{
                              expandedPreviewId === item.chapterId
                                ? copy.collapse
                                : copy.preview
                            }}
                          </button>
                          <button
                            type="button"
                            class="publish-btn"
                            @click="copyCleanedText(item)"
                          >
                            {{ copy.copy }}
                          </button>
                          <button
                            type="button"
                            class="publish-btn"
                            @click="markItemPublished(item)"
                          >
                            {{ copy.markPublished }}
                          </button>
                        </div>
                      </td>
                    </tr>
                    <tr v-if="expandedPreviewId === item.chapterId">
                      <td colspan="5">
                        <div class="publish-preview-box">
                          {{ item.cleanedBody || copy.emptyBodyPlaceholder }}
                        </div>
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section v-else-if="activeTab === 'ledger'" class="publish-card">
        <div class="publish-card-title">
          <span>{{ copy.ledgerTitle }}</span>
          <button type="button" class="publish-btn" @click="refreshLedger">
            {{ copy.refreshLedger }}
          </button>
        </div>
        <div v-if="ledgerEntries.length === 0" class="publish-muted">
          {{ copy.ledgerEmpty }}
        </div>
        <div v-else class="publish-table-wrap">
          <table class="publish-table">
            <thead>
              <tr>
                <th>{{ copy.colPlatform }}</th>
                <th>{{ copy.colBook }}</th>
                <th>{{ copy.colChapter }}</th>
                <th>{{ copy.colWords }}</th>
                <th>{{ copy.colModeSchedule }}</th>
                <th>{{ copy.colTime }}</th>
                <th>{{ copy.colActions }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="entry in ledgerEntries" :key="entry.id">
                <td>{{ entry.platformId }}</td>
                <td>{{ entry.bookTitle }}</td>
                <td>{{ entry.chapterTitle }}</td>
                <td>{{ entry.wordCount }}</td>
                <td>
                  {{
                    entry.mode === "draft"
                      ? copy.draftModeShort
                      : entry.scheduledAt || copy.modeScheduled
                  }}
                </td>
                <td class="publish-muted">
                  {{ entry.publishedAt.slice(0, 19).replace("T", " ") }}
                </td>
                <td>
                  <button
                    type="button"
                    class="publish-btn danger"
                    @click="clearLedgerEntry(entry.id)"
                  >
                    {{ copy.clearEntry }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-else class="publish-grid">
        <div class="publish-card">
          <div class="publish-card-title">
            <span>{{ copy.platformListTitle }}</span>
            <button
              type="button"
              class="publish-btn primary"
              @click="createNewCustomAdapter"
            >
              {{ copy.newCustomSite }}
            </button>
          </div>
          <div class="publish-platform-list">
            <div
              v-for="item in platforms"
              :key="item.id"
              class="publish-platform-card"
              :class="{ active: editingAdapter?.id === item.id }"
              @click="selectAdapterForEdit(item)"
            >
              <div class="publish-row" style="justify-content: space-between">
                <strong>{{ item.name }}</strong>
                <span class="publish-badge">
                  {{ item.builtin ? copy.builtinBadge : copy.customBadge }}
                </span>
              </div>
              <div class="publish-muted">{{ item.portalUrl }}</div>
            </div>
          </div>
        </div>

        <div v-if="editingAdapter" class="publish-card">
          <div class="publish-card-title">
            <span>
              {{
                `${copy.ruleEditorTitle} ${editingAdapter.name} (${editingAdapter.id})`
              }}
            </span>
            <div class="publish-row">
              <button
                type="button"
                class="publish-btn"
                @click="cloneAdapterAsCustom"
              >
                {{ copy.cloneCustom }}
              </button>
              <button
                type="button"
                class="publish-btn"
                @click="inspectCurrentPortal"
              >
                {{ copy.inspectPortal }}
              </button>
              <button
                type="button"
                class="publish-btn"
                @click="exportAdapterJson"
              >
                {{ copy.exportJson }}
              </button>
            </div>
          </div>

          <div v-if="inspectResult" class="publish-banner">
            <div
              style="
                width: 100%;
                display: flex;
                flex-direction: column;
                gap: 6px;
              "
            >
              <strong>
                {{
                  `${copy.inspectHeading} ${inspectResult.pageTitle || inspectResult.url}`
                }}
              </strong>
              <div class="publish-muted">
                {{
                  copy.inspectStats({
                    titleInput: inspectResult.matched.titleInput,
                    bodyEditor: inspectResult.matched.bodyEditor,
                    saveDraftButton: inspectResult.matched.saveDraftButton,
                    scheduleTimeInput: inspectResult.matched.scheduleTimeInput,
                    pauseCount: inspectResult.matched.pauseIndicators.length
                  })
                }}
              </div>
              <div
                v-if="inspectResult.suggestedTitleSelectors.length > 0"
                class="publish-chip-list"
              >
                <span class="publish-muted">{{ copy.suggestedTitle }}</span>
                <button
                  v-for="sel in inspectResult.suggestedTitleSelectors"
                  :key="sel"
                  type="button"
                  class="publish-chip"
                  @click="editingAdapter.selectors.titleInput = sel"
                >
                  {{ sel }}
                </button>
              </div>
              <div
                v-if="inspectResult.suggestedBodySelectors.length > 0"
                class="publish-chip-list"
              >
                <span class="publish-muted">{{ copy.suggestedBody }}</span>
                <button
                  v-for="sel in inspectResult.suggestedBodySelectors"
                  :key="sel"
                  type="button"
                  class="publish-chip"
                  @click="editingAdapter.selectors.bodyEditor = sel"
                >
                  {{ sel }}
                </button>
              </div>
            </div>
          </div>

          <div class="publish-row-2">
            <div class="publish-field">
              <label>{{ copy.fieldId }}</label>
              <input
                v-model="editingAdapter.id"
                type="text"
                class="publish-input"
                :disabled="editingAdapter.builtin"
              />
            </div>
            <div class="publish-field">
              <label>{{ copy.fieldName }}</label>
              <input
                v-model="editingAdapter.name"
                type="text"
                class="publish-input"
              />
            </div>
          </div>

          <div class="publish-field">
            <label>{{ copy.fieldUrl }}</label>
            <input
              v-model="editingAdapter.portalUrl"
              type="url"
              class="publish-input"
            />
          </div>

          <div class="publish-row-2">
            <div class="publish-field">
              <label>{{ copy.fieldMinWords }}</label>
              <input
                v-model.number="editingAdapter.minWordCount"
                type="number"
                class="publish-input"
              />
            </div>
            <div class="publish-field">
              <label>{{ copy.fieldMaxWords }}</label>
              <input
                v-model.number="editingAdapter.maxWordCount"
                type="number"
                class="publish-input"
              />
            </div>
          </div>

          <div class="publish-row-2">
            <div class="publish-field">
              <label>{{ copy.fieldTitleSel }}</label>
              <input
                v-model="editingAdapter.selectors.titleInput"
                type="text"
                class="publish-input"
              />
            </div>
            <div class="publish-field">
              <label>{{ copy.fieldBodySel }}</label>
              <input
                v-model="editingAdapter.selectors.bodyEditor"
                type="text"
                class="publish-input"
              />
            </div>
          </div>

          <div class="publish-row-2">
            <div class="publish-field">
              <label>{{ copy.fieldDraftSel }}</label>
              <input
                v-model="editingAdapter.selectors.saveDraftButton"
                type="text"
                class="publish-input"
              />
            </div>
            <div class="publish-field">
              <label>{{ copy.fieldPublishSel }}</label>
              <input
                v-model="editingAdapter.selectors.publishButton"
                type="text"
                class="publish-input"
              />
            </div>
          </div>

          <div class="publish-row-2">
            <div class="publish-field">
              <label>{{ copy.fieldScheduleToggle }}</label>
              <input
                v-model="editingAdapter.selectors.scheduleToggle"
                type="text"
                class="publish-input"
              />
            </div>
            <div class="publish-field">
              <label>{{ copy.fieldScheduleTime }}</label>
              <input
                v-model="editingAdapter.selectors.scheduleTimeInput"
                type="text"
                class="publish-input"
              />
            </div>
          </div>

          <div class="publish-row-2">
            <div class="publish-field">
              <label>{{ copy.fieldLoginHints }}</label>
              <input
                v-model="loginHintsText"
                type="text"
                class="publish-input"
              />
            </div>
            <div class="publish-field">
              <label>{{ copy.fieldPauseSel }}</label>
              <textarea
                v-model="pauseIndicatorsText"
                class="publish-textarea"
              />
            </div>
          </div>

          <div class="publish-field">
            <label>{{ copy.fieldNotes }}</label>
            <input
              v-model="editingAdapter.notes"
              type="text"
              class="publish-input"
            />
          </div>

          <div class="publish-row">
            <button
              type="button"
              class="publish-btn primary"
              :disabled="busy"
              @click="saveEditingAdapter"
            >
              {{ copy.saveRule }}
            </button>
            <button
              v-if="!editingAdapter.builtin"
              type="button"
              class="publish-btn danger"
              :disabled="busy"
              @click="deleteEditingAdapter"
            >
              {{ copy.deleteRule }}
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
