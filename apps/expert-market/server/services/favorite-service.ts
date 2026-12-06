import type { DatabaseSync } from "node:sqlite";
import { AppError } from "../errors";

export class FavoriteService {
  constructor(private readonly db: DatabaseSync) {}

  listFavoriteIds(userId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT f.expert_id
         FROM expert_favorites f
         JOIN experts e ON e.id = f.expert_id
         WHERE f.user_id = ? AND (e.visibility = 'public' OR e.author_id = ?)
         ORDER BY f.created_at DESC
         LIMIT 500`
      )
      .all(userId, userId) as Array<{ expert_id: string }>;
    return rows.map((r) => r.expert_id);
  }

  addFavorite(userId: string, expertIdOrSlug: string): string[] {
    const clean = expertIdOrSlug.trim();
    const expert = this.db
      .prepare(
        `SELECT id, visibility, author_id
         FROM experts
         WHERE id = ? OR slug = ?
         LIMIT 1`
      )
      .get(clean, clean) as
      { id: string; visibility: string; author_id: string } | undefined;
    if (
      !expert ||
      (expert.visibility === "draft" && expert.author_id !== userId)
    ) {
      throw new AppError(404, "expert_not_found", "未找到要收藏的创作专家。");
    }
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO expert_favorites (user_id, expert_id, created_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id, expert_id) DO UPDATE SET created_at = excluded.created_at`
      )
      .run(userId, expert.id, nowIso);
    return this.listFavoriteIds(userId);
  }

  removeFavorite(userId: string, expertIdOrSlug: string): string[] {
    const clean = expertIdOrSlug.trim();
    const expert = this.db
      .prepare("SELECT id FROM experts WHERE id = ? OR slug = ? LIMIT 1")
      .get(clean, clean) as { id: string } | undefined;
    const targetId = expert?.id ?? clean;
    this.db
      .prepare(
        "DELETE FROM expert_favorites WHERE user_id = ? AND expert_id = ?"
      )
      .run(userId, targetId);
    return this.listFavoriteIds(userId);
  }
}
