// @vitest-environment writer-renderer
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRenderer, h, nextTick, ssrContextKey } from "vue";
import { createI18n } from "vue-i18n";
import {
  type AgentTeamCatalogSnapshot,
  type ExpertMarketDetail,
  type ExpertMarketListFilter,
  type ExpertMarketSnapshot,
  type ExpertMarketSummary
} from "@writer/contracts";
import { activeCloudExpert } from "../../stores/activeCloudExpert";
import ExpertMarketPanel from "./ExpertMarketPanel.vue";
import { resolveExpertMarketCopy } from "./expertMarketCopy";

const { toastSuccess, toastError, toastInfo } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn()
}));

vi.mock("../../ui-feedback", () => ({
  uiMessage: {
    success: toastSuccess,
    warning: vi.fn(),
    error: toastError,
    info: toastInfo
  }
}));

class TestNode {
  parent: TestNode | null = null;
  children: TestNode[] = [];
  props: Record<string, unknown> = {};
  attrs: Record<string, string> = {};
  listeners = new Map<string, Set<(event: unknown) => void>>();
  text = "";
  value = "";
  checked = false;
  selected = false;
  multiple = false;
  type = "";
  composing = false;
  style: Record<string, string> = {};

  constructor(readonly tag: string) {}

  get options(): TestNode[] {
    return walk(this).filter((n) => n.tag === "option");
  }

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

  setAttribute(name: string, val: string): void {
    this.attrs[name] = val;
    this.props[name] = val;
  }

  getAttribute(name: string): string | undefined {
    return this.attrs[name] ?? (this.props[name] as string | undefined);
  }

  dispatch(type: string): void {
    const propHandler =
      this.props[`on${type.slice(0, 1).toUpperCase()}${type.slice(1)}`];
    if (typeof propHandler === "function") {
      (propHandler as (event: unknown) => void)({
        target: this,
        currentTarget: this,
        preventDefault() {}
      });
    }
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ target: this, currentTarget: this, preventDefault() {} });
    }
  }
}

function createTestRenderer(teleportRoot: TestNode) {
  let persistentBody: TestNode | undefined;
  return createRenderer<TestNode, TestNode>({
    patchProp(el, key, _prev, next) {
      el.props[key] = next;
      if (key === "value") el.value = String(next ?? "");
      if (key === "checked") el.checked = Boolean(next);
      if (key === "type") el.type = String(next ?? "");
      if (key === "multiple") el.multiple = Boolean(next);
    },
    insert(child, parent, anchor) {
      child.parent = parent;
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      if (index >= 0) parent.children.splice(index, 0, child);
      else parent.children.push(child);
    },
    remove(child) {
      const parent = child.parent;
      if (!parent) return;
      const index = parent.children.indexOf(child);
      if (index >= 0) parent.children.splice(index, 1);
      child.parent = null;
    },
    createElement: (tag) => new TestNode(tag),
    createText: (text) => {
      const node = new TestNode("#text");
      node.text = text;
      return node;
    },
    createComment: () => new TestNode("#comment"),
    setText(node, text) {
      node.text = text;
    },
    setElementText(node, text) {
      node.children = [];
      node.text = text;
    },
    parentNode: (node) => node.parent,
    nextSibling(node) {
      const siblings = node.parent?.children ?? [];
      const index = siblings.indexOf(node);
      return index >= 0 ? (siblings[index + 1] ?? null) : null;
    },
    querySelector(selector: string) {
      if (selector === "body") {
        if (!persistentBody) {
          persistentBody = new TestNode("body");
          persistentBody.parent = teleportRoot;
          teleportRoot.children.push(persistentBody);
        }
        return persistentBody;
      }
      return new TestNode(selector || "body");
    }
  });
}

function walk(root: TestNode): TestNode[] {
  const out: TestNode[] = [root];
  for (const child of root.children) {
    out.push(...walk(child));
  }
  return out;
}

function textOf(node: TestNode): string {
  if (node.tag === "#text") return node.text;
  return [node.text, ...node.children.map(textOf)].filter(Boolean).join(" ");
}

function classListOf(node: TestNode): string[] {
  const raw = node.props.class;
  if (typeof raw === "string") return raw.split(/\s+/u).filter(Boolean);
  if (Array.isArray(raw)) {
    return raw.flatMap((part) =>
      typeof part === "string" ? part.split(/\s+/u).filter(Boolean) : []
    );
  }
  return [];
}

function findByClass(root: TestNode, className: string): TestNode[] {
  return walk(root).filter((n) => classListOf(n).includes(className));
}

function findButtonByText(root: TestNode, label: string): TestNode | undefined {
  return walk(root).find(
    (n) => n.tag === "button" && textOf(n).trim() === label
  );
}

async function flushUi(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function makeSummary(
  overrides: Partial<ExpertMarketSummary> = {}
): ExpertMarketSummary {
  return {
    id: "exp_free_1",
    slug: "free-opening-hook",
    title: "开源黄金三章破局师",
    tagline: "强追读前三章结构",
    overview: "来自 permissive 开源仓库的开篇指南。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["开局", "开源"],
    authorId: "usr_oss",
    authorName: "Alice Writer",
    authorUsername: "alice",
    visibility: "public",
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    antiExtractEnabled: false,
    isFeatured: true,
    isFree: true,
    sourceRepoUrl: "https://github.com/example-org/open-novel-skills",
    sourceLicense: "MIT",
    sourceAuthor: "Alice Writer",
    sourceFileUrl:
      "https://github.com/example-org/open-novel-skills/blob/main/opening.md",
    version: 1,
    activationCount: 0,
    runCount: 42,
    hasSampleComparison: false,
    updatedAt: "2026-12-04T00:00:00.000Z",
    ...overrides
  };
}

const unmounts: Array<() => void> = [];

afterEach(() => {
  while (unmounts.length > 0) {
    unmounts.pop()!();
  }
  activeCloudExpert.value = null;
  toastSuccess.mockReset();
  toastError.mockReset();
  toastInfo.mockReset();
  vi.unstubAllGlobals();
});

async function mountPanel(options: {
  items: ExpertMarketSummary[];
  detailOverride?: (idOrSlug: string) => ExpertMarketDetail;
  locale?: "zh-CN" | "en-US";
}) {
  const listCalls: ExpertMarketListFilter[] = [];
  const setActiveCalls: Array<string | null> = [];
  const mountCalls: string[] = [];
  const catalogEvents: AgentTeamCatalogSnapshot[] = [];
  let activeExpert: ExpertMarketSnapshot["activeExpert"] = null;

  const makeSnap = (items: ExpertMarketSummary[]): ExpertMarketSnapshot => ({
    configured: true,
    connected: true,
    portalUrl: "http://market.example.test",
    allowLocalUpstream: false,
    latencyMs: 8,
    siteTitle: "作家 · 专家市场",
    announcementText: "",
    account: {
      authenticated: false,
      user: null,
      expiresAt: null
    },
    favoriteExpertIds: [],
    myExperts: [],
    activeExpert,
    vaultItems: [],
    items
  });

  const writerApi = {
    expertMarket: {
      snapshot: async (f: ExpertMarketListFilter = {}) => {
        const filtered =
          f.pricing === "free"
            ? options.items.filter((i) => i.isFree)
            : f.pricing === "paid"
              ? options.items.filter((i) => !i.isFree)
              : options.items;
        return makeSnap(filtered);
      },
      list: async (f: ExpertMarketListFilter = {}) => {
        listCalls.push(f);
        if (f.pricing === "free") return options.items.filter((i) => i.isFree);
        if (f.pricing === "paid") return options.items.filter((i) => !i.isFree);
        return options.items;
      },
      detail: async (idOrSlug: string) => {
        if (options.detailOverride) return options.detailOverride(idOrSlug);
        const found =
          options.items.find((i) => i.id === idOrSlug || i.slug === idOrSlug) ??
          options.items[0]!;
        return {
          ...found,
          usageGuide: "输入前三章大纲即可。",
          sampleBefore: "",
          sampleAfter: "",
          contactInfo: "",
          authorBio: ""
        } satisfies ExpertMarketDetail;
      },
      inspectKey: async () => {
        throw new Error("Unused");
      },
      addKey: async () => makeSnap(options.items),
      removeKey: async () => makeSnap(options.items),
      setActiveExpert: async (expertId: string | null) => {
        setActiveCalls.push(expertId);
        const target = options.items.find((i) => i.id === expertId);
        activeExpert = target
          ? {
              expertId: target.id,
              expertTitle: target.title,
              workspaceType: target.workspaceType,
              stageTag: target.stageTag,
              ...(target.isFree ? { isFree: true } : {})
            }
          : null;
        return makeSnap(options.items);
      },
      mountToTeam: async (input: { expertId: string }) => {
        mountCalls.push(input.expertId);
        return {
          teamId: "starter_long",
          teamName: "长篇通用团队",
          subagentId: "cloud_free-opening-hook",
          subagentName: "云端·开源黄金三章破局师"
        };
      }
    },
    agentTeams: {
      list: async () =>
        ({
          activeBookTeamIds: {},
          enabledTeamIds: {},
          teams: [],
          builtinSubagents: {
            skill: { enabled: true, description: "" },
            material: { enabled: true, description: "" },
            team: { enabled: true, description: "" }
          }
        }) as never
    }
  };

  vi.stubGlobal("window", {
    writer: writerApi,
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis)
  });
  vi.stubGlobal("document", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getElementById: () => null
  });

  const i18n = createI18n({
    legacy: false,
    globalInjection: false,
    locale: options.locale ?? "zh-CN",
    fallbackLocale: "zh-CN",
    messages: { "zh-CN": {}, "en-US": {} }
  });

  const root = new TestNode("div");
  const renderer = createTestRenderer(root);
  const app = renderer.createApp({
    render: () =>
      h(ExpertMarketPanel, {
        onCatalogChange: (catalog: AgentTeamCatalogSnapshot) => {
          catalogEvents.push(catalog);
        }
      })
  });
  app.provide(ssrContextKey, { modules: new Set() });
  app.use(i18n);
  app.mount(root);
  unmounts.push(() => app.unmount());
  await flushUi();

  return { root, listCalls, setActiveCalls, mountCalls, catalogEvents };
}

describe("ExpertMarketPanel", () => {
  it("keeps en-US copy free of Han characters and preserves parity with zh-CN", () => {
    const zh = resolveExpertMarketCopy("zh-CN");
    const en = resolveExpertMarketCopy("en-US");
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());

    const hanRegex = /\p{Script=Han}/u;
    for (const [key, val] of Object.entries(en)) {
      if (typeof val === "string") {
        expect(hanRegex.test(val), `Han found in en-US.${key}`).toBe(false);
      } else if (val && typeof val === "object") {
        for (const [subKey, subVal] of Object.entries(
          val as Record<string, string>
        )) {
          expect(
            hanRegex.test(subVal),
            `Han found in en-US.${key}.${subKey}`
          ).toBe(false);
        }
      }
    }
  });

  it("renders free badge, open-source attribution, and keyless actions on free experts while gating paid experts", async () => {
    const freeItem = makeSummary();
    const paidItem = makeSummary({
      id: "exp_paid_1",
      slug: "paid-auditor",
      title: "付费连续性审校官",
      isFree: false,
      antiExtractEnabled: true,
      sourceAuthor: "",
      sourceLicense: "",
      sourceRepoUrl: "",
      sourceFileUrl: ""
    });

    const { root, setActiveCalls, mountCalls, catalogEvents } =
      await mountPanel({
        items: [freeItem, paidItem]
      });

    const cards = findByClass(root, "em-card");
    expect(cards).toHaveLength(2);
    const freeCard = cards.find((c) =>
      textOf(c).includes("开源黄金三章破局师")
    )!;
    const paidCard = cards.find((c) => textOf(c).includes("付费连续性审校官"))!;

    expect(findByClass(freeCard, "is-free")).toHaveLength(1);
    const freeText = textOf(freeCard);
    expect(freeText).toContain("免费开源");
    expect(freeText).toContain("Alice Writer");
    expect(freeText).toContain("MIT");
    expect(freeText).not.toContain("凭卡解锁");

    expect(findButtonByText(freeCard, "设为当前执笔")).toBeDefined();
    expect(findButtonByText(freeCard, "加入写文团队")).toBeDefined();
    expect(findButtonByText(freeCard, "输入卡密解锁")).toBeUndefined();

    expect(textOf(paidCard)).toContain("凭卡解锁");
    expect(findButtonByText(paidCard, "输入卡密解锁")).toBeDefined();
    expect(findButtonByText(paidCard, "设为当前执笔")).toBeUndefined();

    findButtonByText(freeCard, "设为当前执笔")!.dispatch("click");
    await flushUi();
    expect(setActiveCalls).toEqual(["exp_free_1"]);
    expect(activeCloudExpert.value).toMatchObject({
      expertId: "exp_free_1",
      isFree: true
    });

    findButtonByText(freeCard, "加入写文团队")!.dispatch("click");
    await flushUi();
    expect(mountCalls).toEqual(["exp_free_1"]);
    expect(catalogEvents).toHaveLength(1);
  });

  it("filters catalog by pricing pills and renders detail modal attribution & keyless buttons", async () => {
    const freeItem = makeSummary();
    const paidItem = makeSummary({
      id: "exp_paid_1",
      slug: "paid-auditor",
      title: "付费连续性审校官",
      isFree: false,
      sourceAuthor: "",
      sourceLicense: "",
      sourceRepoUrl: "",
      sourceFileUrl: ""
    });

    const { root, listCalls } = await mountPanel({
      items: [freeItem, paidItem]
    });

    findButtonByText(root, "免费开源")!.dispatch("click");
    await flushUi();
    expect(listCalls.at(-1)?.pricing).toBe("free");

    findButtonByText(root, "付费卡密")!.dispatch("click");
    await flushUi();
    expect(listCalls.at(-1)?.pricing).toBe("paid");

    findButtonByText(root, "全部")!.dispatch("click");
    await flushUi();
    expect(listCalls.at(-1)?.pricing).toBeUndefined();

    const freeCard = findByClass(root, "em-card").find((c) =>
      textOf(c).includes("开源黄金三章破局师")
    )!;
    findButtonByText(freeCard, "详情与样章")!.dispatch("click");
    await flushUi();

    const modal = findByClass(root, "em-modal-wide")[0]!;
    expect(modal).toBeDefined();
    expect(findByClass(modal, "is-free").length).toBeGreaterThanOrEqual(1);
    const modalText = textOf(modal);
    expect(modalText).toContain("Alice Writer");
    expect(modalText).toContain("MIT");
    expect(findButtonByText(modal, "加入写文团队")).toBeDefined();
    expect(findButtonByText(modal, "设为当前执笔")).toBeDefined();
    const links = walk(modal).filter((n) => n.tag === "a");
    expect(links.map((l) => l.props.href)).toEqual([
      "https://github.com/example-org/open-novel-skills",
      "https://github.com/example-org/open-novel-skills/blob/main/opening.md"
    ]);
  });

  it("sanitizes unsafe javascript: and data: attribution URLs", async () => {
    const unsafeFreeItem = makeSummary({
      id: "exp_unsafe_1",
      slug: "unsafe-links",
      title: "外链过滤测试专家",
      sourceRepoUrl: "javascript:alert(1)",
      sourceFileUrl: "data:text/html,<script>alert(1)</script>"
    });

    const { root } = await mountPanel({ items: [unsafeFreeItem] });
    expect(walk(root).filter((n) => n.tag === "a")).toHaveLength(0);

    findButtonByText(root, "详情与样章")!.dispatch("click");
    await flushUi();
    expect(walk(root).filter((n) => n.tag === "a")).toHaveLength(0);
  });
});
