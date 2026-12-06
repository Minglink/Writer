// @vitest-environment writer-renderer
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, h, nextTick } from "vue";
import type { ModelConfig, WriterApi } from "@writer/contracts/renderer";
import CharacterTheaterPage from "./CharacterTheaterPage.vue";
import { useCharacterTheaterStore } from "./store";

vi.mock("../../components/AppIcon.vue", () => ({
  default: defineComponent({ render: () => h("i") })
}));

vi.mock("../analysis-ui/AnalysisModelSettings.vue", () => ({
  default: defineComponent({ render: () => h("div") })
}));

vi.mock("../analysis-ui/AnalysisRefreshButton.vue", () => ({
  default: defineComponent({ render: () => h("div") })
}));

let popupUpdateHandler: ((v: string | number) => void) | undefined;
vi.mock("../../components/PopupSelect.vue", () => ({
  default: defineComponent({
    props: ["modelValue", "options", "accessibleLabel", "disabled", "size"],
    emits: ["update:modelValue"],
    setup(_props, { emit }) {
      popupUpdateHandler = (val) => emit("update:modelValue", val);
      return () => h("div");
    }
  })
}));

class TestNode {
  parent: TestNode | null = null;
  children: TestNode[] = [];
  props: Record<string, unknown> = {};
  listeners = new Map<string, Set<(event: unknown) => void>>();
  text = "";
  value = "";
  scrollTop = 0;
  scrollHeight = 620;
  scrollTo = vi.fn(({ top }: { top: number }) => {
    this.scrollTop = top;
  });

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
  id: "m-ct",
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

describe("CharacterTheaterPage component", () => {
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
    popupUpdateHandler = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("auto-scrolls .ct-stage-list and saves highlights to chapterNotes / material library without touching AGENTS.md", async () => {
    const writeAgentsMd = vi.fn();
    const writeChapterNotes = vi.fn(async () => ({
      bookId: "longbook_1",
      notes: [],
      revision: "rev-2"
    }));
    const createLibraryEntry = vi.fn(async () => ({ id: "entry-1" }));

    const api = {
      long: {
        list: vi.fn(async () => ({
          books: [{ id: "longbook_1", title: "灰雾学徒" }]
        })),
        getWorkspaceIndex: vi.fn(async () => ({
          workspaceIndex: {
            bookLine: {
              id: "file_line",
              path: "l.md",
              updatedAt: "2026-06-01T00:00:00.000Z"
            },
            worldbuilding: [],
            characterTypes: [],
            characters: [],
            characterFiles: [],
            plot: {
              volumes: [{ id: "volume_1", title: "第一卷", order: 1 }],
              chapterCards: [
                {
                  id: "chapter_1",
                  volumeId: "volume_1",
                  narrativeOrder: 1,
                  title: "第1章"
                }
              ],
              foreshadowing: []
            },
            chapters: [
              {
                chapterCardId: "chapter_1",
                bodyStatus: "written",
                body: {
                  id: "file_b1",
                  path: "b.md",
                  updatedAt: "2026-06-01T00:00:00.000Z"
                },
                card: {
                  id: "file_c1",
                  path: "c.md",
                  updatedAt: "2026-06-01T00:00:00.000Z"
                },
                handoff: {
                  id: "file_h1",
                  path: "h.md",
                  updatedAt: "2026-06-01T00:00:00.000Z"
                },
                characterContinuity: [],
                commitId: null
              }
            ],
            ledger: { committedThroughChapterId: null, commits: [] }
          }
        })),
        readAgentsMd: vi.fn(async () => ({ content: "" })),
        writeAgentsMd,
        readDocument: vi.fn(async () => ({
          bookId: "longbook_1",
          file: {
            id: "f",
            path: "f.md",
            updatedAt: "2026-06-01T00:00:00.000Z"
          },
          content: "正文",
          offset: 0,
          nextOffset: null,
          totalCharacters: 2
        })),
        readChapterNotes: vi.fn(async () => ({
          bookId: "longbook_1",
          notes: [],
          revision: "rev-1"
        })),
        writeChapterNotes
      },
      catalog: {
        snapshot: vi.fn(async () => ({
          books: [],
          materials: [
            { id: "mat_1", title: "人物素材库", materialKind: "character" }
          ]
        })),
        createLibraryEntry
      }
    } as unknown as WriterApi;

    vi.stubGlobal("window", { writer: api });

    const root = new TestNode("root");
    const app = createTestRenderer().createApp({
      render: () =>
        h(CharacterTheaterPage, {
          models: [model],
          preferredModelId: model.id
        })
    });
    app.use(pinia);
    app.mount(root);
    await nextTick();
    await nextTick();

    const store = useCharacterTheaterStore();
    store.stageMessages.push({
      id: "t1",
      speaker: "林恩",
      dialogue: "第一句试探台词。"
    });
    await nextTick();
    await nextTick();

    const stageList = walk(root).find((n) =>
      String(n.props.class ?? "").includes("ct-stage-list")
    );
    expect(stageList).toBeDefined();
    expect(stageList!.scrollTo).toHaveBeenCalled();

    // Scratch stage (no book selected) -> saves to Material Library
    const saveLibBtn = walk(root).find(
      (n) => n.tag === "button" && textOf(n).includes("保存至素材库")
    );
    expect(saveLibBtn).toBeDefined();
    await (saveLibBtn!.props.onClick as () => Promise<void>)();
    expect(createLibraryEntry).toHaveBeenCalledTimes(1);
    expect(writeAgentsMd).not.toHaveBeenCalled();

    // Select long book -> saves to writeChapterNotes (never writeAgentsMd!)
    popupUpdateHandler?.("longbook_1");
    await new Promise((r) => setTimeout(r, 10));
    await nextTick();

    store.stageMessages.push({
      id: "t2",
      speaker: "林恩",
      dialogue: "关联长篇后的台词。"
    });
    store.latestInsight = "两人立场对立升级。";
    await nextTick();

    const saveNoteBtn = walk(root).find(
      (n) => n.tag === "button" && textOf(n).includes("保存至作品笔记")
    );
    expect(saveNoteBtn).toBeDefined();
    await (saveNoteBtn!.props.onClick as () => Promise<void>)();
    expect(writeChapterNotes).toHaveBeenCalledTimes(1);
    expect(writeAgentsMd).not.toHaveBeenCalled();

    // Mid-flight book switch during saveToMaterialLibrary aborts stale write
    popupUpdateHandler?.("");
    await nextTick();
    store.stageMessages.push({
      id: "t3",
      speaker: "林恩",
      dialogue: "临时剧场台词。"
    });
    await nextTick();
    let resolveDelayedSnap!: (v: unknown) => void;
    (
      api.catalog.snapshot as unknown as ReturnType<typeof vi.fn>
    ).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelayedSnap = resolve;
        })
    );
    const saveScratchBtn = walk(root).find(
      (n) => n.tag === "button" && textOf(n).includes("保存至素材库")
    );
    const pendingSave = (
      saveScratchBtn!.props.onClick as () => Promise<void>
    )();
    popupUpdateHandler?.("longbook_1");
    resolveDelayedSnap({
      books: [],
      materials: [
        { id: "mat_1", title: "人物素材库", materialKind: "character" }
      ]
    });
    await pendingSave;
    expect(createLibraryEntry).toHaveBeenCalledTimes(1);

    app.unmount();
  });
});
