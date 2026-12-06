import { t } from "../i18n";
import type {
  WriterApi,
  LongSearchHit,
  LongWorkspaceRoot
} from "@writer/contracts";
import { watch, type ComputedRef } from "vue";
import type { EditorEntrySearchResult } from "../types/editorEntrySearch";
import { useEditorEntrySearch } from "./useEditorEntrySearch";

function compactLongSearchSnippet(snippet: string): string {
  return snippet.replace(/\s+/gu, " ").trim();
}

export function longEntrySearchResults(
  hits: readonly LongSearchHit[]
): EditorEntrySearchResult[] {
  const seen = new Set<string>();
  return hits.flatMap((hit) => {
    if (seen.has(hit.fileId)) return [];
    seen.add(hit.fileId);
    const detail = compactLongSearchSnippet(hit.snippet);
    return [
      {
        id: hit.fileId,
        title: hit.title,
        ...(detail ? { detail } : {})
      }
    ];
  });
}

export function useLongEditorEntrySearch(options: {
  bookId: () => string;
  scope: ComputedRef<LongWorkspaceRoot>;
  api: () => WriterApi["long"] | undefined;
  navigate: (fileId: string) => void | Promise<void>;
}) {
  const search = useEditorEntrySearch({
    async search(query) {
      const api = options.api();
      if (!api)
        throw new Error(
          t(
            "workspace.longEditorEntrySearch.novelEntrySearchIsNotAvailableInThisEnvironment"
          )
        );
      const collected: LongSearchHit[] = [];
      const seenFiles = new Set<string>();
      const seenCursors = new Set<string>();
      let cursor: string | undefined;
      for (let page = 0; page < 200; page += 1) {
        const result = await api.search({
          bookId: options.bookId(),
          query,
          scope: options.scope.value,
          limit: 60,
          maxSnippetCharacters: 180,
          ...(cursor ? { cursor } : {})
        });
        for (const hit of result.hits) {
          if (seenFiles.has(hit.fileId)) continue;
          seenFiles.add(hit.fileId);
          collected.push(hit);
          if (collected.length >= 60) break;
        }
        if (
          collected.length >= 60 ||
          !result.nextCursor ||
          seenCursors.has(result.nextCursor)
        ) {
          break;
        }
        seenCursors.add(result.nextCursor);
        cursor = result.nextCursor;
      }
      return longEntrySearchResults(collected);
    },
    navigate: ({ id }) => options.navigate(id)
  });

  watch([options.scope, options.bookId], () => search.reset());
  return search;
}
