import { lookup } from "node:dns/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isIP } from "node:net";
import { AppError } from "../errors";
import {
  getClientIp,
  readJsonBody,
  type SlidingRateLimiter
} from "../http-helpers";

const SEARCH_TIMEOUT_MS = 8_500;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_FETCH_BYTES = 1_500_000;
const MAX_FETCH_CHARS = 40_000;
const MAX_QUERY_CHARS = 400;
const MAX_RESULTS = 20;
const DEFAULT_RESULTS = 8;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface WebSearchHitDto {
  readonly title: string;
  readonly url: string;
  readonly snippet: string;
  readonly summary: string;
  readonly siteName?: string;
  readonly publishedAt?: string;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gu, "$1")
    .replace(/&#x([0-9a-fA-F]+);/gu, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/gu, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/giu, " ")
    .replace(/&quot;/giu, '"')
    .replace(/&apos;|&#39;/giu, "'")
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">")
    .replace(/&amp;/giu, "&");
}

function stripTags(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]+>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function safeHttpUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function siteNameFromUrl(href: string): string | undefined {
  try {
    return new URL(href).hostname.replace(/^www\./iu, "") || undefined;
  } catch {
    return undefined;
  }
}

export function parseBingRssItems(
  xml: string,
  maxCount: number
): WebSearchHitDto[] {
  const hits: WebSearchHitDto[] = [];
  const seen = new Set<string>();
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/giu;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1] ?? "";
    const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(block)?.[1];
    const linkRaw = /<link\b[^>]*>([\s\S]*?)<\/link>/iu.exec(block)?.[1];
    const descRaw = /<description\b[^>]*>([\s\S]*?)<\/description>/iu.exec(
      block
    )?.[1];
    const pubRaw = /<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/iu.exec(block)?.[1];

    const title = titleRaw ? stripTags(titleRaw) : "";
    const url = linkRaw
      ? safeHttpUrl(decodeHtmlEntities(linkRaw).trim())
      : null;
    if (!title || !url || seen.has(url)) continue;
    seen.add(url);

    const snippet = descRaw ? stripTags(descRaw) : "";
    const siteName = siteNameFromUrl(url);
    const parsedDate = pubRaw ? Date.parse(stripTags(pubRaw)) : Number.NaN;
    hits.push({
      title,
      url,
      snippet,
      summary: snippet,
      ...(siteName ? { siteName } : {}),
      ...(!Number.isNaN(parsedDate)
        ? { publishedAt: new Date(parsedDate).toISOString() }
        : {})
    });
    if (hits.length >= maxCount) break;
  }
  return hits;
}

function unwrapDdgHref(rawHref: string): string | null {
  const decoded = decodeHtmlEntities(rawHref).trim();
  if (!decoded) return null;
  if (decoded.startsWith("//")) {
    return unwrapDdgHref(`https:${decoded}`);
  }
  try {
    const parsed = new URL(decoded, "https://duckduckgo.com");
    const uddg = parsed.searchParams.get("uddg");
    if (uddg) {
      return safeHttpUrl(uddg);
    }
    return safeHttpUrl(parsed.href);
  } catch {
    return null;
  }
}

export function parseDuckDuckGoHtml(
  html: string,
  maxCount: number
): WebSearchHitDto[] {
  const hits: WebSearchHitDto[] = [];
  const seen = new Set<string>();
  const linkRe =
    /<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/giu;
  const snippetRe =
    /<(?:a|div)\b[^>]*class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/giu;

  const snippets: Array<{ index: number; text: string }> = [];
  let sMatch: RegExpExecArray | null;
  while ((sMatch = snippetRe.exec(html)) !== null) {
    snippets.push({
      index: sMatch.index,
      text: stripTags(sMatch[1] ?? "")
    });
  }

  let lMatch: RegExpExecArray | null;
  while ((lMatch = linkRe.exec(html)) !== null) {
    const url = unwrapDdgHref(lMatch[1] ?? "");
    const title = stripTags(lMatch[2] ?? "");
    if (!title || !url || seen.has(url)) continue;
    seen.add(url);

    const nextSnippet = snippets.find(
      (s) => s.index > lMatch!.index && s.index - lMatch!.index < 4_000
    );
    const snippet = nextSnippet?.text ?? "";
    const siteName = siteNameFromUrl(url);
    hits.push({
      title,
      url,
      snippet,
      summary: snippet,
      ...(siteName ? { siteName } : {})
    });
    if (hits.length >= maxCount) break;
  }
  return hits;
}

function isBlockedIpAddress(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    return isBlockedIpAddress(lower.slice(7));
  }
  const version = isIP(lower);
  if (version === 4) {
    const parts = lower.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) {
      return true;
    }
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (lower === "::" || lower === "::1") return true;
    if (/^(?:fc|fd|fe[89ab])/iu.test(lower)) return true;
    return false;
  }
  return true;
}

async function assertPublicHttpTarget(href: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    throw new AppError(400, "bad_request", "请提供有效的网页链接。");
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.username ||
    parsed.password
  ) {
    throw new AppError(400, "bad_request", "仅支持公开 HTTP/HTTPS 网页地址。");
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/gu, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new AppError(403, "blocked", "不允许访问内网或本机地址。");
  }
  if (isIP(hostname) !== 0) {
    if (isBlockedIpAddress(hostname)) {
      throw new AppError(403, "blocked", "不允许访问内网或本机地址。");
    }
    return parsed;
  }
  const records = await lookup(hostname, { all: true }).catch(() => []);
  if (records.length === 0) {
    throw new AppError(404, "no_content", "无法解析目标域名。");
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new AppError(403, "blocked", "不允许访问内网或保留地址。");
    }
  }
  return parsed;
}

async function readBoundedText(
  response: Response,
  limitBytes: number
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const remaining = limitBytes - total;
    if (remaining <= 0) {
      await reader.cancel().catch(() => undefined);
      break;
    }
    if (value.byteLength > remaining) {
      chunks.push(value.subarray(0, remaining));
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function extractReadablePage(html: string): {
  title: string;
  content: string;
} {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(html);
  const title = titleMatch?.[1] ? stripTags(titleMatch[1]) : "";
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/gu, " ")
    .replace(
      /<(head|script|style|noscript|svg|iframe|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/giu,
      " "
    )
    .replace(/<(?:br|hr)\s*\/?>/giu, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6]|article|section|blockquote)>/giu, "\n")
    .replace(/<[^>]+>/gu, " ");
  const content = decodeHtmlEntities(cleaned)
    .split(/\r?\n/u)
    .map((line) => line.replace(/[ \t]+/gu, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_FETCH_CHARS);
  return { title, content };
}

function sendRawJson(
  res: ServerResponse,
  status: number,
  payload: unknown
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

export async function runFreeWebSearch(
  query: string,
  count: number,
  fetcher: typeof fetch
): Promise<WebSearchHitDto[]> {
  const headers = {
    "User-Agent": BROWSER_USER_AGENT,
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };

  // DuckDuckGo HTML returns accurate Chinese & English results from cloud IPs
  // without datacenter honeypot mismatches.
  try {
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const ddgRes = await fetcher(ddgUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS)
    });
    if (ddgRes.ok) {
      const html = await readBoundedText(ddgRes, MAX_FETCH_BYTES);
      const hits = parseDuckDuckGoHtml(html, count);
      if (hits.length > 0) return hits;
    }
  } catch {
    // Fall through to Bing RSS backup.
  }

  try {
    const bingUrl = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
    const bingRes = await fetcher(bingUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS)
    });
    if (bingRes.ok) {
      const xml = await readBoundedText(bingRes, MAX_FETCH_BYTES);
      const hits = parseBingRssItems(xml, count);
      if (hits.length > 0) return hits;
    }
  } catch {
    // Both upstreams failed.
  }

  return [];
}

export async function handlePublicWebSearchRoutes(params: {
  readonly req: IncomingMessage;
  readonly res: ServerResponse;
  readonly method: string;
  readonly pathname: string;
  readonly url: URL;
  readonly limiter: SlidingRateLimiter;
  readonly fetcher?: typeof fetch | undefined;
}): Promise<boolean> {
  const { req, res, method, pathname, url, limiter } = params;
  const fetcher = params.fetcher ?? fetch;

  if (
    (method === "POST" || method === "GET") &&
    pathname === "/api/v1/web-search"
  ) {
    limiter.assertAllowed(
      getClientIp(req),
      "免费联网搜索请求过于频繁，请稍后再试。"
    );

    let rawQuery = "";
    let rawCount = DEFAULT_RESULTS;
    if (method === "GET") {
      rawQuery = (
        url.searchParams.get("q") ??
        url.searchParams.get("query") ??
        ""
      ).trim();
      const parsedCount = Number(
        url.searchParams.get("count") ?? DEFAULT_RESULTS
      );
      if (Number.isFinite(parsedCount)) rawCount = parsedCount;
    } else {
      const body = (await readJsonBody(req)) as Record<string, unknown> | null;
      if (body && typeof body === "object") {
        if (typeof body.query === "string") rawQuery = body.query.trim();
        else if (typeof body.q === "string") rawQuery = body.q.trim();
        if (typeof body.count === "number" && Number.isFinite(body.count)) {
          rawCount = body.count;
        }
      }
    }

    if (!rawQuery || [...rawQuery].length > MAX_QUERY_CHARS) {
      throw new AppError(
        400,
        "bad_request",
        "搜索词不能为空且不得超过 400 字。"
      );
    }
    const count = Math.min(Math.max(1, Math.trunc(rawCount)), MAX_RESULTS);
    const results = await runFreeWebSearch(rawQuery, count, fetcher);
    sendRawJson(res, 200, { results });
    return true;
  }

  if (method === "POST" && pathname === "/api/v1/web-fetch") {
    limiter.assertAllowed(
      getClientIp(req),
      "网页正文抓取请求过于频繁，请稍后再试。"
    );
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    const rawUrl =
      body && typeof body === "object" && typeof body.url === "string"
        ? body.url.trim()
        : "";
    if (!rawUrl || rawUrl.length > 8192) {
      throw new AppError(400, "bad_request", "请提供有效的网页链接。");
    }

    const target = params.fetcher
      ? new URL(
          safeHttpUrl(rawUrl) ??
            (() => {
              throw new AppError(400, "bad_request", "请提供有效的网页链接。");
            })()
        )
      : await assertPublicHttpTarget(rawUrl);

    let upstream: Response;
    try {
      upstream = await fetcher(target.href, {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
          "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      });
    } catch {
      throw new AppError(502, "unavailable", "读取目标网页失败，请稍后重试。");
    }

    if (upstream.status === 403) {
      throw new AppError(403, "blocked", "目标网站拒绝读取该页面。");
    }
    if (!upstream.ok) {
      throw new AppError(404, "no_content", "目标网页暂无可读取的正文内容。");
    }

    const contentType = upstream.headers.get("content-type") ?? "";
    const text = await readBoundedText(upstream, MAX_FETCH_BYTES);
    const extracted = /html|xml/iu.test(contentType)
      ? extractReadablePage(text)
      : { title: "", content: text.trim().slice(0, MAX_FETCH_CHARS) };

    if (!extracted.content) {
      throw new AppError(404, "no_content", "目标网页未提取到可用正文内容。");
    }

    sendRawJson(res, 200, {
      title: extracted.title,
      url: target.href,
      content: extracted.content
    });
    return true;
  }

  return false;
}
