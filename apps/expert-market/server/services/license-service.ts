import type { DatabaseSync } from "node:sqlite";
import type {
  BatchGenerateKeysInput,
  LicenseKeyRecord,
  LicensePlanType,
  LicenseStatus
} from "../../shared/contracts";
import type {
  ExpertStageTag,
  ExpertWorkspaceType
} from "../../shared/catalog-meta";
import {
  generateId,
  generateLicenseKeyCode,
  normalizeKeyCode,
  sha256Hex
} from "../crypto";
import { AppError } from "../errors";

const DAY_MS = 24 * 60 * 60 * 1000;

interface JoinedLicenseRow {
  id: string;
  key_code: string;
  expert_id: string;
  expert_title: string;
  expert_slug: string;
  workspace_type: ExpertWorkspaceType;
  stage_tag: ExpertStageTag;
  author_name: string;
  creator_username: string;
  creator_id: string;
  plan_type: LicensePlanType;
  duration_days: number | null;
  max_devices: number;
  bound_device_count: number;
  batch_note: string;
  status: LicenseStatus;
  bound_user_id: string | null;
  activated_at: string | null;
  expires_at: string | null;
  usage_count: number;
  last_used_at: string | null;
  created_at: string;
}

const SELECT_JOINED_LICENSES = `
  SELECT l.*,
    e.title AS expert_title,
    e.slug AS expert_slug,
    e.workspace_type AS workspace_type,
    e.stage_tag AS stage_tag,
    u.display_name AS author_name,
    u.username AS creator_username,
    (SELECT COUNT(*) FROM license_devices d WHERE d.license_id = l.id) AS bound_device_count
  FROM license_keys l
  JOIN experts e ON e.id = l.expert_id
  JOIN users u ON u.id = e.author_id
`;

function computeEffectiveStatus(
  row: JoinedLicenseRow,
  nowMs: number
): { status: LicenseStatus; remainingDays: number | null } {
  if (row.status === "revoked") {
    return { status: "revoked", remainingDays: null };
  }
  if (row.status === "unused") {
    return {
      status: "unused",
      remainingDays: row.plan_type === "days" ? row.duration_days : null
    };
  }
  if (row.expires_at) {
    const expiresMs = Date.parse(row.expires_at);
    if (Number.isFinite(expiresMs)) {
      if (nowMs >= expiresMs) {
        return { status: "expired", remainingDays: 0 };
      }
      const remaining = Math.max(
        0,
        Math.ceil(((expiresMs - nowMs) / DAY_MS) * 10) / 10
      );
      return { status: "active", remainingDays: remaining };
    }
  }
  return { status: row.status, remainingDays: null };
}

function toLicenseRecord(
  row: JoinedLicenseRow,
  nowMs: number
): LicenseKeyRecord {
  const effective = computeEffectiveStatus(row, nowMs);
  return {
    id: row.id,
    keyCode: row.key_code,
    expertId: row.expert_id,
    expertTitle: row.expert_title,
    expertSlug: row.expert_slug,
    workspaceType: row.workspace_type,
    stageTag: row.stage_tag,
    authorName: row.author_name,
    creatorUsername: row.creator_username,
    planType: row.plan_type,
    durationDays: row.duration_days,
    maxDevices: row.max_devices,
    boundDeviceCount: row.bound_device_count,
    batchNote: row.batch_note,
    status: effective.status,
    activatedAt: row.activated_at,
    expiresAt: row.expires_at,
    remainingDays: effective.remainingDays,
    usageCount: row.usage_count,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at
  };
}

export class LicenseService {
  constructor(private readonly db: DatabaseSync) {}

  batchGenerateKeys(
    creatorId: string,
    input: BatchGenerateKeysInput,
    maxPerBatch = 200
  ): LicenseKeyRecord[] {
    if (input.count > maxPerBatch) {
      throw new AppError(
        400,
        "batch_limit_exceeded",
        `单次最多铸造 ${maxPerBatch} 张卡密。`
      );
    }
    const expert = this.db
      .prepare("SELECT id, author_id FROM experts WHERE id = ? LIMIT 1")
      .get(input.expertId) as { id: string; author_id: string } | undefined;

    if (!expert || expert.author_id !== creatorId) {
      throw new AppError(
        403,
        "forbidden_expert",
        "只能为您自己创建的专家生成卡密。"
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const durationDays =
      input.planType === "days" ? (input.durationDays ?? 30) : null;
    const createdIds: string[] = [];

    const insertStmt = this.db.prepare(
      `INSERT INTO license_keys (
        id, key_code, expert_id, creator_id, plan_type, duration_days,
        max_devices, batch_note, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'unused', ?)`
    );
    const checkExists = this.db.prepare(
      "SELECT 1 FROM license_keys WHERE key_code = ? LIMIT 1"
    );

    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (let i = 0; i < input.count; i++) {
        let keyCode = generateLicenseKeyCode();
        while (checkExists.get(keyCode)) {
          keyCode = generateLicenseKeyCode();
        }
        const id = generateId("lic");
        insertStmt.run(
          id,
          keyCode,
          expert.id,
          creatorId,
          input.planType,
          durationDays,
          input.maxDevices,
          input.batchNote,
          nowIso
        );
        createdIds.push(id);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }

    const placeholders = createdIds.map(() => "?").join(", ");
    const rows = this.db
      .prepare(
        `${SELECT_JOINED_LICENSES} WHERE l.id IN (${placeholders}) ORDER BY l.created_at DESC`
      )
      .all(...createdIds) as unknown as JoinedLicenseRow[];
    return rows.map((row) => toLicenseRecord(row, nowMs));
  }

  listCreatorKeys(
    creatorId: string,
    filters: {
      expertId?: string | undefined;
      status?: string | undefined;
      query?: string | undefined;
    }
  ): LicenseKeyRecord[] {
    const nowMs = Date.now();
    this.syncExpiredRows(nowMs);

    const clauses = ["l.creator_id = ?"];
    const params: Array<string | number> = [creatorId];

    if (filters.expertId) {
      clauses.push("l.expert_id = ?");
      params.push(filters.expertId);
    }
    if (filters.status) {
      clauses.push("l.status = ?");
      params.push(filters.status);
    }
    if (filters.query?.trim()) {
      const q = `%${filters.query.trim()}%`;
      clauses.push(
        "(l.key_code LIKE ? OR l.batch_note LIKE ? OR e.title LIKE ?)"
      );
      params.push(q, q, q);
    }

    const rows = this.db
      .prepare(
        `${SELECT_JOINED_LICENSES} WHERE ${clauses.join(" AND ")} ORDER BY l.created_at DESC LIMIT 500`
      )
      .all(...params) as unknown as JoinedLicenseRow[];
    return rows.map((row) => toLicenseRecord(row, nowMs));
  }

  listGlobalKeysForAdmin(filters: {
    status?: string | undefined;
    query?: string | undefined;
  }): LicenseKeyRecord[] {
    const nowMs = Date.now();
    this.syncExpiredRows(nowMs);

    const clauses = ["1 = 1"];
    const params: Array<string | number> = [];
    if (filters.status) {
      clauses.push("l.status = ?");
      params.push(filters.status);
    }
    if (filters.query?.trim()) {
      const q = `%${filters.query.trim()}%`;
      clauses.push(
        "(l.key_code LIKE ? OR l.batch_note LIKE ? OR e.title LIKE ? OR u.username LIKE ?)"
      );
      params.push(q, q, q, q);
    }

    const rows = this.db
      .prepare(
        `${SELECT_JOINED_LICENSES} WHERE ${clauses.join(" AND ")} ORDER BY l.created_at DESC LIMIT 300`
      )
      .all(...params) as unknown as JoinedLicenseRow[];
    return rows.map((row) => toLicenseRecord(row, nowMs));
  }

  inspectKey(rawKeyCode: string, nowMs = Date.now()): LicenseKeyRecord {
    this.syncExpiredRows(nowMs);
    const code = normalizeKeyCode(rawKeyCode);
    const row = this.findJoinedByCode(code);
    if (!row) {
      throw new AppError(
        404,
        "invalid_key_code",
        "未找到该专家卡密，请核对卡密是否填写完整。"
      );
    }
    return toLicenseRecord(row, nowMs);
  }

  bindKeyToUser(options: {
    userId: string;
    rawKeyCode: string;
    deviceId?: string | undefined;
    deviceLabel?: string | undefined;
    activateNow?: boolean | undefined;
    nowMs?: number | undefined;
  }): LicenseKeyRecord {
    const nowMs = options.nowMs ?? Date.now();
    this.syncExpiredRows(nowMs);
    const code = normalizeKeyCode(options.rawKeyCode);
    const row = this.findJoinedByCode(code);
    if (!row) {
      throw new AppError(404, "invalid_key_code", "未找到该专家卡密。");
    }
    if (row.status === "revoked") {
      throw new AppError(403, "license_revoked", "该卡密已被创作者停用。");
    }
    if (row.status === "expired") {
      throw new AppError(403, "license_expired", "该卡密已过期。");
    }
    if (row.bound_user_id && row.bound_user_id !== options.userId) {
      throw new AppError(
        409,
        "license_bound_other_user",
        "该卡密已绑定至其他账号，无法重复认领。"
      );
    }

    if (!row.bound_user_id) {
      this.db
        .prepare("UPDATE license_keys SET bound_user_id = ? WHERE id = ?")
        .run(options.userId, row.id);
    }

    if (options.activateNow || options.deviceId) {
      this.activateAndCheckDevice(row, {
        deviceId: options.deviceId,
        deviceLabel: options.deviceLabel,
        incrementUsage: false,
        nowMs
      });
    }

    return toLicenseRecord(this.findJoinedByCode(code)!, nowMs);
  }

  findUsableUserBoundKeyCode(
    userId: string,
    expertId: string,
    nowMs = Date.now()
  ): string | undefined {
    this.syncExpiredRows(nowMs);
    const row = this.db
      .prepare(
        `SELECT key_code, status, expires_at
         FROM license_keys
         WHERE bound_user_id = ? AND expert_id = ? AND status IN ('active', 'unused')
         ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END, created_at DESC
         LIMIT 1`
      )
      .get(userId, expertId) as
      | { key_code: string; status: LicenseStatus; expires_at: string | null }
      | undefined;
    if (!row) return undefined;
    if (row.expires_at && Date.parse(row.expires_at) <= nowMs) {
      return undefined;
    }
    return row.key_code;
  }

  syncClaimKeysToUser(options: {
    userId: string;
    rawKeyCodes: readonly string[];
    nowMs?: number | undefined;
  }): LicenseKeyRecord[] {
    const nowMs = options.nowMs ?? Date.now();
    this.syncExpiredRows(nowMs);
    for (const rawCode of options.rawKeyCodes) {
      try {
        const code = normalizeKeyCode(rawCode);
        if (code.length < 8) continue;
        const row = this.findJoinedByCode(code);
        if (!row) continue;
        if (row.status === "revoked" || row.status === "expired") continue;
        if (!row.bound_user_id) {
          this.db
            .prepare("UPDATE license_keys SET bound_user_id = ? WHERE id = ?")
            .run(options.userId, row.id);
        }
      } catch {
        // Ignore invalid codes during batch claim sync.
      }
    }
    return this.listUserBoundKeys(options.userId, nowMs);
  }

  listUserBoundKeys(userId: string, nowMs = Date.now()): LicenseKeyRecord[] {
    this.syncExpiredRows(nowMs);
    const rows = this.db
      .prepare(
        `${SELECT_JOINED_LICENSES} WHERE l.bound_user_id = ? ORDER BY l.created_at DESC LIMIT 200`
      )
      .all(userId) as unknown as JoinedLicenseRow[];
    return rows.map((row) => toLicenseRecord(row, nowMs));
  }

  verifyKeyForClient(options: {
    rawKeyCode: string;
    deviceId?: string | undefined;
    deviceLabel?: string | undefined;
    activateNow?: boolean | undefined;
    bindUserId?: string | undefined;
    nowMs?: number | undefined;
  }): LicenseKeyRecord {
    const nowMs = options.nowMs ?? Date.now();
    this.syncExpiredRows(nowMs);
    const code = normalizeKeyCode(options.rawKeyCode);
    const row = this.findJoinedByCode(code);
    if (!row) {
      throw new AppError(404, "invalid_key_code", "卡密无效或不存在。");
    }
    if (row.status === "revoked") {
      throw new AppError(403, "license_revoked", "该卡密已被创作者停用。");
    }
    const effective = computeEffectiveStatus(row, nowMs);
    if (effective.status === "expired") {
      throw new AppError(403, "license_expired", "该卡密已到期。");
    }

    if (options.bindUserId && !row.bound_user_id) {
      this.db
        .prepare("UPDATE license_keys SET bound_user_id = ? WHERE id = ?")
        .run(options.bindUserId, row.id);
    }

    if (options.activateNow !== false) {
      this.activateAndCheckDevice(row, {
        deviceId: options.deviceId,
        deviceLabel: options.deviceLabel,
        incrementUsage: false,
        nowMs
      });
    }

    return toLicenseRecord(this.findJoinedByCode(code)!, nowMs);
  }

  consumeKeyForRun(options: {
    rawKeyCode: string;
    expectedExpertId: string;
    deviceId?: string | undefined;
    deviceLabel?: string | undefined;
    nowMs?: number | undefined;
  }): LicenseKeyRecord {
    const nowMs = options.nowMs ?? Date.now();
    this.syncExpiredRows(nowMs);
    const code = normalizeKeyCode(options.rawKeyCode);
    const row = this.findJoinedByCode(code);
    if (!row) {
      throw new AppError(
        401,
        "invalid_key_code",
        "专家卡密无效，请检查后重试。"
      );
    }
    if (row.expert_id !== options.expectedExpertId) {
      throw new AppError(
        403,
        "key_expert_mismatch",
        `该卡密仅适用于专家「${row.expert_title}」，不适用于当前所选专家。`
      );
    }
    if (row.status === "revoked") {
      throw new AppError(403, "license_revoked", "该专家卡密已被停用。");
    }
    const effective = computeEffectiveStatus(row, nowMs);
    if (effective.status === "expired") {
      throw new AppError(
        403,
        "license_expired",
        "该专家卡密有效期已满，请联系创作者续期。"
      );
    }

    this.activateAndCheckDevice(row, {
      deviceId: options.deviceId,
      deviceLabel: options.deviceLabel,
      incrementUsage: true,
      nowMs
    });

    return toLicenseRecord(this.findJoinedByCode(code)!, nowMs);
  }

  setKeyRevoked(
    actorId: string,
    licenseId: string,
    revoked: boolean,
    isAdmin = false
  ): LicenseKeyRecord {
    const nowMs = Date.now();
    const row = this.findJoinedById(licenseId);
    if (!row) {
      throw new AppError(404, "license_not_found", "未找到该卡密记录。");
    }
    if (!isAdmin && row.creator_id !== actorId) {
      throw new AppError(403, "forbidden", "无权操作他人生成的卡密。");
    }
    const nextStatus: LicenseStatus = revoked
      ? "revoked"
      : row.activated_at
        ? "active"
        : "unused";
    this.db
      .prepare("UPDATE license_keys SET status = ? WHERE id = ?")
      .run(nextStatus, row.id);
    this.syncExpiredRows(nowMs);
    return toLicenseRecord(this.findJoinedById(row.id)!, nowMs);
  }

  resetBoundDevices(
    actorId: string,
    licenseId: string,
    isAdmin = false
  ): LicenseKeyRecord {
    const nowMs = Date.now();
    const row = this.findJoinedById(licenseId);
    if (!row) {
      throw new AppError(404, "license_not_found", "未找到该卡密记录。");
    }
    if (!isAdmin && row.creator_id !== actorId) {
      throw new AppError(403, "forbidden", "无权解绑他人卡密的设备。");
    }
    this.db
      .prepare("DELETE FROM license_devices WHERE license_id = ?")
      .run(row.id);
    return toLicenseRecord(this.findJoinedById(row.id)!, nowMs);
  }

  private activateAndCheckDevice(
    row: JoinedLicenseRow,
    options: {
      deviceId?: string | undefined;
      deviceLabel?: string | undefined;
      incrementUsage: boolean;
      nowMs: number;
    }
  ): void {
    const nowIso = new Date(options.nowMs).toISOString();

    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (options.deviceId) {
        const deviceHash = sha256Hex(options.deviceId.trim());
        const existingDevice = this.db
          .prepare(
            "SELECT 1 FROM license_devices WHERE license_id = ? AND device_hash = ? LIMIT 1"
          )
          .get(row.id, deviceHash);

        if (!existingDevice) {
          const countRow = this.db
            .prepare(
              "SELECT COUNT(*) AS count FROM license_devices WHERE license_id = ?"
            )
            .get(row.id) as { count: number } | undefined;
          if ((countRow?.count ?? 0) >= row.max_devices) {
            throw new AppError(
              403,
              "device_limit_reached",
              `该卡密最多可绑定 ${row.max_devices} 台设备，当前已达上限。请使用原设备或联系创作者重置设备绑定。`
            );
          }
          this.db
            .prepare(
              `INSERT INTO license_devices (license_id, device_hash, device_label, first_seen_at, last_seen_at)
               VALUES (?, ?, ?, ?, ?)`
            )
            .run(
              row.id,
              deviceHash,
              options.deviceLabel ?? "Writer Client",
              nowIso,
              nowIso
            );
        } else {
          this.db
            .prepare(
              "UPDATE license_devices SET last_seen_at = ? WHERE license_id = ? AND device_hash = ?"
            )
            .run(nowIso, row.id, deviceHash);
        }
      }

      if (row.status === "unused") {
        const expiresAt =
          row.plan_type === "days" && row.duration_days
            ? new Date(options.nowMs + row.duration_days * DAY_MS).toISOString()
            : null;
        this.db
          .prepare(
            `UPDATE license_keys
             SET status = 'active',
                 activated_at = ?,
                 expires_at = ?,
                 usage_count = usage_count + ?,
                 last_used_at = ?
             WHERE id = ?`
          )
          .run(
            nowIso,
            expiresAt,
            options.incrementUsage ? 1 : 0,
            options.incrementUsage ? nowIso : row.last_used_at,
            row.id
          );
        this.db
          .prepare(
            "UPDATE experts SET activation_count = activation_count + 1 WHERE id = ?"
          )
          .run(row.expert_id);
      } else if (options.incrementUsage) {
        this.db
          .prepare(
            "UPDATE license_keys SET usage_count = usage_count + 1, last_used_at = ? WHERE id = ?"
          )
          .run(nowIso, row.id);
      }

      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private syncExpiredRows(nowMs: number): void {
    const nowIso = new Date(nowMs).toISOString();
    this.db
      .prepare(
        `UPDATE license_keys
         SET status = 'expired'
         WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?`
      )
      .run(nowIso);
  }

  private findJoinedByCode(code: string): JoinedLicenseRow | undefined {
    return this.db
      .prepare(`${SELECT_JOINED_LICENSES} WHERE l.key_code = ? LIMIT 1`)
      .get(code) as unknown as JoinedLicenseRow | undefined;
  }

  private findJoinedById(id: string): JoinedLicenseRow | undefined {
    return this.db
      .prepare(`${SELECT_JOINED_LICENSES} WHERE l.id = ? LIMIT 1`)
      .get(id) as unknown as JoinedLicenseRow | undefined;
  }
}
