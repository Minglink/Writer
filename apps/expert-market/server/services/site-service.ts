import type { DatabaseSync } from "node:sqlite";
import {
  SiteSettingsSchema,
  type DailyMetricPoint,
  type DatabaseHealthReport,
  type SecurityAuditLogItem,
  type SiteSettings,
  type SoftwareRelease,
  type SoftwareReleaseUpsertInput
} from "../../shared/contracts";
import { generateId } from "../crypto";
import { AppError } from "../errors";
import { DEFAULT_SITE_SETTINGS } from "../seed-data";

interface ReleaseRow {
  id: string;
  version: string;
  title: string;
  channel: "stable" | "beta";
  win_x64_url: string;
  win_arm64_url: string;
  macos_url: string;
  android_url?: string;
  file_size_text: string;
  sha256_text: string;
  release_notes_md: string;
  is_latest: number;
  published_at: string;
  download_count: number;
  created_at: string;
}

function toSoftwareRelease(row: ReleaseRow): SoftwareRelease {
  return {
    id: row.id,
    version: row.version,
    title: row.title,
    channel: row.channel,
    winX64Url: row.win_x64_url,
    winArm64Url: row.win_arm64_url,
    macosUrl: row.macos_url,
    androidUrl: row.android_url ?? "",
    fileSizeText: row.file_size_text,
    sha256Text: row.sha256_text,
    releaseNotesMd: row.release_notes_md,
    isLatest: Boolean(row.is_latest),
    publishedAt: row.published_at,
    downloadCount: row.download_count,
    createdAt: row.created_at
  };
}

export class SiteService {
  constructor(private readonly db: DatabaseSync) {}

  getSiteSettings(): SiteSettings {
    const row = this.db
      .prepare(
        "SELECT value_json FROM site_settings WHERE key = 'global' LIMIT 1"
      )
      .get() as { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_SITE_SETTINGS };
    try {
      const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
      return SiteSettingsSchema.parse({ ...DEFAULT_SITE_SETTINGS, ...parsed });
    } catch {
      return { ...DEFAULT_SITE_SETTINGS };
    }
  }

  updateSiteSettings(input: SiteSettings): SiteSettings {
    const validated = SiteSettingsSchema.parse(input);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO site_settings (key, value_json, updated_at)
         VALUES ('global', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run(JSON.stringify(validated), now);
    return validated;
  }

  listReleases(): SoftwareRelease[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM software_releases ORDER BY is_latest DESC, published_at DESC"
      )
      .all() as unknown as ReleaseRow[];
    return rows.map(toSoftwareRelease);
  }

  getLatestRelease(): SoftwareRelease | null {
    const row = this.db
      .prepare(
        "SELECT * FROM software_releases ORDER BY is_latest DESC, published_at DESC LIMIT 1"
      )
      .get() as unknown as ReleaseRow | undefined;
    return row ? toSoftwareRelease(row) : null;
  }

  upsertRelease(
    releaseId: string | null,
    input: SoftwareReleaseUpsertInput
  ): SoftwareRelease {
    const now = new Date().toISOString();
    const explicitPublishedAt =
      input.publishedAt && !Number.isNaN(Date.parse(input.publishedAt))
        ? new Date(input.publishedAt).toISOString()
        : null;
    const id = releaseId ?? generateId("rel");

    this.db.exec("BEGIN IMMEDIATE");
    try {
      let existingPublishedAt: string | null = null;
      if (releaseId) {
        const exists = this.db
          .prepare(
            "SELECT id, published_at FROM software_releases WHERE id = ? LIMIT 1"
          )
          .get(releaseId) as { id: string; published_at: string } | undefined;
        if (!exists) {
          throw new AppError(
            404,
            "release_not_found",
            "未找到要修改的版本记录。"
          );
        }
        existingPublishedAt = exists.published_at;
      }
      if (input.isLatest) {
        this.db.prepare("UPDATE software_releases SET is_latest = 0").run();
      }
      const publishedAt = explicitPublishedAt ?? existingPublishedAt ?? now;
      if (releaseId) {
        this.db
          .prepare(
            `UPDATE software_releases SET
              version = ?, title = ?, channel = ?, win_x64_url = ?, win_arm64_url = ?,
              macos_url = ?, android_url = ?, file_size_text = ?, sha256_text = ?, release_notes_md = ?,
              is_latest = ?, published_at = ?
             WHERE id = ?`
          )
          .run(
            input.version,
            input.title,
            input.channel,
            input.winX64Url,
            input.winArm64Url,
            input.macosUrl,
            input.androidUrl,
            input.fileSizeText,
            input.sha256Text,
            input.releaseNotesMd,
            input.isLatest ? 1 : 0,
            publishedAt,
            releaseId
          );
      } else {
        this.db
          .prepare(
            `INSERT INTO software_releases (
              id, version, title, channel, win_x64_url, win_arm64_url, macos_url,
              android_url, file_size_text, sha256_text, release_notes_md, is_latest,
              published_at, download_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
          )
          .run(
            id,
            input.version,
            input.title,
            input.channel,
            input.winX64Url,
            input.winArm64Url,
            input.macosUrl,
            input.androidUrl,
            input.fileSizeText,
            input.sha256Text,
            input.releaseNotesMd,
            input.isLatest ? 1 : 0,
            publishedAt,
            now
          );
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    const saved = this.db
      .prepare("SELECT * FROM software_releases WHERE id = ? LIMIT 1")
      .get(id) as unknown as ReleaseRow;
    return toSoftwareRelease(saved);
  }

  deleteRelease(releaseId: string): void {
    this.db
      .prepare("DELETE FROM software_releases WHERE id = ?")
      .run(releaseId);
  }

  recordDownload(idOrVersion: string): SoftwareRelease {
    const row = this.db
      .prepare(
        "SELECT * FROM software_releases WHERE id = ? OR version = ? LIMIT 1"
      )
      .get(idOrVersion, idOrVersion) as unknown as ReleaseRow | undefined;
    if (!row) {
      throw new AppError(404, "release_not_found", "未找到该安装包版本。");
    }
    this.db
      .prepare(
        "UPDATE software_releases SET download_count = download_count + 1 WHERE id = ?"
      )
      .run(row.id);
    return toSoftwareRelease({
      ...row,
      download_count: row.download_count + 1
    });
  }

  recordRunTelemetry(entry: {
    expertId: string;
    creatorId: string;
    licenseId?: string | undefined;
    outcome: "ok" | "blocked_guardrail" | "upstream_error";
    protocol: string;
    modelId: string;
    durationMs: number;
  }): void {
    const now = new Date();
    const dayBucket = now.toISOString().slice(0, 10);
    this.db
      .prepare(
        `INSERT INTO expert_run_logs (
          id, expert_id, creator_id, license_id, outcome, protocol, model_id,
          duration_ms, day_bucket, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId("run"),
        entry.expertId,
        entry.creatorId,
        entry.licenseId ?? null,
        entry.outcome,
        entry.protocol.slice(0, 40),
        entry.modelId.slice(0, 120),
        Math.max(0, Math.round(entry.durationMs)),
        dayBucket,
        now.toISOString()
      );
  }

  getDailyTelemetrySeries(options: {
    creatorId?: string | undefined;
    days?: number | undefined;
  }): DailyMetricPoint[] {
    const days = options.days ?? 14;
    const buckets: string[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      buckets.push(d.toISOString().slice(0, 10));
    }
    const startBucket = buckets[0]!;

    const rows = options.creatorId
      ? (this.db
          .prepare(
            `SELECT day_bucket, outcome, COUNT(*) AS cnt
             FROM expert_run_logs
             WHERE creator_id = ? AND day_bucket >= ?
             GROUP BY day_bucket, outcome`
          )
          .all(options.creatorId, startBucket) as Array<{
          day_bucket: string;
          outcome: string;
          cnt: number;
        }>)
      : (this.db
          .prepare(
            `SELECT day_bucket, outcome, COUNT(*) AS cnt
             FROM expert_run_logs
             WHERE day_bucket >= ?
             GROUP BY day_bucket, outcome`
          )
          .all(startBucket) as Array<{
          day_bucket: string;
          outcome: string;
          cnt: number;
        }>);

    const byDay = new Map<string, { runs: number; blocked: number }>();
    for (const b of buckets) byDay.set(b, { runs: 0, blocked: 0 });
    for (const r of rows) {
      const target = byDay.get(r.day_bucket);
      if (!target) continue;
      if (r.outcome === "blocked_guardrail") {
        target.blocked += r.cnt;
      } else {
        target.runs += r.cnt;
      }
    }

    return buckets.map((date) => ({
      date,
      runs: byDay.get(date)?.runs ?? 0,
      blocked: byDay.get(date)?.blocked ?? 0
    }));
  }

  recordAuditLog(entry: {
    actorUserId?: string | null | undefined;
    actorName?: string | undefined;
    eventType: string;
    targetType?: string | undefined;
    targetId?: string | undefined;
    summary: string;
    ipMasked?: string | undefined;
  }): void {
    this.db
      .prepare(
        `INSERT INTO security_audit_logs (
          id, actor_user_id, actor_name, event_type, target_type, target_id, summary, ip_masked, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        generateId("aud"),
        entry.actorUserId ?? null,
        entry.actorName ?? "系统护栏",
        entry.eventType,
        entry.targetType ?? "",
        entry.targetId ?? "",
        entry.summary.slice(0, 500),
        entry.ipMasked ?? "",
        new Date().toISOString()
      );
  }

  listAuditLogs(eventType?: string): SecurityAuditLogItem[] {
    const rows = eventType
      ? (this.db
          .prepare(
            `SELECT id, actor_name, event_type, target_type, target_id, summary, ip_masked, created_at
             FROM security_audit_logs
             WHERE event_type = ?
             ORDER BY created_at DESC LIMIT 150`
          )
          .all(eventType) as Array<Record<string, string>>)
      : (this.db
          .prepare(
            `SELECT id, actor_name, event_type, target_type, target_id, summary, ip_masked, created_at
             FROM security_audit_logs
             ORDER BY created_at DESC LIMIT 150`
          )
          .all() as Array<Record<string, string>>);

    return rows.map((r) => ({
      id: r.id ?? "",
      actorName: r.actor_name ?? "",
      eventType: r.event_type ?? "",
      targetType: r.target_type ?? "",
      targetId: r.target_id ?? "",
      summary: r.summary ?? "",
      ipMasked: r.ip_masked ?? "",
      createdAt: r.created_at ?? ""
    }));
  }

  getDatabaseHealth(): DatabaseHealthReport {
    const journalRow = this.db.prepare("PRAGMA journal_mode;").get() as
      { journal_mode: string } | undefined;
    const pageSizeRow = this.db.prepare("PRAGMA page_size;").get() as
      { page_size: number } | undefined;
    const pageCountRow = this.db.prepare("PRAGMA page_count;").get() as
      { page_count: number } | undefined;
    const freelistRow = this.db.prepare("PRAGMA freelist_count;").get() as
      { freelist_count: number } | undefined;

    const pageSize = pageSizeRow?.page_size ?? 4096;
    const pageCount = pageCountRow?.page_count ?? 0;

    const tableNames = [
      "users",
      "sessions",
      "experts",
      "license_keys",
      "license_devices",
      "software_releases",
      "expert_run_logs",
      "security_audit_logs",
      "trusted_llm_domains"
    ];
    const tableCounts: Record<string, number> = {};
    for (const tbl of tableNames) {
      const cnt = this.db.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).get() as
        { c: number } | undefined;
      tableCounts[tbl] = cnt?.c ?? 0;
    }

    const indexRows = this.db
      .prepare(
        `SELECT name, tbl_name, sql FROM sqlite_master
         WHERE type = 'index' AND name NOT LIKE 'sqlite_autoindex%'
         ORDER BY tbl_name ASC, name ASC`
      )
      .all() as Array<{ name: string; tbl_name: string; sql: string | null }>;

    return {
      journalMode: journalRow?.journal_mode ?? "wal",
      pageSize,
      pageCount,
      dbSizeBytes: pageSize * pageCount,
      freelistCount: freelistRow?.freelist_count ?? 0,
      tableCounts,
      indexes: indexRows.map((idx) => ({
        name: idx.name,
        tableName: idx.tbl_name,
        isPartial: Boolean(idx.sql && /\bWHERE\b/iu.test(idx.sql))
      }))
    };
  }

  runOptimize(): void {
    this.db.exec("PRAGMA optimize;");
  }
}
