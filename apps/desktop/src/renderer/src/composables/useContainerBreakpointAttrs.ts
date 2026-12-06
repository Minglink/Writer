import { onBeforeUnmount, watch, type Ref } from "vue";

/** Discrete width attrs; only writes when the matched set changes. */
export function useContainerBreakpointAttrs(
  element: Ref<HTMLElement | null | undefined>,
  breakpoints: readonly { attr: string; maxWidth: number }[]
): void {
  let observer: ResizeObserver | null = null;
  let lastSignature = "";

  function apply(width: number, target: HTMLElement): void {
    const matched = breakpoints
      .filter((breakpoint) => width <= breakpoint.maxWidth)
      .map((breakpoint) => breakpoint.attr)
      .sort();
    const signature = matched.join("\0");
    if (signature === lastSignature) return;
    lastSignature = signature;
    const active = new Set(matched);
    for (const breakpoint of breakpoints) {
      if (active.has(breakpoint.attr)) target.setAttribute(breakpoint.attr, "");
      else target.removeAttribute(breakpoint.attr);
    }
  }

  function disconnect(): void {
    observer?.disconnect();
    observer = null;
    lastSignature = "";
  }

  watch(
    element,
    (target) => {
      disconnect();
      if (!target || typeof ResizeObserver === "undefined") return;
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        apply(entry.contentRect.width, target);
      });
      observer.observe(target);
      apply(target.getBoundingClientRect().width, target);
    },
    { immediate: true, flush: "post" }
  );

  onBeforeUnmount(disconnect);
}
