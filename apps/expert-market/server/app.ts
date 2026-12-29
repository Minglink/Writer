import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  AdminLoginInputSchema,
  BatchGenerateKeysInputSchema,
  ChangePasswordInputSchema,
  ClientBatchKeysQuerySchema,
  ClientSyncKeysInputSchema,
  ExpertPricingFilterSchema,
  ExpertUpsertInputSchema,
  LoginInputSchema,
  RegenerateRecoveryInputSchema,
  RegisterInputSchema,
  ResetPasswordByRecoveryInputSchema,
  UpdateProfileInputSchema,
  VerifyOrBindKeyInputSchema,
  type UserPublic
} from "../shared/contracts";
import { CaptchaService } from "./captcha";
import {
  resolveGatewayRuntimePolicyFromEnv,
  type GatewayRuntimePolicy
} from "./config";
import type { MarketDatabase } from "./db";
import { AppError } from "./errors";
import {
  buildAdminSessionCookie,
  buildSessionCookie,
  clearAdminSessionCookie,
  clearSessionCookie,
  extractAdminSessionToken,
  extractSessionToken,
  getClientIp,
  readJsonBody,
  sendError,
  sendJson,
  serveDownloadAsset,
  serveStaticSpa,
  SlidingRateLimiter
} from "./http-helpers";
import { handleAdminRoutes } from "./routes/admin-routes";
import { handleAgentTeamRoutes } from "./routes/agent-team-routes";
import {
  handleExpertStreamRun,
  handleOpenAiCompatibleExpertProxy
} from "./routes/execution-handler";
import { handleClientPiExpertStream } from "./routes/pi-stream-handler";
import { handlePublicWebSearchRoutes } from "./routes/web-search-routes";
import { AuthService } from "./services/auth-service";
import { DomainService } from "./services/domain-service";
import { ExpertService } from "./services/expert-service";
import { FavoriteService } from "./services/favorite-service";
import { LicenseService } from "./services/license-service";
import { SiteService } from "./services/site-service";

export interface CreateMarketAppOptions {
  readonly database: MarketDatabase;
  readonly masterKey: Buffer;
  readonly webDistDir?: string | undefined;
  readonly downloadsDir?: string | undefined;
  readonly allowTestUpstreamOrigin?: string | undefined;
  readonly gatewayPolicy?: GatewayRuntimePolicy | undefined;
  readonly fetcher?: typeof fetch | undefined;
  readonly enforceCaptcha?: boolean | undefined;
}

function maskIp(raw: string): string {
  if (!raw || raw === "unknown") return "";
  const parts = raw.split(".");
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.***.${parts[3]}`;
  }
  return raw.slice(0, 12) + "***";
}

export function createMarketServer(options: CreateMarketAppOptions): Server {
  const { sqlite } = options.database;
  const authService = new AuthService(sqlite);
  const captchaService = new CaptchaService(options.masterKey);
  const expertService = new ExpertService(sqlite, options.masterKey);
  const favoriteService = new FavoriteService(sqlite);
  const licenseService = new LicenseService(sqlite);
  const domainService = new DomainService(sqlite);
  const siteService = new SiteService(sqlite);
  const gatewayPolicy =
    options.gatewayPolicy ?? resolveGatewayRuntimePolicyFromEnv();

  const authLimiter = new SlidingRateLimiter(60_000, 30);
  const adminAuthLimiter = new SlidingRateLimiter(60_000, 12);
  const keyCheckLimiter = new SlidingRateLimiter(60_000, 80);
  const downloadLimiter = new SlidingRateLimiter(60_000, 6);
  const webSearchLimiter = new SlidingRateLimiter(60_000, 40);

  function verifyCaptchaIfNeeded(
    captchaToken: string | undefined,
    captchaAnswer: string | undefined
  ): void {
    if (options.enforceCaptcha || captchaToken !== undefined) {
      captchaService.assertValid(captchaToken, captchaAnswer);
    }
  }

  function currentViewer(req: IncomingMessage): UserPublic | null {
    return authService.authenticateToken(extractSessionToken(req));
  }

  function requireAuth(req: IncomingMessage): UserPublic {
    const user = currentViewer(req);
    if (!user) {
      throw new AppError(
        401,
        "unauthorized",
        "请先登录账号后再进入个人书房操作。"
      );
    }
    return user;
  }

  function currentAdmin(req: IncomingMessage): UserPublic | null {
    return authService.authenticateAdminToken(extractAdminSessionToken(req));
  }

  function requireAdmin(req: IncomingMessage): UserPublic {
    const admin = currentAdmin(req);
    if (!admin) {
      throw new AppError(
        401,
        "admin_unauthorized",
        "站长会话未登录或已过期，请重新核验站长身份。"
      );
    }
    return admin;
  }

  return createServer(async (req, res) => {
    try {
      const reqOrigin =
        typeof req.headers.origin === "string" ? req.headers.origin : "";
      let isSameHostOrigin = false;
      if (reqOrigin && req.headers.host) {
        try {
          isSameHostOrigin = new URL(reqOrigin).host === req.headers.host;
        } catch {
          isSameHostOrigin = false;
        }
      }
      if (isSameHostOrigin) {
        res.setHeader("Access-Control-Allow-Origin", reqOrigin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Vary", "Origin");
      } else {
        res.setHeader("Access-Control-Allow-Origin", "*");
      }
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Webmaster-Token, X-Expert-Id, X-Expert-Key, X-Device-Id, X-Device-Label, X-Upstream-Base-Url, X-Upstream-Api"
      );
      res.setHeader(
        "Access-Control-Expose-Headers",
        "X-Expert-License-Status, X-Expert-Remaining-Days, X-Expert-Usage-Count, X-Expert-License-Mode"
      );
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS"
      );

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url ?? "/", "http://localhost");
      const pathname = url.pathname.replace(/\/+$/u, "") || "/";
      const method = req.method ?? "GET";

      if (method === "GET" && pathname === "/api/health") {
        sendJson(res, 200, { ok: true, service: "writer-official-portal" });
        return;
      }

      if (
        await handlePublicWebSearchRoutes({
          req,
          res,
          method,
          pathname,
          url,
          limiter: webSearchLimiter,
          fetcher: options.fetcher
        })
      ) {
        return;
      }

      if (
        await handleAgentTeamRoutes({
          req,
          res,
          method,
          pathname,
          url,
          db: sqlite,
          currentViewer,
          requireAuth,
          limiter: downloadLimiter
        })
      ) {
        return;
      }

      // --- Public Site Bootstrap & Software Releases ---
      if (method === "GET" && pathname === "/api/v1/site/bootstrap") {
        const settings = siteService.getSiteSettings();
        const latestRelease = siteService.getLatestRelease();
        const featuredExperts = expertService.listFeaturedPublic(6);
        const allowLocalUpstream =
          gatewayPolicy.allowedLocalOrigins.size > 0 ||
          Boolean(gatewayPolicy.managedUpstream);
        const hasManagedUpstream = Boolean(gatewayPolicy.managedUpstream);
        sendJson(res, 200, {
          settings,
          latestRelease,
          featuredExperts,
          gatewayCapabilities: {
            allowLocalUpstream,
            hasManagedUpstream
          }
        });
        return;
      }

      if (method === "GET" && pathname === "/api/v1/releases") {
        sendJson(res, 200, { items: siteService.listReleases() });
        return;
      }

      const releaseDownloadMatch =
        /^\/api\/v1\/releases\/([^/]+)\/download$/u.exec(pathname);
      if (method === "POST" && releaseDownloadMatch) {
        downloadLimiter.assertAllowed(
          getClientIp(req),
          "下载计数请求过于频繁，请稍后再试。"
        );
        const release = siteService.recordDownload(
          decodeURIComponent(releaseDownloadMatch[1]!)
        );
        sendJson(res, 200, { release });
        return;
      }

      // --- Self-Hosted SVG Security Captcha ---
      if (method === "GET" && pathname === "/api/v1/auth/captcha") {
        sendJson(res, 200, captchaService.issueChallenge());
        return;
      }

      // --- User Auth, Recovery Code & Multi-Device Session Security ---
      if (method === "POST" && pathname === "/api/v1/auth/register") {
        authLimiter.assertAllowed(getClientIp(req));
        const input = RegisterInputSchema.parse(await readJsonBody(req));
        verifyCaptchaIfNeeded(input.captchaToken, input.captchaAnswer);
        const siteSettings = siteService.getSiteSettings();
        const ipMasked = maskIp(getClientIp(req));
        const result = await authService.register(input, {
          allowRegistration: siteSettings.allowRegistration,
          meta: {
            userAgent:
              typeof req.headers["user-agent"] === "string"
                ? req.headers["user-agent"]
                : undefined,
            ipMasked
          }
        });
        siteService.recordAuditLog({
          actorUserId: result.user.id,
          actorName: result.user.displayName,
          eventType: "auth.register",
          targetType: "user",
          targetId: result.user.id,
          summary: `新注册作家账户 @${result.user.username}`,
          ipMasked
        });
        sendJson(
          res,
          201,
          {
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt,
            recoveryCode: result.recoveryCode
          },
          {
            "Set-Cookie": buildSessionCookie(result.token, 30 * 24 * 60 * 60)
          }
        );
        return;
      }

      if (method === "POST" && pathname === "/api/v1/auth/login") {
        authLimiter.assertAllowed(getClientIp(req));
        const input = LoginInputSchema.parse(await readJsonBody(req));
        verifyCaptchaIfNeeded(input.captchaToken, input.captchaAnswer);
        const result = await authService.login(input, {
          userAgent:
            typeof req.headers["user-agent"] === "string"
              ? req.headers["user-agent"]
              : undefined,
          ipMasked: maskIp(getClientIp(req))
        });
        sendJson(
          res,
          200,
          {
            user: result.user,
            token: result.token,
            expiresAt: result.expiresAt
          },
          {
            "Set-Cookie": buildSessionCookie(result.token, result.maxAgeSeconds)
          }
        );
        return;
      }

      if (method === "POST" && pathname === "/api/v1/auth/reset-password") {
        authLimiter.assertAllowed(getClientIp(req));
        const input = ResetPasswordByRecoveryInputSchema.parse(
          await readJsonBody(req)
        );
        verifyCaptchaIfNeeded(input.captchaToken, input.captchaAnswer);
        const ipMasked = maskIp(getClientIp(req));
        const resetResult =
          await authService.resetPasswordByRecoveryCode(input);
        siteService.recordAuditLog({
          actorName: `@${resetResult.username}`,
          eventType: "auth.password_recovered",
          targetType: "user",
          targetId: resetResult.username,
          summary: `用户 @${resetResult.username} 凭安全恢复密钥自助重置了密码`,
          ipMasked
        });
        sendJson(res, 200, resetResult);
        return;
      }

      if (method === "POST" && pathname === "/api/v1/auth/recovery-code") {
        const user = requireAuth(req);
        const input = RegenerateRecoveryInputSchema.parse(
          await readJsonBody(req)
        );
        const regenerated = await authService.regenerateRecoveryCode(
          user.id,
          input.currentPassword
        );
        sendJson(res, 200, regenerated);
        return;
      }

      if (method === "POST" && pathname === "/api/v1/auth/logout") {
        authService.logout(extractSessionToken(req));
        sendJson(
          res,
          200,
          { ok: true },
          { "Set-Cookie": clearSessionCookie() }
        );
        return;
      }

      if (method === "GET" && pathname === "/api/v1/auth/me") {
        const user = currentViewer(req);
        sendJson(res, 200, { authenticated: Boolean(user), user });
        return;
      }

      if (method === "PUT" && pathname === "/api/v1/auth/profile") {
        const user = requireAuth(req);
        const input = UpdateProfileInputSchema.parse(await readJsonBody(req));
        const updated = authService.updateProfile(user.id, input);
        sendJson(res, 200, { user: updated });
        return;
      }

      if (method === "PUT" && pathname === "/api/v1/auth/password") {
        const user = requireAuth(req);
        const input = ChangePasswordInputSchema.parse(await readJsonBody(req));
        await authService.changePassword(
          user.id,
          input,
          extractSessionToken(req)
        );
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === "GET" && pathname === "/api/v1/auth/sessions") {
        const user = requireAuth(req);
        const items = authService.listUserSessions(
          user.id,
          extractSessionToken(req)
        );
        sendJson(res, 200, { items });
        return;
      }

      const revokeSessionMatch = /^\/api\/v1\/auth\/sessions\/([^/]+)$/u.exec(
        pathname
      );
      if (method === "DELETE" && revokeSessionMatch) {
        const user = requireAuth(req);
        authService.revokeUserSession(
          user.id,
          decodeURIComponent(revokeSessionMatch[1]!)
        );
        sendJson(res, 200, { ok: true });
        return;
      }

      // --- Public Expert Marketplace ---
      if (method === "GET" && pathname === "/api/v1/experts") {
        const rawPricing = url.searchParams.get("pricing");
        const pricing = rawPricing
          ? ExpertPricingFilterSchema.parse(rawPricing)
          : undefined;
        const items = expertService.listPublic({
          query: url.searchParams.get("q") ?? undefined,
          workspaceType: url.searchParams.get("workspaceType") ?? undefined,
          stageTag: url.searchParams.get("stageTag") ?? undefined,
          sort: url.searchParams.get("sort") ?? undefined,
          pricing
        });
        sendJson(res, 200, { items });
        return;
      }

      const sandboxMatch = /^\/api\/v1\/experts\/([^/]+)\/sandbox$/u.exec(
        pathname
      );
      if (method === "POST" && sandboxMatch) {
        await handleExpertStreamRun(
          req,
          res,
          decodeURIComponent(sandboxMatch[1]!),
          currentViewer(req),
          {
            expertService,
            licenseService,
            domainService,
            siteService,
            allowTestUpstreamOrigin: options.allowTestUpstreamOrigin,
            gatewayPolicy,
            fetcher: options.fetcher
          }
        );
        return;
      }

      const publicDetailMatch = /^\/api\/v1\/experts\/([^/]+)$/u.exec(pathname);
      if (method === "GET" && publicDetailMatch) {
        const viewer = currentViewer(req);
        const detail = expertService.getPublicDetail(
          decodeURIComponent(publicDetailMatch[1]!),
          viewer?.id
        );
        sendJson(res, 200, { expert: detail });
        return;
      }

      // --- Buyer License Keys ---
      if (method === "POST" && pathname === "/api/v1/keys/inspect") {
        keyCheckLimiter.assertAllowed(getClientIp(req));
        const input = VerifyOrBindKeyInputSchema.parse(await readJsonBody(req));
        const license = licenseService.inspectKey(input.keyCode);
        const expert = expertService.getPublicDetail(license.expertId);
        sendJson(res, 200, { license, expert });
        return;
      }

      if (method === "POST" && pathname === "/api/v1/keys/bind") {
        keyCheckLimiter.assertAllowed(getClientIp(req));
        const user = requireAuth(req);
        const input = VerifyOrBindKeyInputSchema.parse(await readJsonBody(req));
        const license = licenseService.bindKeyToUser({
          userId: user.id,
          rawKeyCode: input.keyCode,
          deviceId: input.deviceId,
          deviceLabel: input.deviceLabel,
          activateNow: input.activateNow
        });
        sendJson(res, 200, { license });
        return;
      }

      if (method === "GET" && pathname === "/api/v1/me/keys") {
        const user = requireAuth(req);
        const items = licenseService.listUserBoundKeys(user.id);
        sendJson(res, 200, { items });
        return;
      }

      if (method === "GET" && pathname === "/api/v1/me/favorites") {
        const user = requireAuth(req);
        const expertIds = favoriteService.listFavoriteIds(user.id);
        sendJson(res, 200, { expertIds });
        return;
      }

      const favoriteMatch = /^\/api\/v1\/me\/favorites\/([^/]+)$/u.exec(
        pathname
      );
      if (favoriteMatch && (method === "PUT" || method === "DELETE")) {
        const user = requireAuth(req);
        const expertId = decodeURIComponent(favoriteMatch[1]!);
        const expertIds =
          method === "PUT"
            ? favoriteService.addFavorite(user.id, expertId)
            : favoriteService.removeFavorite(user.id, expertId);
        sendJson(res, 200, {
          favorited: method === "PUT",
          expertIds
        });
        return;
      }

      // --- Creator Studio & Analytics ---
      if (method === "GET" && pathname === "/api/v1/studio/analytics") {
        const user = requireAuth(req);
        const series = siteService.getDailyTelemetrySeries({
          creatorId: user.id,
          days: 14
        });
        sendJson(res, 200, { series });
        return;
      }

      if (method === "GET" && pathname === "/api/v1/studio/experts") {
        const user = requireAuth(req);
        const items = expertService.listByAuthor(user.id);
        sendJson(res, 200, { items });
        return;
      }

      if (method === "POST" && pathname === "/api/v1/studio/experts") {
        const user = requireAuth(req);
        const input = ExpertUpsertInputSchema.parse(await readJsonBody(req));
        const expert = expertService.createExpert(user.id, input);
        sendJson(res, 201, { expert });
        return;
      }

      const studioExpertMatch = /^\/api\/v1\/studio\/experts\/([^/]+)$/u.exec(
        pathname
      );
      if (studioExpertMatch) {
        const user = requireAuth(req);
        const expertId = decodeURIComponent(studioExpertMatch[1]!);
        if (method === "GET") {
          const expert = expertService.getStudioDetail(expertId, user.id);
          sendJson(res, 200, { expert });
          return;
        }
        if (method === "PUT") {
          const input = ExpertUpsertInputSchema.parse(await readJsonBody(req));
          const expert = expertService.updateExpert(expertId, user.id, input);
          sendJson(res, 200, { expert });
          return;
        }
        if (method === "DELETE") {
          expertService.deleteExpert(expertId, user.id, false);
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (method === "POST" && pathname === "/api/v1/studio/keys/batch") {
        const user = requireAuth(req);
        const input = BatchGenerateKeysInputSchema.parse(
          await readJsonBody(req)
        );
        const maxBatch = siteService.getSiteSettings().maxKeysPerBatch;
        const created = licenseService.batchGenerateKeys(
          user.id,
          input,
          maxBatch
        );
        sendJson(res, 201, { items: created });
        return;
      }

      if (method === "GET" && pathname === "/api/v1/studio/keys") {
        const user = requireAuth(req);
        const items = licenseService.listCreatorKeys(user.id, {
          expertId: url.searchParams.get("expertId") ?? undefined,
          status: url.searchParams.get("status") ?? undefined,
          query: url.searchParams.get("q") ?? undefined
        });
        sendJson(res, 200, { items });
        return;
      }

      const keyActionMatch =
        /^\/api\/v1\/studio\/keys\/([^/]+)\/(revoke|restore|reset-devices)$/u.exec(
          pathname
        );
      if (method === "POST" && keyActionMatch) {
        const user = requireAuth(req);
        const licenseId = decodeURIComponent(keyActionMatch[1]!);
        const action = keyActionMatch[2]!;
        const updated =
          action === "reset-devices"
            ? licenseService.resetBoundDevices(user.id, licenseId, false)
            : licenseService.setKeyRevoked(
                user.id,
                licenseId,
                action === "revoke",
                false
              );
        sendJson(res, 200, { license: updated });
        return;
      }

      // --- Reserved Writer Desktop Client Protocol ---
      if (method === "GET" && pathname === "/api/v1/client/account/sync") {
        const user = requireAuth(req);
        const boundKeys = licenseService.listUserBoundKeys(user.id);
        const favoriteExpertIds = favoriteService.listFavoriteIds(user.id);
        const myExperts = expertService.listByAuthor(user.id);
        sendJson(res, 200, {
          user,
          boundKeys,
          favoriteExpertIds,
          myExperts
        });
        return;
      }

      if (
        method === "POST" &&
        pathname === "/api/v1/client/account/sync-keys"
      ) {
        keyCheckLimiter.assertAllowed(getClientIp(req));
        const user = requireAuth(req);
        const input = ClientSyncKeysInputSchema.parse(await readJsonBody(req));
        const boundKeys = licenseService.syncClaimKeysToUser({
          userId: user.id,
          rawKeyCodes: input.keyCodes
        });
        sendJson(res, 200, { boundKeys });
        return;
      }

      if (method === "POST" && pathname === "/api/v1/client/keys/verify") {
        keyCheckLimiter.assertAllowed(getClientIp(req));
        const viewer = currentViewer(req);
        const input = VerifyOrBindKeyInputSchema.parse(await readJsonBody(req));
        const license = licenseService.verifyKeyForClient({
          rawKeyCode: input.keyCode,
          deviceId: input.deviceId,
          deviceLabel: input.deviceLabel ?? "Writer Desktop",
          activateNow: input.activateNow ?? true,
          bindUserId: viewer?.id
        });
        const expert = expertService.getPublicDetail(
          license.expertId,
          viewer?.id
        );
        sendJson(res, 200, { license, expert });
        return;
      }

      if (method === "POST" && pathname === "/api/v1/client/experts/unlocked") {
        keyCheckLimiter.assertAllowed(getClientIp(req));
        const input = ClientBatchKeysQuerySchema.parse(await readJsonBody(req));
        const results = [];
        for (const code of input.keyCodes) {
          try {
            const license = licenseService.inspectKey(code);
            if (license.status === "unused" || license.status === "active") {
              const expert = expertService.getPublicDetail(license.expertId);
              results.push({ license, expert });
            }
          } catch {
            // Skip invalid/deleted keys in batch sync.
          }
        }
        sendJson(res, 200, { items: results });
        return;
      }

      const clientStreamMatch =
        /^\/api\/v1\/client\/experts\/([^/]+)\/stream$/u.exec(pathname);
      if (method === "POST" && clientStreamMatch) {
        await handleExpertStreamRun(
          req,
          res,
          decodeURIComponent(clientStreamMatch[1]!),
          currentViewer(req),
          {
            expertService,
            licenseService,
            domainService,
            siteService,
            allowTestUpstreamOrigin: options.allowTestUpstreamOrigin,
            gatewayPolicy,
            fetcher: options.fetcher
          }
        );
        return;
      }

      const clientPiStreamMatch =
        /^\/api\/v1\/client\/experts\/([^/]+)\/pi-stream$/u.exec(pathname);
      if (method === "POST" && clientPiStreamMatch) {
        await handleClientPiExpertStream(
          req,
          res,
          decodeURIComponent(clientPiStreamMatch[1]!),
          currentViewer(req),
          {
            expertService,
            licenseService,
            domainService,
            siteService,
            allowTestUpstreamOrigin: options.allowTestUpstreamOrigin,
            gatewayPolicy,
            fetcher: options.fetcher
          }
        );
        return;
      }

      if (method === "POST" && pathname === "/v1/expert/chat/completions") {
        await handleOpenAiCompatibleExpertProxy(req, res, {
          expertService,
          licenseService,
          domainService,
          siteService,
          allowTestUpstreamOrigin: options.allowTestUpstreamOrigin,
          gatewayPolicy,
          fetcher: options.fetcher
        });
        return;
      }

      // --- Isolated Webmaster Admin Auth & Console ---
      if (method === "POST" && pathname === "/api/v1/admin/auth/login") {
        const ipMasked = maskIp(getClientIp(req));
        adminAuthLimiter.assertAllowed(
          getClientIp(req),
          "站长后台登录尝试过于频繁，请稍后再试。"
        );
        const input = AdminLoginInputSchema.parse(await readJsonBody(req));
        verifyCaptchaIfNeeded(input.captchaToken, input.captchaAnswer);
        try {
          const result = await authService.adminLogin(input, {
            userAgent:
              typeof req.headers["user-agent"] === "string"
                ? req.headers["user-agent"]
                : undefined,
            ipMasked
          });
          siteService.recordAuditLog({
            actorUserId: result.admin.id,
            actorName: result.admin.displayName,
            eventType: "admin.login_success",
            targetType: "admin",
            targetId: result.admin.id,
            summary: `站长 @${result.admin.username} 通过独立门禁登录总控后台`,
            ipMasked
          });
          sendJson(
            res,
            200,
            {
              admin: result.admin,
              token: result.token,
              expiresAt: result.expiresAt
            },
            {
              "Set-Cookie": buildAdminSessionCookie(result.token)
            }
          );
          return;
        } catch (err) {
          siteService.recordAuditLog({
            actorName: input.identifier,
            eventType: "admin.login_failed",
            targetType: "admin",
            targetId: input.identifier,
            summary: `站长后台登录核验失败（尝试账号：${input.identifier}）`,
            ipMasked
          });
          throw err;
        }
      }

      if (method === "GET" && pathname === "/api/v1/admin/auth/me") {
        const admin = currentAdmin(req);
        sendJson(res, 200, { authenticated: Boolean(admin), admin });
        return;
      }

      if (method === "POST" && pathname === "/api/v1/admin/auth/logout") {
        authService.logout(extractAdminSessionToken(req));
        sendJson(
          res,
          200,
          { ok: true },
          { "Set-Cookie": clearAdminSessionCookie() }
        );
        return;
      }

      if (pathname.startsWith("/api/v1/admin/")) {
        const admin = requireAdmin(req);
        const handled = await handleAdminRoutes(
          req,
          res,
          url,
          pathname,
          method,
          admin,
          {
            sqlite,
            authService,
            expertService,
            licenseService,
            domainService,
            siteService
          }
        );
        if (handled) return;
      }

      if (
        options.downloadsDir &&
        pathname.startsWith("/downloads/") &&
        serveDownloadAsset(req, res, options.downloadsDir, pathname)
      ) {
        return;
      }

      if (
        options.webDistDir &&
        !pathname.startsWith("/api/") &&
        !pathname.startsWith("/v1/") &&
        !pathname.startsWith("/downloads/")
      ) {
        if (serveStaticSpa(req, res, options.webDistDir)) {
          return;
        }
      }

      throw new AppError(404, "not_found", "未找到请求的接口或页面。");
    } catch (error) {
      sendError(res, error);
    }
  });
}
