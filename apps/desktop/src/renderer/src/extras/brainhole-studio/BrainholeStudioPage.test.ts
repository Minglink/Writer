// @vitest-environment writer-renderer
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, h, nextTick } from "vue";
import type {
  ChatAssistantProjectRef,
  ModelConfig,
  WriterApi
} from "@writer/contracts/renderer";
import BrainholeStudioPage from "./BrainholeStudioPage.vue";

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
  id: "m-bh",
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

describe("BrainholeStudioPage component", () => {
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

  it("renders min=1 count input and emits openBook when creating a short book from an idea card", async () => {
    let indexReady = false;
    const runSpy = vi.fn(
      async (_req: {
        sessionId: string;
        task: { input: { jobId: string; count: number } };
      }) => ({
        sessionId: "s-bh-page",
        runId: "r-bh-page",
        runtime: { mode: "local-faux", provider: "faux", model: "faux" }
      })
    );

    const api = {
      extrasAgents: { run: runSpy },
      session: { abort: vi.fn() },
      events: {
        subscribe: vi.fn((cb: (ev: unknown) => void) => {
          queueMicrotask(() => {
            cb({
              type: "extras_agent.output_updated",
              payload: {
                sessionId: runSpy.mock.calls[0]?.[0]?.sessionId,
                runId: "r-bh-page",
                agentId: "brainhole-studio",
                jobId: runSpy.mock.calls[0]?.[0]?.task?.input?.jobId,
                output: {
                  kind: "brainhole-studio-result",
                  result: {
                    mode: "lead-clone",
                    ideas: [
                      {
                        title: "继承遗嘱的出狱前妻",
                        hookLead: "导语正文",
                        coreContrast: "反差",
                        payoffTwist: "反转",
                        whyFresh: "亮点",
                        tags: ["短篇"]
                      }
                    ]
                  }
                }
              }
            });
            cb({
              type: "agent.message_completed",
              payload: {
                sessionId: runSpy.mock.calls[0]?.[0]?.sessionId,
                runId: "r-bh-page",
                content: "完成"
              }
            });
          });
          return () => undefined;
        })
      },
      catalog: {
        index: vi.fn(async () => {
          await new Promise((r) => setTimeout(r, 8));
          indexReady = true;
          return {
            schemaVersion: 1,
            revision: 1,
            updatedAt: "2026-06-01T00:00:00.000Z",
            books: [
              {
                id: "short-from-bh",
                title: "继承遗嘱的出狱前妻",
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
          id: "short-from-bh",
          title: "继承遗嘱的出狱前妻",
          plotStages: [{ id: "intro_design", enabled: true }],
          documents: [
            { id: "intro_design", title: "导语设计", content: "" },
            { id: "plot_design", title: "剧情设计", content: "" }
          ]
        })),
        saveDocument: vi.fn(async () => ({}))
      }
    } as unknown as WriterApi;

    vi.stubGlobal("window", { writer: api });

    const openedBooks: ChatAssistantProjectRef[] = [];
    let indexReadyAtOpen = false;
    let refreshed = 0;
    const root = new TestNode("root");
    const app = createTestRenderer().createApp({
      render: () =>
        h(BrainholeStudioPage, {
          models: [model],
          preferredModelId: model.id,
          onRefreshCatalog: () => {
            refreshed += 1;
          },
          onOpenBook: (book: ChatAssistantProjectRef) => {
            indexReadyAtOpen = indexReady;
            openedBooks.push(book);
          }
        })
    });
    app.use(pinia);
    app.mount(root);
    await nextTick();

    const countInput = walk(root).find(
      (n) => n.tag === "input" && n.props.type === "number"
    );
    expect(countInput?.props.min).toBe(1);
    expect(countInput?.props.max).toBe(6);

    // Click a twist chip to populate seedText, then click generate
    const chipBtn = walk(root).find(
      (n) => n.tag === "button" && textOf(n).includes("身份错位")
    );
    (chipBtn!.props.onClick as () => void)();
    await nextTick();

    const genBtn = walk(root).find(
      (n) => n.tag === "button" && textOf(n).includes("批量生成灵动脑洞")
    );
    await (genBtn!.props.onClick as () => Promise<void>)();
    await nextTick();

    const createBtn = walk(root).find(
      (n) => n.tag === "button" && textOf(n).includes("一键新建短篇并开写")
    );
    expect(createBtn).toBeDefined();
    await (createBtn!.props.onClick as () => Promise<void>)();
    await new Promise((r) => setTimeout(r, 20));
    expect(refreshed).toBe(1);
    expect(indexReadyAtOpen).toBe(true);
    expect(openedBooks).toEqual([
      { projectType: "short", projectId: "short-from-bh" }
    ]);

    app.unmount();
  });
});
