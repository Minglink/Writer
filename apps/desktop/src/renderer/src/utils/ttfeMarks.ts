const MARK_PREFIX = "writer.ttfe.";

export type TtfeMarkName =
  | "open.click"
  | "module.mounted"
  | "index.ready"
  | "document.loaded"
  | "editor.editable";

let openSequence = 0;
let activeOpenId = 0;

export function beginTtfeOpen(bookId: string): number {
  openSequence += 1;
  activeOpenId = openSequence;
  markTtfe("open.click", { bookId, openId: activeOpenId });
  return activeOpenId;
}

export function markTtfe(
  name: TtfeMarkName,
  detail?: Record<string, string | number | boolean | null | undefined>
): void {
  if (
    typeof performance === "undefined" ||
    typeof performance.mark !== "function"
  )
    return;
  const markName = `${MARK_PREFIX}${name}`;
  try {
    performance.mark(markName, {
      detail: {
        openId: activeOpenId,
        ...detail
      }
    });
  } catch {
    performance.mark(markName);
  }
}

export function currentTtfeOpenId(): number {
  return activeOpenId;
}

export function measureTtfeOpen(openId = activeOpenId): number | null {
  if (
    typeof performance === "undefined" ||
    typeof performance.getEntriesByName !== "function"
  )
    return null;
  const click = performance
    .getEntriesByName(`${MARK_PREFIX}open.click`)
    .find(
      (entry) =>
        (entry as PerformanceMark).detail &&
        (entry as PerformanceMark).detail.openId === openId
    );
  const editable = performance
    .getEntriesByName(`${MARK_PREFIX}editor.editable`)
    .find(
      (entry) =>
        (entry as PerformanceMark).detail &&
        (entry as PerformanceMark).detail.openId === openId
    );
  if (!click || !editable) return null;
  return editable.startTime - click.startTime;
}
