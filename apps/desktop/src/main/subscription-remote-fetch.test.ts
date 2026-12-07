import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ResolvedSystemProxyInfo } from "./system-proxy-resolver";

const directFetch =
  vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
const proxySessionFetch =
  vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
const proxySessionSetProxy = vi.fn(async (): Promise<void> => undefined);
const proxyStatus = vi.fn<() => ResolvedSystemProxyInfo>(() => ({
  enabled: false,
  mode: "direct",
  source: "direct"
}));

vi.mock("electron", () => ({
  session: {
    fromPartition: vi.fn(() => ({
      setProxy: proxySessionSetProxy,
      fetch: proxySessionFetch
    }))
  }
}));
vi.mock("./electron-remote-fetch", () => ({
  electronRemoteFetch: (input: string, init?: RequestInit) =>
    directFetch(input, init)
}));
vi.mock("./network-proxy-preference", () => ({
  getNetworkProxyStatus: () => proxyStatus()
}));

const { subscriptionRemoteFetch, resetSubscriptionProxySessionForTests } =
  await import("./subscription-remote-fetch");

beforeEach(() => {
  vi.clearAllMocks();
  resetSubscriptionProxySessionForTests();
  proxyStatus.mockReturnValue({
    enabled: false,
    mode: "direct",
    source: "direct"
  });
});

describe("subscriptionRemoteFetch", () => {
  it("falls back to a system-proxy Chromium session when direct mode fails on an external HTTPS endpoint", async () => {
    directFetch.mockRejectedValueOnce(new TypeError("fetch failed"));
    proxySessionFetch.mockResolvedValueOnce(
      new Response("proxied-ok", { status: 200 })
    );

    const res = await subscriptionRemoteFetch(
      "https://oauth2.googleapis.com/token",
      { method: "POST" }
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("proxied-ok");
    expect(proxySessionSetProxy).toHaveBeenCalledWith({ mode: "system" });
    expect(proxySessionFetch).toHaveBeenCalledWith(
      "https://oauth2.googleapis.com/token",
      expect.objectContaining({ method: "POST", credentials: "omit" })
    );
  });

  it("does not retry through system proxy when system proxy mode is already active or request was aborted", async () => {
    proxyStatus.mockReturnValue({
      enabled: true,
      mode: "system",
      source: "system-pac"
    });
    directFetch.mockRejectedValueOnce(new TypeError("upstream unreachable"));

    await expect(
      subscriptionRemoteFetch("https://oauth2.googleapis.com/token")
    ).rejects.toThrow("upstream unreachable");
    expect(proxySessionFetch).not.toHaveBeenCalled();
  });
});
