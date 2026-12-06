import type { IncomingMessage, ServerResponse } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  AdminUpdateCredentialsInputSchema,
  ExpertVisibilitySchema,
  SiteSettingsSchema,
  SoftwareReleaseUpsertInputSchema,
  TrustedDomainInputSchema,
  type UserPublic
} from "../../shared/contracts";
import { readJsonBody, sendJson } from "../http-helpers";
import type { AuthService } from "../services/auth-service";
import type { DomainService } from "../services/domain-service";
import type { ExpertService } from "../services/expert-service";
import type { LicenseService } from "../services/license-service";
import type { SiteService } from "../services/site-service";

export interface AdminRouteDeps {
  readonly sqlite: DatabaseSync;
  readonly authService: AuthService;
  readonly expertService: ExpertService;
  readonly licenseService: LicenseService;
  readonly domainService: DomainService;
  readonly siteService: SiteService;
}

export async function handleAdminRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  pathname: string,
  method: string,
  admin: UserPublic,
  deps: AdminRouteDeps
): Promise<boolean> {
  if (method === "GET" && pathname === "/api/v1/admin/overview") {
    const stats = deps.sqlite
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM users WHERE is_system = 0 AND role = 'user') AS userCount,
          (SELECT COUNT(*) FROM experts) AS expertCount,
          (SELECT COUNT(*) FROM experts WHERE visibility = 'public') AS publicExpertCount,
          (SELECT COUNT(*) FROM experts WHERE is_featured = 1) AS featuredExpertCount,
          (SELECT COUNT(*) FROM experts WHERE is_free = 1) AS freeExpertCount,
          (SELECT COUNT(*) FROM license_keys) AS totalKeyCount,
          (SELECT COUNT(*) FROM license_keys WHERE status = 'active') AS activeKeyCount,
          (SELECT COALESCE(SUM(run_count), 0) FROM experts) AS totalRunCount,
          (SELECT COALESCE(SUM(download_count), 0) FROM software_releases) AS totalDownloadCount,
          (SELECT COUNT(*) FROM security_audit_logs WHERE event_type LIKE 'guardrail.%') AS guardrailBlockCount`
      )
      .get();
    const series = deps.siteService.getDailyTelemetrySeries({ days: 14 });
    const recentAudits = deps.siteService.listAuditLogs().slice(0, 8);
    sendJson(res, 200, { stats, series, recentAudits });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/site-settings") {
    sendJson(res, 200, { settings: deps.siteService.getSiteSettings() });
    return true;
  }

  if (method === "PUT" && pathname === "/api/v1/admin/site-settings") {
    const input = SiteSettingsSchema.parse(await readJsonBody(req));
    const settings = deps.siteService.updateSiteSettings(input);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.site_settings_updated",
      targetType: "site",
      targetId: "global",
      summary: "站长更新了官网全局配置与公告栏"
    });
    sendJson(res, 200, { settings });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/releases") {
    sendJson(res, 200, { items: deps.siteService.listReleases() });
    return true;
  }

  if (method === "POST" && pathname === "/api/v1/admin/releases") {
    const input = SoftwareReleaseUpsertInputSchema.parse(
      await readJsonBody(req)
    );
    const release = deps.siteService.upsertRelease(null, input);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.release_published",
      targetType: "release",
      targetId: release.id,
      summary: `发布客户端版本 ${release.version}（${release.title}）`
    });
    sendJson(res, 201, { release });
    return true;
  }

  const releaseItemMatch = /^\/api\/v1\/admin\/releases\/([^/]+)$/u.exec(
    pathname
  );
  if (releaseItemMatch) {
    const releaseId = decodeURIComponent(releaseItemMatch[1]!);
    if (method === "PUT") {
      const input = SoftwareReleaseUpsertInputSchema.parse(
        await readJsonBody(req)
      );
      const release = deps.siteService.upsertRelease(releaseId, input);
      deps.siteService.recordAuditLog({
        actorUserId: admin.id,
        actorName: admin.displayName,
        eventType: "admin.release_updated",
        targetType: "release",
        targetId: releaseId,
        summary: `修改客户端版本 ${release.version}`
      });
      sendJson(res, 200, { release });
      return true;
    }
    if (method === "DELETE") {
      deps.siteService.deleteRelease(releaseId);
      sendJson(res, 200, { ok: true });
      return true;
    }
  }

  if (method === "GET" && pathname === "/api/v1/admin/experts") {
    sendJson(res, 200, {
      items: deps.expertService.listAllForAdmin(
        url.searchParams.get("q") ?? undefined
      )
    });
    return true;
  }

  const adminExpertVisibilityMatch =
    /^\/api\/v1\/admin\/experts\/([^/]+)\/visibility$/u.exec(pathname);
  if (method === "PUT" && adminExpertVisibilityMatch) {
    const expertId = decodeURIComponent(adminExpertVisibilityMatch[1]!);
    const body = z
      .object({ visibility: ExpertVisibilitySchema })
      .parse(await readJsonBody(req));
    deps.expertService.setVisibilityForAdmin(expertId, body.visibility);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.expert_visibility",
      targetType: "expert",
      targetId: expertId,
      summary: `调整专家可见性为 ${body.visibility}`
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  const adminExpertFeatureMatch =
    /^\/api\/v1\/admin\/experts\/([^/]+)\/feature$/u.exec(pathname);
  if (method === "PUT" && adminExpertFeatureMatch) {
    const expertId = decodeURIComponent(adminExpertFeatureMatch[1]!);
    const body = z
      .object({
        isFeatured: z.boolean(),
        featuredRank: z.number().int().min(1).max(999).optional()
      })
      .parse(await readJsonBody(req));
    deps.expertService.setFeaturedForAdmin(
      expertId,
      body.isFeatured,
      body.featuredRank ?? 10
    );
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.expert_featured",
      targetType: "expert",
      targetId: expertId,
      summary: body.isFeatured ? "设为官网首页站长精选专家" : "取消站长精选展示"
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  const adminExpertPricingMatch =
    /^\/api\/v1\/admin\/experts\/([^/]+)\/pricing$/u.exec(pathname);
  if (method === "PUT" && adminExpertPricingMatch) {
    const expertId = decodeURIComponent(adminExpertPricingMatch[1]!);
    const body = z
      .object({ isFree: z.boolean() })
      .strict()
      .parse(await readJsonBody(req));
    deps.expertService.setFreeForAdmin(expertId, body.isFree);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.expert_pricing",
      targetType: "expert",
      targetId: expertId,
      summary: body.isFree
        ? "将专家设为免费免卡密开放使用"
        : "将专家设为卡密授权使用"
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  const adminDeleteExpertMatch = /^\/api\/v1\/admin\/experts\/([^/]+)$/u.exec(
    pathname
  );
  if (method === "DELETE" && adminDeleteExpertMatch) {
    const expertId = decodeURIComponent(adminDeleteExpertMatch[1]!);
    deps.expertService.deleteExpert(expertId, admin.id, true);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.expert_deleted",
      targetType: "expert",
      targetId: expertId,
      summary: `站长移除了专家 ${expertId}`
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/users") {
    sendJson(res, 200, {
      items: deps.authService.listUsersForAdmin(
        url.searchParams.get("q") ?? undefined
      )
    });
    return true;
  }

  const adminUserStatusMatch =
    /^\/api\/v1\/admin\/users\/([^/]+)\/status$/u.exec(pathname);
  if (method === "PUT" && adminUserStatusMatch) {
    const targetId = decodeURIComponent(adminUserStatusMatch[1]!);
    const body = z
      .object({ status: z.enum(["active", "disabled"]) })
      .parse(await readJsonBody(req));
    deps.authService.setUserStatus(targetId, body.status, admin.id);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.user_status",
      targetType: "user",
      targetId,
      summary: `将账号状态调整为 ${body.status}`
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  const adminUserRoleMatch = /^\/api\/v1\/admin\/users\/([^/]+)\/role$/u.exec(
    pathname
  );
  if (method === "PUT" && adminUserRoleMatch) {
    const targetId = decodeURIComponent(adminUserRoleMatch[1]!);
    const body = z
      .object({ role: z.enum(["user", "admin"]) })
      .parse(await readJsonBody(req));
    deps.authService.setUserRole(targetId, body.role, admin.id);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.user_role",
      targetType: "user",
      targetId,
      summary: `将账号角色调整为 ${body.role}`
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === "PUT" && pathname === "/api/v1/admin/auth/credentials") {
    const input = AdminUpdateCredentialsInputSchema.parse(
      await readJsonBody(req)
    );
    const updated = await deps.authService.updateAdminCredentials(
      admin.id,
      input
    );
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: updated.displayName,
      eventType: "admin.credentials_updated",
      targetType: "admin",
      targetId: admin.id,
      summary: `站长更新了管理账号凭据（@${updated.username}）`
    });
    sendJson(res, 200, { admin: updated });
    return true;
  }

  const adminResetPwdMatch =
    /^\/api\/v1\/admin\/users\/([^/]+)\/reset-password$/u.exec(pathname);
  if (method === "POST" && adminResetPwdMatch) {
    const targetId = decodeURIComponent(adminResetPwdMatch[1]!);
    const body = z
      .object({
        newPassword: z.string().min(8, "重置密码至少 8 位").max(128)
      })
      .parse(await readJsonBody(req));
    await deps.authService.adminResetUserPassword(targetId, body.newPassword);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.user_password_reset",
      targetType: "user",
      targetId,
      summary: `站长协助重置了用户 ${targetId} 的登录密码并清理旧会话`
    });
    sendJson(res, 200, { ok: true });
    return true;
  }

  const adminKeyActionMatch =
    /^\/api\/v1\/admin\/keys\/([^/]+)\/(revoke|restore|reset-devices)$/u.exec(
      pathname
    );
  if (method === "POST" && adminKeyActionMatch) {
    const licenseId = decodeURIComponent(adminKeyActionMatch[1]!);
    const action = adminKeyActionMatch[2]!;
    const updated =
      action === "reset-devices"
        ? deps.licenseService.resetBoundDevices(admin.id, licenseId, true)
        : deps.licenseService.setKeyRevoked(
            admin.id,
            licenseId,
            action === "revoke",
            true
          );
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: `admin.key_${action}`,
      targetType: "license_key",
      targetId: licenseId,
      summary: `站长对卡密执行了 ${action} 操作`
    });
    sendJson(res, 200, { license: updated });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/keys") {
    const items = deps.licenseService.listGlobalKeysForAdmin({
      status: url.searchParams.get("status") ?? undefined,
      query: url.searchParams.get("q") ?? undefined
    });
    sendJson(res, 200, { items });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/domains") {
    sendJson(res, 200, { items: deps.domainService.listAll() });
    return true;
  }

  if (method === "POST" && pathname === "/api/v1/admin/domains") {
    const input = TrustedDomainInputSchema.parse(await readJsonBody(req));
    const item = deps.domainService.addDomain(input);
    deps.siteService.recordAuditLog({
      actorUserId: admin.id,
      actorName: admin.displayName,
      eventType: "admin.domain_added",
      targetType: "domain",
      targetId: input.domain,
      summary: `新增受信任模型接口域名 ${input.domain}`
    });
    sendJson(res, 201, { item });
    return true;
  }

  const adminDomainToggleMatch =
    /^\/api\/v1\/admin\/domains\/([^/]+)\/toggle$/u.exec(pathname);
  if (method === "PUT" && adminDomainToggleMatch) {
    const domain = decodeURIComponent(adminDomainToggleMatch[1]!);
    const body = z
      .object({ enabled: z.boolean() })
      .parse(await readJsonBody(req));
    deps.domainService.setDomainEnabled(domain, body.enabled);
    sendJson(res, 200, { ok: true });
    return true;
  }

  const adminDomainDeleteMatch = /^\/api\/v1\/admin\/domains\/([^/]+)$/u.exec(
    pathname
  );
  if (method === "DELETE" && adminDomainDeleteMatch) {
    const domain = decodeURIComponent(adminDomainDeleteMatch[1]!);
    deps.domainService.removeDomain(domain);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/audit-logs") {
    const items = deps.siteService.listAuditLogs(
      url.searchParams.get("eventType") ?? undefined
    );
    sendJson(res, 200, { items });
    return true;
  }

  if (method === "GET" && pathname === "/api/v1/admin/db-health") {
    sendJson(res, 200, { health: deps.siteService.getDatabaseHealth() });
    return true;
  }

  if (method === "POST" && pathname === "/api/v1/admin/db-optimize") {
    deps.siteService.runOptimize();
    sendJson(res, 200, { health: deps.siteService.getDatabaseHealth() });
    return true;
  }

  return false;
}
