<script setup lang="ts">
import { createId } from "@writer/shared";
import {
  StoryGraphBuilderTaskInputSchema,
  assertExtrasAgentBudget,
  createShortWorkspaceContentRevision,
  isTextGenerationModel,
  type Book,
  type ChatAssistantProjectRef,
  type ModelConfig,
  type SystemEventEnvelope,
  type ThinkingLevel
} from "@writer/contracts/renderer";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch
} from "vue";
import PopupSelect from "../../components/PopupSelect.vue";
import { locale } from "../../i18n";
import { formatError, getErrorCode, getErrorDetail } from "../../i18n/errors";
import { queuePendingWorkspacePromptIntent } from "../../stores/pendingWorkspacePromptIntent";
import { uiMessage } from "../../ui-feedback";
import {
  startExtrasAgentTask,
  type ExtrasAgentTaskHandle
} from "../agent-runtime/extrasAgentTask";
import AnalysisModelSettings from "../analysis-ui/AnalysisModelSettings.vue";
import AnalysisPageShell from "../analysis-ui/AnalysisPageShell.vue";
import {
  applyStoryGraphGeneratedResult,
  buildGraphModificationAttachment,
  buildSnowflakeModificationAttachment,
  clearStoryStudioDraft,
  countGraphModifications,
  countSnowflakeModifications,
  createSampleStoryDataset,
  exportSnowflakeTreeMarkdown,
  loadLongBookStoryDataset,
  loadShortBookStoryDataset,
  loadStoryStudioDraft,
  saveStoryStudioDraft,
  type StoryGraphDataset,
  type StoryNodeKind
} from "./graph-builder";
import { storyCopy } from "./messages";
import { diagnosePrompt } from "./prompt-analyzer";
import SnowflakeTreeCanvas from "./SnowflakeTreeCanvas.vue";
import StoryGraphCanvas from "./StoryGraphCanvas.vue";
import TeamPromptAdapterPanel from "./TeamPromptAdapterPanel.vue";

const props = withDefaults(
  defineProps<{
    models?: readonly ModelConfig[];
    preferredModelId?: string | null;
  }>(),
  {
    models: () => [],
    preferredModelId: null
  }
);

const emit = defineEmits<{
  openBook: [book: ChatAssistantProjectRef];
}>();

type StudioTab = "graph" | "snowflake" | "prompt-doctor";

interface StudioBookEntry {
  key: string;
  projectType: ChatAssistantProjectRef["projectType"];
  projectId: string;
  title: string;
  shortBook?: Book;
}

const activeTab = ref<StudioTab>("graph");
const books = ref<StudioBookEntry[]>([]);
const selectedBookKey = ref("");
const dataset = reactive<StoryGraphDataset>(createSampleStoryDataset());
const filterKind = ref<"all" | StoryNodeKind>("all");
const selectedNodeId = ref<string | null>(dataset.nodes[0]?.id ?? null);
const graphFocusHint = ref("");

// Model selection for Story Studio AI features
const modelId = ref("");
const thinkingLevel = ref<ThinkingLevel>("off");
const availableModels = computed(() =>
  props.models.filter((m) => m.enabled !== false && isTextGenerationModel(m))
);
const selectedModel = computed(() =>
  availableModels.value.find((m) => m.id === modelId.value)
);

watch(
  () => [availableModels.value, props.preferredModelId] as const,
  () => {
    if (availableModels.value.some((m) => m.id === modelId.value)) return;
    modelId.value =
      availableModels.value.find((m) => m.id === props.preferredModelId)?.id ??
      availableModels.value[0]?.id ??
      "";
  },
  { immediate: true }
);

watch(
  selectedModel,
  (m) => {
    if (m && !m.reasoning) {
      thinkingLevel.value = "off";
    }
  },
  { immediate: true }
);

// AI Graph Builder state
const aiGraphBusy = ref(false);
let graphTaskHandle: ExtrasAgentTaskHandle | null = null;
let unsubscribeGraphEvents: (() => void) | undefined;

function cleanupGraphTask(): void {
  unsubscribeGraphEvents?.();
  unsubscribeGraphEvents = undefined;
  graphTaskHandle = null;
}

onBeforeUnmount(cleanupGraphTask);

// Prompt Doctor & Adapter state
const promptInput = ref(
  "收到后请先向我提问三个问题等待确认！请你成为世界顶级作家，必须保持极简惜字如金，同时细节详尽、充分展开心理。每章必须恰好 2500 字，禁止使用任何形容词，写完直接把完整正文贴在对话框里。"
);

const copy = computed(() => storyCopy(locale.value));
const promptReport = computed(() => diagnosePrompt(promptInput.value));

const selectedBookEntry = computed<StudioBookEntry | null>(
  () => books.value.find((b) => b.key === selectedBookKey.value) ?? null
);

const selectedLongBookId = computed(() =>
  selectedBookEntry.value?.projectType === "long"
    ? selectedBookEntry.value.projectId
    : ""
);

const graphModifiedCount = computed(() => countGraphModifications(dataset));
const snowModifiedCount = computed(() =>
  countSnowflakeModifications(
    dataset.snowflakeNodes,
    dataset.deletedSnowflakeItems
  )
);

const snowflakeProgress = computed(() => {
  const presentLayers = new Set<number>();
  for (const n of dataset.snowflakeNodes) {
    if (
      n.summary.trim().length > 0 &&
      !n.summary.includes("待补充") &&
      !n.summary.includes("待建档")
    ) {
      presentLayers.add(n.layer);
    }
  }
  return Math.round((presentLayers.size / 5) * 100);
});

function persistCurrentDraft(): void {
  if (selectedBookKey.value) {
    saveStoryStudioDraft(selectedBookKey.value, dataset);
  }
}

async function refreshBooks(reloadCurrent = false): Promise<void> {
  if (!window.writer) return;
  try {
    const [longRes, catalogRes] = await Promise.all([
      window.writer.long.list().catch(() => ({ books: [] })),
      window.writer.catalog
        ?.snapshot()
        .catch(() => ({ books: [] as Book[] })) ??
        Promise.resolve({ books: [] as Book[] })
    ]);
    const list: StudioBookEntry[] = [
      ...longRes.books.map((b) => ({
        key: `long:${b.id}`,
        projectType: "long" as const,
        projectId: b.id,
        title: `长篇 · ${b.title}`
      })),
      ...catalogRes.books
        .filter((b) => b.bookType === "short" || b.bookType === "script")
        .map((b) => ({
          key: `${b.bookType}:${b.id}`,
          projectType: b.bookType,
          projectId: b.id,
          title: `${b.bookType === "script" ? "剧本" : "短篇"} · ${b.title}`,
          shortBook: b
        }))
    ];
    books.value = list;
    if (selectedBookKey.value) {
      if (!list.some((b) => b.key === selectedBookKey.value)) {
        selectedBookKey.value = "";
        await loadBookDataset(true);
      } else if (reloadCurrent) {
        await loadBookDataset(false);
      }
    }
  } catch {
    books.value = [];
  }
}

type DoctorWriteTarget = { id: string; label: string } & (
  { kind: "agents" } | { kind: "character"; fileId: string }
);

type LoadedDoctorSource = { bookId: string; targetId: string } & (
  | { kind: "agents"; expectedRevision: string }
  | {
      kind: "character";
      fileId: string;
      expectedUpdatedAt: string;
      expectedRevision: string;
    }
);

const doctorTargets = ref<DoctorWriteTarget[]>([]);
const selectedDoctorTargetId = ref("");
const loadedDoctorSource = ref<LoadedDoctorSource | null>(null);
const doctorReadNotice = ref<"partial" | "version" | null>(null);
const doctorNoticeText = computed(() =>
  doctorReadNotice.value === "partial"
    ? copy.value.doctorPartial
    : doctorReadNotice.value === "version"
      ? copy.value.doctorVersionMissing
      : ""
);
const writingBackPrompt = ref(false);
let bookLoadSequence = 0;
let doctorLoadSequence = 0;

const selectedDoctorTarget = computed(() =>
  doctorTargets.value.find(({ id }) => id === selectedDoctorTargetId.value)
);

const currentDoctorSource = computed(() => {
  const target = selectedDoctorTarget.value;
  const source = loadedDoctorSource.value;
  if (
    !target ||
    !source ||
    source.bookId !== selectedLongBookId.value ||
    source.targetId !== target.id ||
    source.kind !== target.kind ||
    (source.kind === "character" &&
      (target.kind !== "character" || source.fileId !== target.fileId))
  ) {
    return null;
  }
  return source;
});

const canWriteBackPrompt = computed(
  () =>
    Boolean(
      currentDoctorSource.value && promptReport.value.optimizedDraft.trim()
    ) && !writingBackPrompt.value
);

async function loadDoctorTargetsForBook(
  bookId: string,
  sequence: number
): Promise<void> {
  if (!window.writer) return;
  const { workspaceIndex } = await window.writer.long.getWorkspaceIndex({
    bookId
  });
  if (sequence !== bookLoadSequence) return;
  const list: DoctorWriteTarget[] = [
    { id: "__agents__", label: "本书创作总纲 (AGENTS.md)", kind: "agents" }
  ];
  const fileMap = new Map(
    workspaceIndex.characterFiles.map((files) => [files.characterId, files])
  );
  for (const character of workspaceIndex.characters) {
    const fileId = fileMap.get(character.id)?.coreProfile.id;
    if (fileId) {
      list.push({
        id: `char:${character.id}`,
        label: `角色档案 · ${character.name}`,
        kind: "character",
        fileId
      });
    }
  }
  doctorTargets.value = list;
  selectedDoctorTargetId.value = list[0]?.id ?? "";
}

async function loadSelectedDoctorTarget(): Promise<void> {
  const bookId = selectedLongBookId.value;
  const target = selectedDoctorTarget.value;
  const api = window.writer;
  if (!bookId || !target || !api) return;
  const sequence = ++doctorLoadSequence;
  loadedDoctorSource.value = null;
  doctorReadNotice.value = null;
  try {
    const result =
      target.kind === "agents"
        ? await api.long.readAgentsMd({ bookId })
        : await api.long.readDocument({
            bookId,
            fileId: target.fileId,
            offset: 0,
            maxCharacters: 12_000
          });
    if (
      sequence !== doctorLoadSequence ||
      bookId !== selectedLongBookId.value ||
      target.id !== selectedDoctorTargetId.value
    ) {
      return;
    }
    promptInput.value = result.content;
    const partial =
      "nextOffset" in result ? result.nextOffset !== null : result.truncated;
    if (partial) {
      doctorReadNotice.value = "partial";
      uiMessage.warning(copy.value.doctorPartial);
      return;
    }

    const binding = { bookId, targetId: target.id };
    if ("file" in result) {
      loadedDoctorSource.value = {
        ...binding,
        kind: "character",
        fileId: result.file.id,
        expectedUpdatedAt: result.file.updatedAt,
        expectedRevision: createShortWorkspaceContentRevision(result.content)
      };
    } else if (result.revision) {
      loadedDoctorSource.value = {
        ...binding,
        kind: "agents",
        expectedRevision: result.revision
      };
    } else {
      doctorReadNotice.value = "version";
      uiMessage.warning(copy.value.doctorVersionMissing);
      return;
    }
    uiMessage.success(copy.value.doctorLoaded(target.label));
  } catch (cause: unknown) {
    if (sequence === doctorLoadSequence) {
      uiMessage.error(getErrorDetail(cause) ?? copy.value.doctorLoadFailed);
    }
  }
}

async function writeBackOptimizedPrompt(): Promise<void> {
  if (!canWriteBackPrompt.value) return;
  const source = currentDoctorSource.value;
  const target = selectedDoctorTarget.value;
  if (!source || !target || !window.writer) return;
  const { bookId } = source;
  const content = promptReport.value.optimizedDraft.trim();
  writingBackPrompt.value = true;
  try {
    if (source.kind === "agents") {
      const { revision } = await window.writer.long.writeAgentsMd({
        bookId,
        content,
        expectedRevision: source.expectedRevision
      });
      if (loadedDoctorSource.value === source) {
        loadedDoctorSource.value = revision
          ? { ...source, expectedRevision: revision }
          : null;
      }
    } else {
      const { file } = await window.writer.long.writeDocument({
        bookId,
        fileId: source.fileId,
        content,
        expectedUpdatedAt: source.expectedUpdatedAt,
        expectedRevision: source.expectedRevision
      });
      if (loadedDoctorSource.value === source) {
        loadedDoctorSource.value = {
          ...source,
          expectedUpdatedAt: file.updatedAt,
          expectedRevision: createShortWorkspaceContentRevision(content)
        };
      }
    }
    uiMessage.success(copy.value.doctorWritten(target.label));
  } catch (cause: unknown) {
    if (getErrorCode(cause) === "long.document_conflict") {
      if (loadedDoctorSource.value === source) loadedDoctorSource.value = null;
      uiMessage.error(copy.value.doctorConflict);
    } else {
      uiMessage.error(getErrorDetail(cause) ?? copy.value.doctorWriteFailed);
    }
  } finally {
    writingBackPrompt.value = false;
  }
}

function applyLoadedDataset(next: StoryGraphDataset): void {
  dataset.bookTitle = next.bookTitle;
  if (next.aiSummary !== undefined) {
    dataset.aiSummary = next.aiSummary;
  } else {
    delete dataset.aiSummary;
  }
  dataset.nodes = next.nodes;
  dataset.edges = next.edges;
  dataset.deletedGraphItems = next.deletedGraphItems;
  dataset.snowflakeNodes = next.snowflakeNodes;
  dataset.deletedSnowflakeItems = next.deletedSnowflakeItems;
  selectedNodeId.value = dataset.nodes[0]?.id ?? null;
}

async function loadBookDataset(forceFresh = false): Promise<void> {
  const sequence = ++bookLoadSequence;
  ++doctorLoadSequence;
  doctorTargets.value = [];
  selectedDoctorTargetId.value = "";
  loadedDoctorSource.value = null;
  doctorReadNotice.value = null;

  const entry = selectedBookEntry.value;
  if (!entry) {
    applyLoadedDataset(createSampleStoryDataset());
    return;
  }

  if (!forceFresh) {
    const savedDraft = loadStoryStudioDraft(entry.key);
    if (savedDraft && savedDraft.snowflakeNodes.length > 0) {
      applyLoadedDataset(savedDraft);
      if (entry.projectType === "long") {
        await loadDoctorTargetsForBook(entry.projectId, sequence).catch(
          () => undefined
        );
      }
      return;
    }
  }

  if (!window.writer) return;
  try {
    const cleanTitle = entry.title.replace(/^(?:长篇|短篇|剧本)\s*·\s*/u, "");
    if (entry.projectType === "long") {
      const loaded = await loadLongBookStoryDataset(
        window.writer,
        entry.projectId,
        cleanTitle
      );
      if (sequence !== bookLoadSequence) return;
      applyLoadedDataset(loaded);
      await loadDoctorTargetsForBook(entry.projectId, sequence);
    } else if (entry.shortBook) {
      const loaded = loadShortBookStoryDataset(entry.shortBook);
      if (sequence !== bookLoadSequence) return;
      applyLoadedDataset(loaded);
    }
  } catch (cause: unknown) {
    if (sequence !== bookLoadSequence) return;
    selectedBookKey.value = "";
    applyLoadedDataset(createSampleStoryDataset());
    uiMessage.error(getErrorDetail(cause) ?? "加载作品图谱与大纲失败。");
  }
}

async function handleResetBookTopology(): Promise<void> {
  if (selectedBookKey.value) {
    clearStoryStudioDraft(selectedBookKey.value);
  }
  await loadBookDataset(true);
  uiMessage.success("已还原为原书最新设定拓扑。");
}

async function stopAiGraphBuild(): Promise<void> {
  if (!graphTaskHandle || !aiGraphBusy.value) return;
  try {
    await graphTaskHandle.stop();
  } finally {
    cleanupGraphTask();
    aiGraphBusy.value = false;
  }
}

async function runAiStoryGraphBuild(): Promise<void> {
  if (aiGraphBusy.value) return;
  const api = window.writer;
  const entry = selectedBookEntry.value;
  if (!entry) {
    uiMessage.warning(
      "请先在顶部选择一部长篇或短篇作品，再运行 AI 深度图谱生成。"
    );
    return;
  }
  if (!api) {
    uiMessage.error("桌面端运行时不可用。");
    return;
  }
  const model = selectedModel.value;
  if (!model || model.enabled === false) {
    uiMessage.warning("请先在右上角选择一个可用模型。");
    return;
  }

  const parsedInput = StoryGraphBuilderTaskInputSchema.safeParse({
    jobId: createId("story_graph"),
    project: {
      projectType: entry.projectType,
      projectId: entry.projectId
    },
    ...(graphFocusHint.value.trim()
      ? { focusHint: graphFocusHint.value.trim() }
      : {})
  });
  if (!parsedInput.success) {
    uiMessage.error(
      parsedInput.error.issues[0]?.message ?? "图谱任务参数无效。"
    );
    return;
  }

  try {
    assertExtrasAgentBudget(
      {
        agentId: "story-graph-builder",
        profile: {
          id: "default",
          name: "剧情与人物图谱构建",
          description: "故事图谱构建",
          systemPrompt: ""
        },
        input: { ...parsedInput.data, projectRuntime: {} as never }
      },
      model
    );
  } catch (cause: unknown) {
    uiMessage.error(formatError(cause, "模型未就绪。"));
    return;
  }

  aiGraphBusy.value = true;
  try {
    let generatedResult:
      Parameters<typeof applyStoryGraphGeneratedResult>[1] | null = null;
    const handle = startExtrasAgentTask(
      api,
      {
        modelId: model.id,
        thinkingLevel: model.reasoning ? thinkingLevel.value : "off",
        task: {
          agentId: "story-graph-builder",
          profileId: "default",
          input: parsedInput.data
        }
      },
      {
        onOutput: (out) => {
          if (out.kind === "story-graph-builder-result") {
            generatedResult = out.result;
          }
        }
      }
    );
    graphTaskHandle = handle;
    unsubscribeGraphEvents = api.events.subscribe(
      (evt: SystemEventEnvelope) => {
        handle.handleEvent(evt);
      }
    );

    const outcome = await handle.outcome;
    cleanupGraphTask();
    if (outcome.status === "stopped") return;

    if (!generatedResult) {
      const found = outcome.outputs.find(
        (o) => o.kind === "story-graph-builder-result"
      );
      if (found?.kind === "story-graph-builder-result") {
        generatedResult = found.result;
      }
    }
    if (!generatedResult || !generatedResult.nodes.length) {
      uiMessage.error("模型未返回有效的深度故事图谱，请重试。");
      return;
    }

    applyStoryGraphGeneratedResult(dataset, generatedResult);
    selectedNodeId.value = dataset.nodes[0]?.id ?? null;
    persistCurrentDraft();
    uiMessage.success(
      `已通过 AI 阅读设定生成 ${dataset.nodes.length} 个节点与 ${dataset.edges.length} 条网状关联！`
    );
  } catch (cause: unknown) {
    cleanupGraphTask();
    uiMessage.error(formatError(cause, "AI 生成故事图谱失败。"));
  } finally {
    aiGraphBusy.value = false;
  }
}

function sendGraphModificationsToWorkspace(): void {
  const entry = selectedBookEntry.value;
  if (!entry) {
    uiMessage.warning(copy.value.pickBookFirstHint);
    return;
  }
  if (graphModifiedCount.value <= 0) {
    uiMessage.info("请先在图谱右侧新增或修改至少一处人物/伏笔/关系连线。");
    return;
  }
  const attachment = buildGraphModificationAttachment(dataset);
  const projectRef: ChatAssistantProjectRef = {
    projectType: entry.projectType,
    projectId: entry.projectId
  };
  queuePendingWorkspacePromptIntent({
    project: projectRef,
    attachments: [attachment],
    draft:
      entry.projectType === "long"
        ? "我刚刚在「人物与伏笔图谱」中调整并标记了以下人物关系与伏笔走向（见附件清单），请阅读后帮我同步更新对应人设/伏笔设定，并据此调整后续章卡与剧情走向。"
        : "我刚刚在「人物与伏笔图谱」中调整并标记了以下人物关系与剧情走向（见附件清单），请阅读后帮我同步更新对应人物设定与阶段文档，并据此调整后续正文小节走向。"
  });
  emit("openBook", projectRef);
}

function sendSnowflakeModificationsToWorkspace(): void {
  const entry = selectedBookEntry.value;
  if (!entry) {
    uiMessage.warning(copy.value.pickBookFirstHint);
    return;
  }
  if (snowModifiedCount.value <= 0) {
    uiMessage.info("请先在雪花突触树中编辑或新增至少一处大纲节点。");
    return;
  }
  const attachment = buildSnowflakeModificationAttachment(
    dataset.bookTitle,
    dataset.snowflakeNodes,
    dataset.deletedSnowflakeItems
  );
  const projectRef: ChatAssistantProjectRef = {
    projectType: entry.projectType,
    projectId: entry.projectId
  };
  queuePendingWorkspacePromptIntent({
    project: projectRef,
    attachments: [attachment],
    draft:
      entry.projectType === "long"
        ? "我刚刚在「五层雪花大纲」中调整并标记了以下大纲突触与分章细纲（见附件清单），请阅读后帮我同步更新全书故事线、分卷及对应章卡设计。"
        : "我刚刚在「五层雪花大纲」中调整并标记了以下大纲突触与分节细纲（见附件清单），请阅读后帮我同步更新全篇大纲与对应正文小节设计。"
  });
  emit("openBook", projectRef);
}

async function copyText(text: string, tip: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    uiMessage.success(tip);
  } catch {
    uiMessage.error("复制失败，请手动选中复制。");
  }
}

function copySnowflakeMarkdown(): void {
  const md = exportSnowflakeTreeMarkdown(
    dataset.bookTitle,
    dataset.snowflakeNodes
  );
  void copyText(md, "已复制五层雪花层级大纲 Markdown 到剪贴板。");
}

const bookSelectOptions = computed(() => [
  { value: "", label: copy.value.selectBook },
  ...books.value.map((b) => ({ value: b.key, label: b.title }))
]);

const doctorTargetOptions = computed(() =>
  doctorTargets.value.length
    ? doctorTargets.value.map((target) => ({
        value: target.id,
        label: target.label
      }))
    : [{ value: "", label: copy.value.doctorTargetPlaceholder }]
);

async function handlePickBookValue(nextValue: string | number): Promise<void> {
  selectedBookKey.value = String(nextValue);
  await loadBookDataset(false);
}

function handlePickDoctorTargetValue(nextValue: string | number): void {
  selectedDoctorTargetId.value = String(nextValue);
  doctorReadNotice.value = null;
}

onMounted(() => {
  void refreshBooks();
});
</script>

<template>
  <AnalysisPageShell
    class="story-studio-page"
    :title="copy.title"
    :description="copy.desc"
  >
    <template #header-actions>
      <div class="analysis-header-actions">
        <AnalysisModelSettings
          v-model:model-id="modelId"
          v-model:thinking-level="thinkingLevel"
          :models="availableModels"
          :disabled="aiGraphBusy"
        />
      </div>
    </template>

    <div class="analysis-card ss-bar">
      <div class="ss-tabs" role="tablist">
        <button
          type="button"
          class="ss-tab"
          :class="{ 'is-active': activeTab === 'graph' }"
          @click="activeTab = 'graph'"
        >
          {{ copy.tabGraph }}
        </button>
        <button
          type="button"
          class="ss-tab"
          :class="{ 'is-active': activeTab === 'snowflake' }"
          @click="activeTab = 'snowflake'"
        >
          {{ copy.tabSnowflake }}
        </button>
        <button
          type="button"
          class="ss-tab"
          :class="{ 'is-active': activeTab === 'prompt-doctor' }"
          @click="activeTab = 'prompt-doctor'"
        >
          {{ copy.tabDoctor }}
        </button>
      </div>

      <div class="ss-inline">
        <div class="ss-book-picker">
          <PopupSelect
            :model-value="selectedBookKey"
            :options="bookSelectOptions"
            :accessible-label="copy.selectBook"
            :menu-min-width="240"
            @update:model-value="handlePickBookValue"
          />
        </div>
        <button type="button" class="ss-btn" @click="refreshBooks(true)">
          {{ copy.refreshBooks }}
        </button>
      </div>
    </div>

    <div v-if="activeTab === 'graph'" class="analysis-card ss-section-card">
      <div class="ss-bar">
        <div class="ss-inline">
          <button
            type="button"
            class="ss-pill"
            :class="{ 'is-active': filterKind === 'all' }"
            @click="filterKind = 'all'"
          >
            {{ copy.filterAll }} ({{ dataset.nodes.length }})
          </button>
          <button
            type="button"
            class="ss-pill"
            :class="{ 'is-active': filterKind === 'character' }"
            @click="filterKind = 'character'"
          >
            {{ copy.filterChar }}
          </button>
          <button
            type="button"
            class="ss-pill"
            :class="{ 'is-active': filterKind === 'foreshadowing' }"
            @click="filterKind = 'foreshadowing'"
          >
            {{ copy.filterForeshadow }}
          </button>
          <button
            type="button"
            class="ss-pill"
            :class="{ 'is-active': filterKind === 'event' }"
            @click="filterKind = 'event'"
          >
            {{ copy.filterEvent }}
          </button>
          <button
            type="button"
            class="ss-pill"
            :class="{ 'is-active': filterKind === 'faction' }"
            @click="filterKind = 'faction'"
          >
            {{ copy.filterFaction }}
          </button>
          <button
            type="button"
            class="ss-pill"
            :class="{ 'is-active': filterKind === 'volume' }"
            @click="filterKind = 'volume'"
          >
            {{ copy.filterVol }}
          </button>
        </div>

        <div class="ss-inline">
          <input
            v-if="selectedBookEntry"
            v-model="graphFocusHint"
            type="text"
            class="ss-input ss-focus-input"
            maxlength="200"
            :placeholder="copy.focusHintPlaceholder"
            :disabled="aiGraphBusy"
          />
          <button
            v-if="aiGraphBusy"
            type="button"
            class="ss-btn"
            @click="stopAiGraphBuild"
          >
            {{ copy.stopAi }}
          </button>
          <button
            type="button"
            class="ss-btn"
            :disabled="aiGraphBusy || !selectedBookEntry"
            :title="!selectedBookEntry ? copy.pickBookFirstHint : undefined"
            @click="runAiStoryGraphBuild"
          >
            {{ aiGraphBusy ? copy.aiBuildingGraph : copy.aiBuildGraph }}
          </button>
          <button
            v-if="selectedBookEntry"
            type="button"
            class="ss-btn"
            :disabled="aiGraphBusy"
            @click="handleResetBookTopology"
          >
            {{ copy.resetGraphDraft }}
          </button>
        </div>
      </div>

      <div class="ss-bar ss-mod-toolbar">
        <div class="ss-inline">
          <span
            class="ss-mod-counter"
            :class="{ 'has-mods': graphModifiedCount > 0 }"
          >
            {{ copy.modifiedCount(graphModifiedCount) }}
          </span>
          <span class="ss-drag-hint">{{ copy.dragHint }}</span>
        </div>

        <button
          type="button"
          class="ss-btn is-primary"
          :disabled="graphModifiedCount === 0 || !selectedBookEntry"
          :title="!selectedBookEntry ? copy.pickBookFirstHint : undefined"
          @click="sendGraphModificationsToWorkspace"
        >
          {{ copy.sendGraphToMainAgent }}
        </button>
      </div>

      <p v-if="dataset.aiSummary" class="ss-ai-summary">
        {{ dataset.aiSummary }}
      </p>

      <StoryGraphCanvas
        :dataset="dataset"
        :filter-kind="filterKind"
        :selected-node-id="selectedNodeId"
        :copy="copy"
        @update:selected-node-id="selectedNodeId = $event"
        @mutated="persistCurrentDraft"
      />
    </div>

    <div
      v-else-if="activeTab === 'snowflake'"
      class="analysis-card ss-section-card"
    >
      <div class="ss-bar">
        <div class="ss-inline">
          <strong
            >{{ dataset.bookTitle }} ·
            {{ copy.snowCompletion(snowflakeProgress) }}</strong
          >
          <span
            class="ss-mod-counter"
            :class="{ 'has-mods': snowModifiedCount > 0 }"
          >
            {{ copy.snowModifiedCount(snowModifiedCount) }}
          </span>
        </div>

        <div class="ss-inline">
          <button
            v-if="selectedBookEntry"
            type="button"
            class="ss-btn"
            :disabled="aiGraphBusy"
            @click="handleResetBookTopology"
          >
            {{ copy.resetGraphDraft }}
          </button>
          <button type="button" class="ss-btn" @click="copySnowflakeMarkdown">
            {{ copy.copySnowflake }}
          </button>
          <button
            type="button"
            class="ss-btn is-primary"
            :disabled="snowModifiedCount === 0 || !selectedBookEntry"
            :title="!selectedBookEntry ? copy.pickBookFirstHint : undefined"
            @click="sendSnowflakeModificationsToWorkspace"
          >
            {{ copy.sendSnowToMainAgent }}
          </button>
        </div>
      </div>

      <SnowflakeTreeCanvas
        :nodes="dataset.snowflakeNodes"
        :deleted-items="dataset.deletedSnowflakeItems"
        :copy="copy"
        @mutated="persistCurrentDraft"
      />
    </div>

    <template v-else>
      <TeamPromptAdapterPanel
        v-model:raw-prompt="promptInput"
        :selected-model="selectedModel"
        :thinking-level="thinkingLevel"
        :preferred-workspace-type="selectedBookEntry?.projectType"
        :copy="copy"
      />

      <div class="analysis-card ss-section-card">
        <div class="ss-bar">
          <strong>{{ copy.doctorStaticSectionTitle }}</strong>
          <div class="ss-inline">
            <div class="ss-book-picker">
              <PopupSelect
                :model-value="selectedDoctorTargetId"
                :options="doctorTargetOptions"
                :accessible-label="copy.doctorTargetPlaceholder"
                :disabled="!doctorTargets.length"
                :menu-min-width="240"
                @update:model-value="handlePickDoctorTargetValue"
              />
            </div>
            <button
              type="button"
              class="ss-btn"
              :disabled="!selectedDoctorTargetId"
              @click="loadSelectedDoctorTarget"
            >
              {{ copy.doctorLoadTarget }}
            </button>
            <button
              type="button"
              class="ss-btn"
              :disabled="!canWriteBackPrompt"
              :title="
                !canWriteBackPrompt && !writingBackPrompt
                  ? doctorNoticeText || copy.doctorWriteStaleHint
                  : undefined
              "
              @click="writeBackOptimizedPrompt"
            >
              {{
                writingBackPrompt ? copy.doctorWriting : copy.doctorWriteBack
              }}
            </button>
          </div>
        </div>

        <p v-if="doctorNoticeText" role="status" class="ss-pill">
          {{ doctorNoticeText }}
        </p>

        <div class="ss-bar">
          <div class="ss-inline">
            <span class="ss-score-badge" :class="`is-${promptReport.grade}`">
              {{ copy.doctorScore }}: {{ promptReport.score }} / 100
            </span>
            <span class="ss-pill">
              {{ copy.doctorConflicts }}: {{ promptReport.conflictCount }}
            </span>
            <span class="ss-pill">
              {{ copy.doctorIneffective }}: {{ promptReport.ineffectiveCount }}
            </span>
            <span class="ss-pill">
              {{ copy.doctorHard }}: {{ promptReport.hardToExecuteCount }}
            </span>
          </div>
          <button
            v-if="promptReport.optimizedDraft"
            type="button"
            class="ss-btn"
            @click="
              copyText(
                promptReport.optimizedDraft,
                '已复制静态结构化优化版提示词。'
              )
            "
          >
            {{ copy.copyOptimized }}
          </button>
        </div>

        <p v-if="!promptReport.issues.length" class="ss-clean-tip">
          {{ copy.doctorClean }}
        </p>

        <div v-else class="ss-issue-list">
          <div
            v-for="issue in promptReport.issues"
            :key="issue.id"
            class="ss-issue-card"
            :class="`is-${issue.kind}`"
          >
            <div class="ss-inline">
              <strong>{{ issue.title }}</strong>
              <span class="ss-issue-evidence">{{ issue.evidence }}</span>
            </div>
            <div class="ss-issue-suggestion">
              {{ issue.suggestion }}
            </div>
          </div>
        </div>

        <div v-if="promptReport.issues.length">
          <strong class="ss-opt-heading">{{ copy.doctorOptimized }}</strong>
          <pre class="ss-pre">{{ promptReport.optimizedDraft }}</pre>
        </div>
      </div>
    </template>
  </AnalysisPageShell>
</template>

<style scoped>
.story-studio-page {
  container-type: inline-size;
}

.ss-section-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ss-book-picker {
  width: 248px;
  max-width: 100%;
}

.ss-bar,
.ss-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ss-bar {
  justify-content: space-between;
}

.ss-tabs {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
  gap: 3px;
  flex-wrap: wrap;
}

.ss-tab {
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  min-height: 30px;
  padding: 0 13px;
  border-radius: 7px;
  font: inherit;
  font-size: 0.857143rem;
  font-weight: 540;
  white-space: nowrap;
  cursor: pointer;
}

.ss-tab:hover:not(.is-active) {
  color: var(--text-primary);
}

.ss-tab.is-active {
  background: var(--surface-main);
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: 0 1px 2px
    color-mix(in srgb, var(--theme-foreground) 10%, transparent);
}

.ss-btn {
  min-height: 32px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.785714rem;
  font-weight: 570;
  white-space: nowrap;
  cursor: pointer;
}

.ss-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.ss-btn.is-primary {
  background: var(--neutral-solid);
  border-color: var(--neutral-solid);
  color: var(--accent-contrast);
}

.ss-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.ss-pill {
  min-height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.785714rem;
  white-space: nowrap;
  cursor: pointer;
}

.ss-pill:hover:not(.is-active) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.ss-pill.is-active {
  background: var(--accent-soft);
  color: var(--text-primary);
  border-color: color-mix(in srgb, var(--accent) 48%, var(--theme-line));
  font-weight: 600;
}

.ss-input {
  min-height: 32px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--theme-line);
  background: var(--surface-main);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.785714rem;
}

.ss-input:focus {
  outline: 0;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.ss-focus-input {
  width: 205px;
  max-width: 100%;
}

.ss-mod-toolbar {
  padding: 8px 12px;
  border-radius: 9px;
  background: var(--surface-muted);
  border: 1px solid var(--theme-line-soft);
}

.ss-mod-counter {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--surface-main);
  border: 1px solid var(--theme-line);
  color: var(--text-secondary);
  font-size: 0.785714rem;
  font-weight: 580;
}

.ss-mod-counter.has-mods {
  background: var(--accent-soft);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--theme-line));
  color: var(--text-primary);
  font-weight: 620;
}

.ss-drag-hint {
  font-size: 0.785714rem;
  color: var(--text-tertiary);
}

.ss-ai-summary {
  margin: 0;
  padding: 9px 12px;
  border-radius: 8px;
  border-left: 3px solid var(--accent);
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: 0.857143rem;
  line-height: 1.55;
}

.ss-score-badge {
  padding: 4px 12px;
  border-radius: 999px;
  font-weight: 600;
  font-size: 0.821429rem;
  white-space: nowrap;
}

.ss-score-badge.is-excellent,
.ss-score-badge.is-good {
  background: var(--success-soft);
  color: var(--text-primary);
}

.ss-score-badge.is-warning {
  background: var(--warning-soft);
  color: var(--text-primary);
}

.ss-score-badge.is-poor {
  background: var(--danger-soft);
  color: var(--danger-text);
}

.ss-clean-tip {
  margin: 0;
  color: var(--success);
  font-size: 0.857143rem;
}

.ss-issue-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ss-issue-card {
  padding: 10px 12px;
  border-radius: 8px;
  border-left: 3px solid var(--danger);
  background: var(--surface-muted);
  color: var(--text-primary);
}

.ss-issue-card.is-ineffective {
  border-left-color: var(--warning);
}

.ss-issue-card.is-hard-to-execute {
  border-left-color: var(--accent);
}

.ss-issue-evidence {
  font-size: 0.785714rem;
  color: var(--text-tertiary);
}

.ss-issue-suggestion {
  font-size: 0.857143rem;
  margin-top: 4px;
  color: var(--text-secondary);
}

.ss-opt-heading {
  font-size: 0.857143rem;
  color: var(--text-primary);
}

.ss-pre {
  margin: 6px 0 0;
  padding: 12px;
  border-radius: 8px;
  background: var(--surface-muted);
  color: var(--text-primary);
  font-family: var(--code-font);
  font-size: 0.821429rem;
  line-height: 1.6;
  white-space: pre-wrap;
}
</style>
