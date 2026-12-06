import { Buffer } from "node:buffer";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createMarketServer } from "../../server/app";
import {
  encryptExpertPrompt,
  hashPassword,
  resolveMasterKey
} from "../../server/crypto";
import { openMarketDatabase, type MarketDatabase } from "../../server/db";
import { segmentForFtsIndex } from "../../server/fts";
import {
  BUILTIN_TRUSTED_LLM_DOMAINS,
  DEFAULT_SITE_SETTINGS
} from "../../server/seed-data";
import { DomainService } from "../../server/services/domain-service";

export const TEST_MASTER_KEY_HEX =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
export const TEST_MASTER_KEY = resolveMasterKey(TEST_MASTER_KEY_HEX);
export const TEST_ADMIN_USERNAME = "webmaster";
export const TEST_ADMIN_PASSWORD = "Password123!";
export const TEST_USER_PASSWORD = "Password123!";
export const TEST_API_TOKEN = "sk-e2e-placeholder-token";
export const TEST_EXAMPLE_UPSTREAM_BASE = "https://api.example.test/v1";

export interface CapturedLlmRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly rawBody: string;
  readonly body: Record<string, unknown>;
}

export interface MockLlmToolCallSpec {
  readonly id?: string;
  readonly name: string;
  readonly arguments: Record<string, unknown> | string;
}

export interface MockLlmResponseSpec {
  readonly httpStatus?: number;
  readonly errorBody?: unknown;
  readonly text?: string;
  readonly reasoning?: string;
  readonly toolCalls?: readonly MockLlmToolCallSpec[];
  readonly finishReason?: string;
  readonly prematureClose?: boolean;
  readonly chunks?: readonly string[];
}

export interface MockLlmHandle {
  readonly origin: string;
  readonly baseUrl: string;
  readonly capturedRequests: CapturedLlmRequest[];
  queueResponse(spec: MockLlmResponseSpec): void;
  setDefaultResponse(spec: MockLlmResponseSpec): void;
  clearCaptured(): void;
  close(): Promise<void>;
}

function writeOpenAiCompletionsSse(
  res: import("node:http").ServerResponse,
  spec: MockLlmResponseSpec
): void {
  const id = `chatcmpl_e2e_${Date.now()}`;
  const writeFrame = (
    delta: Record<string, unknown>,
    finishReason: string | null = null
  ) => {
    res.write(
      `data: ${JSON.stringify({
        id,
        object: "chat.completion.chunk",
        created: Math.floor(Date.now() / 1000),
        model: "mock-writer-model",
        choices: [{ index: 0, delta, finish_reason: finishReason }]
      })}\n\n`
    );
  };

  if (spec.reasoning) {
    writeFrame({ reasoning_content: spec.reasoning });
  }
  if (spec.chunks && spec.chunks.length > 0) {
    for (const chunk of spec.chunks) {
      writeFrame({ content: chunk });
    }
  } else if (spec.text !== undefined && spec.text.length > 0) {
    writeFrame({ content: spec.text });
  }
  if (spec.toolCalls && spec.toolCalls.length > 0) {
    spec.toolCalls.forEach((tc, index) => {
      const argsStr =
        typeof tc.arguments === "string"
          ? tc.arguments
          : JSON.stringify(tc.arguments);
      writeFrame({
        tool_calls: [
          {
            index,
            id: tc.id ?? `call_e2e_${index + 1}`,
            type: "function",
            function: { name: tc.name, arguments: argsStr }
          }
        ]
      });
    });
    writeFrame({}, spec.finishReason ?? "tool_calls");
  } else {
    writeFrame({}, spec.finishReason ?? "stop");
  }
  res.write("data: [DONE]\n\n");
}

function writeOpenAiResponsesSse(
  res: import("node:http").ServerResponse,
  spec: MockLlmResponseSpec
): void {
  const text = spec.text ?? "模拟 Responses 输出正文。";
  res.write(
    `event: response.output_text.delta\ndata: ${JSON.stringify({
      type: "response.output_text.delta",
      delta: text
    })}\n\n`
  );
  res.write(
    `event: response.completed\ndata: ${JSON.stringify({
      type: "response.completed",
      response: { status: "completed", output_text: text }
    })}\n\n`
  );
}

function writeAnthropicMessagesSse(
  res: import("node:http").ServerResponse,
  spec: MockLlmResponseSpec
): void {
  const text = spec.text ?? "模拟 Anthropic 输出正文。";
  res.write(
    `event: message_start\ndata: ${JSON.stringify({
      type: "message_start",
      message: { id: "msg_e2e_1", role: "assistant" }
    })}\n\n`
  );
  res.write(
    `event: content_block_start\ndata: ${JSON.stringify({
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" }
    })}\n\n`
  );
  res.write(
    `event: content_block_delta\ndata: ${JSON.stringify({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text }
    })}\n\n`
  );
  res.write(
    `event: message_delta\ndata: ${JSON.stringify({
      type: "message_delta",
      delta: { stop_reason: "end_turn" }
    })}\n\n`
  );
  res.write(`event: message_stop\ndata: {"type":"message_stop"}\n\n`);
}

function writeGoogleGeminiSse(
  res: import("node:http").ServerResponse,
  spec: MockLlmResponseSpec
): void {
  const text = spec.text ?? "模拟 Gemini 输出正文。";
  res.write(
    `data: ${JSON.stringify({
      candidates: [
        {
          content: { role: "model", parts: [{ text }] },
          finishReason: "STOP"
        }
      ]
    })}\n\n`
  );
}

export async function startMockLlmServer(): Promise<MockLlmHandle> {
  const capturedRequests: CapturedLlmRequest[] = [];
  const queue: MockLlmResponseSpec[] = [];
  let defaultSpec: MockLlmResponseSpec = {
    text: "风雪压低檐角，他按住腰间铁尺未动声色。"
  };

  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks).toString("utf8");
    let body: Record<string, unknown> = {};
    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        body = { _raw: rawBody };
      }
    }
    const url = req.url ?? "/";
    capturedRequests.push({
      method: req.method ?? "POST",
      url,
      headers: { ...req.headers },
      rawBody,
      body
    });

    const spec = queue.shift() ?? defaultSpec;
    if (spec.httpStatus && spec.httpStatus >= 400) {
      res.writeHead(spec.httpStatus, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          spec.errorBody ?? {
            error: {
              message: `Mock LLM error ${spec.httpStatus}`,
              type: "mock_error"
            }
          }
        )
      );
      return;
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache"
    });

    if (spec.prematureClose) {
      res.write(
        `data: ${JSON.stringify({
          id: "chatcmpl_partial",
          object: "chat.completion.chunk",
          choices: [
            { index: 0, delta: { content: "半截" }, finish_reason: null }
          ]
        })}\n\n`
      );
      res.destroy();
      return;
    }

    if (url.includes("/responses")) {
      writeOpenAiResponsesSse(res, spec);
    } else if (url.includes("/messages")) {
      writeAnthropicMessagesSse(res, spec);
    } else if (url.includes("streamGenerateContent")) {
      writeGoogleGeminiSse(res, spec);
    } else {
      writeOpenAiCompletionsSse(res, spec);
    }
    res.end();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${addr.port}`;

  return {
    origin,
    baseUrl: `${origin}/v1`,
    capturedRequests,
    queueResponse(spec) {
      queue.push(spec);
    },
    setDefaultResponse(spec) {
      defaultSpec = spec;
    },
    clearCaptured() {
      capturedRequests.length = 0;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      })
  };
}

const PRE_M1_LEGACY_SCHEMA_SQL = `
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
  is_featured INTEGER NOT NULL DEFAULT 0,
  featured_rank INTEGER NOT NULL DEFAULT 100,
  version INTEGER NOT NULL DEFAULT 1,
  activation_count INTEGER NOT NULL DEFAULT 0,
  run_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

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

CREATE TABLE IF NOT EXISTS trusted_llm_domains (
  domain TEXT PRIMARY KEY COLLATE NOCASE,
  provider_label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_builtin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
`;

export interface LegacySeedInfo {
  readonly adminUserId: string;
  readonly creatorUserId: string;
  readonly buyerUserId: string;
  readonly paidExpertId: string;
  readonly paidExpertSlug: string;
  readonly unusedKeyCode: string;
  readonly activeKeyCode: string;
  readonly revokedKeyCode: string;
  readonly releaseId: string;
  readonly customDomain: string;
}

export async function createLegacyPreM1DatabaseFile(
  dbPath: string,
  masterKey: Buffer = TEST_MASTER_KEY
): Promise<LegacySeedInfo> {
  mkdirSync(dirname(dbPath), { recursive: true });
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec(PRE_M1_LEGACY_SCHEMA_SQL);

  const now = "2026-11-30T10:00:00.000Z";
  const adminHash = await hashPassword(TEST_ADMIN_PASSWORD);
  const creatorHash = await hashPassword(TEST_USER_PASSWORD);
  const buyerHash = await hashPassword(TEST_USER_PASSWORD);

  sqlite
    .prepare(
      `INSERT INTO site_settings (key, value_json, updated_at) VALUES ('global', ?, ?)`
    )
    .run(JSON.stringify(DEFAULT_SITE_SETTINGS), now);

  for (const d of BUILTIN_TRUSTED_LLM_DOMAINS) {
    sqlite
      .prepare(
        `INSERT INTO trusted_llm_domains (domain, provider_label, enabled, is_builtin, created_at)
         VALUES (?, ?, 1, 1, ?)`
      )
      .run(d.domain, d.providerLabel, now);
  }
  const customDomain = "custom-llm.example.test";
  sqlite
    .prepare(
      `INSERT INTO trusted_llm_domains (domain, provider_label, enabled, is_builtin, created_at)
       VALUES (?, 'Legacy Custom Provider', 1, 0, ?)`
    )
    .run(customDomain, now);

  const releaseId = "rel_legacy_019";
  sqlite
    .prepare(
      `INSERT INTO software_releases (
        id, version, title, channel, win_x64_url, win_arm64_url, macos_url,
        file_size_text, sha256_text, release_notes_md, is_latest, published_at,
        download_count, created_at
      ) VALUES (?, '0.1.9', 'Writer 0.1.9', 'stable', '/downloads/Writer-0.1.9.exe', '', '', '99.0 MB', 'abc123', 'Legacy release notes', 1, ?, 42, ?)`
    )
    .run(releaseId, now, now);

  const adminUserId = "usr_webmaster_root";
  const creatorUserId = "usr_legacy_creator";
  const buyerUserId = "usr_legacy_buyer";

  sqlite
    .prepare(
      `INSERT INTO users (id, username, email, password_hash, display_name, bio, contact_card, role, is_system, status, created_at)
       VALUES (?, ?, ?, ?, '总控站长', 'Legacy admin', '', 'admin', 0, 'active', ?)`
    )
    .run(
      adminUserId,
      TEST_ADMIN_USERNAME,
      `${TEST_ADMIN_USERNAME}@admin.example.test`,
      adminHash,
      now
    );

  sqlite
    .prepare(
      `INSERT INTO users (id, username, email, password_hash, display_name, bio, contact_card, role, is_system, status, created_at)
       VALUES (?, 'legacy_creator', 'legacy_creator@example.test', ?, '林旧馆主', 'Legacy creator bio', 'creator@example.test', 'user', 0, 'active', ?)`
    )
    .run(creatorUserId, creatorHash, now);

  sqlite
    .prepare(
      `INSERT INTO users (id, username, email, password_hash, display_name, bio, contact_card, role, is_system, status, created_at)
       VALUES (?, 'legacy_buyer', 'legacy_buyer@example.test', ?, '陈旧写手', 'Legacy buyer bio', '', 'user', 0, 'active', ?)`
    )
    .run(buyerUserId, buyerHash, now);

  const paidExpertId = "exp_legacy_paid_1";
  const paidExpertSlug = "legacy-paid-master";
  const secretPrompt =
    "【LEGACY_PAID_SECRET_8821】保持冷峻武侠节奏，句尾少用虚词，严守银两数量。";
  const enc = encryptExpertPrompt(secretPrompt, masterKey);
  sqlite
    .prepare(
      `INSERT INTO experts (
        id, slug, author_id, title, tagline, overview, workspace_type, stage_tag,
        tags_json, usage_guide, sample_before, sample_after, contact_info,
        encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag,
        prompt_char_count, recommended_temperature, recommended_thinking,
        anti_extract_enabled, visibility, is_featured, featured_rank, version,
        activation_count, run_count, created_at, updated_at
      ) VALUES (?, ?, ?, '旧版付费宗师', '付费秘卷示例', '用于验证数据库升级后旧付费专家与卡密完整保留。', 'long-male', 'opening-hook', '["付费","开篇"]', '填入前三章细纲', '旧稿', '新稿', 'contact@example.test', ?, ?, ?, ?, 0.7, 'medium', 1, 'public', 1, 5, 2, 1, 15, ?, ?)`
    )
    .run(
      paidExpertId,
      paidExpertSlug,
      creatorUserId,
      enc.ciphertext,
      enc.iv,
      enc.authTag,
      secretPrompt.length,
      now,
      now
    );

  sqlite
    .prepare(
      `INSERT INTO experts_fts (expert_id, title_seg, tagline_seg, tags_seg, overview_seg)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      paidExpertId,
      segmentForFtsIndex("旧版付费宗师 林旧馆主 legacy_creator"),
      segmentForFtsIndex("付费秘卷示例"),
      segmentForFtsIndex("付费 开篇"),
      segmentForFtsIndex("用于验证数据库升级后旧付费专家与卡密完整保留。")
    );

  const unusedKeyCode = "WEXP-LEGC-1111-2222";
  const activeKeyCode = "WEXP-LEGC-3333-4444";
  const revokedKeyCode = "WEXP-LEGC-5555-6666";

  sqlite
    .prepare(
      `INSERT INTO license_keys (id, key_code, expert_id, creator_id, plan_type, duration_days, max_devices, batch_note, status, bound_user_id, activated_at, expires_at, usage_count, created_at)
       VALUES ('lic_leg_unused', ?, ?, ?, 'days', 30, 2, 'legacy-unused', 'unused', NULL, NULL, NULL, 0, ?)`
    )
    .run(unusedKeyCode, paidExpertId, creatorUserId, now);

  sqlite
    .prepare(
      `INSERT INTO license_keys (id, key_code, expert_id, creator_id, plan_type, duration_days, max_devices, batch_note, status, bound_user_id, activated_at, expires_at, usage_count, created_at)
       VALUES ('lic_leg_active', ?, ?, ?, 'lifetime', NULL, 2, 'legacy-active', 'active', ?, ?, NULL, 7, ?)`
    )
    .run(activeKeyCode, paidExpertId, creatorUserId, buyerUserId, now, now);

  sqlite
    .prepare(
      `INSERT INTO license_keys (id, key_code, expert_id, creator_id, plan_type, duration_days, max_devices, batch_note, status, bound_user_id, activated_at, expires_at, usage_count, created_at)
       VALUES ('lic_leg_revoked', ?, ?, ?, 'lifetime', NULL, 2, 'legacy-revoked', 'revoked', NULL, NULL, NULL, 0, ?)`
    )
    .run(revokedKeyCode, paidExpertId, creatorUserId, now);

  sqlite
    .prepare(
      `INSERT INTO security_audit_logs (id, actor_user_id, actor_name, event_type, target_type, target_id, summary, ip_masked, created_at)
       VALUES ('aud_leg_1', ?, '总控站长', 'legacy.seed', 'site', 'global', '预置升级前历史审计日志', '127.0.***.1', ?)`
    )
    .run(adminUserId, now);

  sqlite.close();
  return {
    adminUserId,
    creatorUserId,
    buyerUserId,
    paidExpertId,
    paidExpertSlug,
    unusedKeyCode,
    activeKeyCode,
    revokedKeyCode,
    releaseId,
    customDomain
  };
}

export interface SseEventFrame {
  readonly event: string;
  readonly rawData: string;
  readonly data: unknown;
}

export interface SsePostResult {
  readonly status: number;
  readonly headers: Headers;
  readonly rawText: string;
  readonly events: SseEventFrame[];
}

export interface ApiJsonResult<T> {
  readonly status: number;
  readonly headers: Headers;
  readonly payload: {
    data?: T;
    error?: { code: string; message: string };
  };
}

export interface MarketHarness {
  readonly tmpDir: string;
  readonly dbPath: string;
  readonly database: MarketDatabase;
  readonly mockLlm: MockLlmHandle;
  readonly marketUrl: string;
  readonly server: Server;
  readonly masterKey: Buffer;
  apiJson<T = Record<string, unknown>>(
    path: string,
    options?: {
      method?: string;
      token?: string;
      headers?: Record<string, string>;
      body?: unknown;
    }
  ): Promise<ApiJsonResult<T>>;
  adminApiJson<T = Record<string, unknown>>(
    path: string,
    options?: {
      method?: string;
      adminToken?: string;
      body?: unknown;
    }
  ): Promise<ApiJsonResult<T>>;
  ssePost(
    path: string,
    options?: {
      token?: string;
      headers?: Record<string, string>;
      body?: unknown;
    }
  ): Promise<SsePostResult>;
  registerAndLogin(opts?: {
    username?: string;
    email?: string;
    displayName?: string;
    password?: string;
  }): Promise<{
    user: { id: string; username: string; displayName: string; role: string };
    token: string;
    recoveryCode: string;
  }>;
  loginWebmaster(creds?: { identifier?: string; password?: string }): Promise<{
    admin: { id: string; username: string; displayName: string; role: string };
    token: string;
  }>;
  createExpert(
    token: string,
    overrides?: Record<string, unknown>
  ): Promise<{
    id: string;
    slug: string;
    title: string;
    [key: string]: unknown;
  }>;
  mintKeys(
    token: string,
    input: {
      expertId: string;
      planType?: "lifetime" | "days";
      durationDays?: number | null;
      count?: number;
      maxDevices?: number;
      batchNote?: string;
    }
  ): Promise<Array<{ id: string; keyCode: string; status: string }>>;
  cleanup(): Promise<void>;
}

export async function startMarketHarness(
  options: {
    seedShowcase?: boolean;
    useMemoryDb?: boolean;
    legacyPreM1?: boolean;
    webDistDir?: string;
    enforceCaptcha?: boolean;
    registerExampleDomain?: boolean;
  } = {}
): Promise<MarketHarness> {
  const tmpDir = mkdtempSync(join(tmpdir(), "writer-em-e2e-"));
  const dbPath = options.useMemoryDb ? ":memory:" : join(tmpDir, "market.db");
  const mockLlm = await startMockLlmServer();

  if (options.legacyPreM1 && !options.useMemoryDb) {
    await createLegacyPreM1DatabaseFile(dbPath, TEST_MASTER_KEY);
  }

  const database = await openMarketDatabase({
    dbPath,
    masterKey: TEST_MASTER_KEY,
    seedShowcase: options.seedShowcase ?? false,
    webmasterCredentials: {
      username: TEST_ADMIN_USERNAME,
      password: TEST_ADMIN_PASSWORD,
      displayName: "E2E总控站长"
    }
  });

  if (options.registerExampleDomain !== false) {
    const domainService = new DomainService(database.sqlite);
    const existing = domainService.getEnabledDomainSet();
    if (!existing.has("api.example.test")) {
      domainService.addDomain({
        domain: "api.example.test",
        providerLabel: "E2E Placeholder Upstream"
      });
    }
  }

  const server = createMarketServer({
    database,
    masterKey: TEST_MASTER_KEY,
    allowTestUpstreamOrigin: mockLlm.origin,
    ...(options.webDistDir ? { webDistDir: options.webDistDir } : {}),
    ...(options.enforceCaptcha !== undefined
      ? { enforceCaptcha: options.enforceCaptcha }
      : {})
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  const marketUrl = `http://127.0.0.1:${addr.port}`;

  let userSeq = 0;

  async function apiJson<T = Record<string, unknown>>(
    path: string,
    opts: {
      method?: string;
      token?: string;
      headers?: Record<string, string>;
      body?: unknown;
    } = {}
  ): Promise<ApiJsonResult<T>> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) {
      headers.Authorization = `Bearer ${opts.token}`;
    }
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(`${marketUrl}${path}`, {
      method: opts.method ?? "GET",
      headers,
      ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {})
    });
    const text = await res.text();
    let payload: { data?: T; error?: { code: string; message: string } } = {};
    if (text.trim()) {
      try {
        payload = JSON.parse(text) as typeof payload;
      } catch {
        payload = {};
      }
    }
    return { status: res.status, headers: res.headers, payload };
  }

  async function adminApiJson<T = Record<string, unknown>>(
    path: string,
    opts: {
      method?: string;
      adminToken?: string;
      body?: unknown;
    } = {}
  ): Promise<ApiJsonResult<T>> {
    return apiJson<T>(path, {
      ...(opts.method ? { method: opts.method } : {}),
      ...(opts.adminToken
        ? { headers: { "X-Webmaster-Token": opts.adminToken } }
        : {}),
      ...(opts.body !== undefined ? { body: opts.body } : {})
    });
  }

  async function ssePost(
    path: string,
    opts: {
      token?: string;
      headers?: Record<string, string>;
      body?: unknown;
    } = {}
  ): Promise<SsePostResult> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(opts.headers ?? {})
    };
    if (opts.token) {
      headers.Authorization = `Bearer ${opts.token}`;
    }
    const res = await fetch(`${marketUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(opts.body ?? {})
    });
    const rawText = await res.text();
    const events: SseEventFrame[] = [];
    const blocks = rawText.split(/\r?\n\r?\n/u);
    for (const block of blocks) {
      if (!block.trim()) continue;
      let event = "message";
      const dataLines: string[] = [];
      for (const line of block.split(/\r?\n/u)) {
        if (line.startsWith(":")) continue;
        if (line.startsWith("event:")) {
          event = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (dataLines.length === 0) continue;
      const rawData = dataLines.join("\n");
      let data: unknown = rawData;
      try {
        data = JSON.parse(rawData);
      } catch {
        // Keep raw string for frames like [DONE].
      }
      events.push({ event, rawData, data });
    }
    return { status: res.status, headers: res.headers, rawText, events };
  }

  return {
    tmpDir,
    dbPath,
    database,
    mockLlm,
    marketUrl,
    server,
    masterKey: TEST_MASTER_KEY,
    apiJson,
    adminApiJson,
    ssePost,
    async registerAndLogin(opts = {}) {
      userSeq += 1;
      const username =
        opts.username ?? `author_${userSeq}_${Date.now() % 10000}`;
      const res = await apiJson<{
        user: {
          id: string;
          username: string;
          displayName: string;
          role: string;
        };
        token: string;
        recoveryCode: string;
      }>("/api/v1/auth/register", {
        method: "POST",
        body: {
          username,
          email: opts.email ?? `${username}@example.test`,
          displayName: opts.displayName ?? `作者_${username}`,
          password: opts.password ?? TEST_USER_PASSWORD
        }
      });
      if (res.status !== 201 || !res.payload.data) {
        throw new Error(
          `registerAndLogin failed (${res.status}): ${JSON.stringify(res.payload)}`
        );
      }
      return res.payload.data;
    },
    async loginWebmaster(creds = {}) {
      const res = await apiJson<{
        admin: {
          id: string;
          username: string;
          displayName: string;
          role: string;
        };
        token: string;
      }>("/api/v1/admin/auth/login", {
        method: "POST",
        body: {
          identifier: creds.identifier ?? TEST_ADMIN_USERNAME,
          password: creds.password ?? TEST_ADMIN_PASSWORD
        }
      });
      if (res.status !== 200 || !res.payload.data) {
        throw new Error(
          `loginWebmaster failed (${res.status}): ${JSON.stringify(res.payload)}`
        );
      }
      return res.payload.data;
    },
    async createExpert(token, overrides = {}) {
      const res = await apiJson<{
        expert: {
          id: string;
          slug: string;
          title: string;
          [k: string]: unknown;
        };
      }>("/api/v1/studio/experts", {
        method: "POST",
        token,
        body: {
          title: "测试写作专家",
          tagline: "专攻高能开篇与去AI味打磨",
          overview: "面向网络文学与剧本创作的结构化提示词专家。",
          workspaceType: "long-male",
          stageTag: "opening-hook",
          tags: ["开篇", "节奏"],
          usageGuide: "输入您的章节梗概或待润色正文。",
          sampleBefore: "空气仿佛凝固。",
          sampleAfter: "铜钱砸落青石板，声响彻夜。",
          contactInfo: "contact@example.test",
          skillPrompt:
            "你是资深网文写作专家【E2E_SKILL_TOKEN_9481】，请用具体器物与动作刻画张力，避免空洞套话。",
          recommendedTemperature: 0.7,
          recommendedThinking: "medium",
          antiExtractEnabled: true,
          visibility: "public",
          ...overrides
        }
      });
      if (res.status !== 201 || !res.payload.data?.expert) {
        throw new Error(
          `createExpert failed (${res.status}): ${JSON.stringify(res.payload)}`
        );
      }
      return res.payload.data.expert;
    },
    async mintKeys(token, input) {
      const res = await apiJson<{
        items: Array<{ id: string; keyCode: string; status: string }>;
      }>("/api/v1/studio/keys/batch", {
        method: "POST",
        token,
        body: {
          expertId: input.expertId,
          planType: input.planType ?? "days",
          durationDays:
            input.planType === "lifetime" ? null : (input.durationDays ?? 30),
          count: input.count ?? 1,
          maxDevices: input.maxDevices ?? 2,
          batchNote: input.batchNote ?? "e2e-batch"
        }
      });
      if (res.status !== 201 || !res.payload.data?.items) {
        throw new Error(
          `mintKeys failed (${res.status}): ${JSON.stringify(res.payload)}`
        );
      }
      return res.payload.data.items;
    },
    async cleanup() {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await mockLlm.close();
      database.close();
      rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}
