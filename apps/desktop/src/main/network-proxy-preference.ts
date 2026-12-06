import { app, session } from "electron";
import {
  applyNodeHttpProxyEnv,
  captureNodeHttpProxyEnv,
  type CapturedNodeHttpProxyEnv
} from "./disable-node-http-proxy-env";
import {
  applyResolvedSystemProxyToEnv,
  resolveEnvProxyUrl,
  resolveSystemProxyUrl,
  type ResolvedSystemProxyInfo
} from "./system-proxy-resolver";

const capturedProxyEnv: CapturedNodeHttpProxyEnv = captureNodeHttpProxyEnv();
let proxyUpdate = Promise.resolve();
let requestedMode: "system" | "direct" | undefined;
let resolvedProxyInfo: ResolvedSystemProxyInfo = {
  enabled: false,
  mode: "direct",
  source: "direct"
};

const SYSTEM_PROXY_RESOLVE_TIMEOUT_MS = 1_500;

function resolvePacWithTimeout(url: string): Promise<string> {
  const resolver = session.defaultSession?.resolveProxy;
  if (typeof resolver !== "function") {
    return Promise.resolve("DIRECT");
  }
  return new Promise<string>((resolve) => {
    const timer = setTimeout(
      () => resolve("DIRECT"),
      SYSTEM_PROXY_RESOLVE_TIMEOUT_MS
    );
    timer.unref?.();
    void Promise.resolve(resolver.call(session.defaultSession, url))
      .then((pac) => {
        clearTimeout(timer);
        resolve(typeof pac === "string" ? pac : "DIRECT");
      })
      .catch(() => {
        clearTimeout(timer);
        resolve("DIRECT");
      });
  });
}

export function applyNetworkProxyPreference(enabled: boolean): void {
  applyNodeHttpProxyEnv(enabled, capturedProxyEnv);
  if (enabled) {
    const envProxy = resolveEnvProxyUrl(capturedProxyEnv);
    if (envProxy) {
      applyResolvedSystemProxyToEnv(process.env, envProxy, capturedProxyEnv);
    }
    resolvedProxyInfo = {
      enabled: true,
      mode: "system",
      ...(envProxy ? { proxyUrl: envProxy } : {}),
      source: envProxy ? "env" : "direct"
    };
  } else {
    resolvedProxyInfo = {
      enabled: false,
      mode: "direct",
      source: "direct"
    };
  }

  if (!app.isReady()) return;
  const mode = enabled ? "system" : "direct";
  if (requestedMode === mode) return;
  requestedMode = mode;
  const update = proxyUpdate
    .catch(() => undefined)
    .then(async () => {
      await session.defaultSession.setProxy({ mode });
      // Pooled sockets may otherwise keep using the previous proxy configuration.
      await session.defaultSession.closeAllConnections();
      if (mode === "system" && requestedMode === "system") {
        const discovered = await resolveSystemProxyUrl(
          resolvePacWithTimeout,
          capturedProxyEnv
        );
        if (requestedMode === "system") {
          applyResolvedSystemProxyToEnv(
            process.env,
            discovered.proxyUrl,
            capturedProxyEnv
          );
          resolvedProxyInfo = {
            enabled: true,
            mode: "system",
            ...(discovered.proxyUrl ? { proxyUrl: discovered.proxyUrl } : {}),
            source: discovered.source
          };
        }
      }
    });
  proxyUpdate = update;
  void update.catch(() => {
    if (proxyUpdate === update) requestedMode = undefined;
  });
}

export function waitForNetworkProxyPreference(): Promise<void> {
  return proxyUpdate;
}

export function getNetworkProxyStatus(): ResolvedSystemProxyInfo {
  return { ...resolvedProxyInfo };
}
