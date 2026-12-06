import { describe, expect, it, vi } from "vitest";
import {
  clearLongDocumentOpenPrefetch,
  startLongDocumentOpenPrefetch,
  takeLongDocumentOpenPrefetch
} from "./longDocumentOpenPrefetch";
import type { LongWorkspaceRendererApi } from "../types/longWorkspace";

describe("longDocumentOpenPrefetch", () => {
  it("loads once and hands the result to the first consumer", async () => {
    clearLongDocumentOpenPrefetch();
    const readDocument = vi.fn(async () => ({
      bookId: "book-1",
      file: {
        id: "file-1",
        path: "chapters/1.md",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      content: "hello",
      offset: 0,
      totalCharacters: 5,
      nextOffset: null
    }));
    const api = { readDocument } as unknown as LongWorkspaceRendererApi;
    const started = startLongDocumentOpenPrefetch(api, "book-1", "file-1");
    const again = startLongDocumentOpenPrefetch(api, "book-1", "file-1");
    expect(again).toBe(started);
    const taken = takeLongDocumentOpenPrefetch("book-1", "file-1");
    expect(taken).not.toBeNull();
    await expect(taken).resolves.toMatchObject({
      bookId: "book-1",
      content: "hello"
    });
    expect(readDocument).toHaveBeenCalledOnce();
    expect(takeLongDocumentOpenPrefetch("book-1", "file-1")).toBeNull();
  });
});
