import type { DatabaseSync } from "node:sqlite";
import type {
  AdminLoginInput,
  AdminUpdateCredentialsInput,
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordByRecoveryInput,
  UpdateProfileInput,
  UserPublic,
  UserSessionItem
} from "../../shared/contracts";
import {
  generateId,
  generateRecoveryCode,
  generateSessionToken,
  hashPassword,
  normalizeKeyCode,
  sha256Hex,
  verifyPassword
} from "../crypto";
import { AppError } from "../errors";

const SESSION_REMEMBER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_SHORT_TTL_MS = 12 * 60 * 60 * 1000;
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  recovery_code_hash: string;
  display_name: string;
  bio: string;
  contact_card: string;
  role: "user" | "admin";
  is_system: number;
  status: "active" | "disabled";
  last_login_at: string | null;
  created_at: string;
}

interface SessionRow {
  id: string;
  token_hash: string;
  user_id: string;
  session_scope: "user" | "admin";
  user_agent: string;
  ip_masked: string;
  last_seen_at: string;
  expires_at: string;
  created_at: string;
}

export interface RequestClientMeta {
  readonly userAgent?: string | undefined;
  readonly ipMasked?: string | undefined;
}

function toUserPublic(row: UserRow): UserPublic {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    displayName: row.display_name,
    bio: row.bio,
    contactCard: row.contact_card,
    role: row.role,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at
  };
}

function summarizeUserAgent(raw: string | undefined): string {
  if (!raw) return "桌面浏览器";
  const ua = raw.slice(0, 180);
  const os = /Windows/iu.test(ua)
    ? "Windows"
    : /Mac OS X/iu.test(ua)
      ? "macOS"
      : /Android/iu.test(ua)
        ? "Android"
        : /iPhone|iPad/iu.test(ua)
          ? "iOS"
          : /Linux/iu.test(ua)
            ? "Linux"
            : "未知系统";
  const browser = /WriterDesktop/iu.test(ua)
    ? "Writer 桌面端"
    : /Edg\//iu.test(ua)
      ? "Edge"
      : /Chrome\//iu.test(ua)
        ? "Chrome"
        : /Firefox\//iu.test(ua)
          ? "Firefox"
          : /Safari\//iu.test(ua)
            ? "Safari"
            : "客户端";
  return `${os} · ${browser}`;
}

export class AuthService {
  constructor(private readonly db: DatabaseSync) {}

  async register(
    input: RegisterInput,
    options: {
      allowRegistration: boolean;
      meta?: RequestClientMeta | undefined;
    }
  ): Promise<{
    user: UserPublic;
    token: string;
    expiresAt: string;
    recoveryCode: string;
  }> {
    if (!options.allowRegistration) {
      throw new AppError(
        403,
        "registration_closed",
        "站长当前已暂停新用户公开注册，请稍后再试。"
      );
    }

    const existing = this.db
      .prepare("SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1")
      .get(input.username, input.email) as { id: string } | undefined;
    if (existing) {
      throw new AppError(
        409,
        "account_exists",
        "该用户名或邮箱已被注册，请直接登录或更换名称。"
      );
    }

    const id = generateId("usr");
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(input.password);
    const recoveryCode = generateRecoveryCode();
    const recoveryCodeHash = sha256Hex(normalizeKeyCode(recoveryCode));

    this.db
      .prepare(
        `INSERT INTO users (
          id, username, email, password_hash, recovery_code_hash, display_name,
          bio, contact_card, role, is_system, status, last_login_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, '', '', 'user', 0, 'active', ?, ?)`
      )
      .run(
        id,
        input.username,
        input.email,
        passwordHash,
        recoveryCodeHash,
        input.displayName,
        now,
        now
      );

    const created = this.getUserRowById(id)!;
    const session = this.createSession(
      id,
      "user",
      SESSION_REMEMBER_TTL_MS,
      options.meta
    );
    return { user: toUserPublic(created), ...session, recoveryCode };
  }

  async login(
    input: LoginInput,
    meta?: RequestClientMeta
  ): Promise<{
    user: UserPublic;
    token: string;
    expiresAt: string;
    maxAgeSeconds: number | undefined;
  }> {
    const row = this.db
      .prepare(
        "SELECT * FROM users WHERE (username = ? OR email = ?) AND is_system = 0 LIMIT 1"
      )
      .get(input.identifier, input.identifier.toLowerCase()) as
      UserRow | undefined;

    if (!row || !(await verifyPassword(input.password, row.password_hash))) {
      throw new AppError(
        401,
        "invalid_credentials",
        "用户名/邮箱或密码不正确。"
      );
    }
    if (row.role === "admin") {
      throw new AppError(
        403,
        "admin_portal_only",
        "站长管理账号与前台用户完全隔离，请通过独立站长后台入口登录。"
      );
    }
    if (row.status !== "active") {
      throw new AppError(403, "account_disabled", "当前账号已被停用。");
    }

    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
      .run(now, row.id);

    const remember = input.rememberMe !== false;
    const ttlMs = remember ? SESSION_REMEMBER_TTL_MS : SESSION_SHORT_TTL_MS;
    const session = this.createSession(row.id, "user", ttlMs, meta);
    return {
      user: toUserPublic({ ...row, last_login_at: now }),
      ...session,
      maxAgeSeconds: remember
        ? Math.floor(SESSION_REMEMBER_TTL_MS / 1000)
        : undefined
    };
  }

  async adminLogin(
    input: AdminLoginInput,
    meta?: RequestClientMeta
  ): Promise<{ admin: UserPublic; token: string; expiresAt: string }> {
    const row = this.db
      .prepare(
        "SELECT * FROM users WHERE (username = ? OR email = ?) AND role = 'admin' AND is_system = 0 LIMIT 1"
      )
      .get(input.identifier, input.identifier.toLowerCase()) as
      UserRow | undefined;

    if (!row || !(await verifyPassword(input.password, row.password_hash))) {
      throw new AppError(
        401,
        "invalid_admin_credentials",
        "站长账号或管理口令核验未通过。"
      );
    }
    if (row.status !== "active") {
      throw new AppError(403, "account_disabled", "该站长账号已被停用。");
    }

    const now = new Date().toISOString();
    this.db
      .prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
      .run(now, row.id);

    const session = this.createSession(
      row.id,
      "admin",
      ADMIN_SESSION_TTL_MS,
      meta
    );
    return {
      admin: toUserPublic({ ...row, last_login_at: now }),
      ...session
    };
  }

  authenticateToken(rawToken: string | undefined): UserPublic | null {
    return this.authenticateByScope(rawToken, "user");
  }

  authenticateAdminToken(rawToken: string | undefined): UserPublic | null {
    const user = this.authenticateByScope(rawToken, "admin");
    if (!user || user.role !== "admin") return null;
    return user;
  }

  private authenticateByScope(
    rawToken: string | undefined,
    scope: "user" | "admin"
  ): UserPublic | null {
    if (!rawToken) return null;
    const tokenHash = sha256Hex(rawToken);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const row = this.db
      .prepare(
        `SELECT u.*, s.last_seen_at AS session_seen
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?
           AND s.session_scope = ?
           AND s.expires_at > ?
           AND u.status = 'active'
           AND u.is_system = 0
         LIMIT 1`
      )
      .get(tokenHash, scope, nowIso) as
      (UserRow & { session_seen: string }) | undefined;

    if (!row) return null;

    if (nowMs - Date.parse(row.session_seen) > 5 * 60_000) {
      this.db
        .prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?")
        .run(nowIso, tokenHash);
    }
    return toUserPublic(row);
  }

  logout(rawToken: string | undefined): void {
    if (!rawToken) return;
    this.db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .run(sha256Hex(rawToken));
  }

  listUserSessions(
    userId: string,
    currentRawToken: string | undefined
  ): UserSessionItem[] {
    const nowIso = new Date().toISOString();
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso);

    const currentHash = currentRawToken ? sha256Hex(currentRawToken) : "";
    const rows = this.db
      .prepare(
        "SELECT * FROM sessions WHERE user_id = ? AND session_scope = 'user' ORDER BY last_seen_at DESC LIMIT 30"
      )
      .all(userId) as unknown as SessionRow[];

    return rows.map((r) => ({
      id: r.id,
      userAgent: r.user_agent,
      ipMasked: r.ip_masked,
      lastSeenAt: r.last_seen_at,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
      isCurrent: r.token_hash === currentHash
    }));
  }

  revokeUserSession(userId: string, sessionId: string): void {
    this.db
      .prepare(
        "DELETE FROM sessions WHERE id = ? AND user_id = ? AND session_scope = 'user'"
      )
      .run(sessionId, userId);
  }

  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    currentRawToken: string | undefined
  ): Promise<void> {
    const row = this.getUserRowById(userId);
    if (!row) throw new AppError(404, "user_not_found", "账号不存在。");
    if (!(await verifyPassword(input.currentPassword, row.password_hash))) {
      throw new AppError(400, "wrong_password", "当前原密码输入不正确。");
    }
    const nextHash = await hashPassword(input.newPassword);
    this.db
      .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(nextHash, userId);

    if (currentRawToken) {
      this.db
        .prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?")
        .run(userId, sha256Hex(currentRawToken));
    }
  }

  async regenerateRecoveryCode(
    userId: string,
    currentPassword: string
  ): Promise<{ recoveryCode: string }> {
    const row = this.getUserRowById(userId);
    if (!row) throw new AppError(404, "user_not_found", "账号不存在。");
    if (!(await verifyPassword(currentPassword, row.password_hash))) {
      throw new AppError(400, "wrong_password", "当前登录密码输入不正确。");
    }
    const recoveryCode = generateRecoveryCode();
    this.db
      .prepare("UPDATE users SET recovery_code_hash = ? WHERE id = ?")
      .run(sha256Hex(normalizeKeyCode(recoveryCode)), userId);
    return { recoveryCode };
  }

  async resetPasswordByRecoveryCode(
    input: ResetPasswordByRecoveryInput
  ): Promise<{ username: string; nextRecoveryCode: string }> {
    const row = this.db
      .prepare(
        "SELECT * FROM users WHERE (username = ? OR email = ?) AND role = 'user' AND is_system = 0 LIMIT 1"
      )
      .get(input.identifier, input.identifier.toLowerCase()) as
      UserRow | undefined;

    const providedHash = sha256Hex(normalizeKeyCode(input.recoveryCode));
    if (
      !row ||
      !row.recovery_code_hash ||
      row.recovery_code_hash !== providedHash
    ) {
      throw new AppError(
        400,
        "invalid_recovery_code",
        "用户名/邮箱或账号安全恢复密钥不匹配。"
      );
    }

    const nextPasswordHash = await hashPassword(input.newPassword);
    const nextRecoveryCode = generateRecoveryCode();
    const nextRecoveryHash = sha256Hex(normalizeKeyCode(nextRecoveryCode));

    this.db
      .prepare(
        "UPDATE users SET password_hash = ?, recovery_code_hash = ? WHERE id = ?"
      )
      .run(nextPasswordHash, nextRecoveryHash, row.id);
    this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.id);

    return { username: row.username, nextRecoveryCode };
  }

  async updateAdminCredentials(
    adminId: string,
    input: AdminUpdateCredentialsInput
  ): Promise<UserPublic> {
    const row = this.getUserRowById(adminId);
    if (!row || row.role !== "admin") {
      throw new AppError(403, "admin_only", "仅限站长修改后台凭据。");
    }
    if (!(await verifyPassword(input.currentPassword, row.password_hash))) {
      throw new AppError(400, "wrong_password", "当前站长口令输入不正确。");
    }

    const duplicate = this.db
      .prepare("SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1")
      .get(input.username, adminId) as { id: string } | undefined;
    if (duplicate) {
      throw new AppError(409, "username_taken", "该账号名已被占用。");
    }

    const nextPasswordHash = input.newPassword?.trim()
      ? await hashPassword(input.newPassword.trim())
      : row.password_hash;

    this.db
      .prepare(
        "UPDATE users SET username = ?, display_name = ?, password_hash = ? WHERE id = ?"
      )
      .run(input.username, input.displayName, nextPasswordHash, adminId);

    return toUserPublic(this.getUserRowById(adminId)!);
  }

  async adminResetUserPassword(
    targetUserId: string,
    newPassword: string
  ): Promise<void> {
    const target = this.getUserRowById(targetUserId);
    if (!target || target.is_system !== 0) {
      throw new AppError(404, "user_not_found", "目标用户不存在。");
    }
    const nextHash = await hashPassword(newPassword);
    this.db
      .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(nextHash, targetUserId);
    this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetUserId);
  }

  updateProfile(userId: string, input: UpdateProfileInput): UserPublic {
    this.db
      .prepare(
        "UPDATE users SET display_name = ?, bio = ?, contact_card = ? WHERE id = ?"
      )
      .run(input.displayName, input.bio, input.contactCard, userId);
    const updated = this.getUserRowById(userId);
    if (!updated) throw new AppError(404, "user_not_found", "账号不存在。");
    return toUserPublic(updated);
  }

  listUsersForAdmin(query?: string): Array<
    UserPublic & {
      status: "active" | "disabled";
      expertCount: number;
      keyCount: number;
    }
  > {
    const q = query?.trim() ? `%${query.trim()}%` : null;
    const rows = q
      ? (this.db
          .prepare(
            `SELECT u.*,
              (SELECT COUNT(*) FROM experts e WHERE e.author_id = u.id) AS expert_count,
              (SELECT COUNT(*) FROM license_keys l WHERE l.creator_id = u.id) AS key_count
             FROM users u
             WHERE u.is_system = 0
               AND u.id != 'usr_webmaster_root'
               AND (u.username LIKE ? OR u.email LIKE ? OR u.display_name LIKE ?)
             ORDER BY u.created_at DESC LIMIT 300`
          )
          .all(q, q, q) as unknown as Array<
          UserRow & { expert_count: number; key_count: number }
        >)
      : (this.db
          .prepare(
            `SELECT u.*,
              (SELECT COUNT(*) FROM experts e WHERE e.author_id = u.id) AS expert_count,
              (SELECT COUNT(*) FROM license_keys l WHERE l.creator_id = u.id) AS key_count
             FROM users u
             WHERE u.is_system = 0
               AND u.id != 'usr_webmaster_root'
             ORDER BY u.created_at DESC LIMIT 300`
          )
          .all() as unknown as Array<
          UserRow & { expert_count: number; key_count: number }
        >);

    return rows.map((r) => ({
      ...toUserPublic(r),
      status: r.status,
      expertCount: r.expert_count,
      keyCount: r.key_count
    }));
  }

  setUserStatus(
    targetUserId: string,
    status: "active" | "disabled",
    actorUserId: string
  ): void {
    if (targetUserId === actorUserId) {
      throw new AppError(
        400,
        "cannot_disable_self",
        "不能停用当前登录的站长账号。"
      );
    }
    this.db
      .prepare("UPDATE users SET status = ? WHERE id = ? AND is_system = 0")
      .run(status, targetUserId);
    if (status === "disabled") {
      this.db
        .prepare("DELETE FROM sessions WHERE user_id = ?")
        .run(targetUserId);
    }
  }

  setUserRole(
    targetUserId: string,
    role: "user" | "admin",
    actorUserId: string
  ): void {
    if (targetUserId === actorUserId && role !== "admin") {
      throw new AppError(
        400,
        "cannot_demote_self",
        "不能解除当前登录账号自身的站长权限。"
      );
    }
    this.db
      .prepare("UPDATE users SET role = ? WHERE id = ? AND is_system = 0")
      .run(role, targetUserId);
  }

  private getUserRowById(id: string): UserRow | undefined {
    return this.db
      .prepare("SELECT * FROM users WHERE id = ? LIMIT 1")
      .get(id) as UserRow | undefined;
  }

  private createSession(
    userId: string,
    scope: "user" | "admin",
    ttlMs: number,
    meta?: RequestClientMeta
  ): { token: string; expiresAt: string } {
    const id = generateId("ses");
    const token = generateSessionToken();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAt = new Date(now + ttlMs).toISOString();

    this.db
      .prepare(
        `INSERT INTO sessions (
          id, token_hash, user_id, session_scope, user_agent, ip_masked,
          last_seen_at, expires_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        sha256Hex(token),
        userId,
        scope,
        summarizeUserAgent(meta?.userAgent),
        meta?.ipMasked ?? "",
        nowIso,
        expiresAt,
        nowIso
      );
    return { token, expiresAt };
  }
}
