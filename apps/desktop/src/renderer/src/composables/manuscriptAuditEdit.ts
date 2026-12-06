import { nextTick } from "vue";
import type { TextSelectionRange } from "../utils/boundedTextHistory";
import type { RichMarkdownBridge } from "../utils/richMarkdownBridge";

export interface ManuscriptAuditEdit extends TextSelectionRange {
  replacementLength: number;
}

export function selectionAfterManuscriptAuditEdit(
  selection: TextSelectionRange,
  edit: ManuscriptAuditEdit
): TextSelectionRange {
  const delta = edit.replacementLength - (edit.end - edit.start);
  const positionAfter = (offset: number) => {
    if (offset <= edit.start) return offset;
    if (offset >= edit.end) return offset + delta;
    return edit.start + edit.replacementLength;
  };
  return {
    start: positionAfter(selection.start),
    end: positionAfter(selection.end)
  };
}

export function captureManuscriptAuditEditViewport(
  edit: ManuscriptAuditEdit,
  options: {
    input: () => HTMLTextAreaElement | null | undefined;
    preview: () => RichMarkdownBridge | undefined;
    documentKey: () => string;
  }
) {
  const key = options.documentKey();
  const input = options.input();
  const preview = input ? undefined : options.preview();
  const scrollTop = input?.scrollTop ?? 0;
  const scrollLeft = input?.scrollLeft ?? 0;
  const direction = input?.selectionDirection;
  const before = input
    ? { start: input.selectionStart, end: input.selectionEnd }
    : (preview?.selection() ?? { start: edit.start, end: edit.start });
  const selection = selectionAfterManuscriptAuditEdit(before, edit);
  return {
    selection,
    preserveSelectionBeforeRender(): void {
      input?.setSelectionRange(selection.start, selection.end, direction);
    },
    async restore(): Promise<void> {
      await nextTick();
      if (options.documentKey() !== key) return;
      if (input && options.input() === input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(selection.start, selection.end, direction);
        input.scrollTop = scrollTop;
        input.scrollLeft = scrollLeft;
      } else if (preview && options.preview() === preview) {
        preview.select(selection.start, selection.end, true);
      }
    }
  };
}
