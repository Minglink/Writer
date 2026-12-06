import { t } from "../i18n";
import { computed, ref, watch } from "vue";
import type { Book } from "@writer/contracts";
import { countDocumentCharacters } from "../utils/bookImageText";
import type { ShortManuscriptPreviewContext } from "./shortManuscriptPreviewContext";
import type { EditorDraftState, WorkspaceDocument } from "../types/workspace";

function resolveBodySectionContents(
  book: Book,
  documents: readonly WorkspaceDocument[],
  drafts: Readonly<Record<string, EditorDraftState>>
): { id: string; content: string }[] {
  if (book.bookType === "academic") return [];
  const bodyDocuments = new Map(
    documents
      .filter(
        (document) =>
          document.workspaceId === book.id &&
          document.draftFileKind === "body" &&
          Boolean(document.catalogDocumentId)
      )
      .map((document) => [document.catalogDocumentId!, document] as const)
  );
  return book.draft.sections.map((section) => {
    const document = bodyDocuments.get(section.body.id);
    const live = document ? drafts[document.id] : undefined;
    return {
      id: section.body.id,
      content: live?.content ?? document?.content ?? section.body.content
    };
  });
}

export function useShortManuscriptCharacterCount(
  source: ShortManuscriptPreviewContext | null,
  isOpen: () => boolean,
  loadErrorMessage: string | (() => string) = () =>
    t(
      "workspace.shortManuscriptCharacterCount.failedToReadTheFullCharacterCountReopenThe"
    )
) {
  const book = computed(() => (isOpen() ? source?.book() : undefined));
  const loading = ref(false);
  const pendingDocuments = computed(() => {
    const currentBook = book.value;
    if (!currentBook || currentBook.bookType === "academic" || !source)
      return [];
    const bodyIds = new Set(
      currentBook.draft.sections.map((section) => section.body.id)
    );
    return source.documents.value.filter(
      (document) =>
        document.workspaceId === currentBook.id &&
        document.draftFileKind === "body" &&
        bodyIds.has(document.catalogDocumentId ?? "") &&
        document.catalogContentLoaded === false &&
        !source.drafts.value[document.id]
    );
  });

  watch(
    pendingDocuments,
    async (documents, _previous, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      loading.value = documents.length > 0;
      if (!documents.length || !source) return;
      try {
        await source.ensureDocumentsLoaded(documents);
      } catch {
        if (current)
          source.reportError(
            typeof loadErrorMessage === "function"
              ? loadErrorMessage()
              : loadErrorMessage
          );
      } finally {
        if (current) loading.value = false;
      }
    },
    { immediate: true }
  );

  const sectionCountCache = new Map<
    string,
    { content: string; count: number }
  >();

  const characterCount = computed(() => {
    if (
      !book.value ||
      book.value.bookType === "academic" ||
      !source ||
      pendingDocuments.value.length
    )
      return null;
    const sections = resolveBodySectionContents(
      book.value,
      source.documents.value,
      source.drafts.value
    );
    let total = 0;
    const seen = new Set<string>();
    for (const section of sections) {
      seen.add(section.id);
      const cached = sectionCountCache.get(section.id);
      if (cached && cached.content === section.content) {
        total += cached.count;
        continue;
      }
      const count = countDocumentCharacters(section.content);
      sectionCountCache.set(section.id, {
        content: section.content,
        count
      });
      total += count;
    }
    for (const id of sectionCountCache.keys()) {
      if (!seen.has(id)) sectionCountCache.delete(id);
    }
    return total;
  });

  return { characterCount, loading };
}
