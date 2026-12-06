import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scrypt as scryptCallback
} from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import curatedSkillsJson from "./sources/curated-skills.json" with { type: "json" };
import type {
  CuratedImportOptions,
  CuratedImportSummary,
  CuratedSkillRecord
} from "./types";

const scrypt = promisify(scryptCallback);

export const CURATOR_USER_ID = "usr_github_oss_curator";
export const CURATOR_USERNAME = "github_oss_curator";
export const CURATOR_DISPLAY_NAME = "GitHub 开源技能策展";
export const CURATOR_EMAIL = "oss-curator@example.test";

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

function segmentForFtsIndex(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(CJK_CHAR_RE, " $& ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function encryptPrompt(
  plainText: string,
  masterKey: Buffer
): { ciphertext: string; iv: string; authTag: string } {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64")
  };
}

function decryptPrompt(
  payload: { ciphertext: string; iv: string; authTag: string },
  masterKey: Buffer
): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    masterKey,
    Buffer.from(payload.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}

async function createDisabledPasswordHash(): Promise<string> {
  const password = `locked_${randomBytes(16).toString("hex")}`;
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

function loadBundledSkills(): readonly CuratedSkillRecord[] {
  return curatedSkillsJson as readonly CuratedSkillRecord[];
}

function syncFtsRow(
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

interface ExistingExpertRow {
  readonly id: string;
  readonly slug: string;
  readonly author_id: string;
  readonly title: string;
  readonly tagline: string;
  readonly overview: string;
  readonly workspace_type: string;
  readonly stage_tag: string;
  readonly tags_json: string;
  readonly usage_guide: string;
  readonly sample_before: string;
  readonly sample_after: string;
  readonly contact_info: string;
  readonly encrypted_prompt_ciphertext: string;
  readonly encrypted_prompt_iv: string;
  readonly encrypted_prompt_tag: string;
  readonly recommended_temperature: number;
  readonly recommended_thinking: string;
  readonly anti_extract_enabled: number;
  readonly visibility: string;
  readonly is_free: number;
  readonly source_repo_url: string;
  readonly source_license: string;
  readonly source_author: string;
  readonly source_file_url: string;
}

function isSkillUnchanged(
  existing: ExistingExpertRow,
  skill: CuratedSkillRecord,
  tagsJson: string,
  masterKey: Buffer
): boolean {
  if (
    existing.slug !== skill.slug ||
    existing.author_id !== CURATOR_USER_ID ||
    existing.title !== skill.title ||
    existing.tagline !== skill.tagline ||
    existing.overview !== skill.overview ||
    existing.workspace_type !== skill.workspaceType ||
    existing.stage_tag !== skill.stageTag ||
    existing.tags_json !== tagsJson ||
    existing.usage_guide !== skill.usageGuide ||
    existing.sample_before !== skill.sampleBefore ||
    existing.sample_after !== skill.sampleAfter ||
    existing.contact_info !== skill.contactInfo ||
    existing.recommended_temperature !== skill.recommendedTemperature ||
    existing.recommended_thinking !== skill.recommendedThinking ||
    existing.anti_extract_enabled !== (skill.antiExtractEnabled ? 1 : 0) ||
    existing.visibility !== skill.visibility ||
    existing.is_free !== 1 ||
    existing.source_repo_url !== skill.sourceRepoUrl ||
    existing.source_license !== skill.sourceLicense ||
    existing.source_author !== skill.sourceAuthor ||
    existing.source_file_url !== skill.sourceFileUrl
  ) {
    return false;
  }

  try {
    const decrypted = decryptPrompt(
      {
        ciphertext: existing.encrypted_prompt_ciphertext,
        iv: existing.encrypted_prompt_iv,
        authTag: existing.encrypted_prompt_tag
      },
      masterKey
    );
    return decrypted === skill.skillPrompt;
  } catch {
    return false;
  }
}

export async function importCuratedSkills(
  sqlite: DatabaseSync,
  masterKey: Buffer,
  options: CuratedImportOptions = {}
): Promise<CuratedImportSummary> {
  const skills = options.skills ?? loadBundledSkills();
  const dryRun = options.dryRun === true;
  const now = options.now ?? new Date().toISOString();

  const findExistingStmt = sqlite.prepare(`
    SELECT
      id, slug, author_id, title, tagline, overview, workspace_type, stage_tag,
      tags_json, usage_guide, sample_before, sample_after, contact_info,
      encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag,
      recommended_temperature, recommended_thinking, anti_extract_enabled,
      visibility, is_free, source_repo_url, source_license, source_author,
      source_file_url
    FROM experts
    WHERE id = ? OR slug = ?
    LIMIT 1
  `);

  if (dryRun) {
    let inserted = 0;
    let updated = 0;
    let unchanged = 0;
    for (const skill of skills) {
      const id = `exp_oss_${sha256Hex(skill.slug).slice(0, 16)}`;
      const existing = findExistingStmt.get(id, skill.slug) as
        ExistingExpertRow | undefined;
      if (!existing) {
        inserted++;
      } else if (
        isSkillUnchanged(existing, skill, JSON.stringify(skill.tags), masterKey)
      ) {
        unchanged++;
      } else {
        updated++;
      }
    }
    return {
      total: skills.length,
      inserted,
      updated,
      unchanged,
      dryRun: true,
      curatorUserId: CURATOR_USER_ID
    };
  }

  const existingCurator = sqlite
    .prepare("SELECT id FROM users WHERE id = ? LIMIT 1")
    .get(CURATOR_USER_ID) as { id: string } | undefined;
  const disabledHash = existingCurator
    ? ""
    : await createDisabledPasswordHash();

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;

  sqlite.exec("BEGIN IMMEDIATE");
  try {
    if (!existingCurator) {
      sqlite
        .prepare(
          `INSERT INTO users (
            id, username, email, password_hash, recovery_code_hash,
            display_name, bio, contact_card, role, is_system, status, created_at
          ) VALUES (?, ?, ?, ?, '', ?, ?, ?, 'user', 1, 'disabled', ?)
          ON CONFLICT(id) DO NOTHING`
        )
        .run(
          CURATOR_USER_ID,
          CURATOR_USERNAME,
          CURATOR_EMAIL,
          disabledHash,
          CURATOR_DISPLAY_NAME,
          "严选 MIT / Apache-2.0 开源创作技能仓库，面向 Writer 免费开放免密直用。",
          "开源技能策展席位（非人类注册账号）",
          now
        );
    }

    const insertStmt = sqlite.prepare(`
      INSERT INTO experts (
        id, slug, author_id, title, tagline, overview, workspace_type, stage_tag,
        tags_json, usage_guide, sample_before, sample_after, contact_info,
        encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag,
        prompt_char_count, recommended_temperature, recommended_thinking,
        anti_extract_enabled, visibility, is_free, source_repo_url, source_license,
        source_author, source_file_url, is_featured, featured_rank, version,
        activation_count, run_count, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        0, 100, 1, 0, 0, ?, ?
      )
    `);

    const updateStmt = sqlite.prepare(`
      UPDATE experts SET
        slug = ?,
        author_id = ?,
        title = ?,
        tagline = ?,
        overview = ?,
        workspace_type = ?,
        stage_tag = ?,
        tags_json = ?,
        usage_guide = ?,
        sample_before = ?,
        sample_after = ?,
        contact_info = ?,
        encrypted_prompt_ciphertext = ?,
        encrypted_prompt_iv = ?,
        encrypted_prompt_tag = ?,
        prompt_char_count = ?,
        recommended_temperature = ?,
        recommended_thinking = ?,
        anti_extract_enabled = ?,
        visibility = ?,
        is_free = ?,
        source_repo_url = ?,
        source_license = ?,
        source_author = ?,
        source_file_url = ?,
        version = version + 1,
        updated_at = ?
      WHERE id = ?
    `);

    const checkFtsStmt = sqlite.prepare(
      "SELECT 1 AS ok FROM experts_fts WHERE expert_id = ? LIMIT 1"
    );

    for (const skill of skills) {
      const deterministicId = `exp_oss_${sha256Hex(skill.slug).slice(0, 16)}`;
      const tagsJson = JSON.stringify(skill.tags);
      const ftsTitle = [
        skill.title,
        CURATOR_DISPLAY_NAME,
        CURATOR_USERNAME,
        skill.sourceAuthor
      ]
        .filter(Boolean)
        .join(" ");

      const existing = findExistingStmt.get(deterministicId, skill.slug) as
        ExistingExpertRow | undefined;

      if (!existing) {
        const encrypted = encryptPrompt(skill.skillPrompt, masterKey);
        insertStmt.run(
          deterministicId,
          skill.slug,
          CURATOR_USER_ID,
          skill.title,
          skill.tagline,
          skill.overview,
          skill.workspaceType,
          skill.stageTag,
          tagsJson,
          skill.usageGuide,
          skill.sampleBefore,
          skill.sampleAfter,
          skill.contactInfo,
          encrypted.ciphertext,
          encrypted.iv,
          encrypted.authTag,
          skill.skillPrompt.length,
          skill.recommendedTemperature,
          skill.recommendedThinking,
          skill.antiExtractEnabled ? 1 : 0,
          skill.visibility,
          1,
          skill.sourceRepoUrl,
          skill.sourceLicense,
          skill.sourceAuthor,
          skill.sourceFileUrl,
          now,
          now
        );
        syncFtsRow(sqlite, {
          id: deterministicId,
          title: ftsTitle,
          tagline: skill.tagline,
          tagsText: skill.tags.join(" "),
          overview: skill.overview
        });
        inserted++;
        continue;
      }

      if (isSkillUnchanged(existing, skill, tagsJson, masterKey)) {
        const hasFts = checkFtsStmt.get(existing.id) as
          { ok: number } | undefined;
        if (!hasFts) {
          syncFtsRow(sqlite, {
            id: existing.id,
            title: ftsTitle,
            tagline: skill.tagline,
            tagsText: skill.tags.join(" "),
            overview: skill.overview
          });
        }
        unchanged++;
        continue;
      }

      const encrypted = encryptPrompt(skill.skillPrompt, masterKey);
      updateStmt.run(
        skill.slug,
        CURATOR_USER_ID,
        skill.title,
        skill.tagline,
        skill.overview,
        skill.workspaceType,
        skill.stageTag,
        tagsJson,
        skill.usageGuide,
        skill.sampleBefore,
        skill.sampleAfter,
        skill.contactInfo,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.authTag,
        skill.skillPrompt.length,
        skill.recommendedTemperature,
        skill.recommendedThinking,
        skill.antiExtractEnabled ? 1 : 0,
        skill.visibility,
        1,
        skill.sourceRepoUrl,
        skill.sourceLicense,
        skill.sourceAuthor,
        skill.sourceFileUrl,
        now,
        existing.id
      );
      syncFtsRow(sqlite, {
        id: existing.id,
        title: ftsTitle,
        tagline: skill.tagline,
        tagsText: skill.tags.join(" "),
        overview: skill.overview
      });
      updated++;
    }

    sqlite.exec("COMMIT");
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }

  return {
    total: skills.length,
    inserted,
    updated,
    unchanged,
    dryRun: false,
    curatorUserId: CURATOR_USER_ID
  };
}
