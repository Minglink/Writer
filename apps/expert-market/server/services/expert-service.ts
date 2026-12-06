import type { DatabaseSync } from "node:sqlite";
import type {
  ExpertPricingFilter,
  ExpertPublicDetail,
  ExpertPublicSummary,
  ExpertStudioDetail,
  ExpertUpsertInput,
  ExpertVisibility
} from "../../shared/contracts";
import type {
  ExpertStageTag,
  ExpertWorkspaceType,
  ThinkingLevelOption
} from "../../shared/catalog-meta";
import {
  decryptExpertPrompt,
  encryptExpertPrompt,
  generateId
} from "../crypto";
import { deleteExpertFtsRow, syncExpertFtsRow } from "../db";
import { AppError } from "../errors";
import { buildFtsMatchQuery } from "../fts";

interface JoinedExpertRow {
  id: string;
  slug: string;
  author_id: string;
  author_name: string;
  author_username: string;
  author_bio: string;
  author_contact_card: string;
  title: string;
  tagline: string;
  overview: string;
  workspace_type: ExpertWorkspaceType;
  stage_tag: ExpertStageTag;
  tags_json: string;
  usage_guide: string;
  sample_before: string;
  sample_after: string;
  contact_info: string;
  encrypted_prompt_ciphertext: string;
  encrypted_prompt_iv: string;
  encrypted_prompt_tag: string;
  prompt_char_count: number;
  recommended_temperature: number;
  recommended_thinking: ThinkingLevelOption;
  anti_extract_enabled: number;
  visibility: ExpertVisibility;
  is_free: number;
  source_repo_url: string;
  source_license: string;
  source_author: string;
  source_file_url: string;
  is_featured: number;
  featured_rank: number;
  version: number;
  activation_count: number;
  run_count: number;
  created_at: string;
  updated_at: string;
}

export interface ConfidentialRuntimeExpert {
  readonly id: string;
  readonly slug: string;
  readonly authorId: string;
  readonly title: string;
  readonly skillPrompt: string;
  readonly recommendedTemperature: number;
  readonly recommendedThinking: ThinkingLevelOption;
  readonly antiExtractEnabled: boolean;
  readonly visibility: ExpertVisibility;
  readonly isFree: boolean;
}

function parseTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function toPublicSummary(row: JoinedExpertRow): ExpertPublicSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    tagline: row.tagline,
    overview: row.overview,
    workspaceType: row.workspace_type,
    stageTag: row.stage_tag,
    tags: parseTags(row.tags_json),
    authorId: row.author_id,
    authorName: row.author_name,
    authorUsername: row.author_username,
    recommendedTemperature: row.recommended_temperature,
    recommendedThinking: row.recommended_thinking,
    antiExtractEnabled: Boolean(row.anti_extract_enabled),
    visibility: row.visibility,
    isFree: Boolean(row.is_free),
    sourceRepoUrl: row.source_repo_url,
    sourceLicense: row.source_license,
    sourceAuthor: row.source_author,
    sourceFileUrl: row.source_file_url,
    isFeatured: Boolean(row.is_featured),
    featuredRank: row.featured_rank,
    version: row.version,
    activationCount: row.activation_count,
    runCount: row.run_count,
    hasSampleComparison: Boolean(
      row.sample_before.trim() && row.sample_after.trim()
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function toPublicDetail(row: JoinedExpertRow): ExpertPublicDetail {
  return {
    ...toPublicSummary(row),
    usageGuide: row.usage_guide,
    sampleBefore: row.sample_before,
    sampleAfter: row.sample_after,
    contactInfo: row.contact_info || row.author_contact_card,
    authorBio: row.author_bio
  };
}

function makeSlug(title: string, suffixId: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 36);
  const shortSuffix = suffixId.replace(/^exp_/u, "").slice(0, 8);
  return ascii ? `${ascii}-${shortSuffix}` : `expert-${shortSuffix}`;
}

const SELECT_JOINED_EXPERTS = `
  SELECT e.*,
    u.display_name AS author_name,
    u.username AS author_username,
    u.bio AS author_bio,
    u.contact_card AS author_contact_card
  FROM experts e
  JOIN users u ON u.id = e.author_id
`;

export class ExpertService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly masterKey: Buffer
  ) {}

  listFeaturedPublic(limit = 6): ExpertPublicSummary[] {
    const rows = this.db
      .prepare(
        `${SELECT_JOINED_EXPERTS}
         WHERE e.visibility = 'public'
         ORDER BY e.is_featured DESC, e.featured_rank ASC, e.run_count DESC, e.updated_at DESC
         LIMIT ?`
      )
      .all(limit) as unknown as JoinedExpertRow[];
    return rows.map(toPublicSummary);
  }

  listPublic(filters: {
    query?: string | undefined;
    workspaceType?: string | undefined;
    stageTag?: string | undefined;
    sort?: string | undefined;
    pricing?: ExpertPricingFilter | undefined;
  }): ExpertPublicSummary[] {
    const ftsQuery = filters.query ? buildFtsMatchQuery(filters.query) : null;

    if (ftsQuery) {
      const clauses: string[] = ["e.visibility = 'public'"];
      const params: Array<string | number> = [ftsQuery];
      if (filters.workspaceType) {
        clauses.push("e.workspace_type = ?");
        params.push(filters.workspaceType);
      }
      if (filters.stageTag) {
        clauses.push("e.stage_tag = ?");
        params.push(filters.stageTag);
      }
      if (filters.pricing === "free") {
        clauses.push("e.is_free = 1");
      } else if (filters.pricing === "paid") {
        clauses.push("e.is_free = 0");
      }

      const rows = this.db
        .prepare(
          `SELECT e.*,
             u.display_name AS author_name,
             u.username AS author_username,
             u.bio AS author_bio,
             u.contact_card AS author_contact_card
           FROM experts_fts f
           JOIN experts e ON e.id = f.expert_id
           JOIN users u ON u.id = e.author_id
           WHERE experts_fts MATCH ? AND ${clauses.join(" AND ")}
           ORDER BY bm25(experts_fts, 12.0, 6.0, 5.0, 2.0) ASC, e.run_count DESC
           LIMIT 120`
        )
        .all(...params) as unknown as JoinedExpertRow[];
      return rows.map(toPublicSummary);
    }

    const clauses: string[] = ["e.visibility = 'public'"];
    const params: Array<string | number> = [];

    if (filters.workspaceType) {
      clauses.push("e.workspace_type = ?");
      params.push(filters.workspaceType);
    }
    if (filters.stageTag) {
      clauses.push("e.stage_tag = ?");
      params.push(filters.stageTag);
    }
    if (filters.pricing === "free") {
      clauses.push("e.is_free = 1");
    } else if (filters.pricing === "paid") {
      clauses.push("e.is_free = 0");
    }

    const orderBy =
      filters.sort === "popular"
        ? "e.run_count DESC, e.activation_count DESC, e.updated_at DESC"
        : filters.sort === "latest"
          ? "e.updated_at DESC"
          : "e.is_featured DESC, e.featured_rank ASC, e.run_count DESC, e.updated_at DESC";

    const rows = this.db
      .prepare(
        `${SELECT_JOINED_EXPERTS} WHERE ${clauses.join(" AND ")} ORDER BY ${orderBy} LIMIT 120`
      )
      .all(...params) as unknown as JoinedExpertRow[];

    return rows.map(toPublicSummary);
  }

  getPublicDetail(idOrSlug: string, viewerUserId?: string): ExpertPublicDetail {
    const row = this.findJoinedByIdOrSlug(idOrSlug);
    if (!row) {
      throw new AppError(404, "expert_not_found", "未找到该创作专家。");
    }
    if (row.visibility === "draft" && row.author_id !== viewerUserId) {
      throw new AppError(404, "expert_not_found", "该专家尚未公开发布。");
    }
    return toPublicDetail(row);
  }

  listByAuthor(authorId: string): Array<
    ExpertPublicSummary & {
      promptCharCount: number;
      totalKeyCount: number;
      activeKeyCount: number;
    }
  > {
    const rows = this.db
      .prepare(
        `${SELECT_JOINED_EXPERTS}
         WHERE e.author_id = ?
         ORDER BY e.updated_at DESC`
      )
      .all(authorId) as unknown as JoinedExpertRow[];

    const countKeysStmt = this.db.prepare(
      `SELECT
        COUNT(*) AS total_count,
        COALESCE(SUM(CASE WHEN status IN ('unused', 'active') THEN 1 ELSE 0 END), 0) AS usable_count
       FROM license_keys WHERE expert_id = ?`
    );

    return rows.map((row) => {
      const counts = countKeysStmt.get(row.id) as
        { total_count: number; usable_count: number } | undefined;
      return {
        ...toPublicSummary(row),
        promptCharCount: row.prompt_char_count,
        totalKeyCount: counts?.total_count ?? 0,
        activeKeyCount: counts?.usable_count ?? 0
      };
    });
  }

  getStudioDetail(expertId: string, authorId: string): ExpertStudioDetail {
    const row = this.findJoinedByIdOrSlug(expertId);
    if (!row || row.author_id !== authorId) {
      throw new AppError(404, "expert_not_found", "未找到您名下的该创作专家。");
    }
    const skillPrompt = decryptExpertPrompt(
      {
        ciphertext: row.encrypted_prompt_ciphertext,
        iv: row.encrypted_prompt_iv,
        authTag: row.encrypted_prompt_tag
      },
      this.masterKey
    );
    return {
      ...toPublicDetail(row),
      skillPrompt,
      promptCharCount: skillPrompt.length
    };
  }

  createExpert(authorId: string, input: ExpertUpsertInput): ExpertStudioDetail {
    const id = generateId("exp");
    const slug = makeSlug(input.title, id);
    const now = new Date().toISOString();
    const encrypted = encryptExpertPrompt(input.skillPrompt, this.masterKey);
    const authorRow = this.db
      .prepare("SELECT display_name, username FROM users WHERE id = ? LIMIT 1")
      .get(authorId) as { display_name: string; username: string } | undefined;
    const isFree = input.isFree ?? false;
    const sourceRepoUrl = input.sourceRepoUrl ?? "";
    const sourceLicense = input.sourceLicense ?? "";
    const sourceAuthor = input.sourceAuthor ?? "";
    const sourceFileUrl = input.sourceFileUrl ?? "";

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `INSERT INTO experts (
            id, slug, author_id, title, tagline, overview, workspace_type, stage_tag,
            tags_json, usage_guide, sample_before, sample_after, contact_info,
            encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag,
            prompt_char_count, recommended_temperature, recommended_thinking,
            anti_extract_enabled, visibility, is_free, source_repo_url, source_license,
            source_author, source_file_url, is_featured, featured_rank, version,
            activation_count, run_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 100, 1, 0, 0, ?, ?)`
        )
        .run(
          id,
          slug,
          authorId,
          input.title,
          input.tagline,
          input.overview,
          input.workspaceType,
          input.stageTag,
          JSON.stringify(input.tags),
          input.usageGuide,
          input.sampleBefore,
          input.sampleAfter,
          input.contactInfo,
          encrypted.ciphertext,
          encrypted.iv,
          encrypted.authTag,
          input.skillPrompt.length,
          input.recommendedTemperature,
          input.recommendedThinking,
          input.antiExtractEnabled ? 1 : 0,
          input.visibility,
          isFree ? 1 : 0,
          sourceRepoUrl,
          sourceLicense,
          sourceAuthor,
          sourceFileUrl,
          now,
          now
        );

      syncExpertFtsRow(this.db, {
        id,
        title: [
          input.title,
          authorRow?.display_name ?? "",
          authorRow?.username ?? "",
          sourceAuthor
        ]
          .filter(Boolean)
          .join(" "),
        tagline: input.tagline,
        tagsText: input.tags.join(" "),
        overview: input.overview
      });
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return this.getStudioDetail(id, authorId);
  }

  updateExpert(
    expertId: string,
    authorId: string,
    input: ExpertUpsertInput
  ): ExpertStudioDetail {
    const existing = this.findJoinedByIdOrSlug(expertId);
    if (!existing || existing.author_id !== authorId) {
      throw new AppError(404, "expert_not_found", "无权编辑该创作专家。");
    }

    const now = new Date().toISOString();
    const encrypted = encryptExpertPrompt(input.skillPrompt, this.masterKey);
    const isFree = input.isFree ?? Boolean(existing.is_free);
    const sourceRepoUrl = input.sourceRepoUrl ?? existing.source_repo_url;
    const sourceLicense = input.sourceLicense ?? existing.source_license;
    const sourceAuthor = input.sourceAuthor ?? existing.source_author;
    const sourceFileUrl = input.sourceFileUrl ?? existing.source_file_url;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `UPDATE experts SET
            title = ?, tagline = ?, overview = ?, workspace_type = ?, stage_tag = ?,
            tags_json = ?, usage_guide = ?, sample_before = ?, sample_after = ?, contact_info = ?,
            encrypted_prompt_ciphertext = ?, encrypted_prompt_iv = ?, encrypted_prompt_tag = ?,
            prompt_char_count = ?, recommended_temperature = ?, recommended_thinking = ?,
            anti_extract_enabled = ?, visibility = ?, is_free = ?, source_repo_url = ?,
            source_license = ?, source_author = ?, source_file_url = ?,
            version = version + 1, updated_at = ?
           WHERE id = ? AND author_id = ?`
        )
        .run(
          input.title,
          input.tagline,
          input.overview,
          input.workspaceType,
          input.stageTag,
          JSON.stringify(input.tags),
          input.usageGuide,
          input.sampleBefore,
          input.sampleAfter,
          input.contactInfo,
          encrypted.ciphertext,
          encrypted.iv,
          encrypted.authTag,
          input.skillPrompt.length,
          input.recommendedTemperature,
          input.recommendedThinking,
          input.antiExtractEnabled ? 1 : 0,
          input.visibility,
          isFree ? 1 : 0,
          sourceRepoUrl,
          sourceLicense,
          sourceAuthor,
          sourceFileUrl,
          now,
          existing.id,
          authorId
        );

      syncExpertFtsRow(this.db, {
        id: existing.id,
        title: [
          input.title,
          existing.author_name,
          existing.author_username,
          sourceAuthor
        ]
          .filter(Boolean)
          .join(" "),
        tagline: input.tagline,
        tagsText: input.tags.join(" "),
        overview: input.overview
      });
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    return this.getStudioDetail(existing.id, authorId);
  }

  deleteExpert(expertId: string, actorId: string, isAdmin = false): void {
    const existing = this.findJoinedByIdOrSlug(expertId);
    if (!existing) {
      throw new AppError(404, "expert_not_found", "未找到该创作专家。");
    }
    if (!isAdmin && existing.author_id !== actorId) {
      throw new AppError(403, "forbidden", "无权删除他人创建的专家。");
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      deleteExpertFtsRow(this.db, existing.id);
      this.db.prepare("DELETE FROM experts WHERE id = ?").run(existing.id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  setVisibilityForAdmin(expertId: string, visibility: ExpertVisibility): void {
    this.db
      .prepare("UPDATE experts SET visibility = ?, updated_at = ? WHERE id = ?")
      .run(visibility, new Date().toISOString(), expertId);
  }

  setFeaturedForAdmin(
    expertId: string,
    isFeatured: boolean,
    featuredRank = 10
  ): void {
    this.db
      .prepare(
        "UPDATE experts SET is_featured = ?, featured_rank = ?, updated_at = ? WHERE id = ?"
      )
      .run(
        isFeatured ? 1 : 0,
        featuredRank,
        new Date().toISOString(),
        expertId
      );
  }

  setFreeForAdmin(expertId: string, isFree: boolean): void {
    const result = this.db
      .prepare("UPDATE experts SET is_free = ?, updated_at = ? WHERE id = ?")
      .run(isFree ? 1 : 0, new Date().toISOString(), expertId);
    if (result.changes === 0) {
      throw new AppError(404, "expert_not_found", "未找到该创作专家。");
    }
  }

  listAllForAdmin(query?: string): ExpertPublicSummary[] {
    if (query?.trim()) {
      const q = `%${query.trim()}%`;
      const rows = this.db
        .prepare(
          `${SELECT_JOINED_EXPERTS}
           WHERE e.title LIKE ? OR u.display_name LIKE ? OR u.username LIKE ?
           ORDER BY e.is_featured DESC, e.featured_rank ASC, e.updated_at DESC
           LIMIT 300`
        )
        .all(q, q, q) as unknown as JoinedExpertRow[];
      return rows.map(toPublicSummary);
    }
    const rows = this.db
      .prepare(
        `${SELECT_JOINED_EXPERTS}
         ORDER BY e.is_featured DESC, e.featured_rank ASC, e.updated_at DESC
         LIMIT 300`
      )
      .all() as unknown as JoinedExpertRow[];
    return rows.map(toPublicSummary);
  }

  loadConfidentialForRun(idOrSlug: string): ConfidentialRuntimeExpert {
    const row = this.findJoinedByIdOrSlug(idOrSlug);
    if (!row) {
      throw new AppError(404, "expert_not_found", "未找到要调用的创作专家。");
    }
    const skillPrompt = decryptExpertPrompt(
      {
        ciphertext: row.encrypted_prompt_ciphertext,
        iv: row.encrypted_prompt_iv,
        authTag: row.encrypted_prompt_tag
      },
      this.masterKey
    );
    return {
      id: row.id,
      slug: row.slug,
      authorId: row.author_id,
      title: row.title,
      skillPrompt,
      recommendedTemperature: row.recommended_temperature,
      recommendedThinking: row.recommended_thinking,
      antiExtractEnabled: Boolean(row.anti_extract_enabled),
      visibility: row.visibility,
      isFree: Boolean(row.is_free)
    };
  }

  incrementRunCount(expertId: string): void {
    this.db
      .prepare("UPDATE experts SET run_count = run_count + 1 WHERE id = ?")
      .run(expertId);
  }

  private findJoinedByIdOrSlug(idOrSlug: string): JoinedExpertRow | undefined {
    return this.db
      .prepare(`${SELECT_JOINED_EXPERTS} WHERE e.id = ? OR e.slug = ? LIMIT 1`)
      .get(idOrSlug, idOrSlug) as unknown as JoinedExpertRow | undefined;
  }
}
