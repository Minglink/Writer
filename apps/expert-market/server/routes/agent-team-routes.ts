import type { IncomingMessage, ServerResponse } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import {
  AGENT_TEAM_PACKAGE_FORMAT,
  AGENT_TEAM_PACKAGE_VERSION,
  type AgentTeamWorkspaceType
} from "@writer/contracts";
import {
  CURATED_AGENT_TEAMS,
  countTeamMembers,
  type CuratedAgentTeamRecord
} from "../curation/teams/curated-teams";
import { AppError } from "../errors";
import {
  getClientIp,
  sendJson,
  type SlidingRateLimiter
} from "../http-helpers";
import type { UserPublic } from "../../shared/contracts";

interface TeamStatRow {
  download_count: number;
  like_count: number;
}

function getTeamStats(db: DatabaseSync, teamId: string): TeamStatRow {
  const row = db
    .prepare(
      "SELECT download_count, like_count FROM agent_team_stats WHERE team_id = ?"
    )
    .get(teamId) as TeamStatRow | undefined;
  return {
    download_count: row?.download_count ?? 0,
    like_count: row?.like_count ?? 0
  };
}

function hasUserLiked(
  db: DatabaseSync,
  userId: string | null,
  teamId: string
): boolean {
  if (!userId) return false;
  const row = db
    .prepare(
      "SELECT 1 AS ok FROM agent_team_likes WHERE user_id = ? AND team_id = ?"
    )
    .get(userId, teamId) as { ok: number } | undefined;
  return Boolean(row?.ok);
}

function incrementDownload(db: DatabaseSync, teamId: string): number {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO agent_team_stats (team_id, download_count, like_count, updated_at)
     VALUES (?, 1, 0, ?)
     ON CONFLICT(team_id) DO UPDATE SET
       download_count = download_count + 1,
       updated_at = excluded.updated_at`
  ).run(teamId, now);
  return getTeamStats(db, teamId).download_count;
}

function setTeamLike(
  db: DatabaseSync,
  userId: string,
  teamId: string,
  liked: boolean
): { liked: boolean; likeCount: number } {
  const now = new Date().toISOString();
  if (liked) {
    db.prepare(
      `INSERT OR IGNORE INTO agent_team_likes (user_id, team_id, created_at)
       VALUES (?, ?, ?)`
    ).run(userId, teamId, now);
  } else {
    db.prepare(
      "DELETE FROM agent_team_likes WHERE user_id = ? AND team_id = ?"
    ).run(userId, teamId);
  }
  const likeCount = (
    db
      .prepare("SELECT COUNT(*) AS c FROM agent_team_likes WHERE team_id = ?")
      .get(teamId) as { c: number }
  ).c;
  db.prepare(
    `INSERT INTO agent_team_stats (team_id, download_count, like_count, updated_at)
     VALUES (?, 0, ?, ?)
     ON CONFLICT(team_id) DO UPDATE SET
       like_count = excluded.like_count,
       updated_at = excluded.updated_at`
  ).run(teamId, likeCount, now);
  return { liked, likeCount };
}

function findCuratedTeam(idOrSlug: string): CuratedAgentTeamRecord | undefined {
  const needle = idOrSlug.trim().toLowerCase();
  return CURATED_AGENT_TEAMS.find(
    (t) => t.id.toLowerCase() === needle || t.slug.toLowerCase() === needle
  );
}

function filterAndSortTeams(
  db: DatabaseSync,
  params: {
    query?: string | undefined;
    workspaceType?: string | undefined;
    sort?: string | undefined;
  }
): Array<{ record: CuratedAgentTeamRecord; stats: TeamStatRow }> {
  const q = params.query?.trim().toLowerCase() ?? "";
  const ws = params.workspaceType?.trim().toLowerCase() ?? "";
  const sort = params.sort?.trim().toLowerCase() ?? "popular";

  const filtered = CURATED_AGENT_TEAMS.filter((record) => {
    if (ws && ws !== "all" && record.workspaceType !== ws) {
      return false;
    }
    if (!q) return true;
    const memberHaystack = record.team.teams
      .flatMap((t) => t.subagents.map((s) => `${s.name} ${s.description}`))
      .join(" ");
    const haystack = [
      record.title,
      record.tagline,
      record.overview,
      record.tags.join(" "),
      record.sourceInspiration,
      memberHaystack
    ]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/u).every((token) => haystack.includes(token));
  }).map((record) => ({
    record,
    stats: getTeamStats(db, record.id)
  }));

  if (sort === "downloads") {
    filtered.sort(
      (a, b) =>
        b.stats.download_count - a.stats.download_count ||
        b.stats.like_count - a.stats.like_count
    );
  } else if (sort === "likes") {
    filtered.sort(
      (a, b) =>
        b.stats.like_count - a.stats.like_count ||
        b.stats.download_count - a.stats.download_count
    );
  } else if (sort === "popular") {
    filtered.sort(
      (a, b) =>
        b.stats.download_count * 2 +
        b.stats.like_count * 3 -
        (a.stats.download_count * 2 + a.stats.like_count * 3)
    );
  }
  return filtered;
}

function toMarketWireSummary(
  record: CuratedAgentTeamRecord,
  stats: TeamStatRow,
  likedByMe: boolean
) {
  return {
    id: record.id,
    title: record.title,
    overview: record.overview,
    workspace_type: record.workspaceType,
    member_count: countTeamMembers(record.team),
    version: record.version,
    visibility: "public" as const,
    status: "published" as const,
    enabled: true,
    download_count: stats.download_count,
    like_count: stats.like_count,
    liked_by_me: likedByMe,
    owner_username: record.ownerUsername,
    owner_name: record.ownerName,
    published_at: record.createdAt,
    created_at: record.createdAt,
    updated_at: record.updatedAt
  };
}

function toApiTeamSummary(
  record: CuratedAgentTeamRecord,
  stats: TeamStatRow,
  likedByMe: boolean
) {
  const members = record.team.teams.flatMap((t) => t.subagents);
  return {
    id: record.id,
    slug: record.slug,
    title: record.title,
    tagline: record.tagline,
    overview: record.overview,
    workspaceType: record.workspaceType,
    memberCount: members.length,
    members: members.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      agentMode: m.agentMode,
      webSearchMode: m.webSearchMode ?? "inherit",
      systemPrompt: m.systemPrompt
    })),
    tags: [...record.tags],
    sourceLicense: record.sourceLicense,
    sourceInspiration: record.sourceInspiration,
    version: record.version,
    ownerUsername: record.ownerUsername,
    ownerName: record.ownerName,
    downloadCount: stats.download_count,
    likeCount: stats.like_count,
    likedByMe,
    packageUrl: `/api/v1/agent-teams/${encodeURIComponent(record.id)}/package`,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

export function buildDownloadableTeamPackageJson(
  record: CuratedAgentTeamRecord
): string {
  const payload = {
    format: AGENT_TEAM_PACKAGE_FORMAT,
    version: AGENT_TEAM_PACKAGE_VERSION,
    exportedAt: record.updatedAt,
    team: {
      id: record.id,
      name: record.title,
      workspaceType: record.workspaceType,
      settings: record.team
    }
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export async function handleAgentTeamRoutes(params: {
  readonly req: IncomingMessage;
  readonly res: ServerResponse;
  readonly method: string;
  readonly pathname: string;
  readonly url: URL;
  readonly db: DatabaseSync;
  readonly currentViewer: (req: IncomingMessage) => UserPublic | null;
  readonly requireAuth: (req: IncomingMessage) => UserPublic;
  readonly limiter: SlidingRateLimiter;
}): Promise<boolean> {
  const {
    req,
    res,
    method,
    pathname,
    url,
    db,
    currentViewer,
    requireAuth,
    limiter
  } = params;

  // ==================== 1. Desktop Plaza Wire: /market/v1/agent-teams ====================
  if (method === "GET" && pathname === "/market/v1/agent-teams") {
    const viewer = currentViewer(req);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      200,
      Math.max(1, Number(url.searchParams.get("page_size") ?? "20") || 20)
    );
    const all = filterAndSortTeams(db, {
      query: url.searchParams.get("q") ?? undefined,
      workspaceType: url.searchParams.get("workspace_type") ?? undefined,
      sort: url.searchParams.get("sort") ?? undefined
    });
    const total = all.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
    const slice = all.slice((page - 1) * pageSize, page * pageSize);
    sendJson(res, 200, {
      items: slice.map(({ record, stats }) =>
        toMarketWireSummary(
          record,
          stats,
          hasUserLiked(db, viewer?.id ?? null, record.id)
        )
      ),
      page,
      page_size: pageSize,
      total,
      total_pages: totalPages
    });
    return true;
  }

  const marketDetailMatch = /^\/market\/v1\/agent-teams\/([^/]+)$/u.exec(
    pathname
  );
  if (method === "GET" && marketDetailMatch?.[1]) {
    const record = findCuratedTeam(decodeURIComponent(marketDetailMatch[1]));
    if (!record) {
      throw new AppError(404, "team_not_found", "未找到该智能体团队。");
    }
    const viewer = currentViewer(req);
    const stats = getTeamStats(db, record.id);
    sendJson(res, 200, {
      ...toMarketWireSummary(
        record,
        stats,
        hasUserLiked(db, viewer?.id ?? null, record.id)
      ),
      team: record.team
    });
    return true;
  }

  const marketDownloadMatch =
    /^\/market\/v1\/agent-teams\/([^/]+)\/download$/u.exec(pathname);
  if (method === "POST" && marketDownloadMatch?.[1]) {
    limiter.assertAllowed(
      getClientIp(req),
      "下载计数请求过于频繁，请稍后再试。"
    );
    const record = findCuratedTeam(decodeURIComponent(marketDownloadMatch[1]));
    if (!record) {
      throw new AppError(404, "team_not_found", "未找到该智能体团队。");
    }
    const downloadCount = incrementDownload(db, record.id);
    sendJson(res, 200, { ok: true, download_count: downloadCount });
    return true;
  }

  const marketLikeMatch = /^\/market\/v1\/agent-teams\/([^/]+)\/like$/u.exec(
    pathname
  );
  if ((method === "POST" || method === "DELETE") && marketLikeMatch?.[1]) {
    const user = requireAuth(req);
    const record = findCuratedTeam(decodeURIComponent(marketLikeMatch[1]));
    if (!record) {
      throw new AppError(404, "team_not_found", "未找到该智能体团队。");
    }
    const result = setTeamLike(db, user.id, record.id, method === "POST");
    sendJson(res, 200, {
      liked: result.liked,
      like_count: result.likeCount
    });
    return true;
  }

  // ==================== 2. Web Portal & Mobile API: /api/v1/agent-teams ====================
  if (method === "GET" && pathname === "/api/v1/agent-teams") {
    const viewer = currentViewer(req);
    const all = filterAndSortTeams(db, {
      query: url.searchParams.get("q") ?? undefined,
      workspaceType:
        url.searchParams.get("workspaceType") ??
        url.searchParams.get("workspace_type") ??
        undefined,
      sort: url.searchParams.get("sort") ?? undefined
    });
    const workspaceCounts: Record<AgentTeamWorkspaceType, number> = {
      long: 0,
      short: 0,
      script: 0,
      mystery: 0,
      academic: 0
    };
    for (const item of CURATED_AGENT_TEAMS) {
      workspaceCounts[item.workspaceType]++;
    }
    sendJson(res, 200, {
      items: all.map(({ record, stats }) =>
        toApiTeamSummary(
          record,
          stats,
          hasUserLiked(db, viewer?.id ?? null, record.id)
        )
      ),
      total: all.length,
      catalogTotal: CURATED_AGENT_TEAMS.length,
      workspaceCounts
    });
    return true;
  }

  const apiPackageMatch = /^\/api\/v1\/agent-teams\/([^/]+)\/package$/u.exec(
    pathname
  );
  if (method === "GET" && apiPackageMatch?.[1]) {
    limiter.assertAllowed(getClientIp(req), "下载请求过于频繁，请稍后再试。");
    const record = findCuratedTeam(decodeURIComponent(apiPackageMatch[1]));
    if (!record) {
      throw new AppError(404, "team_not_found", "未找到该智能体团队。");
    }
    incrementDownload(db, record.id);
    const content = buildDownloadableTeamPackageJson(record);
    const fileName = `${record.slug}.writer-team.json`;
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store"
    });
    res.end(content);
    return true;
  }

  const apiDetailMatch = /^\/api\/v1\/agent-teams\/([^/]+)$/u.exec(pathname);
  if (method === "GET" && apiDetailMatch?.[1]) {
    const record = findCuratedTeam(decodeURIComponent(apiDetailMatch[1]));
    if (!record) {
      throw new AppError(404, "team_not_found", "未找到该智能体团队。");
    }
    const viewer = currentViewer(req);
    const stats = getTeamStats(db, record.id);
    sendJson(res, 200, {
      team: {
        ...toApiTeamSummary(
          record,
          stats,
          hasUserLiked(db, viewer?.id ?? null, record.id)
        ),
        settings: record.team
      }
    });
    return true;
  }

  return false;
}
