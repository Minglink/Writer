import { session } from "electron";
import { electronRemoteFetch } from "./electron-remote-fetch";
import { getNetworkProxyStatus } from "./network-proxy-preference";

const SUBSCRIPTION_SYSTEM_PROXY_PARTITION = "subscription-system-proxy";

interface ProxyCapableSession {
  setProxy(config: { mode: "system" }): Promise<void>;
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

let proxySessionPromise: Promise<ProxyCapableSession> | undefined;

function isExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]";
  } catch {
    return false;
  }
}

function getSystemProxySession(): Promise<ProxyCapableSession> {
  if (!proxySessionPromise) {
    proxySessionPromise = (async () => {
      const target = session.fromPartition(
        SUBSCRIPTION_SYSTEM_PROXY_PARTITION
      ) as unknown as ProxyCapableSession;
      await target.setProxy({ mode: "system" });
      return target;
    })().catch((error: unknown) => {
      proxySessionPromise = undefined;
      throw error;
    });
  }
  return proxySessionPromise;
}

export function resetSubscriptionProxySessionForTests(): void {
  proxySessionPromise = undefined;
}

export async function subscriptionRemoteFetch(
  input: string,
  init?: RequestInit
): Promise<Response> {
  const sanitizedInit: RequestInit = {
    ...init,
    credentials: "omit"
  };
  try {
    return await electronRemoteFetch(input, sanitizedInit);
  } catch (error) {
    if (
      init?.signal?.aborted ||
      getNetworkProxyStatus().enabled ||
      !isExternalHttpsUrl(input)
    ) {
      throw error;
    }
    const proxySession = await getSystemProxySession();
    return proxySession.fetch(input, sanitizedInit);
  }
}
