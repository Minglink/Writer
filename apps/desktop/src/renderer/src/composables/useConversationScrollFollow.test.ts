import { nextTick, reactive, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "../types/conversation";
import { mountConversationTestSetup } from "./conversation-view.test-support";
import { useConversationScrollFollow } from "./useConversationScrollFollow";
import { useConversationContentGroups } from "./useConversationContentGroups";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("conversation scroll following", () => {
  it("keeps upward reading locked through streamed updates and unlocks for the next response", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0)
    );
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    const state = reactive({
      responding: true,
      session: "session-1",
      messages: [
        {
          id: "assistant",
          role: "assistant",
          status: "streaming",
          content: "测试回复",
          createdAt: "2026-09-11T00:00:00.000Z"
        }
      ] as ChatMessage[]
    });
    const { result, unmount } = mountConversationTestSetup(() =>
      useConversationScrollFollow({
        messages: () => state.messages,
        responding: () => state.responding,
        currentSessionId: () => state.session
      })
    );
    const element = {
      scrollTop: 0,
      clientHeight: 200,
      scrollHeight: 1_000,
      classList: { add: vi.fn(), remove: vi.fn() }
    };
    result.scroller.value = element as unknown as HTMLElement;
    await nextTick();
    vi.runOnlyPendingTimers();
    expect(element.scrollTop).toBe(800);
    result.handleConversationWheel({ deltaY: -10 } as WheelEvent);
    element.scrollTop = 300;
    result.handleConversationScroll();
    state.messages[0]!.content += "继续生成";
    element.scrollHeight = 1_500;
    await nextTick();
    vi.runOnlyPendingTimers();
    expect(element.scrollTop).toBe(300);
    expect(result.tailFollowLockedForResponse.value).toBe(true);
    state.responding = false;
    state.messages[0]!.status = "completed";
    await nextTick();
    await nextTick();
    expect(element.scrollTop).toBe(300);
    state.responding = true;
    await nextTick();
    await nextTick();
    vi.runOnlyPendingTimers();
    expect(result.tailFollowLockedForResponse.value).toBe(false);
    expect(element.scrollTop).toBe(1_300);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not falsely lock tail following when DOM shrinkage clamps scrollTop downward on first send", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0)
    );
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    const state = reactive({
      responding: false,
      session: "session-clamp",
      messages: [] as ChatMessage[]
    });
    const { result, unmount } = mountConversationTestSetup(() =>
      useConversationScrollFollow({
        messages: () => state.messages,
        responding: () => state.responding,
        currentSessionId: () => state.session
      })
    );
    const element = {
      scrollTop: 140,
      clientHeight: 400,
      scrollHeight: 700,
      classList: { add: vi.fn(), remove: vi.fn() }
    };
    result.scroller.value = element as unknown as HTMLElement;
    await nextTick();
    vi.runOnlyPendingTimers();

    // User sends first message: #empty unmounts, short message list mounts,
    // browser clamps scrollTop from 300 -> 0 and fires scroll BEFORE rAF.
    state.responding = true;
    state.messages.push(
      {
        id: "user-1",
        role: "user",
        content: "写第一章",
        createdAt: "2026-09-11T00:00:00.000Z"
      },
      {
        id: "assistant-1",
        role: "assistant",
        status: "streaming",
        content: "",
        createdAt: "2026-09-11T00:00:01.000Z"
      }
    );
    element.scrollHeight = 400;
    element.scrollTop = 0;
    result.handleConversationScroll();

    expect(result.tailFollowLockedForResponse.value).toBe(false);
    expect(result.followsConversationTail.value).toBe(true);

    // Streaming grows the assistant message past viewport height.
    state.messages[1]!.content = "长篇正文开始流出……";
    element.scrollHeight = 1_200;
    await nextTick();
    vi.runOnlyPendingTimers();
    expect(element.scrollTop).toBe(800);
    unmount();
  });

  it("repins during an active stream when the user scrolls back to the bottom", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      setTimeout(() => callback(0), 0)
    );
    vi.stubGlobal("cancelAnimationFrame", clearTimeout);
    const state = reactive({
      responding: true,
      session: "session-repin",
      messages: [
        {
          id: "assistant-repin",
          role: "assistant",
          status: "streaming",
          content: "第一段",
          createdAt: "2026-09-11T00:00:00.000Z"
        }
      ] as ChatMessage[]
    });
    const { result, unmount } = mountConversationTestSetup(() =>
      useConversationScrollFollow({
        messages: () => state.messages,
        responding: () => state.responding
      })
    );
    const element = {
      scrollTop: 800,
      clientHeight: 200,
      scrollHeight: 1_000,
      classList: { add: vi.fn(), remove: vi.fn() }
    };
    result.scroller.value = element as unknown as HTMLElement;
    await nextTick();
    vi.runOnlyPendingTimers();

    // User wheels up to read earlier content.
    result.handleConversationWheel({ deltaY: -40 } as WheelEvent);
    element.scrollTop = 400;
    result.handleConversationScroll();
    expect(result.followsConversationTail.value).toBe(false);

    // User wheels back down to the bottom while response is still streaming.
    result.handleConversationWheel({ deltaY: 80 } as WheelEvent);
    element.scrollTop = 780;
    result.handleConversationScroll();
    expect(result.tailFollowLockedForResponse.value).toBe(false);
    expect(result.followsConversationTail.value).toBe(true);

    state.messages[0]!.content += "后续新段落";
    element.scrollHeight = 1_400;
    await nextTick();
    vi.runOnlyPendingTimers();
    expect(element.scrollTop).toBe(1_200);
    unmount();
  });

  it("chases delayed StreamingMarkdown and footer ResizeObserver layout shifts", async () => {
    let resizeCallback: ResizeObserverCallback | undefined;
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb;
      }
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
    }
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    const contentEl = ref<HTMLElement | undefined>({
      nodeType: 1
    } as unknown as HTMLElement);
    const state = reactive({
      responding: true,
      messages: [
        {
          id: "assistant-ro",
          role: "assistant",
          status: "streaming",
          content: "节流渲染",
          createdAt: "2026-09-11T00:00:00.000Z"
        }
      ] as ChatMessage[]
    });
    const { result, unmount } = mountConversationTestSetup(() =>
      useConversationScrollFollow({
        messages: () => state.messages,
        responding: () => state.responding,
        contentElement: contentEl
      })
    );
    const element = {
      nodeType: 1,
      scrollTop: 600,
      clientHeight: 400,
      scrollHeight: 1_000,
      classList: { add: vi.fn(), remove: vi.fn() }
    };
    result.scroller.value = element as unknown as HTMLElement;
    await nextTick();

    // 60ms later StreamingMarkdown flushes v-html without any reactive state change.
    element.scrollHeight = 1_360;
    resizeCallback?.([], {} as ResizeObserver);
    expect(element.scrollTop).toBe(960);

    // Approval card opens in footer, shrinking clientHeight from 400 -> 240.
    element.clientHeight = 240;
    resizeCallback?.([], {} as ResizeObserver);
    expect(element.scrollTop).toBe(1_120);
    unmount();
  });

  it("never defers the trailing message group in 512+ message conversations", () => {
    const messages: ChatMessage[] = Array.from({ length: 520 }, (_, index) => ({
      id: `m-${index}`,
      role: index % 2 === 0 ? "user" : "assistant",
      status: "completed",
      content: `消息 ${index}`,
      createdAt: "2026-09-11T00:00:00.000Z"
    }));
    const { result, unmount } = mountConversationTestSetup(() =>
      useConversationContentGroups({
        messages: () => messages,
        enabled: () => true,
        pinnedIds: () => []
      })
    );
    expect(result.groups.value.length).toBeGreaterThan(1);
    expect(result.canDefer(result.groups.value[0]!)).toBe(true);
    expect(result.canDefer(result.groups.value.at(-1)!)).toBe(false);
    unmount();
  });
});
