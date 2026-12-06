import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref
} from "vue";
import type { LongWorkspaceProposalItem } from "./useLongWorkspaceProposals";
import type { ChatMessage } from "../types/conversation";
import { createTransientScrollbarController } from "../utils/transientScrollbar";

const TAIL_FOLLOW_THRESHOLD = 72;
const REPIN_THRESHOLD = 48;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const candidate = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
  };
  if (candidate.isContentEditable === true) return true;
  const tag =
    typeof candidate.tagName === "string"
      ? candidate.tagName.toUpperCase()
      : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function useConversationScrollFollow(options: {
  messages: () => ChatMessage[];
  responding: () => boolean;
  currentSessionId?: () => string;
  longProposalItems?: () => readonly LongWorkspaceProposalItem[];
  /** Messages sent during a reply, drawn after it until they land. */
  pendingMessageIds?: () => readonly string[];
  /** Optional inner `.message-list` ref observed for async DOM growth. */
  contentElement?: Ref<HTMLElement | undefined>;
  onScroll?: () => void;
}) {
  const scroller = ref<HTMLElement>();
  const conversationScrollbar = createTransientScrollbarController();
  const followsConversationTail = ref(true);
  const tailFollowLockedForResponse = ref(false);
  let lastConversationScrollTop = 0;
  let scrollFrame: number | undefined;
  let recentDownwardUserInput = false;
  let isDraggingScrollbar = false;
  let lastTouchY: number | null = null;
  let lockedStreamingAssistantId: string | null = null;
  let resizeObserver: ResizeObserver | undefined;
  let cleanupScrollerListeners: (() => void) | undefined;

  function activeStreamingAssistantId(): string | null {
    const list = options.messages();
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const msg = list[i];
      if (msg?.role === "assistant" && msg.status === "streaming") {
        return msg.id;
      }
    }
    return null;
  }

  function isNearConversationTail(
    element: HTMLElement,
    threshold = TAIL_FOLLOW_THRESHOLD
  ): boolean {
    return (
      element.scrollHeight - element.scrollTop - element.clientHeight <=
      threshold
    );
  }

  function hasActiveConversationResponse(): boolean {
    return options.responding() || activeStreamingAssistantId() !== null;
  }

  function cancelPendingScrollFrame(): void {
    if (
      scrollFrame !== undefined &&
      typeof globalThis.cancelAnimationFrame === "function"
    ) {
      globalThis.cancelAnimationFrame(scrollFrame);
    }
    scrollFrame = undefined;
  }

  function snapToConversationTail(): void {
    const element = scroller.value;
    if (!element || !followsConversationTail.value) return;
    const tailScrollTop = Math.max(
      0,
      element.scrollHeight - element.clientHeight
    );
    if (Math.abs(element.scrollTop - tailScrollTop) > 1) {
      element.scrollTop = tailScrollTop;
    }
    lastConversationScrollTop = element.scrollTop;
  }

  function lockConversationTailForCurrentResponse(): void {
    recentDownwardUserInput = false;
    followsConversationTail.value = false;
    cancelPendingScrollFrame();
    if (hasActiveConversationResponse()) {
      tailFollowLockedForResponse.value = true;
      lockedStreamingAssistantId = activeStreamingAssistantId();
    }
  }

  function unlockAndFollowConversationTail(): void {
    tailFollowLockedForResponse.value = false;
    lockedStreamingAssistantId = null;
    recentDownwardUserInput = false;
    followsConversationTail.value = true;
    scheduleConversationTailFollow();
  }

  function scrollToConversationTail(): void {
    tailFollowLockedForResponse.value = false;
    lockedStreamingAssistantId = null;
    recentDownwardUserInput = false;
    followsConversationTail.value = true;
    cancelPendingScrollFrame();
    snapToConversationTail();
    scheduleConversationTailFollow();
  }

  function handleConversationWheel(event: WheelEvent): void {
    if (event.deltaY < 0) {
      lockConversationTailForCurrentResponse();
    } else if (event.deltaY > 0) {
      recentDownwardUserInput = true;
      const element = scroller.value;
      if (element && isNearConversationTail(element, REPIN_THRESHOLD)) {
        unlockAndFollowConversationTail();
      }
    }
  }

  function handleConversationScroll(): void {
    const element = scroller.value;
    if (!element) return;
    conversationScrollbar.reveal(element);
    const nextScrollTop = element.scrollTop;
    // Never infer upward user intent from a passive `scrollTop` decrease here:
    // DOM shrinkage (`#empty` unmount, composer clearing, `<details>` closing,
    // pane widening) clamps `scrollTop` downward before `requestAnimationFrame`
    // runs and would falsely lock tail following for the entire response.
    if (isDraggingScrollbar) {
      if (!isNearConversationTail(element, TAIL_FOLLOW_THRESHOLD)) {
        lockConversationTailForCurrentResponse();
      } else if (isNearConversationTail(element, REPIN_THRESHOLD)) {
        tailFollowLockedForResponse.value = false;
        lockedStreamingAssistantId = null;
        followsConversationTail.value = true;
      }
    } else if (hasActiveConversationResponse()) {
      if (
        tailFollowLockedForResponse.value &&
        recentDownwardUserInput &&
        isNearConversationTail(element, REPIN_THRESHOLD)
      ) {
        tailFollowLockedForResponse.value = false;
        lockedStreamingAssistantId = null;
        recentDownwardUserInput = false;
        followsConversationTail.value = true;
      } else {
        followsConversationTail.value = !tailFollowLockedForResponse.value;
      }
    } else {
      tailFollowLockedForResponse.value = false;
      lockedStreamingAssistantId = null;
      followsConversationTail.value = isNearConversationTail(element);
    }
    lastConversationScrollTop = nextScrollTop;
    options.onScroll?.();
  }

  function scheduleConversationTailFollow(): void {
    if (!followsConversationTail.value || scrollFrame !== undefined) {
      return;
    }
    if (typeof globalThis.requestAnimationFrame !== "function") {
      snapToConversationTail();
      return;
    }
    scrollFrame = globalThis.requestAnimationFrame(() => {
      scrollFrame = undefined;
      snapToConversationTail();
    });
  }

  function resetScrollForSession(): void {
    tailFollowLockedForResponse.value = false;
    lockedStreamingAssistantId = null;
    recentDownwardUserInput = false;
    followsConversationTail.value = true;
    void nextTick(() => {
      lastConversationScrollTop = scroller.value?.scrollTop ?? 0;
      snapToConversationTail();
      scheduleConversationTailFollow();
    });
  }

  function syncResizeObserver(): void {
    resizeObserver?.disconnect();
    resizeObserver = undefined;
    if (typeof ResizeObserver === "undefined") return;
    const scrollerEl = scroller.value;
    const contentEl = options.contentElement?.value;
    if (!scrollerEl && !contentEl) return;
    resizeObserver = new ResizeObserver(() => {
      if (!followsConversationTail.value) return;
      snapToConversationTail();
    });
    if (
      scrollerEl &&
      typeof (scrollerEl as { nodeType?: unknown }).nodeType === "number"
    ) {
      resizeObserver.observe(scrollerEl);
    }
    if (
      contentEl &&
      contentEl !== scrollerEl &&
      typeof (contentEl as { nodeType?: unknown }).nodeType === "number"
    ) {
      resizeObserver.observe(contentEl);
    }
  }

  function bindScrollerInteractionListeners(
    element: HTMLElement | undefined
  ): void {
    cleanupScrollerListeners?.();
    cleanupScrollerListeners = undefined;
    if (!element || typeof element.addEventListener !== "function") return;

    const onPointerDown = (event: PointerEvent) => {
      // Detect clicks in the vertical scrollbar track/thumb area.
      const rect =
        typeof element.getBoundingClientRect === "function"
          ? element.getBoundingClientRect()
          : null;
      const inScrollbar = rect
        ? event.clientX >= rect.right - 18
        : event.offsetX >= element.clientWidth - 16;
      if (!inScrollbar) return;
      isDraggingScrollbar = true;
      const stopDragging = () => {
        isDraggingScrollbar = false;
        globalThis.window?.removeEventListener?.("pointerup", stopDragging);
        globalThis.window?.removeEventListener?.("pointercancel", stopDragging);
      };
      globalThis.window?.addEventListener?.("pointerup", stopDragging, {
        once: true
      });
      globalThis.window?.addEventListener?.("pointercancel", stopDragging, {
        once: true
      });
    };

    const onTouchStart = (event: TouchEvent) => {
      lastTouchY = event.touches[0]?.clientY ?? null;
    };

    const onTouchMove = (event: TouchEvent) => {
      const currentY = event.touches[0]?.clientY;
      if (currentY === undefined || lastTouchY === null) return;
      const deltaY = currentY - lastTouchY;
      lastTouchY = currentY;
      if (deltaY > 6) {
        // Finger moved down => scrolling content upward.
        lockConversationTailForCurrentResponse();
      } else if (deltaY < -6) {
        recentDownwardUserInput = true;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      if (
        event.key === "PageUp" ||
        event.key === "Home" ||
        event.key === "ArrowUp"
      ) {
        lockConversationTailForCurrentResponse();
      } else if (event.key === "End") {
        scrollToConversationTail();
      } else if (event.key === "PageDown" || event.key === "ArrowDown") {
        recentDownwardUserInput = true;
      }
    };

    element.addEventListener("pointerdown", onPointerDown, { passive: true });
    element.addEventListener("touchstart", onTouchStart, { passive: true });
    element.addEventListener("touchmove", onTouchMove, { passive: true });
    element.addEventListener("keydown", onKeyDown);

    cleanupScrollerListeners = () => {
      isDraggingScrollbar = false;
      lastTouchY = null;
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("keydown", onKeyDown);
    };
  }

  watch(
    () => [scroller.value, options.contentElement?.value] as const,
    ([scrollerEl]) => {
      bindScrollerInteractionListeners(scrollerEl);
      syncResizeObserver();
      if (scrollerEl && followsConversationTail.value) {
        scheduleConversationTailFollow();
      }
    },
    { immediate: true }
  );

  watch(
    () => {
      const messages = options.messages();
      const message = messages.at(-1);
      return [
        messages.length,
        options.responding(),
        message?.id,
        message?.status ?? "",
        message?.errorMessage?.length ?? 0,
        message?.content.length,
        message?.thinking?.length,
        message?.retry
          ? `${message.retry.state}:${message.retry.attempt}:${message.retry.retryAt ?? ""}`
          : "",
        message?.toolCalls
          ?.map(
            (toolCall) =>
              `${toolCall.status}:${toolCall.argumentsText?.length ?? 0}`
          )
          .join(","),
        message?.subagentRuns
          ?.map((run) =>
            [
              run.subagentRunId,
              run.status,
              run.thinking?.length ?? 0,
              run.output?.length ?? 0,
              run.toolCalls
                .map((toolCall) => `${toolCall.id}:${toolCall.status}`)
                .join(";")
            ].join(":")
          )
          .join(","),
        message?.editProposals
          ?.map(
            (proposal) =>
              `${proposal.id}:${proposal.status}:${proposal.updatedAt}`
          )
          .join(","),
        (options.longProposalItems?.() ?? [])
          .map((item) => `${item.event.id}:${item.status}:${item.error ?? ""}`)
          .join(","),
        options.pendingMessageIds?.().join(",") ?? ""
      ].join("|");
    },
    () => {
      if (!followsConversationTail.value) {
        return;
      }
      scheduleConversationTailFollow();
    },
    { flush: "post" }
  );

  onMounted(async () => {
    await nextTick();
    lastConversationScrollTop = scroller.value?.scrollTop ?? 0;
    scheduleConversationTailFollow();
  });

  // Unlock and follow when a new response begins or when a queued follow-up
  // turn spawns a fresh streaming assistant message in the same flush.
  watch(
    () => [options.responding(), activeStreamingAssistantId()] as const,
    ([responding, streamingId], previous) => {
      const [wasResponding, prevStreamingId] = previous ?? [false, null];
      const startedResponding = responding && !wasResponding;
      const startedNewStreamingTurn =
        streamingId !== null &&
        streamingId !== prevStreamingId &&
        lockedStreamingAssistantId !== null &&
        streamingId !== lockedStreamingAssistantId;
      if (!startedResponding && !startedNewStreamingTurn) return;
      tailFollowLockedForResponse.value = false;
      lockedStreamingAssistantId = null;
      recentDownwardUserInput = false;
      followsConversationTail.value = true;
      void nextTick(() => {
        scheduleConversationTailFollow();
      });
    }
  );

  // Sending a user message (either normally or queued during a reply) always
  // brings the viewport back to the latest message.
  watch(
    () => {
      const tail = options.messages().at(-1);
      return tail?.role === "user" ? tail.id : "";
    },
    (userTailId, previousUserTailId) => {
      if (!userTailId || userTailId === previousUserTailId) return;
      unlockAndFollowConversationTail();
    }
  );

  watch(
    () => options.pendingMessageIds?.() ?? [],
    (next, previous) => {
      if (!next.some((id) => !previous.includes(id))) return;
      unlockAndFollowConversationTail();
    }
  );

  watch(() => options.currentSessionId?.(), resetScrollForSession);

  onBeforeUnmount(() => {
    cancelPendingScrollFrame();
    cleanupScrollerListeners?.();
    resizeObserver?.disconnect();
    conversationScrollbar.dispose();
  });

  return {
    scroller,
    followsConversationTail,
    tailFollowLockedForResponse,
    lastConversationScrollTop: () => lastConversationScrollTop,
    setLastConversationScrollTop: (value: number) => {
      lastConversationScrollTop = value;
    },
    isNearConversationTail,
    hasActiveConversationResponse,
    lockConversationTailForCurrentResponse,
    scrollToConversationTail,
    handleConversationWheel,
    handleConversationScroll,
    scheduleConversationTailFollow,
    resetScrollForSession
  };
}
