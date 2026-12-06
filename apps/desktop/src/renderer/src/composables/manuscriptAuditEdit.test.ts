import { describe, expect, it } from "vitest";
import { selectionAfterManuscriptAuditEdit } from "./manuscriptAuditEdit";

describe("manuscript audit selection", () => {
  const edit = { start: 5, end: 9, replacementLength: 2 };

  it("keeps a selection before the edited range unchanged", () => {
    expect(
      selectionAfterManuscriptAuditEdit({ start: 2, end: 5 }, edit)
    ).toEqual({ start: 2, end: 5 });
  });

  it("tracks the same content after a replacement without jumping to the start", () => {
    expect(
      selectionAfterManuscriptAuditEdit({ start: 11, end: 13 }, edit)
    ).toEqual({ start: 9, end: 11 });
  });

  it("moves an overlapping caret to the inserted end", () => {
    expect(
      selectionAfterManuscriptAuditEdit({ start: 7, end: 7 }, edit)
    ).toEqual({ start: 7, end: 7 });
    expect(
      selectionAfterManuscriptAuditEdit(
        { start: 7, end: 7 },
        { ...edit, replacementLength: 0 }
      )
    ).toEqual({ start: 5, end: 5 });
  });
});
