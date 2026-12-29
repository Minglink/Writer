import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { encryptExpertPrompt, generateId, hashPassword } from "./crypto";
import { segmentForFtsIndex } from "./fts";
import {
  BUILTIN_TRUSTED_LLM_DOMAINS,
  DEFAULT_SITE_SETTINGS,
  INITIAL_SHOWCASE_EXPERTS,
  INITIAL_SOFTWARE_RELEASES
} from "./seed-data";

export interface MarketDatabase {
  readonly sqlite: DatabaseSync;
  close(): void;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS software_releases (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE COLLATE NOCASE,
  title TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'stable' CHECK (channel IN ('stable', 'beta')),
  win_x64_url TEXT NOT NULL,
  win_arm64_url TEXT NOT NULL DEFAULT '',
  macos_url TEXT NOT NULL DEFAULT '',
  android_url TEXT NOT NULL DEFAULT '',
  file_size_text TEXT NOT NULL DEFAULT '',
  sha256_text TEXT NOT NULL DEFAULT '',
  release_notes_md TEXT NOT NULL DEFAULT '',
  is_latest INTEGER NOT NULL DEFAULT 0,
  published_at TEXT NOT NULL,
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_releases_latest_pub
  ON software_releases(is_latest DESC, published_at DESC);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  recovery_code_hash TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  contact_card TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_system INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_login_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_human_created
  ON users(is_system, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_role_status
  ON users(role, status) WHERE is_system = 0;

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_scope TEXT NOT NULL DEFAULT 'user' CHECK (session_scope IN ('user', 'admin')),
  user_agent TEXT NOT NULL DEFAULT '',
  ip_masked TEXT NOT NULL DEFAULT '',
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_seen
  ON sessions(user_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expires
  ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS experts (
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
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'unlisted', 'draft')),
  is_free INTEGER NOT NULL DEFAULT 0,
  source_repo_url TEXT NOT NULL DEFAULT '',
  source_license TEXT NOT NULL DEFAULT '',
  source_author TEXT NOT NULL DEFAULT '',
  source_file_url TEXT NOT NULL DEFAULT '',
  is_featured INTEGER NOT NULL DEFAULT 0,
  featured_rank INTEGER NOT NULL DEFAULT 100,
  version INTEGER NOT NULL DEFAULT 1,
  activation_count INTEGER NOT NULL DEFAULT 0,
  run_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_experts_public_featured
  ON experts(visibility, is_featured DESC, featured_rank ASC, run_count DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_experts_public_filter
  ON experts(visibility, workspace_type, stage_tag, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_experts_public_popular
  ON experts(visibility, run_count DESC, activation_count DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_experts_author_updated
  ON experts(author_id, updated_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS experts_fts USING fts5(
  expert_id UNINDEXED,
  title_seg,
  tagline_seg,
  tags_seg,
  overview_seg,
  tokenize = 'unicode61'
);

CREATE TABLE IF NOT EXISTS license_keys (
  id TEXT PRIMARY KEY,
  key_code TEXT NOT NULL UNIQUE,
  expert_id TEXT NOT NULL REFERENCES experts(id) ON DELETE CASCADE,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_type TEXT NOT NULL CHECK (plan_type IN ('lifetime', 'days')),
  duration_days INTEGER,
  max_devices INTEGER NOT NULL DEFAULT 2,
  batch_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unused' CHECK (status IN ('unused', 'active', 'expired', 'revoked')),
  bound_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  activated_at TEXT,
  expires_at TEXT,
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_keys_creator_expert_status
  ON license_keys(creator_id, expert_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_keys_creator_status
  ON license_keys(creator_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_keys_expert_status
  ON license_keys(expert_id, status);
CREATE INDEX IF NOT EXISTS idx_keys_bound_user
  ON license_keys(bound_user_id, created_at DESC) WHERE bound_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_keys_active_expiry
  ON license_keys(expires_at) WHERE status = 'active' AND expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS license_devices (
  license_id TEXT NOT NULL REFERENCES license_keys(id) ON DELETE CASCADE,
  device_hash TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT '',
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (license_id, device_hash)
);

CREATE TABLE IF NOT EXISTS expert_run_logs (
  id TEXT PRIMARY KEY,
  expert_id TEXT NOT NULL REFERENCES experts(id) ON DELETE CASCADE,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  license_id TEXT REFERENCES license_keys(id) ON DELETE SET NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('ok', 'blocked_guardrail', 'upstream_error')),
  protocol TEXT NOT NULL DEFAULT '',
  model_id TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  day_bucket TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_run_logs_creator_day
  ON expert_run_logs(creator_id, day_bucket, outcome);
CREATE INDEX IF NOT EXISTS idx_run_logs_day_outcome
  ON expert_run_logs(day_bucket, outcome);
CREATE INDEX IF NOT EXISTS idx_run_logs_expert_created
  ON expert_run_logs(expert_id, created_at DESC);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT '系统',
  event_type TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  ip_masked TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON security_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_type_created
  ON security_audit_logs(event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS trusted_llm_domains (
  domain TEXT PRIMARY KEY COLLATE NOCASE,
  provider_label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_builtin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expert_favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expert_id TEXT NOT NULL REFERENCES experts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, expert_id)
);
CREATE INDEX IF NOT EXISTS idx_favorites_user_created
  ON expert_favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_team_stats (
  team_id TEXT PRIMARY KEY,
  download_count INTEGER NOT NULL DEFAULT 0,
  like_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_team_likes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, team_id)
);
`;

export function syncExpertFtsRow(
  sqlite: DatabaseSync,
  row: {
    id: string;
    title: string;
    tagline: string;
    tagsText: string;
    overview: string;
  }
): void {
  sqlite.prepare("DELETE FROM experts_fts WHERE expert_id = ?").run(row.id);
  sqlite
    .prepare(
      `INSERT INTO experts_fts (expert_id, title_seg, tagline_seg, tags_seg, overview_seg)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      row.id,
      segmentForFtsIndex(row.title),
      segmentForFtsIndex(row.tagline),
      segmentForFtsIndex(row.tagsText),
      segmentForFtsIndex(row.overview)
    );
}

export function deleteExpertFtsRow(
  sqlite: DatabaseSync,
  expertId: string
): void {
  sqlite.prepare("DELETE FROM experts_fts WHERE expert_id = ?").run(expertId);
}

export async function openMarketDatabase(options: {
  dbPath: string;
  masterKey: Buffer;
  seedShowcase?: boolean;
  webmasterCredentials?: {
    username: string;
    password: string;
    displayName?: string;
  };
}): Promise<MarketDatabase> {
  if (options.dbPath !== ":memory:") {
    mkdirSync(dirname(options.dbPath), { recursive: true });
  }
  const sqlite = new DatabaseSync(options.dbPath);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA synchronous = NORMAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");
  sqlite.exec("PRAGMA cache_size = -65536;");
  sqlite.exec("PRAGMA temp_store = MEMORY;");
  if (options.dbPath !== ":memory:") {
    sqlite.exec("PRAGMA mmap_size = 268435456;");
  }
  sqlite.exec(SCHEMA_SQL);
  ensureSchemaColumns(sqlite);

  const now = new Date().toISOString();
  await seedInitialWebmaster(sqlite, now, options.webmasterCredentials);

  sqlite
    .prepare(
      `INSERT INTO site_settings (key, value_json, updated_at)
       VALUES ('global', ?, ?)
       ON CONFLICT(key) DO NOTHING`
    )
    .run(JSON.stringify(DEFAULT_SITE_SETTINGS), now);

  const insertDomain = sqlite.prepare(`
    INSERT INTO trusted_llm_domains (domain, provider_label, enabled, is_builtin, created_at)
    VALUES (?, ?, 1, 1, ?)
    ON CONFLICT(domain) DO NOTHING
  `);
  for (const item of BUILTIN_TRUSTED_LLM_DOMAINS) {
    insertDomain.run(item.domain, item.providerLabel, now);
  }

  const releaseCount = sqlite
    .prepare("SELECT COUNT(*) AS count FROM software_releases")
    .get() as { count: number } | undefined;
  const insertRelease = sqlite.prepare(`
    INSERT INTO software_releases (
      id, version, title, channel, win_x64_url, win_arm64_url, macos_url,
      android_url, file_size_text, sha256_text, release_notes_md, is_latest,
      published_at, download_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(version) DO NOTHING
  `);
  if ((releaseCount?.count ?? 0) === 0) {
    for (const rel of INITIAL_SOFTWARE_RELEASES) {
      insertRelease.run(
        rel.id,
        rel.version,
        rel.title,
        rel.channel,
        rel.winX64Url,
        rel.winArm64Url,
        rel.macosUrl,
        rel.androidUrl,
        rel.fileSizeText,
        rel.sha256Text,
        rel.releaseNotesMd,
        rel.isLatest ? 1 : 0,
        rel.publishedAt ?? now,
        rel.downloadCount,
        now
      );
    }
  } else {
    const existingRows = sqlite
      .prepare("SELECT version, is_latest FROM software_releases")
      .all() as Array<{ version: string; is_latest: number }>;
    let highestExisting = "0.0.0";
    let currentLatest = "0.0.0";
    for (const row of existingRows) {
      if (compareSemver(row.version, highestExisting) > 0) {
        highestExisting = row.version;
      }
      if (row.is_latest && compareSemver(row.version, currentLatest) > 0) {
        currentLatest = row.version;
      }
    }
    for (const rel of INITIAL_SOFTWARE_RELEASES) {
      if (compareSemver(rel.version, highestExisting) > 0) {
        insertRelease.run(
          rel.id,
          rel.version,
          rel.title,
          rel.channel,
          rel.winX64Url,
          rel.winArm64Url,
          rel.macosUrl,
          rel.androidUrl,
          rel.fileSizeText,
          rel.sha256Text,
          rel.releaseNotesMd,
          0,
          rel.publishedAt ?? now,
          rel.downloadCount,
          now
        );
      }
    }
    const latestBuiltin = INITIAL_SOFTWARE_RELEASES.find((rel) => rel.isLatest);
    if (
      latestBuiltin &&
      compareSemver(latestBuiltin.version, highestExisting) > 0 &&
      compareSemver(latestBuiltin.version, currentLatest) > 0
    ) {
      sqlite
        .prepare(
          "UPDATE software_releases SET is_latest = CASE WHEN version = ? THEN 1 ELSE 0 END"
        )
        .run(latestBuiltin.version);
      refreshLegacyDefaultAnnouncement(sqlite, now);
    }
  }

  if (options.seedShowcase === true) {
    const existingCountRow = sqlite
      .prepare("SELECT COUNT(*) AS count FROM experts")
      .get() as { count: number } | undefined;
    if ((existingCountRow?.count ?? 0) === 0) {
      await seedShowcaseExperts(sqlite, options.masterKey, now);
    }
  }

  sqlite.exec("PRAGMA optimize;");

  return {
    sqlite,
    close() {
      try {
        sqlite.exec("PRAGMA optimize;");
      } catch {
        // Ignore close-time optimize errors.
      }
      sqlite.close();
    }
  };
}

async function seedShowcaseExperts(
  sqlite: DatabaseSync,
  masterKey: Buffer,
  now: string
): Promise<void> {
  const curatorId = "usr_official_curator";
  const disabledHash = await hashPassword(generateId("locked_curator_secret"));
  sqlite
    .prepare(
      `INSERT INTO users (id, username, email, password_hash, display_name, bio, contact_card, role, is_system, status, created_at)
       VALUES (?, 'writer_curator', 'curator@example.test', ?, '作家 · 官方馆藏', '《作家 · Writer》官方示范创作专家席位，展示云端秘技保护与前后改稿对照标准。', '官方馆藏席位', 'user', 1, 'disabled', ?)
       ON CONFLICT(id) DO NOTHING`
    )
    .run(curatorId, disabledHash, now);

  const insertExpert = sqlite.prepare(`
    INSERT INTO experts (
      id, slug, author_id, title, tagline, overview, workspace_type, stage_tag,
      tags_json, usage_guide, sample_before, sample_after, contact_info,
      encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag,
      prompt_char_count, recommended_temperature, recommended_thinking,
      anti_extract_enabled, visibility, is_featured, featured_rank, version,
      activation_count, run_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `);

  INITIAL_SHOWCASE_EXPERTS.forEach((expert, index) => {
    const id = `exp_showcase_${index + 1}`;
    const encrypted = encryptExpertPrompt(expert.skillPrompt, masterKey);
    insertExpert.run(
      id,
      expert.slug,
      curatorId,
      expert.title,
      expert.tagline,
      expert.overview,
      expert.workspaceType,
      expert.stageTag,
      JSON.stringify(expert.tags),
      expert.usageGuide,
      expert.sampleBefore,
      expert.sampleAfter,
      expert.contactInfo,
      encrypted.ciphertext,
      encrypted.iv,
      encrypted.authTag,
      expert.skillPrompt.length,
      expert.recommendedTemperature,
      expert.recommendedThinking,
      expert.antiExtractEnabled ? 1 : 0,
      expert.visibility,
      expert.isFeatured ? 1 : 0,
      expert.featuredRank,
      0,
      0,
      now,
      now
    );
    syncExpertFtsRow(sqlite, {
      id,
      title: `${expert.title} 作家 官方馆藏`,
      tagline: expert.tagline,
      tagsText: expert.tags.join(" "),
      overview: expert.overview
    });
  });
}

function compareSemver(left: string, right: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/iu, "")
      .split(/[^0-9]+/u)
      .slice(0, 3)
      .map((n) => Number.parseInt(n || "0", 10) || 0);
  const [la = 0, lb = 0, lc = 0] = parse(left);
  const [ra = 0, rb = 0, rc = 0] = parse(right);
  if (la !== ra) return la - ra;
  if (lb !== rb) return lb - rb;
  return lc - rc;
}

function refreshLegacyDefaultAnnouncement(
  sqlite: DatabaseSync,
  now: string
): void {
  const row = sqlite
    .prepare(
      "SELECT value_json FROM site_settings WHERE key = 'global' LIMIT 1"
    )
    .get() as { value_json: string } | undefined;
  if (!row) return;
  try {
    const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
    if (
      typeof parsed.announcementText === "string" &&
      parsed.announcementText.startsWith("作家 Writer v0.2.0 正式版开放下载")
    ) {
      parsed.announcementText = DEFAULT_SITE_SETTINGS.announcementText;
      sqlite
        .prepare(
          "UPDATE site_settings SET value_json = ?, updated_at = ? WHERE key = 'global'"
        )
        .run(JSON.stringify(parsed), now);
    }
  } catch {
    // Keep existing site_settings untouched on malformed JSON.
  }
}

function ensureSchemaColumns(sqlite: DatabaseSync): void {
  const releaseCols = new Set(
    (
      sqlite.prepare("PRAGMA table_info(software_releases)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name)
  );
  if (!releaseCols.has("android_url")) {
    sqlite.exec(
      "ALTER TABLE software_releases ADD COLUMN android_url TEXT NOT NULL DEFAULT '';"
    );
  }
  const userCols = new Set(
    (
      sqlite.prepare("PRAGMA table_info(users)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name)
  );
  if (!userCols.has("recovery_code_hash")) {
    sqlite.exec(
      "ALTER TABLE users ADD COLUMN recovery_code_hash TEXT NOT NULL DEFAULT '';"
    );
  }

  const sessionCols = new Set(
    (
      sqlite.prepare("PRAGMA table_info(sessions)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name)
  );
  if (!sessionCols.has("session_scope")) {
    sqlite.exec(
      "ALTER TABLE sessions ADD COLUMN session_scope TEXT NOT NULL DEFAULT 'user';"
    );
  }

  const expertCols = new Set(
    (
      sqlite.prepare("PRAGMA table_info(experts)").all() as Array<{
        name: string;
      }>
    ).map((c) => c.name)
  );
  if (!expertCols.has("is_free")) {
    sqlite.exec(
      "ALTER TABLE experts ADD COLUMN is_free INTEGER NOT NULL DEFAULT 0;"
    );
  }
  if (!expertCols.has("source_repo_url")) {
    sqlite.exec(
      "ALTER TABLE experts ADD COLUMN source_repo_url TEXT NOT NULL DEFAULT '';"
    );
  }
  if (!expertCols.has("source_license")) {
    sqlite.exec(
      "ALTER TABLE experts ADD COLUMN source_license TEXT NOT NULL DEFAULT '';"
    );
  }
  if (!expertCols.has("source_author")) {
    sqlite.exec(
      "ALTER TABLE experts ADD COLUMN source_author TEXT NOT NULL DEFAULT '';"
    );
  }
  if (!expertCols.has("source_file_url")) {
    sqlite.exec(
      "ALTER TABLE experts ADD COLUMN source_file_url TEXT NOT NULL DEFAULT '';"
    );
  }

  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS idx_experts_public_pricing
      ON experts(visibility, is_free, is_featured DESC, featured_rank ASC, run_count DESC, updated_at DESC);
  `);
}

async function seedInitialWebmaster(
  sqlite: DatabaseSync,
  now: string,
  creds?: { username: string; password: string; displayName?: string }
): Promise<void> {
  const adminRow = sqlite
    .prepare(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_system = 0"
    )
    .get() as { count: number } | undefined;
  if ((adminRow?.count ?? 0) > 0) return;

  const username =
    creds?.username?.trim() ||
    process.env.WEBMASTER_USERNAME?.trim() ||
    "webmaster";
  const password =
    creds?.password || process.env.WEBMASTER_PASSWORD || "WriterMaster2026!";
  const displayName = creds?.displayName?.trim() || "总控站长";
  const passwordHash = await hashPassword(password);

  sqlite
    .prepare(
      `INSERT INTO users (
        id, username, email, password_hash, recovery_code_hash, display_name,
        bio, contact_card, role, is_system, status, created_at
      ) VALUES (?, ?, ?, ?, '', ?, '《作家 · Writer》官方网站与专家市场总控管理员', '', 'admin', 0, 'active', ?)
      ON CONFLICT(username) DO UPDATE SET role = 'admin', status = 'active'`
    )
    .run(
      "usr_webmaster_root",
      username,
      `${username}@admin.example.test`,
      passwordHash,
      displayName,
      now
    );
}
