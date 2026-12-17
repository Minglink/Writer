import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from "node:fs";
import { join } from "node:path";
import {
  PublishCustomAdaptersFileSchema,
  PublishLedgerEntrySchema,
  PublishLedgerFileSchema,
  PublishPlatformAdapterSchema,
  type PublishLedgerEntry,
  type PublishPlatformAdapter
} from "@writer/contracts";
import {
  BUILTIN_PUBLISH_ADAPTERS,
  mergePlatformAdapters,
  validatePortalUrl
} from "./builtin-adapters";

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  renameSync(tmpPath, filePath);
}

export class PublishAssistantStore {
  private readonly dirPath: string;
  private readonly ledgerPath: string;
  private readonly customAdaptersPath: string;

  constructor(userDataPath: string) {
    this.dirPath = join(userDataPath, "publish-assistant");
    this.ledgerPath = join(this.dirPath, "ledger.json");
    this.customAdaptersPath = join(this.dirPath, "custom-adapters.json");
  }

  private ensureDir(): void {
    mkdirSync(this.dirPath, { recursive: true });
  }

  listCustomAdapters(): PublishPlatformAdapter[] {
    if (!existsSync(this.customAdaptersPath)) {
      return [];
    }
    try {
      const raw = JSON.parse(readFileSync(this.customAdaptersPath, "utf8"));
      const parsed = PublishCustomAdaptersFileSchema.safeParse(raw);
      return parsed.success ? parsed.data.adapters : [];
    } catch {
      return [];
    }
  }

  listAllAdapters(): PublishPlatformAdapter[] {
    return mergePlatformAdapters(this.listCustomAdapters());
  }

  getAdapter(platformId: string): PublishPlatformAdapter | undefined {
    return this.listAllAdapters().find((item) => item.id === platformId);
  }

  saveCustomAdapter(adapter: PublishPlatformAdapter): PublishPlatformAdapter[] {
    validatePortalUrl(adapter.portalUrl);
    if (adapter.mobilePortalUrl) {
      validatePortalUrl(adapter.mobilePortalUrl);
    }
    const normalized: PublishPlatformAdapter = {
      ...PublishPlatformAdapterSchema.parse(adapter),
      builtin: false
    };
    const existing = this.listCustomAdapters().filter(
      (item) => item.id !== normalized.id
    );
    existing.push(normalized);
    this.ensureDir();
    writeJsonAtomic(this.customAdaptersPath, {
      version: 1,
      adapters: existing
    });
    return this.listAllAdapters();
  }

  deleteCustomAdapter(platformId: string): PublishPlatformAdapter[] {
    const isBuiltinOnly =
      BUILTIN_PUBLISH_ADAPTERS.some((item) => item.id === platformId) &&
      !this.listCustomAdapters().some((item) => item.id === platformId);
    if (isBuiltinOnly) {
      throw new Error("内置平台规则不可删除，但可复制修改为自定义站点");
    }
    const next = this.listCustomAdapters().filter(
      (item) => item.id !== platformId
    );
    this.ensureDir();
    writeJsonAtomic(this.customAdaptersPath, {
      version: 1,
      adapters: next
    });
    return this.listAllAdapters();
  }

  listLedgerEntries(filter?: {
    platformId?: string;
    bookId?: string;
  }): PublishLedgerEntry[] {
    if (!existsSync(this.ledgerPath)) {
      return [];
    }
    try {
      const raw = JSON.parse(readFileSync(this.ledgerPath, "utf8"));
      const parsed = PublishLedgerFileSchema.safeParse(raw);
      if (!parsed.success) {
        return [];
      }
      return parsed.data.entries
        .filter((entry) => {
          if (filter?.platformId && entry.platformId !== filter.platformId) {
            return false;
          }
          if (filter?.bookId && entry.bookId !== filter.bookId) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    } catch {
      return [];
    }
  }

  upsertLedgerEntry(entry: PublishLedgerEntry): PublishLedgerEntry[] {
    const validated = PublishLedgerEntrySchema.parse(entry);
    const current = this.listLedgerEntries();
    const filtered = current.filter(
      (item) =>
        !(
          item.platformId === validated.platformId &&
          item.bookId === validated.bookId &&
          item.chapterId === validated.chapterId
        )
    );
    filtered.unshift(validated);
    this.ensureDir();
    writeJsonAtomic(this.ledgerPath, {
      version: 1,
      entries: filtered
    });
    return this.listLedgerEntries();
  }

  deleteLedgerEntry(entryId: string): PublishLedgerEntry[] {
    const next = this.listLedgerEntries().filter((item) => item.id !== entryId);
    this.ensureDir();
    writeJsonAtomic(this.ledgerPath, {
      version: 1,
      entries: next
    });
    return this.listLedgerEntries();
  }

  resolveChapterLedgerStatus(input: {
    platformId: string;
    bookId: string;
    chapterId: string;
    contentSha256: string;
  }): {
    status: "unpublished" | "published" | "modified";
    entry?: PublishLedgerEntry;
  } {
    const entry = this.listLedgerEntries({
      platformId: input.platformId,
      bookId: input.bookId
    }).find((item) => item.chapterId === input.chapterId);
    if (!entry) {
      return { status: "unpublished" };
    }
    return {
      status:
        entry.contentSha256 === input.contentSha256 ? "published" : "modified",
      entry
    };
  }
}
