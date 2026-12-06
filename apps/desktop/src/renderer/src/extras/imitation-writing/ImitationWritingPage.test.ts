// @vitest-environment writer-renderer
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, h, nextTick } from "vue";
import type {
  ChatAssistantProjectRef,
  ModelConfig,
  WriterApi
} from "@writer/contracts/renderer";
import ImitationWritingPage from "./ImitationWritingPage.vue";
import { useImitationWritingStore } from "./store";

vi.mock("../../components/AppIcon.vue", () => ({
  default: defineComponent({ render: () => h("i") })
}));

vi.mock("../../components/PopupSelect.vue", () => ({
  default: defineComponent({ render: () => h("div") })
}));

vi.mock("../analysis-ui/AnalysisModelSettings.vue", () => ({
  default: defineComponent({ render: () => h("div") })
}));

vi.mock("../analysis-ui/AnalysisRefreshButton.vue", () => ({
  default: defineComponent({ render: () => h("div") })
}));

class TestNode {
  parent: TestNode | null = null;
  children: TestNode[] = [];
  props: Record<string, unknown> = {};
  listeners = new Map<string, Set<(event: unknown) => void>>();
  text = "";
  value = "";
  scrollTop = 0;
  scrollHeight = 400;
  clientHeight = 150;

  constructor(readonly tag: string) {}

  addEventListener(type: string, listener: (event: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  getRootNode(): { activeElement: null } {
    return { activeElement: null };
  }
}

function createTestRenderer() {
  return createRenderer<TestNode, TestNode>({
    patchProp(el, key, _prev, next) {
      el.props[key] = next;
      if (key === "value") el.value = String(next ?? "");
    },
    insert(child, parent, anchor) {
      child.parent = parent;
      const idx = anchor ? parent.children.indexOf(anchor) : -1;
      if (idx >= 0) parent.children.splice(idx, 0, child);
      else parent.children.push(child);
    },
    remove(child) {
      if (!child.parent) return;
      const idx = child.parent.children.indexOf(child);
      if (idx >= 0) child.parent.children.splice(idx, 1);
      child.parent = null;
    },
    createElement: (tag) => new TestNode(tag),
    createText: (text) => {
      const n = new TestNode("#text");
      n.text = text;
      return n;
    },
    createComment: () => new TestNode("#comment"),
    setText: (node, text) => {
      node.text = text;
    },
    setElementText: (node, text) => {
      node.children = [];
      node.text = text;
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => {
      const sibs = node.parent?.children ?? [];
      const i = sibs.indexOf(node);
      return i >= 0 ? (sibs[i + 1] ?? null) : null;
    },
    querySelector: () => new TestNode("body")
  });
}

function walk(root: TestNode): TestNode[] {
  const out: TestNode[] = [];
  const visit = (n: TestNode) => {
    out.push(n);
    for (const c of n.children) visit(c);
  };
  visit(root);
  return out;
}

function textOf(node: TestNode): string {
  if (node.tag === "#text") return node.text;
  return node.text + node.children.map(textOf).join("");
}

const model = {
  id: "m-iw",
  label: "Model",
  provider: "p",
  modelId: "m",
  api: "openai-completions",
  baseUrl: "https://example.test/v1",
  reasoning: false,
  defaultThinkingLevel: "off",
  thinkingLevelOptions: ["off"],
  temperatureOptions: [0.6],
  hasApiKey: false,
  enabled: true
} as unknown as ModelConfig;

describe("ImitationWritingPage component", () => {
  let pinia!: ReturnType<typeof createPinia>;
  beforeEach(() => {
    vi.stubGlobal("Document", class {});
    vi.stubGlobal("ShadowRoot", class {});
    vi.stubGlobal("HTMLTextAreaElement", class {});
    vi.stubGlobal("HTMLInputElement", class {});
    pinia = createPinia();
    setActivePinia(pinia);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("removes autonomous tab/button, auto-follows streamPreview unless scrolled up, and emits openBook on short-lead save", async () => {
    let indexResolved = false;
    const api = {
      catalog: {
        snapshot: vi.fn(async () => ({ skills: [] })),
        index: vi.fn(async () => {
          await new Promise((r) => setTimeout(r, 8));
          indexResolved = true;
          return {
            schemaVersion: 1,
            revision: 1,
            updatedAt: "2026-06-01T00:00:00.000Z",
            books: [
              {
                id: "short-open-1",
                title: "黄金导语新书",
                bookType: "short",
                genre: "其他",
                status: "editing",
                linkedMaterialIdsByKind: {
                  character: [],
                  gimmick: [],
                  plot: [],
                  draft: [],
                  other: []
                },
                linkedSkillIdsByKind: {
                  general: [],
                  plot: [],
                  style: [],
                  other: []
                },
                characterStructure: { format: "text" },
                plotStages: [
                  {
                    id: "intro_design",
                    title: "导语设计",
                    description: "导语",
                    enabled: true
                  }
                ],
                documents: [
                  {
                    id: "character_design",
                    title: "人物设计",
                    createdAt: "2026-06-01T00:00:00.000Z",
                    updatedAt: "2026-06-01T00:00:00.000Z"
                  },
                  {
                    id: "intro_design",
                    title: "导语设计",
                    createdAt: "2026-06-01T00:00:00.000Z",
                    updatedAt: "2026-06-01T00:00:00.000Z"
                  }
                ],
                draft: {
                  id: "draft",
                  title: "正文",
                  sections: [],
                  createdAt: "2026-06-01T00:00:00.000Z",
                  updatedAt: "2026-06-01T00:00:00.000Z"
                },
                createdAt: "2026-06-01T00:00:00.000Z",
                updatedAt: "2026-06-01T00:00:00.000Z"
              }
            ],
            materialGroups: [],
            skillGroups: [],
            materials: [],
            skills: []
          };
        }),
        createShortBook: vi.fn(async () => ({
          id: "short-open-1",
          title: "黄金导语新书",
          documents: [
            { id: "intro_design", title: "导语设计", content: "" },
            { id: "plot_design", title: "剧情设计", content: "" }
          ]
        })),
        saveDocument: vi.fn(async () => ({})),
        readWritingContext: vi.fn(async () => ({
          bookId: "short-open-1",
          workspaceType: "short",
          content: "# 短篇上下文",
          truncated: false,
          revision: "r1"
        })),
        writeWritingContext: vi.fn(async () => ({}))
      }
    } as unknown as WriterApi;
    vi.stubGlobal("window", { writer: api });

    const openedBooks: ChatAssistantProjectRef[] = [];
    let indexWasReadyAtOpen = false;
    let refreshed = 0;
    const root = new TestNode("root");
    const app = createTestRenderer().createApp({
      render: () =>
        h(ImitationWritingPage, {
          models: [model],
          preferredModelId: model.id,
          onRefreshCatalog: () => {
            refreshed += 1;
          },
          onOpenBook: (book: ChatAssistantProjectRef) => {
            indexWasReadyAtOpen = indexResolved;
            openedBooks.push(book);
          }
        })
    });
    app.use(pinia);
    app.mount(root);
    await nextTick();

    const fullText = textOf(root);
    expect(fullText).not.toContain("长篇自动连写");
    expect(fullText).not.toContain("一键建书并进入自动连写");
    expect(fullText).toContain("仅仿写黄金导语");

    const store = useImitationWritingStore();
    const numInputs = walk(root).filter(
      (n) => n.tag === "input" && n.props.type === "number"
    );
    expect(numInputs[0]?.props.min).toBe(100);

    // Streaming auto-follow test
    store.status = "running";
    store.streamPreview = "第一行流式内容";
    await nextTick();
    await nextTick();
    const preNode = walk(root).find(
      (n) =>
        n.tag === "pre" && String(n.props.class ?? "").includes("iw-json-pre")
    );
    expect(preNode).toBeDefined();
    preNode!.scrollHeight = 500;
    preNode!.clientHeight = 150;
    store.streamPreview = "第一行流式内容\n第二行追加";
    await nextTick();
    await nextTick();
    expect(preNode!.scrollTop).toBe(500);

    // Simulate user scrolling away from bottom -> does NOT jump to bottom
    preNode!.scrollTop = 100;
    (preNode!.props.onScroll as (() => void) | undefined)?.();
    preNode!.scrollHeight = 700;
    store.streamPreview = "第一行流式内容\n第二行追加\n第三行不打断阅读";
    await nextTick();
    await nextTick();
    expect(preNode!.scrollTop).toBe(100);

    // Simulate short-lead result and save button click -> emits openBook
    store.status = "completed";
    store.referenceText = "参考范文完全不同句子。";
    store.shortResult = {
      mode: "short-lead",
      adaptationDesign: ["换皮要点"],
      title: "黄金导语新书",
      content: "测验仪归零那一刻，我花三枚铜币买下了废料堆里的生锈母机。",
      leadExpansionOutline: "三幕扩写梗概",
      styleSummary: "短句快节奏"
    };
    store.shortDraftTitle = "黄金导语新书";
    store.shortDraftContent =
      "测验仪归零那一刻，我花三枚铜币买下了废料堆里的生锈母机。";
    store.shortLeadExpansionOutline = "三幕扩写梗概";
    store.latestStyleSummary = "短句快节奏";
    await nextTick();

    const saveBtn = walk(root).find(
      (n) =>
        n.tag === "button" && textOf(n).includes("转为短篇新书并去创作空间扩写")
    );
    expect(saveBtn).toBeDefined();
    await (saveBtn!.props.onClick as () => Promise<void>)();
    expect(refreshed).toBe(1);
    expect(indexWasReadyAtOpen).toBe(true);
    expect(openedBooks).toEqual([
      { projectType: "short", projectId: "short-open-1" }
    ]);

    app.unmount();
  });
});
