import { existsSync, createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  extname,
  isAbsolute,
  join,
  normalize,
  relative,
  resolve
} from "node:path";
import { ZodError } from "zod";
import { AppError } from "./errors";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
export const MAX_STREAM_BODY_BYTES = 10 * 1024 * 1024;
export const SESSION_COOKIE_NAME = "writer_user_session";
export const ADMIN_SESSION_COOKIE_NAME = "writer_webmaster_session";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes = MAX_BODY_BYTES
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      throw new AppError(
        413,
        "payload_too_large",
        `请求体超过大小限制（${mb}MB）。`
      );
    }
    chunks.push(buf);
  }
  if (total === 0) return {};
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError(400, "invalid_json", "请求体不是有效的 JSON 格式。");
  }
}

export function sendJson(
  res: ServerResponse,
  status: number,
  data: unknown,
  extraHeaders?: Record<string, string>
): void {
  const body = JSON.stringify({ data });
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  res.end(body);
}

export function sendError(res: ServerResponse, error: unknown): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  if (error instanceof AppError) {
    res.writeHead(error.status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(
      JSON.stringify({
        error: { code: error.code, message: error.message }
      })
    );
    return;
  }
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const message = firstIssue?.message ?? "输入参数格式有误。";
    res.writeHead(400, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(
      JSON.stringify({
        error: { code: "validation_error", message }
      })
    );
    return;
  }
  if (error instanceof URIError) {
    res.writeHead(400, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(
      JSON.stringify({
        error: { code: "invalid_uri", message: "请求路径包含无效的编码字符。" }
      })
    );
    return;
  }
  console.error("[expert-market] Unhandled server error:", error);
  res.writeHead(500, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(
    JSON.stringify({
      error: {
        code: "internal_error",
        message: "服务器内部处理繁忙，请稍后再试。"
      }
    })
  );
}

export function extractSessionToken(req: IncomingMessage): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return extractCookieValue(req, SESSION_COOKIE_NAME);
}

export function extractAdminSessionToken(
  req: IncomingMessage
): string | undefined {
  const customHeader = req.headers["x-webmaster-token"];
  if (typeof customHeader === "string" && customHeader.trim()) {
    return customHeader.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return extractCookieValue(req, ADMIN_SESSION_COOKIE_NAME);
}

function extractCookieValue(
  req: IncomingMessage,
  cookieName: string
): string | undefined {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === cookieName) {
      const value = rest.join("=").trim();
      if (value) return decodeURIComponent(value);
    }
  }
  return undefined;
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds?: number
): string {
  const maxAgePart =
    maxAgeSeconds !== undefined ? `; Max-Age=${maxAgeSeconds}` : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${maxAgePart}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function buildAdminSessionCookie(
  token: string,
  maxAgeSeconds = 12 * 60 * 60
): string {
  return `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/api/v1/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}

export function clearAdminSessionCookie(): string {
  return `${ADMIN_SESSION_COOKIE_NAME}=; Path=/api/v1/admin; HttpOnly; SameSite=Strict; Max-Age=0`;
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0]!.trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

export class SlidingRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number
  ) {}

  assertAllowed(key: string, message = "操作过于频繁，请稍后再试。"): void {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      throw new AppError(429, "rate_limited", message);
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5_000) {
      for (const [k, list] of this.hits) {
        if (list.every((ts) => ts <= cutoff)) this.hits.delete(k);
      }
    }
  }
}

export function serveDownloadAsset(
  req: IncomingMessage,
  res: ServerResponse,
  downloadsDir: string,
  pathname: string
): boolean {
  if (!existsSync(downloadsDir)) return false;
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  if (!pathname.startsWith("/downloads/")) return false;

  let rawName: string;
  try {
    rawName = decodeURIComponent(pathname.slice("/downloads/".length));
  } catch {
    return false;
  }
  if (
    !rawName ||
    rawName.includes("/") ||
    rawName.includes("\\") ||
    rawName.includes("..")
  ) {
    return false;
  }

  const rootResolved = resolve(downloadsDir);
  const candidatePath = resolve(join(rootResolved, rawName));
  const relToRoot = relative(rootResolved, candidatePath);
  if (
    !relToRoot ||
    relToRoot.startsWith("..") ||
    isAbsolute(relToRoot) ||
    !existsSync(candidatePath) ||
    !statSync(candidatePath).isFile()
  ) {
    return false;
  }

  const stats = statSync(candidatePath);
  const safeAsciiName = rawName.replace(/[^a-zA-Z0-9._-]/gu, "_");
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": String(stats.size),
    "Content-Disposition": `attachment; filename="${safeAsciiName}"`,
    "Cache-Control": "public, max-age=3600"
  });
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  createReadStream(candidatePath)
    .on("error", () => {
      if (!res.destroyed) res.destroy();
    })
    .pipe(res);
  return true;
}

export function serveStaticSpa(
  req: IncomingMessage,
  res: ServerResponse,
  webRootDir: string
): boolean {
  if (!existsSync(webRootDir)) return false;
  if (req.method !== "GET" && req.method !== "HEAD") return false;

  const url = new URL(req.url ?? "/", "http://localhost");
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    return false;
  }
  const safeRelative = normalize(decodedPath).replace(
    /^(\.\.(\/|\\|$))+/gu,
    ""
  );
  const rootResolved = resolve(webRootDir);
  const candidatePath = resolve(join(rootResolved, safeRelative));
  const relToRoot = relative(rootResolved, candidatePath);

  if (
    relToRoot &&
    !relToRoot.startsWith("..") &&
    !isAbsolute(relToRoot) &&
    existsSync(candidatePath) &&
    statSync(candidatePath).isFile()
  ) {
    streamFile(res, candidatePath);
    return true;
  }

  if (extname(decodedPath) !== "") {
    return false;
  }

  const indexHtml = join(webRootDir, "index.html");
  if (existsSync(indexHtml)) {
    streamFile(res, indexHtml);
    return true;
  }
  return false;
}

function streamFile(res: ServerResponse, filePath: string): void {
  const ext = extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
  const cacheControl =
    ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable";
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": cacheControl
  });
  createReadStream(filePath)
    .on("error", () => {
      if (!res.destroyed) res.destroy();
    })
    .pipe(res);
}
