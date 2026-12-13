// @vitest-environment writer-renderer
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, h, markRaw, reactive } from "vue";
import { setAppLanguage } from "../i18n";
import LongBookSearchPanel from "./LongBookSearchPanel.vue";

class TestNode extends EventTarget {
  parent: TestNode | null = null;
  children: TestNode[] = [];
  props: Record<string, unknown> = {};
  value = "";
  text = "";
  focus() {}
  select() {}
  scrollIntoView = vi.fn();

  findAll(name: string): TestNode[] {
    return [
      ...(String(this.props.class)
        .split(" ")
        .includes("long-book-search-" + name)
        ? [this]
        : []),
      ...this.children.flatMap((child) => child.findAll(name))
    ];
  }
  querySelector(selector: string) {
    if (selector.startsWith("mark"))
      return this.findAll("mark").find((node) => node.props["aria-current"]);
    return this.findAll("hit").find((node) => node.props["aria-selected"]);
  }
  click() {
    (this.props.onClick as () => void)();
  }
}

function remove(node: TestNode) {
  if (node.parent)
    node.parent.children.splice(node.parent.children.indexOf(node), 1);
  node.parent = null;
}
const createNode = () => markRaw(new TestNode());
const renderer = createRenderer<TestNode, TestNode>({
  patchProp(node, key, _old, value) {
    node.props[key] = value;
  },
  insert(node, parent, anchor) {
    remove(node);
    node.parent = parent;
    parent.children.splice(
      anchor ? parent.children.indexOf(anchor) : parent.children.length,
      0,
      node
    );
  },
  remove,
  createElement: createNode,
  createText: createNode,
  createComment: createNode,
  setText(node, text) {
    node.text = text;
  },
  setElementText(node, text) {
    node.text = text;
  },
  parentNode: (node) => node.parent,
  nextSibling: (node) =>
    node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null
});

function result(title: string, count = 1, nextCursor: string | null = null) {
  const hits = Array.from({ length: count }, (_, i) => ({
    fileId: title + i,
    title,
    root: "draft",
    snippet: title,
    start: i,
    end: i + 1
  }));
  return { hits, nextCursor };
}

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const unmounts: (() => void)[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setAppLanguage("zh-CN", "zh-CN");
});
const settle = () => vi.advanceTimersByTimeAsync(0);

async function mount(
  search = vi.fn().mockResolvedValue(result("雪", 3)),
  prepareSearch?: () => Promise<boolean>
) {
  const readDocument = vi
    .fn()
    .mockResolvedValue({ content: "雪", nextOffset: null });
  const onSelect = vi.fn();
  const onClose = vi.fn();
  vi.stubGlobal("window", { writer: { long: { search, readDocument } } });
  vi.stubGlobal("document", { activeElement: null });
  const props = reactive({ bookId: "book-1", initialQuery: "雪" });
  const root = createNode();
  const app = renderer.createApp({
    render: () =>
      h(LongBookSearchPanel, {
        ...props,
        onSelect,
        onClose,
        ...(prepareSearch ? { prepareSearch } : {})
      })
  });
  app.mount(root);
  unmounts.push(() => app.unmount());
  await settle();
  const find = (name: string, index = 0) => root.findAll(name)[index]!;
  const input = find("input");
  function type(value: string) {
    input.value = value;
    input.dispatchEvent(new Event("input"));
  }
  function key(key: string, target = input, isComposing = false) {
    const event = {
      key,
      target,
      isComposing,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    };
    (find("panel").props.onKeydown as (e: typeof event) => void)(event);
    return event;
  }
  return {
    props,
    root,
    find,
    type,
    key,
    input,
    search,
    readDocument,
    onSelect,
    onClose
  };
}

describe("whole-book search interactions", () => {
  it("brings the selected match into view in long excerpts and highlights canonically equivalent text", async () => {
    const page = result("雲");
    const hit = page.hits[0]!;
    hit.start = 390;
    hit.end = 395;
    hit.snippet = "前".repeat(90) + "Cafe\u0301归来";
    const { type, find, readDocument } = await mount(
      vi.fn().mockResolvedValue(page)
    );
    type("Café");
    await vi.advanceTimersByTimeAsync(120);
    expect(find("mark")?.text.normalize("NFC")).toBe("Café");
    expect(find("hit-snippet").children[0]!.text.length).toBeLessThan(14);
    readDocument.mockResolvedValueOnce({
      content: "前".repeat(360) + "Cafe\u0301归来",
      nextOffset: null
    });
    find("hit").click();
    await settle();
    expect(find("mark", 1)?.text.normalize("NFC")).toBe("Café");
    expect(find("mark", 1).scrollIntoView).toHaveBeenCalledWith({
      block: "nearest"
    });
    expect(hit.snippet).toBe("前".repeat(90) + "Cafe\u0301归来");
  });
  it("waits for the draft, discarding preparation completed for an older query", async () => {
    const old = deferred();
    const current = deferred();
    const prepareSearch = vi
      .fn()
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    const { type, search, find } = await mount(undefined, prepareSearch);
    expect(search).not.toHaveBeenCalled();
    type("月");
    await vi.advanceTimersByTimeAsync(120);
    expect(prepareSearch).toHaveBeenCalledTimes(2);
    old.resolve(true);
    await settle();
    expect(search).not.toHaveBeenCalled();
    expect(find("status").text).toContain("正在检索");
    current.resolve(true);
    await settle();
    expect(search).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ query: "月" })
    );
  });

  it("asks the author to save before retry and recovers from rejected preparation", async () => {
    const prepareSearch = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error("saving failed"))
      .mockResolvedValueOnce(true);
    const { search, find } = await mount(undefined, prepareSearch);
    expect(search).not.toHaveBeenCalled();
    expect(find("status").text).toBe("文稿尚未保存，请保存后重试。");
    setAppLanguage("en-US", "zh-CN");
    await settle();
    expect(find("status").text).toContain("Save");
    find("retry").click();
    await settle();
    expect(search).not.toHaveBeenCalled();
    find("retry").click();
    await settle();
    expect(search).toHaveBeenCalledOnce();
    expect(find("retry")).toBeUndefined();
  });

  it("invalidates old previews and hits immediately, including replies during debounce", async () => {
    const { find, type, key, readDocument, search, onSelect } = await mount();
    const preview = deferred();
    readDocument.mockReturnValueOnce(preview.promise);
    find("hit").click();
    await settle();
    expect(find("preview")).toBeDefined();
    const stale = deferred();
    search
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(result("月"));
    type("雨");
    await settle();
    key("Enter");
    expect(onSelect).not.toHaveBeenCalled();
    expect(find("preview")).toBeUndefined();
    expect(find("hit")).toBeUndefined();
    await vi.advanceTimersByTimeAsync(120);
    type("月");
    stale.resolve(result("雨"));
    preview.resolve({ content: "旧预览", nextOffset: null });
    await settle();
    expect(find("hit")).toBeUndefined();
    await vi.advanceTimersByTimeAsync(120);
    expect(find("hit-title").text).toBe("月");
    expect(find("preview")).toBeUndefined();
  });

  it("clears preview on scope and book changes and discards late results", async () => {
    const { find, props, readDocument, search } = await mount();
    find("hit").click();
    await settle();
    expect(readDocument).toHaveBeenCalledOnce();
    const stale = deferred();
    search
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(result("新书"));
    find("scope", 1).click();
    await settle();
    expect(find("preview")).toBeUndefined();
    expect(find("hit")).toBeUndefined();
    props.bookId = "book-2";
    await settle();
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ bookId: "book-2", scope: "draft" })
    );
    stale.resolve(result("旧书"));
    await settle();
    expect(find("hit-title").text).toBe("新书");
    expect(find("preview")).toBeUndefined();
  });

  it("leaves IME and buttons alone, scrolls the active hit and follows it with Enter", async () => {
    const { key, input, find, onSelect, onClose } = await mount();
    for (const k of ["Enter", "ArrowDown", "Escape"])
      expect(key(k, input, true).preventDefault).not.toHaveBeenCalled();
    expect(key("Enter", find("scope")).preventDefault).not.toHaveBeenCalled();
    expect(key("Enter", find("close")).preventDefault).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    key("ArrowUp");
    await settle();
    expect(find("hit", 2).scrollIntoView).toHaveBeenCalledWith({
      block: "nearest"
    });
    key("Enter");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ start: 2 })
    );
  });

  it("keeps exactly 50 final hits without reporting a truncated page", async () => {
    const { find } = await mount(vi.fn().mockResolvedValue(result("雪", 50)));
    expect(find("status").text).toContain("找到 50 处命中");
    expect(find("next")).toBeUndefined();
  });

  it("keeps the previous page on failure, retries the cursor and lets the author go back", async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce(result("雪", 50, "next"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(result("晴", 1))
      .mockResolvedValueOnce(result("雪", 50, "next"));
    const { find, root } = await mount(search);
    find("next").click();
    await settle();
    expect(root.findAll("hit")).toHaveLength(50);
    expect(find("retry").text).toBe("重试");
    setAppLanguage("en-US", "zh-CN");
    await settle();
    expect(find("retry").text).toBe("Retry");
    find("retry").click();
    await settle();
    expect(search.mock.calls[2]![0]).toMatchObject({
      cursor: "next",
      limit: 50
    });
    expect(root.findAll("hit")).toHaveLength(1);
    expect(find("hit-title").text).toBe("晴");
    find("previous").click();
    await settle();
    expect(search.mock.calls[3]![0]).not.toHaveProperty("cursor");
    expect(root.findAll("hit")).toHaveLength(50);
  });

  it("retries initial failures and scans through sparse pages without repeating a cursor", async () => {
    const search = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(result("", 0, "next"))
      .mockResolvedValueOnce(result("雪", 1, "next"));
    const { find } = await mount(search);
    find("retry").click();
    await settle();
    expect(search).toHaveBeenCalledTimes(3);
    expect(find("hit-title").text).toBe("雪");
    expect(find("next")).toBeUndefined();
  });

  it("keeps the last full page when the remaining files have no matches", async () => {
    const search = vi
      .fn()
      .mockResolvedValueOnce(result("雪", 50, "more-files"))
      .mockResolvedValueOnce(result("", 0));
    const { find, root } = await mount(search);
    find("next").click();
    await settle();
    expect(root.findAll("hit")).toHaveLength(50);
    expect(find("next")).toBeUndefined();
  });

  it("highlights literal query text at the original offsets after Unicode case folding", async () => {
    const search = vi.fn().mockResolvedValue(result("İ初雪.*终"));
    const { type, find } = await mount(search);
    type("初雪.*");
    await vi.advanceTimersByTimeAsync(120);
    expect(find("mark").text).toBe("初雪.*");
    expect(find("mark", 1)).toBeUndefined();
  });

  it("shows a translated empty state and clears it without querying for blanks", async () => {
    const { type, find, search } = await mount(
      vi.fn().mockResolvedValue(result("", 0))
    );
    expect(find("status").text).toContain("未找到与「雪」匹配的内容");
    setAppLanguage("en-US", "zh-CN");
    await settle();
    expect(find("status").text).toContain('No matches found for "雪"');
    type(" ");
    await vi.advanceTimersByTimeAsync(120);
    expect(search).toHaveBeenCalledOnce();
    expect(find("status")).toBeUndefined();
    expect(find("empty")).toBeDefined();
  });

  it("keeps a snippet after a failed preview and retries only the selected document", async () => {
    const { find, search, readDocument, onSelect } = await mount();
    readDocument.mockRejectedValueOnce(new Error("offline"));
    find("hit", 1).click();
    await settle();
    expect(find("preview-content")).toBeDefined();
    find("retry").click();
    await settle();
    expect(readDocument).toHaveBeenLastCalledWith(
      expect.objectContaining({ fileId: "雪1" })
    );
    expect(search).toHaveBeenCalledOnce();
    expect(find("retry")).toBeUndefined();
    find("open-btn").click();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ start: 1 })
    );
  });
});
