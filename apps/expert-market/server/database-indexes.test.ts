import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMarketServer } from "./app";
import { resolveMasterKey } from "./crypto";
import { openMarketDatabase, type MarketDatabase } from "./db";
import { buildFtsMatchQuery } from "./fts";

describe("Database Index Optimization (EXPLAIN QUERY PLAN) & Flagship Portal APIs", () => {
  let tempDir = "";
  let database: MarketDatabase;
  let baseUrl = "";
  let closeServer: (() => Promise<void>) | null = null;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "writer-portal-db-"));
    const dbPath = join(tempDir, "portal.db");
    const masterKey = resolveMasterKey(
      "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"
    );
    database = await openMarketDatabase({
      dbPath,
      masterKey,
      seedShowcase: true
    });

    const server = createMarketServer({
      database,
      masterKey
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
  });

  afterEach(async () => {
    if (closeServer) await closeServer();
    database.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  function explainPlan(sql: string, ...params: Array<string | number>): string {
    const rows = database.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...params) as Array<{ detail: string }>;
    return rows.map((r) => r.detail).join(" | ");
  }

  it("proves WAL mode and zero full-table scans across all hot queries via EXPLAIN QUERY PLAN", () => {
    const walRow = database.sqlite.prepare("PRAGMA journal_mode;").get() as {
      journal_mode: string;
    };
    expect(walRow.journal_mode.toLowerCase()).toBe("wal");

    // 1. Featured & default public list uses idx_experts_public_featured with zero temp sort B-tree
    const featuredPlan = explainPlan(
      `SELECT e.*, u.display_name
       FROM experts e JOIN users u ON u.id = e.author_id
       WHERE e.visibility = 'public'
       ORDER BY e.is_featured DESC, e.featured_rank ASC, e.run_count DESC, e.updated_at DESC
       LIMIT 20`
    );
    expect(featuredPlan).toContain("idx_experts_public_featured");
    expect(featuredPlan).not.toContain("USE TEMP B-TREE");

    // 2. Multi-column channel + stage filter uses idx_experts_public_filter with zero temp sort
    const filterPlan = explainPlan(
      `SELECT e.* FROM experts e
       WHERE e.visibility = 'public' AND e.workspace_type = ? AND e.stage_tag = ?
       ORDER BY e.updated_at DESC LIMIT 20`,
      "long-male",
      "opening-hook"
    );
    expect(filterPlan).toContain("idx_experts_public_filter");
    expect(filterPlan).not.toContain("USE TEMP B-TREE");

    // 3. Chinese & English full-text search uses FTS5 virtual table inverted index
    const ftsQuery = buildFtsMatchQuery("黄金三章")!;
    expect(ftsQuery).toBe('"黄 金 三 章"');
    const ftsPlan = explainPlan(
      `SELECT e.id FROM experts_fts f
       JOIN experts e ON e.id = f.expert_id
       WHERE experts_fts MATCH ? AND e.visibility = 'public'`,
      ftsQuery
    );
    expect(ftsPlan).toContain("VIRTUAL TABLE INDEX");

    // Verify actual Chinese FTS5 recall accuracy
    const hits = database.sqlite
      .prepare(
        `SELECT e.slug FROM experts_fts f
         JOIN experts e ON e.id = f.expert_id
         WHERE experts_fts MATCH ?`
      )
      .all(ftsQuery) as Array<{ slug: string }>;
    expect(hits.map((h) => h.slug)).toContain(
      "golden-three-chapters-architect"
    );

    // 4. Creator key ledger uses composite index idx_keys_creator_expert_status
    const keyLedgerPlan = explainPlan(
      `SELECT * FROM license_keys l
       WHERE l.creator_id = ? AND l.expert_id = ? AND l.status = ?
       ORDER BY l.created_at DESC LIMIT 50`,
      "usr_1",
      "exp_1",
      "active"
    );
    expect(keyLedgerPlan).toContain("idx_keys_creator_expert_status");
    expect(keyLedgerPlan).not.toContain("USE TEMP B-TREE");

    // 5. Periodic card expiry sweep uses partial index idx_keys_active_expiry
    const expiryPlan = explainPlan(
      `SELECT id FROM license_keys
       WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?`,
      "2026-12-04T00:00:00.000Z"
    );
    expect(expiryPlan).toContain("idx_keys_active_expiry");

    // 6. Creator 14-day telemetry chart uses covering index idx_run_logs_creator_day
    const telemetryPlan = explainPlan(
      `SELECT day_bucket, outcome, COUNT(*)
       FROM expert_run_logs
       WHERE creator_id = ? AND day_bucket >= ?
       GROUP BY day_bucket, outcome`,
      "usr_1",
      "2026-11-20"
    );
    expect(telemetryPlan).toContain("idx_run_logs_creator_day");

    // 7. Public pricing filter uses idx_experts_public_pricing without temp B-tree
    const pricingPlan = explainPlan(
      `SELECT e.*, u.display_name
       FROM experts e JOIN users u ON u.id = e.author_id
       WHERE e.visibility = 'public' AND e.is_free = 1
       ORDER BY e.is_featured DESC, e.featured_rank ASC, e.run_count DESC, e.updated_at DESC
       LIMIT 20`
    );
    expect(pricingPlan).toContain("idx_experts_public_pricing");
    expect(pricingPlan).not.toContain("USE TEMP B-TREE");
  });

  it("migrates a pre-existing legacy SQLite database without is_free or attribution columns and builds idx_experts_public_pricing", async () => {
    const legacyDir = mkdtempSync(join(tmpdir(), "writer-legacy-db-"));
    const legacyDbPath = join(legacyDir, "legacy.db");
    const masterKey = resolveMasterKey(
      "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789"
    );

    try {
      const legacySqlite = new DatabaseSync(legacyDbPath);
      legacySqlite.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          display_name TEXT NOT NULL,
          bio TEXT NOT NULL DEFAULT '',
          contact_card TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'user',
          is_system INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'active',
          last_login_at TEXT,
          created_at TEXT NOT NULL
        );
        CREATE TABLE sessions (
          id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_agent TEXT NOT NULL DEFAULT '',
          ip_masked TEXT NOT NULL DEFAULT '',
          last_seen_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE TABLE experts (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
          author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          tagline TEXT NOT NULL,
          overview TEXT NOT NULL,
          workspace_type TEXT NOT NULL,
          stage_tag TEXT NOT NULL,
          tags_json TEXT NOT NULL DEFAULT '[]',
          fts_document TEXT NOT NULL DEFAULT '',
          usage_guide TEXT NOT NULL DEFAULT '',
          sample_before TEXT NOT NULL DEFAULT '',
          sample_after TEXT NOT NULL DEFAULT '',
          contact_info TEXT NOT NULL DEFAULT '',
          encrypted_prompt_ciphertext TEXT NOT NULL,
          encrypted_prompt_iv TEXT NOT NULL,
          encrypted_prompt_tag TEXT NOT NULL,
          prompt_char_count INTEGER NOT NULL DEFAULT 0,
          recommended_temperature REAL NOT NULL DEFAULT 0.7,
          recommended_thinking TEXT NOT NULL DEFAULT 'medium',
          anti_extract_enabled INTEGER NOT NULL DEFAULT 1,
          visibility TEXT NOT NULL DEFAULT 'public',
          is_featured INTEGER NOT NULL DEFAULT 0,
          featured_rank INTEGER NOT NULL DEFAULT 100,
          version INTEGER NOT NULL DEFAULT 1,
          activation_count INTEGER NOT NULL DEFAULT 0,
          run_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX idx_experts_public_featured
          ON experts(visibility, is_featured DESC, featured_rank ASC, run_count DESC, updated_at DESC);
      `);
      legacySqlite
        .prepare(
          `INSERT INTO users (id, username, email, password_hash, display_name, created_at)
           VALUES ('usr_legacy', 'legacy_user', 'legacy@example.test', 'hash', 'Legacy Author', '2026-01-01T00:00:00.000Z')`
        )
        .run();
      legacySqlite
        .prepare(
          `INSERT INTO experts (
            id, slug, author_id, title, tagline, overview, workspace_type, stage_tag,
            encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag,
            created_at, updated_at
          ) VALUES (
            'exp_legacy', 'legacy-expert', 'usr_legacy', '旧库专家', '旧库一行定位', '这是旧库迁移测试的专家详细介绍内容。',
            'general', 'draft-writing', 'cipher', 'iv', 'tag',
            '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'
          )`
        )
        .run();
      legacySqlite.close();

      const migrated = await openMarketDatabase({
        dbPath: legacyDbPath,
        masterKey
      });
      try {
        const cols = (
          migrated.sqlite.prepare("PRAGMA table_info(experts)").all() as Array<{
            name: string;
          }>
        ).map((c) => c.name);
        expect(cols).toEqual(
          expect.arrayContaining([
            "is_free",
            "source_repo_url",
            "source_license",
            "source_author",
            "source_file_url"
          ])
        );

        const idxRow = migrated.sqlite
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_experts_public_pricing'"
          )
          .get() as { name: string } | undefined;
        expect(idxRow?.name).toBe("idx_experts_public_pricing");

        const legacyRow = migrated.sqlite
          .prepare(
            "SELECT is_free, source_repo_url, source_license, source_author, source_file_url FROM experts WHERE id = 'exp_legacy'"
          )
          .get() as {
          is_free: number;
          source_repo_url: string;
          source_license: string;
          source_author: string;
          source_file_url: string;
        };
        expect(legacyRow).toEqual({
          is_free: 0,
          source_repo_url: "",
          source_license: "",
          source_author: "",
          source_file_url: ""
        });

        const migratedPlan = (
          migrated.sqlite
            .prepare(
              `EXPLAIN QUERY PLAN
               SELECT e.* FROM experts e
               WHERE e.visibility = 'public' AND e.is_free = 1
               ORDER BY e.is_featured DESC, e.featured_rank ASC, e.run_count DESC, e.updated_at DESC
               LIMIT 20`
            )
            .all() as Array<{ detail: string }>
        )
          .map((r) => r.detail)
          .join(" | ");
        expect(migratedPlan).toContain("idx_experts_public_pricing");
        expect(migratedPlan).not.toContain("USE TEMP B-TREE");
      } finally {
        migrated.close();
      }
    } finally {
      rmSync(legacyDir, { recursive: true, force: true });
    }
  });

  it("enforces physical isolation between front-end user auth (with recovery key) and standalone Webmaster console auth", async () => {
    // 1. Ordinary user registers on public site -> ALWAYS role = 'user' + WREC recovery code
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0"
      },
      body: JSON.stringify({
        username: "author_lin",
        email: "lin@example.test",
        displayName: "青山执笔",
        password: "Password123!",
        confirmPassword: "Password123!",
        agreedTerms: true
      })
    });
    expect(regRes.status).toBe(201);
    const { data: regData } = (await regRes.json()) as {
      data: {
        token: string;
        recoveryCode: string;
        user: { role: string };
      };
    };
    expect(regData.user.role).toBe("user");
    expect(regData.recoveryCode).toMatch(/^WREC-/u);
    const token1 = regData.token;

    // Front-end user token CANNOT access Webmaster Admin APIs
    const forbiddenAdmin = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { Authorization: `Bearer ${token1}` }
    });
    expect(forbiddenAdmin.status).toBe(401);

    // 2. Second login from another device (macOS Safari) & kick it offline
    const login2Res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1"
      },
      body: JSON.stringify({
        identifier: "author_lin",
        password: "Password123!",
        rememberMe: false
      })
    });
    const { data: login2Data } = (await login2Res.json()) as {
      data: { token: string };
    };
    const token2 = login2Data.token;

    const sessionsRes = await fetch(`${baseUrl}/api/v1/auth/sessions`, {
      headers: { Authorization: `Bearer ${token1}` }
    });
    const { data: sessionsData } = (await sessionsRes.json()) as {
      data: {
        items: Array<{ id: string; userAgent: string; isCurrent: boolean }>;
      };
    };
    expect(sessionsData.items.length).toBe(2);
    const otherSession = sessionsData.items.find((s) => !s.isCurrent)!;
    expect(otherSession.userAgent).toContain("macOS");

    await fetch(`${baseUrl}/api/v1/auth/sessions/${otherSession.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token1}` }
    });
    const me2Res = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token2}` }
    });
    const { data: me2Data } = (await me2Res.json()) as {
      data: { authenticated: boolean };
    };
    expect(me2Data.authenticated).toBe(false);

    // 3. Self-service password reset via WREC recovery key rotates key & revokes old sessions
    const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "author_lin",
        recoveryCode: regData.recoveryCode,
        newPassword: "NewPassword456!"
      })
    });
    expect(resetRes.status).toBe(200);
    const { data: resetData } = (await resetRes.json()) as {
      data: { nextRecoveryCode: string };
    };
    expect(resetData.nextRecoveryCode).toMatch(/^WREC-/u);
    expect(resetData.nextRecoveryCode).not.toBe(regData.recoveryCode);

    // 4. Standalone Webmaster login via /api/v1/admin/auth/login
    const wmLoginRes = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "webmaster",
        password: "WriterMaster2026!"
      })
    });
    expect(wmLoginRes.status).toBe(200);
    const { data: wmLoginData } = (await wmLoginRes.json()) as {
      data: { token: string; admin: { role: string } };
    };
    expect(wmLoginData.admin.role).toBe("admin");
    const adminToken = wmLoginData.token;

    // Admin token is isolated from front-end /api/v1/auth/me
    const frontMeWithAdmin = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const { data: frontMeData } = (await frontMeWithAdmin.json()) as {
      data: { authenticated: boolean };
    };
    expect(frontMeData.authenticated).toBe(false);

    // Webmaster publishes Writer v0.2.1 release & verifies bootstrap + DB health
    const pubRel = await fetch(`${baseUrl}/api/v1/admin/releases`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webmaster-Token": adminToken
      },
      body: JSON.stringify({
        version: "0.2.1",
        title: "作家 Writer 0.2.1 旗舰版",
        channel: "stable",
        winX64Url: "https://example.test/Writer-0.2.1-win-x64.exe",
        winArm64Url: "",
        macosUrl: "",
        fileSizeText: "108 MB",
        sha256Text: "sha256:demo021",
        releaseNotesMd: "### 升级亮点\n- 全新官网与专家市场直连。",
        isLatest: true
      })
    });
    expect(pubRel.status).toBe(201);
    const { data: pubRelData } = (await pubRel.json()) as {
      data: { release: { id: string } };
    };

    await fetch(
      `${baseUrl}/api/v1/releases/${pubRelData.release.id}/download`,
      { method: "POST" }
    );
    const bootRes = await fetch(`${baseUrl}/api/v1/site/bootstrap`);
    const { data: bootData } = (await bootRes.json()) as {
      data: {
        latestRelease: { version: string; downloadCount: number };
        featuredExperts: Array<{ slug: string }>;
      };
    };
    expect(bootData.latestRelease.version).toBe("0.2.1");
    expect(bootData.latestRelease.downloadCount).toBe(1);
    expect(bootData.featuredExperts.length).toBeGreaterThanOrEqual(3);

    const healthRes = await fetch(`${baseUrl}/api/v1/admin/db-health`, {
      headers: { "X-Webmaster-Token": adminToken }
    });
    const { data: healthData } = (await healthRes.json()) as {
      data: {
        health: {
          journalMode: string;
          indexes: Array<{ name: string; isPartial: boolean }>;
        };
      };
    };
    expect(healthData.health.journalMode.toLowerCase()).toBe("wal");
    expect(healthData.health.indexes.length).toBeGreaterThanOrEqual(14);
    expect(healthData.health.indexes.some((i) => i.isPartial)).toBe(true);
  });
});
