import {
  CatalogSnapshotSchema,
  CommandEnvelopeSchema,
  LongListBooksResultSchema,
  LongReadDocumentResultSchema,
  LongWorkspaceIndexSnapshotSchema,
  PUBLISH_ASSISTANT_IPC_CHANNEL,
  PublishAssistantRequestEnvelopeSchema,
  PublishResponseSchema,
  catalogDraftBodyDocumentId,
  createEnvelope,
  longChapterBodyFileId,
  type CommandEnvelope,
  type CommandResult,
  type PublishBookKind,
  type PublishBookSummary,
  type PublishChapterSource,
  type PublishPreflightItem,
  type PublishRequest,
  type PublishResponse
} from "@writer/contracts";
import { createId } from "@writer/shared";
import { ipcMain, type BrowserWindow } from "electron";
import { PortalPublishRunner } from "./portal-runner";
import { buildScheduleTimestamps } from "./schedule-planner";
import { PublishAssistantStore } from "./store";
import {
  cleanChapterMarkdown,
  countPublishWords,
  evaluatePreflightWarnings,
  sha256Hex
} from "./text-cleaner";

export interface PublishAssistantServiceOptions {
  userDataPath: string;
  command: (command: CommandEnvelope) => Promise<CommandResult>;
}

export class PublishAssistantService {
  private readonly store: PublishAssistantStore;
  private readonly runner: PortalPublishRunner;
  private readonly command: (
    command: CommandEnvelope
  ) => Promise<CommandResult>;

  constructor(options: PublishAssistantServiceOptions) {
    this.store = new PublishAssistantStore(options.userDataPath);
    this.runner = new PortalPublishRunner();
    this.command = options.command;
  }

  dispose(): void {
    this.runner.dispose();
  }

  async handle(request: PublishRequest): Promise<PublishResponse> {
    switch (request.action) {
      case "list-platforms":
        return {
          action: "list-platforms",
          platforms: this.store.listAllAdapters()
        };

      case "save-custom-platform":
        return {
          action: "save-custom-platform",
          platforms: this.store.saveCustomAdapter(request.adapter)
        };

      case "delete-custom-platform":
        return {
          action: "delete-custom-platform",
          platforms: this.store.deleteCustomAdapter(request.platformId)
        };

      case "list-books":
        return {
          action: "list-books",
          books: await this.listBooks()
        };

      case "load-book-chapters":
        return {
          action: "load-book-chapters",
          chapters: await this.loadBookChapters(
            request.bookId,
            request.bookKind,
            request.platformId
          )
        };

      case "preview-plan":
        return {
          action: "preview-plan",
          items: await this.buildPreflightPlan({
            platformId: request.platformId,
            bookId: request.bookId,
            bookKind: request.bookKind,
            chapterIds: request.chapterIds,
            cleanOptions: request.cleanOptions,
            schedule: request.schedule
          })
        };

      case "open-portal": {
        const adapter = this.requireAdapter(request.platformId);
        return {
          action: "open-portal",
          state: await this.runner.openPortal(adapter)
        };
      }

      case "inspect-portal": {
        const adapter = this.requireAdapter(request.platformId);
        return {
          action: "inspect-portal",
          result: await this.runner.inspectPortal(adapter)
        };
      }

      case "start-run": {
        const adapter = this.requireAdapter(request.platformId);
        const items = await this.buildPreflightPlan({
          platformId: request.platformId,
          bookId: request.bookId,
          bookKind: request.bookKind,
          chapterIds: request.chapterIds,
          cleanOptions: request.cleanOptions,
          schedule: request.schedule
        });
        const state = await this.runner.startRun({
          runId: createId("pub_run"),
          adapter,
          bookId: request.bookId,
          bookTitle: request.bookTitle,
          items,
          schedule: request.schedule,
          onChapterCompleted: (item, mode) => {
            this.store.upsertLedgerEntry({
              id: createId("pub_ledger"),
              platformId: adapter.id,
              bookId: request.bookId,
              bookTitle: request.bookTitle,
              chapterId: item.chapterId,
              chapterTitle: item.title,
              contentSha256: item.contentSha256,
              wordCount: item.wordCount,
              mode,
              scheduledAt: item.scheduledAt,
              publishedAt: new Date().toISOString(),
              status: mode === "draft" ? "drafted" : "scheduled"
            });
          }
        });
        return { action: "start-run", state };
      }

      case "resume-run":
        return { action: "resume-run", state: this.runner.resumeRun() };

      case "skip-current":
        return { action: "skip-current", state: this.runner.skipCurrent() };

      case "stop-run":
        return { action: "stop-run", state: this.runner.stopRun() };

      case "get-run-state":
        return { action: "get-run-state", state: this.runner.getState() };

      case "get-ledger":
        return {
          action: "get-ledger",
          entries: this.store.listLedgerEntries({
            ...(request.platformId ? { platformId: request.platformId } : {}),
            ...(request.bookId ? { bookId: request.bookId } : {})
          })
        };

      case "mark-ledger-entry":
        return {
          action: "mark-ledger-entry",
          entries: this.store.upsertLedgerEntry({
            id: createId("pub_ledger"),
            platformId: request.platformId,
            bookId: request.bookId,
            bookTitle: request.bookTitle,
            chapterId: request.chapterId,
            chapterTitle: request.chapterTitle,
            contentSha256: request.contentSha256,
            wordCount: request.wordCount,
            mode: request.mode,
            scheduledAt: request.scheduledAt,
            publishedAt: new Date().toISOString(),
            status: "manual_marked"
          })
        };

      case "clear-ledger-entry":
        return {
          action: "clear-ledger-entry",
          entries: this.store.deleteLedgerEntry(request.entryId)
        };
    }
  }

  private requireAdapter(platformId: string) {
    const adapter = this.store.getAdapter(platformId);
    if (!adapter) {
      throw new Error(`未找到平台规则：${platformId}`);
    }
    return adapter;
  }

  private async runCoreCommand(
    type: string,
    payload: unknown
  ): Promise<unknown> {
    const id = createId("cmd_publish_read");
    const envelope = CommandEnvelopeSchema.parse(
      createEnvelope(type, payload, { id, correlationId: id })
    );
    const result = await this.command(envelope);
    if (result.status === "rejected") {
      throw new Error(result.error.message);
    }
    return result.payload;
  }

  private async listBooks(): Promise<PublishBookSummary[]> {
    const summaries: PublishBookSummary[] = [];

    try {
      const longRaw = await this.runCoreCommand("long.list", {});
      const longResult = LongListBooksResultSchema.parse(longRaw);
      for (const book of longResult.books) {
        summaries.push({
          id: book.id,
          title: book.title,
          kind: "long",
          chapterCount: 0
        });
      }
    } catch {
      // Ignore if long workspace is empty/uninitialized.
    }

    try {
      const catalogRaw = await this.runCoreCommand("catalog.snapshot", {});
      const catalog = CatalogSnapshotSchema.parse(catalogRaw);
      for (const book of catalog.books) {
        if (book.bookType === "short" || book.bookType === "script") {
          summaries.push({
            id: book.id,
            title: book.title,
            kind: book.bookType,
            chapterCount: book.draft.sections.length
          });
        }
      }
    } catch {
      // Ignore if catalog is empty.
    }

    return summaries;
  }

  private async readFullLongDocument(
    bookId: string,
    fileId: string
  ): Promise<string> {
    let offset = 0;
    let content = "";
    for (let guard = 0; guard < 32; guard += 1) {
      const raw = await this.runCoreCommand("long.readDocument", {
        bookId,
        fileId,
        offset,
        maxCharacters: 60000
      });
      const page = LongReadDocumentResultSchema.parse(raw);
      content += page.content;
      if (page.nextOffset === null) {
        break;
      }
      offset = page.nextOffset;
    }
    return content;
  }

  private async loadBookChapters(
    bookId: string,
    bookKind: PublishBookKind,
    platformId: string
  ): Promise<PublishChapterSource[]> {
    const chapters: PublishChapterSource[] = [];

    if (bookKind === "long") {
      const raw = await this.runCoreCommand("long.getWorkspaceIndex", {
        bookId
      });
      const index = LongWorkspaceIndexSnapshotSchema.parse(raw);
      const volumeTitles = new Map(
        index.plot.volumes.map((v) => [v.id, v.title] as const)
      );
      const cardById = new Map(
        index.plot.chapterCards.map((c) => [c.id, c] as const)
      );
      let orderIndex = 0;
      for (const ch of index.chapters) {
        const card = cardById.get(ch.chapterCardId);
        let body = "";
        try {
          body = await this.readFullLongDocument(
            bookId,
            longChapterBodyFileId(ch.chapterCardId)
          );
        } catch {
          // Keep empty body when chapter file is missing.
        }
        const sha = sha256Hex(body);
        const ledger = this.store.resolveChapterLedgerStatus({
          platformId,
          bookId,
          chapterId: ch.chapterCardId,
          contentSha256: sha
        });
        chapters.push({
          chapterId: ch.chapterCardId,
          title: card?.title ?? `第 ${orderIndex + 1} 章`,
          ...(card?.volumeId && volumeTitles.get(card.volumeId)
            ? { volumeTitle: volumeTitles.get(card.volumeId) }
            : {}),
          orderIndex,
          rawContent: body,
          wordCount: countPublishWords(body),
          contentSha256: sha,
          ledgerStatus: ledger.status,
          ...(ledger.entry?.publishedAt
            ? { lastPublishedAt: ledger.entry.publishedAt }
            : {}),
          ...(ledger.entry?.mode ? { lastMode: ledger.entry.mode } : {})
        });
        orderIndex += 1;
      }
      return chapters;
    }

    const catalogRaw = await this.runCoreCommand("catalog.snapshot", {});
    const catalog = CatalogSnapshotSchema.parse(catalogRaw);
    const book = catalog.books.find((item) => item.id === bookId);
    if (!book || (book.bookType !== "short" && book.bookType !== "script")) {
      return [];
    }
    const docMap = new Map(
      book.documents.map((doc) => [doc.id, doc.content] as const)
    );

    const sections = book.draft.sections;
    if (sections.length > 0) {
      sections.forEach((section, idx) => {
        const body = docMap.get(catalogDraftBodyDocumentId(section.id)) ?? "";
        const sha = sha256Hex(body);
        const ledger = this.store.resolveChapterLedgerStatus({
          platformId,
          bookId,
          chapterId: section.id,
          contentSha256: sha
        });
        chapters.push({
          chapterId: section.id,
          title: section.title || `第 ${idx + 1} 节`,
          orderIndex: idx,
          rawContent: body,
          wordCount: countPublishWords(body),
          contentSha256: sha,
          ledgerStatus: ledger.status,
          ...(ledger.entry?.publishedAt
            ? { lastPublishedAt: ledger.entry.publishedAt }
            : {}),
          ...(ledger.entry?.mode ? { lastMode: ledger.entry.mode } : {})
        });
      });
    } else {
      const firstDoc = book.documents[0];
      const body = firstDoc?.content ?? "";
      const sha = sha256Hex(body);
      const ledger = this.store.resolveChapterLedgerStatus({
        platformId,
        bookId,
        chapterId: book.id,
        contentSha256: sha
      });
      chapters.push({
        chapterId: book.id,
        title: book.title,
        orderIndex: 0,
        rawContent: body,
        wordCount: countPublishWords(body),
        contentSha256: sha,
        ledgerStatus: ledger.status,
        ...(ledger.entry?.publishedAt
          ? { lastPublishedAt: ledger.entry.publishedAt }
          : {}),
        ...(ledger.entry?.mode ? { lastMode: ledger.entry.mode } : {})
      });
    }

    return chapters;
  }

  private async buildPreflightPlan(input: {
    platformId: string;
    bookId: string;
    bookKind: PublishBookKind;
    chapterIds: string[];
    cleanOptions: Parameters<typeof cleanChapterMarkdown>[1];
    schedule: Parameters<typeof buildScheduleTimestamps>[1];
  }): Promise<PublishPreflightItem[]> {
    const adapter = this.requireAdapter(input.platformId);
    const allChapters = await this.loadBookChapters(
      input.bookId,
      input.bookKind,
      input.platformId
    );
    const byId = new Map(allChapters.map((c) => [c.chapterId, c] as const));
    const selected = input.chapterIds
      .map((id) => byId.get(id))
      .filter((item): item is PublishChapterSource => Boolean(item));

    const timestamps = buildScheduleTimestamps(selected.length, input.schedule);

    return selected.map((chapter, idx) => {
      const cleanedBody = cleanChapterMarkdown(
        chapter.rawContent,
        input.cleanOptions
      );
      const wordCount = countPublishWords(cleanedBody);
      const warnings = evaluatePreflightWarnings({
        title: chapter.title,
        cleanedBody,
        wordCount,
        adapter,
        ledgerStatus: chapter.ledgerStatus
      });
      return {
        chapterId: chapter.chapterId,
        title: chapter.title,
        cleanedBody,
        wordCount,
        contentSha256: chapter.contentSha256,
        scheduledAt: timestamps[idx],
        ledgerStatus: chapter.ledgerStatus,
        warnings
      };
    });
  }
}

export function createPublishAssistantService(
  options: PublishAssistantServiceOptions
): PublishAssistantService {
  return new PublishAssistantService(options);
}

export function registerPublishAssistantIpc(
  getService: () => PublishAssistantService | undefined,
  getMainWindow: () => BrowserWindow | null | undefined
): void {
  ipcMain.handle(PUBLISH_ASSISTANT_IPC_CHANNEL, async (event, raw: unknown) => {
    try {
      const main = getMainWindow();
      if (!main || main.isDestroyed() || event.sender !== main.webContents) {
        return {
          ok: false as const,
          error: {
            code: "ipc.untrusted_sender",
            message: "无效的平台发布请求来源。"
          }
        };
      }
      const envelope = PublishAssistantRequestEnvelopeSchema.parse(raw);
      const service = getService();
      if (!service) {
        return {
          ok: false as const,
          error: {
            code: "publish.not_ready",
            message: "平台发布助手尚未初始化。"
          }
        };
      }
      const data = PublishResponseSchema.parse(
        await service.handle(envelope.payload)
      );
      return { ok: true as const, data };
    } catch (error) {
      return {
        ok: false as const,
        error: {
          code: "publish.failed",
          message: error instanceof Error ? error.message : "平台发布操作失败。"
        }
      };
    }
  });
}
