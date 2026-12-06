import { describe, expect, it, vi } from "vitest";
import { computed, effectScope, ref } from "vue";
import {
  createCatalogDraftDirectory,
  createDefaultBookPlotStages,
  type ShortBook
} from "@writer/contracts";
import * as bookImageText from "../utils/bookImageText";
import type { EditorDraftState, WorkspaceDocument } from "../types/workspace";
import { useShortManuscriptCharacterCount } from "./useShortManuscriptCharacterCount";

const NOW = "2026-07-23T00:00:00.000Z";

function fixtureBook(): ShortBook {
  const draft = createCatalogDraftDirectory(NOW);
  draft.sections[0]!.body.content = "导语正文";
  draft.sections[1]!.body.content = "第一节正文";
  return {
    id: "book-1",
    title: "雨夜来信",
    bookType: "short",
    genre: "悬疑",
    status: "editing",
    linkedMaterialIdsByKind: {
      character: [],
      gimmick: [],
      plot: [],
      draft: [],
      other: []
    },
    linkedSkillIdsByKind: { general: [], plot: [], style: [], other: [] },
    characterStructure: { format: "text" },
    plotStages: createDefaultBookPlotStages({ allEnabled: true }),
    documents: [],
    draft,
    createdAt: NOW,
    updatedAt: NOW
  };
}

describe("useShortManuscriptCharacterCount", () => {
  it("recounts only sections whose content changed", () => {
    const countSpy = vi.spyOn(bookImageText, "countDocumentCharacters");
    const book = fixtureBook();
    const documents = ref<WorkspaceDocument[]>(
      book.draft.sections.map((section, order) => ({
        id: `body-${order}`,
        domain: "creation",
        title: section.title,
        eyebrow: "短篇 · 正文",
        path: [book.title, "正文", section.title],
        content: section.body.content,
        workspaceId: book.id,
        workspaceType: "short",
        stageId: "draft",
        expertSectionId: section.id,
        expertSectionOrder: order,
        draftFileKind: "body",
        catalogDocumentId: section.body.id,
        catalogContentLoaded: true
      }))
    );
    const drafts = ref<Record<string, EditorDraftState>>({});
    const scope = effectScope();
    const { characterCount } = scope.run(() =>
      useShortManuscriptCharacterCount(
        {
          book: () => book,
          documents: computed(() => documents.value),
          drafts: computed(() => drafts.value),
          ensureDocumentsLoaded: async () => true,
          reportError: () => undefined
        },
        () => true
      )
    )!;

    const warmTotal = characterCount.value;
    expect(warmTotal).toBeGreaterThan(0);
    const afterWarm = countSpy.mock.calls.length;

    drafts.value = {
      "body-0": {
        title: book.draft.sections[0]!.title,
        content: `${book.draft.sections[0]!.body.content}续`,
        dirty: true
      }
    };
    const nextTotal = characterCount.value;
    expect(nextTotal).toBeGreaterThan(warmTotal!);
    expect(countSpy.mock.calls.length - afterWarm).toBe(1);
    scope.stop();
    countSpy.mockRestore();
  });
});
