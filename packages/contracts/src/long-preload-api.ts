import type {
  CreateLongBookInput,
  LongDuplicateBookInput,
  LongImportPortableResult,
  LongApplyLegacySyncInput,
  LongApplyLegacySyncResult,
  LongChooseLegacySyncSourceResult,
  LongChooseContinuationImportSourceResult,
  LongImportContinuationInput,
  LongImportContinuationResult,
  LongApplyOperationsInput,
  LongApplyOperationsResult,
  LongListBooksResult,
  LongOpenBookInput,
  LongOpenBookResult,
  LongPreviewOperationsInput,
  LongPreviewOperationsResult,
  LongReadDocumentInput,
  LongReadDocumentResult,
  LongReadAgentsMdInput,
  LongReadAgentsMdResult,
  LongRenameBookInput,
  LongRemoveBookInput,
  LongRemoveBookResult,
  LongSearchInput,
  LongSearchResult,
  LongUpdateBindingsInput,
  LongUpdatePositioningInput,
  LongWorkspaceIndexResult,
  LongWriteDocumentInput,
  LongWriteDocumentResult,
  LongWriteAgentsMdInput,
  LongWriteAgentsMdResult
} from "./long-workspace-api";
import type {
  LongReadChapterNotesInput,
  LongReadChapterNotesResult,
  LongWriteChapterNotesInput,
  LongWriteChapterNotesResult
} from "./long-chapter-notes";
import type {
  LongCommitChapterInput,
  LongCommitChapterResult,
  LongDeleteLedgerCommitInput,
  LongDeleteLedgerCommitResult,
  LongWriteChapterInput,
  LongWriteChapterResult
} from "./long-ledger";
import type {
  LongRestoreOperationsInput,
  LongRestoreOperationsResult
} from "./long-workspace-restore";
import type {
  LongResolveConflictsInput,
  LongResolveConflictsResult
} from "./long-project-recovery";
export interface LongPreloadApi {
  resolveConflicts(
    input: LongResolveConflictsInput
  ): Promise<LongResolveConflictsResult>;
  list(): Promise<LongListBooksResult>;
  create(input: CreateLongBookInput): Promise<LongOpenBookResult | null>;
  duplicateBook(input: LongDuplicateBookInput): Promise<LongOpenBookResult>;
  chooseLegacySyncSource(): Promise<LongChooseLegacySyncSourceResult | null>;
  applyLegacySync(
    input: LongApplyLegacySyncInput
  ): Promise<LongApplyLegacySyncResult>;
  importPortable(): Promise<LongImportPortableResult | null>;
  chooseContinuationImportSource(options?: {
    sourceKind?: "directory" | "file" | undefined;
  }): Promise<LongChooseContinuationImportSourceResult | null>;
  importContinuation(
    input: LongImportContinuationInput
  ): Promise<LongImportContinuationResult | null>;
  open(input: LongOpenBookInput): Promise<LongOpenBookResult>;
  rename(input: LongRenameBookInput): Promise<LongOpenBookResult>;
  updateBindings(input: LongUpdateBindingsInput): Promise<LongOpenBookResult>;
  updatePositioning(
    input: LongUpdatePositioningInput
  ): Promise<LongOpenBookResult>;
  openExisting(): Promise<LongOpenBookResult | null>;
  getWorkspaceIndex(
    input: LongOpenBookInput
  ): Promise<LongWorkspaceIndexResult>;
  readDocument(input: LongReadDocumentInput): Promise<LongReadDocumentResult>;
  search(input: LongSearchInput): Promise<LongSearchResult>;
  writeDocument(
    input: LongWriteDocumentInput
  ): Promise<LongWriteDocumentResult>;
  readAgentsMd(input: LongReadAgentsMdInput): Promise<LongReadAgentsMdResult>;
  writeAgentsMd(
    input: LongWriteAgentsMdInput
  ): Promise<LongWriteAgentsMdResult>;
  readChapterNotes(
    input: LongReadChapterNotesInput
  ): Promise<LongReadChapterNotesResult>;
  writeChapterNotes(
    input: LongWriteChapterNotesInput
  ): Promise<LongWriteChapterNotesResult>;
  previewOperations(
    input: LongPreviewOperationsInput
  ): Promise<LongPreviewOperationsResult>;
  applyOperations(
    input: LongApplyOperationsInput
  ): Promise<LongApplyOperationsResult>;
  restoreOperations(
    input: LongRestoreOperationsInput
  ): Promise<LongRestoreOperationsResult>;
  writeChapter(input: LongWriteChapterInput): Promise<LongWriteChapterResult>;
  commitChapter(
    input: LongCommitChapterInput
  ): Promise<LongCommitChapterResult>;
  deleteLedgerCommit(
    input: LongDeleteLedgerCommitInput
  ): Promise<LongDeleteLedgerCommitResult>;
  unregister(input: LongRemoveBookInput): Promise<LongRemoveBookResult>;
  delete(input: LongRemoveBookInput): Promise<LongRemoveBookResult>;
}
