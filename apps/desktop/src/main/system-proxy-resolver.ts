import type { CapturedNodeHttpProxyEnv } from "./disable-node-http-proxy-env";

export const SYSTEM_PROXY_PROBE_URLS = [
  "https://daily-cloudcode-pa.googleapis.com",
  "https://generativelanguage.googleapis.com",
  "https://accounts.google.com",
  "https://api.openai.com",
  "https://api.anthropic.com"
] as const;

const FALLBACK_PROXY_ENV_KEYS = [
  "HTTPS_PROXY",
  "https_proxy",
  "HTTP_PROXY",
  "http_proxy",
  "ALL_PROXY",
  "all_proxy",
  "SOCKS_PROXY",
  "socks_proxy"
] as const;

const LOOPBACK_NO_PROXY_HOSTS = ["localhost", "127.0.0.1", "::1"] as const;

export interface ResolvedSystemProxyInfo {
  enabled: boolean;
  mode: "system" | "direct";
  proxyUrl?: string;
  source: "env" | "system-pac" | "direct";
}

export function parsePacProxyUrl(pac: string): string | undefined {
  for (const directive of pac.split(";")) {
    const [rawType, address, extra] = directive.trim().split(/\s+/u);
    const type = rawType?.toUpperCase();
    if (type === "DIRECT") return undefined;
    if (!address || extra) continue;
    const scheme =
      type === "PROXY" || type === "HTTP"
        ? "http"
        : type === "HTTPS"
          ? "https"
          : type === "SOCKS5" || type === "SOCKS"
            ? "socks5h"
            : type === "SOCKS4"
              ? "socks4a"
              : undefined;
    if (!scheme) continue;
    const candidate = `${scheme}://${address}`;
    try {
      const parsed = new URL(candidate);
      if (
        parsed.hostname &&
        (!parsed.pathname || parsed.pathname === "/") &&
        !parsed.search &&
        !parsed.hash
      ) {
        return candidate;
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

export function resolveEnvProxyUrl(
  env: Record<string, string | undefined> | undefined
): string | undefined {
  if (!env) return undefined;
  const normalized = new Map<string, string>();
  for (const [key, value] of Object.entries(env)) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    const lower = key.toLowerCase();
    if (!normalized.has(lower)) normalized.set(lower, trimmed);
  }
  for (const key of FALLBACK_PROXY_ENV_KEYS) {
    const candidate = env[key]?.trim() || normalized.get(key.toLowerCase());
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.hostname) return candidate;
    } catch {
      continue;
    }
  }
  return undefined;
}

export async function resolveSystemProxyUrl(
  resolvePac: (url: string) => Promise<string>,
  fallbackEnv?: Record<string, string | undefined>
): Promise<{
  proxyUrl?: string;
  source: "env" | "system-pac" | "direct";
}> {
  const envProxy = resolveEnvProxyUrl(fallbackEnv);
  if (envProxy) {
    return { proxyUrl: envProxy, source: "env" };
  }
  const results = await Promise.all(
    SYSTEM_PROXY_PROBE_URLS.map((url) =>
      resolvePac(url).then(parsePacProxyUrl, () => undefined)
    )
  );
  const pacProxy = results.find(Boolean);
  if (pacProxy) {
    return { proxyUrl: pacProxy, source: "system-pac" };
  }
  return { source: "direct" };
}

function mergeLoopbackNoProxy(existing: string | undefined): string {
  const entries = (existing ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const seen = new Set(entries.map((item) => item.toLowerCase()));
  for (const host of LOOPBACK_NO_PROXY_HOSTS) {
    if (!seen.has(host)) {
      entries.push(host);
      seen.add(host);
    }
  }
  return entries.join(",");
}

/**
 * Propagates a discovered OS/PAC proxy into Node/Undici environment variables
 * so forked utility workers (especially `agent-entry`) honor Windows/macOS
 * system proxies such as Clash/V2Ray even without explicit OS env vars.
 */
export function applyResolvedSystemProxyToEnv(
  env: NodeJS.ProcessEnv,
  proxyUrl: string | undefined,
  capturedEnv?: CapturedNodeHttpProxyEnv
): void {
  if (!proxyUrl) return;
  const parsed = new URL(proxyUrl);
  const isHttpLike =
    parsed.protocol === "http:" || parsed.protocol === "https:";
  const hasExplicitHttpEnv = Boolean(
    capturedEnv?.HTTPS_PROXY ||
    capturedEnv?.https_proxy ||
    capturedEnv?.HTTP_PROXY ||
    capturedEnv?.http_proxy
  );

  if (isHttpLike && !hasExplicitHttpEnv) {
    env.HTTPS_PROXY = proxyUrl;
    env.HTTP_PROXY = proxyUrl;
    env.ALL_PROXY = proxyUrl;
    env.NODE_USE_ENV_PROXY = "1";
    env.NO_PROXY = mergeLoopbackNoProxy(env.NO_PROXY ?? env.no_proxy);
    return;
  }

  if (isHttpLike) {
    env.NODE_USE_ENV_PROXY = "1";
    env.NO_PROXY = mergeLoopbackNoProxy(env.NO_PROXY ?? env.no_proxy);
    return;
  }

  // SOCKS proxies are preserved for tools that read ALL_PROXY/SOCKS_PROXY
  // without assigning HTTPS_PROXY (Node's built-in EnvHttpProxyAgent only
  // accepts http/https proxy URLs).
  if (!capturedEnv?.ALL_PROXY && !capturedEnv?.all_proxy) {
    env.ALL_PROXY = proxyUrl;
  }
  if (!capturedEnv?.SOCKS_PROXY && !capturedEnv?.socks_proxy) {
    env.SOCKS_PROXY = proxyUrl;
  }
  env.NO_PROXY = mergeLoopbackNoProxy(env.NO_PROXY ?? env.no_proxy);
}
