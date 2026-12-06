import { createRenderer, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useContainerBreakpointAttrs } from "./useContainerBreakpointAttrs";

class FakeResizeObserver {
  static latest: FakeResizeObserver | null = null;
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.latest = this;
  }
  observe(): void {}
  disconnect(): void {
    if (FakeResizeObserver.latest === this) FakeResizeObserver.latest = null;
  }
  unobserve(): void {}
  emit(width: number, target: Element): void {
    this.callback(
      [
        {
          target,
          contentRect: { width } as DOMRectReadOnly,
          borderBoxSize: [],
          contentBoxSize: [],
          devicePixelContentBoxSize: []
        }
      ],
      this
    );
  }
}

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.unstubAllGlobals();
  FakeResizeObserver.latest = null;
});

describe("useContainerBreakpointAttrs", () => {
  it("only writes attributes when the matched breakpoint set changes", async () => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    const attrs = new Map<string, string>();
    const setAttribute = vi.fn((name: string, value: string) => {
      attrs.set(name, value);
    });
    const removeAttribute = vi.fn((name: string) => {
      attrs.delete(name);
    });
    const element = {
      getBoundingClientRect: () => ({ width: 600 }),
      setAttribute,
      removeAttribute,
      hasAttribute: (name: string) => attrs.has(name)
    } as unknown as HTMLElement;
    const target = ref<HTMLElement | null>(null);
    const renderer = createRenderer({
      patchProp: () => {},
      insert: () => {},
      remove: () => {},
      createElement: () => ({}),
      createText: () => ({}),
      createComment: () => ({}),
      setText: () => {},
      setElementText: () => {},
      parentNode: () => null,
      nextSibling: () => null
    });
    const app = renderer.createApp({
      setup() {
        useContainerBreakpointAttrs(target, [
          { attr: "data-cq-a", maxWidth: 500 },
          { attr: "data-cq-b", maxWidth: 400 }
        ]);
        return () => h("div");
      }
    });
    app.mount({});
    cleanups.push(() => app.unmount());
    target.value = element;
    await nextTick();
    expect(attrs.has("data-cq-a")).toBe(false);

    FakeResizeObserver.latest?.emit(450, element);
    expect(attrs.has("data-cq-a")).toBe(true);
    expect(attrs.has("data-cq-b")).toBe(false);
    setAttribute.mockClear();
    removeAttribute.mockClear();

    FakeResizeObserver.latest?.emit(440, element);
    expect(setAttribute).not.toHaveBeenCalled();
    expect(removeAttribute).not.toHaveBeenCalled();

    FakeResizeObserver.latest?.emit(350, element);
    expect(attrs.has("data-cq-b")).toBe(true);
  });
});
