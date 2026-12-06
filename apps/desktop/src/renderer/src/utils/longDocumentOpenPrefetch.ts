import type {
  LongReadDocumentResult,
  LongWorkspaceFileReference
} from "@writer/contracts";
import type { LongWorkspaceRendererApi } from "../types/longWorkspace";

const DOCUMENT_PAGE_CHARACTERS = 256 * 1024;

export interface PrefetchedLongDocument {
  bookId: string;
  file: LongWorkspaceFileReference;
  content: string;
}

type PrefetchEntry = {
  promise: Promise<PrefetchedLongDocument | null>;
  consumed: boolean;
};

const prefeches = new Map<string, PrefetchEntry>();

function prefetchKey(bookId: string, fileId: string): string {
  return `${bookId}\u0000${fileId}`;
}

async function loadAllPages(
  api: LongWorkspaceRendererApi,
  bookId: string,
  fileId: string
): Promise<PrefetchedLongDocument | null> {
  let offset = 0;
  const contentChunks: string[] = [];
  let firstPage: LongReadDocumentResult | undefined;
  while (true) {
    const page = await api.readDocument({
      bookId,
      fileId,
      offset,
      maxCharacters: DOCUMENT_PAGE_CHARACTERS
    });
    if (page.file.id !== fileId) return null;
    firstPage ??= page;
    contentChunks.push(page.content);
    if (page.nextOffset === null) break;
    if (page.nextOffset <= offset) return null;
    offset = page.nextOffset;
  }
  if (!firstPage) return null;
  return {
    bookId,
    file: firstPage.file,
    content: contentChunks.join("")
  };
}

export function startLongDocumentOpenPrefetch(
  api: LongWorkspaceRendererApi,
  bookId: string,
  fileId: string
): Promise<PrefetchedLongDocument | null> {
  const key = prefetchKey(bookId, fileId);
  const existing = prefeches.get(key);
  if (existing) return existing.promise;
  const entry: PrefetchEntry = {
    promise: loadAllPages(api, bookId, fileId).catch(() => null),
    consumed: false
  };
  prefeches.set(key, entry);
  void entry.promise.finally(() => {
    const current = prefeches.get(key);
    if (current === entry && current.consumed) prefeches.delete(key);
  });
  return entry.promise;
}

export function takeLongDocumentOpenPrefetch(
  bookId: string,
  fileId: string
): Promise<PrefetchedLongDocument | null> | null {
  const key = prefetchKey(bookId, fileId);
  const entry = prefeches.get(key);
  if (!entry) return null;
  entry.consumed = true;
  return entry.promise.finally(() => {
    if (prefeches.get(key) === entry) prefeches.delete(key);
  });
}

export function clearLongDocumentOpenPrefetch(
  bookId?: string,
  fileId?: string
): void {
  if (!bookId) {
    prefeches.clear();
    return;
  }
  if (!fileId) {
    for (const key of [...prefeches.keys()]) {
      if (key.startsWith(`${bookId}\u0000`)) prefeches.delete(key);
    }
    return;
  }
  prefeches.delete(prefetchKey(bookId, fileId));
}
