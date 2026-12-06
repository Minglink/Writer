import { createPinia, setActivePinia } from "pinia";
import {
  createRenderer,
  h,
  nextTick,
  ssrContextKey,
  type Component
} from "vue";

export class TestNode {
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
    return walkNodes(this).filter((n) => n.tag === "option");
  }

  dispatchEvent(event: { type?: string }): void {
    if (event.type) this.dispatch(event.type);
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
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ target: this, currentTarget: this, preventDefault() {} });
    }
  }
}

export function createTestDomRenderer(teleportRoot?: TestNode) {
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
    createElement(tag) {
      return new TestNode(tag);
    },
    createText(text) {
      const node = new TestNode("#text");
      node.text = text;
      return node;
    },
    createComment() {
      return new TestNode("#comment");
    },
    setText(node, text) {
      node.text = text;
    },
    setElementText(node, text) {
      node.children = [];
      node.text = text;
    },
    parentNode(node) {
      return node.parent;
    },
    nextSibling(node) {
      const siblings = node.parent?.children ?? [];
      const index = siblings.indexOf(node);
      return index >= 0 ? (siblings[index + 1] ?? null) : null;
    },
    querySelector(selector: string) {
      if (selector === "body" && teleportRoot) {
        if (!persistentBody) {
          persistentBody = new TestNode("body");
        }
        if (persistentBody.parent !== teleportRoot) {
          persistentBody.parent = teleportRoot;
          teleportRoot.children.push(persistentBody);
        }
        return persistentBody;
      }
      return new TestNode(selector || "body");
    },
    insertStaticContent(content, parent, anchor) {
      const node = new TestNode("#static");
      node.props.innerHTML = content;
      node.text = content
        .replace(/<[^>]+>/gu, " ")
        .replace(/\s+/gu, " ")
        .trim();
      node.parent = parent;
      const index = anchor ? parent.children.indexOf(anchor) : -1;
      if (index >= 0) parent.children.splice(index, 0, node);
      else parent.children.push(node);
      return [node, node];
    }
  });
}

export function walkNodes(root: TestNode): TestNode[] {
  const result: TestNode[] = [];
  const visit = (node: TestNode) => {
    result.push(node);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return result;
}

export function nodeText(node: TestNode): string {
  if (node.tag === "#text") return node.text;
  const innerHtml =
    typeof node.props.innerHTML === "string" ? node.props.innerHTML : "";
  return node.text + innerHtml + node.children.map(nodeText).join("");
}

export function findNodes(
  root: TestNode,
  predicate: (node: TestNode) => boolean
): TestNode[] {
  return walkNodes(root).filter(predicate);
}

export function findByTag(root: TestNode, tag: string): TestNode[] {
  return findNodes(root, (n) => n.tag === tag);
}

export function findById(root: TestNode, id: string): TestNode | undefined {
  return walkNodes(root).find((n) => n.props.id === id);
}

export function findByClass(root: TestNode, className: string): TestNode[] {
  return findNodes(root, (n) => {
    const cls = n.props.class;
    return typeof cls === "string" && cls.split(/\s+/u).includes(className);
  });
}

export function findButtonByText(
  root: TestNode,
  snippet: string
): TestNode | undefined {
  return findByTag(root, "button").find((btn) =>
    nodeText(btn).includes(snippet)
  );
}

export async function clickNode(node: TestNode): Promise<void> {
  const handler = node.props.onClick;
  if (typeof handler === "function") {
    await (handler as (event: unknown) => unknown)({
      currentTarget: node,
      target: node,
      preventDefault() {}
    });
  }
  await nextTick();
}

export async function setInputValue(
  node: TestNode,
  value: string
): Promise<void> {
  node.value = value;
  const onInput = node.props.onInput;
  if (typeof onInput === "function") {
    (onInput as (e: unknown) => void)({
      target: node,
      currentTarget: node,
      preventDefault() {}
    });
  }
  const onUpdate = node.props["onUpdate:modelValue"];
  if (typeof onUpdate === "function") {
    (onUpdate as (v: string) => void)(value);
  }
  node.dispatch("input");
  await nextTick();
}

export async function setCheckboxValue(
  node: TestNode,
  checked: boolean
): Promise<void> {
  node.checked = checked;
  node.props.checked = checked;
  node.dispatch("change");
  const onChange = node.props.onChange;
  if (typeof onChange === "function") {
    (onChange as (e: unknown) => void)({
      target: node,
      currentTarget: node,
      preventDefault() {}
    });
  }
  const onUpdate = node.props["onUpdate:modelValue"];
  if (typeof onUpdate === "function") {
    (onUpdate as (v: boolean) => void)(checked);
  }
  await nextTick();
}

export async function setSelectValue(
  node: TestNode,
  value: string
): Promise<void> {
  node.value = value;
  for (const opt of node.options) {
    const optVal =
      opt.props.value !== undefined ? String(opt.props.value) : opt.value;
    opt.selected = optVal === value;
  }
  node.dispatch("change");
  const onChange = node.props.onChange;
  if (typeof onChange === "function") {
    (onChange as (e: unknown) => void)({
      target: node,
      currentTarget: node,
      preventDefault() {}
    });
  }
  const onUpdate = node.props["onUpdate:modelValue"];
  if (typeof onUpdate === "function") {
    (onUpdate as (v: string) => void)(value);
  }
  await nextTick();
}

export async function submitFormNode(node: TestNode): Promise<void> {
  const handler = node.props.onSubmit;
  if (typeof handler === "function") {
    await (handler as (e: unknown) => unknown)({
      currentTarget: node,
      target: node,
      preventDefault() {}
    });
  }
  await nextTick();
}

export async function flushUi(rounds = 6, delayMs = 20): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await nextTick();
    await new Promise<void>((resolve) => {
      globalThis.setTimeout(resolve, delayMs);
    });
  }
  await nextTick();
}

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

export interface RecordedWebFetch {
  readonly url: string;
  readonly method: string;
}

export interface WebUiHarness {
  readonly pinia: ReturnType<typeof createPinia>;
  readonly recordedFetches: RecordedWebFetch[];
  readonly clipboardWrites: string[];
  mountView<P extends Record<string, unknown>>(
    component: Component,
    props?: P
  ): { root: TestNode; unmount: () => void };
  setUserToken(token: string | null): void;
  cleanup(): void;
}

const originalFetch = globalThis.fetch;
let cachedWebRouter:
  | {
      navigateTo(target: string): void;
    }
  | undefined;

function restoreGlobalDescriptor(
  key: "window" | "document" | "navigator",
  descriptor: PropertyDescriptor | undefined
): void {
  if (descriptor) {
    Object.defineProperty(globalThis, key, descriptor);
  } else {
    Reflect.deleteProperty(globalThis, key);
  }
}

export function createWebUiHarness(marketBaseUrl: string): WebUiHarness {
  const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, "window");
  const origDocumentDesc = Object.getOwnPropertyDescriptor(
    globalThis,
    "document"
  );
  const origNavigatorDesc = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator"
  );
  const prevFetch = globalThis.fetch;

  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const clipboardWrites: string[] = [];
  const recordedFetches: RecordedWebFetch[] = [];
  const docElement = new TestNode("html");
  const docBody = new TestNode("body");
  let currentPath = "/";
  let cleanedUp = false;

  const mockWindow = {
    location: {
      get pathname() {
        return currentPath.split("?")[0] || "/";
      },
      get search() {
        const q = currentPath.indexOf("?");
        return q >= 0 ? currentPath.slice(q) : "";
      }
    },
    history: {
      pushState(_state: unknown, _title: string, target: string) {
        currentPath = target;
      }
    },
    localStorage,
    sessionStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
    scrollTo: () => {},
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis)
  };

  Object.defineProperty(globalThis, "window", {
    value: mockWindow,
    configurable: true,
    writable: true
  });
  Object.defineProperty(globalThis, "document", {
    value: { documentElement: docElement, body: docBody },
    configurable: true,
    writable: true
  });
  Object.defineProperty(globalThis, "navigator", {
    value: {
      clipboard: {
        writeText: async (text: string) => {
          clipboardWrites.push(text);
        }
      }
    },
    configurable: true,
    writable: true
  });

  if (cachedWebRouter) {
    cachedWebRouter.navigateTo("/");
  } else {
    void import("../../web/router").then((mod) => {
      cachedWebRouter = mod;
      if (!cleanedUp) {
        mod.navigateTo("/");
      }
    });
  }

  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit
  ) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const targetUrl = rawUrl.startsWith("/")
      ? `${marketBaseUrl}${rawUrl}`
      : rawUrl;
    recordedFetches.push({
      url: targetUrl,
      method: init?.method ?? "GET"
    });
    return originalFetch(targetUrl, init);
  }) as typeof fetch;

  const pinia = createPinia();
  setActivePinia(pinia);

  const activeUnmounts: Array<() => void> = [];

  return {
    pinia,
    recordedFetches,
    clipboardWrites,
    mountView(component, props) {
      const root = new TestNode("div");
      const renderer = createTestDomRenderer(root);
      const app = renderer.createApp({
        render: () => h(component, props ?? {})
      });
      app.provide(ssrContextKey, { modules: new Set() });
      app.use(pinia);
      app.mount(root);
      const unmount = () => app.unmount();
      activeUnmounts.push(unmount);
      return { root, unmount };
    },
    setUserToken(token) {
      if (token) {
        localStorage.setItem("writer_user_session_token", token);
      } else {
        localStorage.removeItem("writer_user_session_token");
        sessionStorage.removeItem("writer_user_session_token");
      }
    },
    cleanup() {
      if (cleanedUp) return;
      cleanedUp = true;
      while (activeUnmounts.length > 0) {
        activeUnmounts.pop()?.();
      }
      localStorage.clear();
      sessionStorage.clear();
      cachedWebRouter?.navigateTo("/");
      setActivePinia(undefined as never);
      globalThis.fetch = prevFetch;
      restoreGlobalDescriptor("window", origWindowDesc);
      restoreGlobalDescriptor("document", origDocumentDesc);
      restoreGlobalDescriptor("navigator", origNavigatorDesc);
    }
  };
}
