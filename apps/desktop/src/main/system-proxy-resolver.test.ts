import { describe, expect, it } from "vitest";
import {
  applyResolvedSystemProxyToEnv,
  parsePacProxyUrl,
  resolveEnvProxyUrl,
  resolveSystemProxyUrl
} from "./system-proxy-resolver";

describe("system-proxy-resolver", () => {
  it("parses HTTP, HTTPS, and SOCKS PAC directives while ignoring DIRECT", () => {
    expect(parsePacProxyUrl("DIRECT")).toBeUndefined();
    expect(parsePacProxyUrl("PROXY 127.0.0.1:7890; DIRECT")).toBe(
      "http://127.0.0.1:7890"
    );
    expect(parsePacProxyUrl("HTTPS proxy.example.test:8443")).toBe(
      "https://proxy.example.test:8443"
    );
    expect(parsePacProxyUrl("SOCKS5 127.0.0.1:10808; DIRECT")).toBe(
      "socks5h://127.0.0.1:10808"
    );
    expect(parsePacProxyUrl("DIRECT; PROXY 127.0.0.1:7890")).toBeUndefined();
  });

  it("prefers explicit environment proxy variables over PAC resolution", async () => {
    const resolved = await resolveSystemProxyUrl(
      async () => "PROXY 127.0.0.1:7890",
      { HTTPS_PROXY: "http://127.0.0.1:9999" }
    );
    expect(resolved).toEqual({
      proxyUrl: "http://127.0.0.1:9999",
      source: "env"
    });
  });

  it("falls back to PAC resolution across probe URLs when env vars are absent", async () => {
    const resolved = await resolveSystemProxyUrl(
      async (url) =>
        url.includes("accounts.google.com")
          ? "PROXY 127.0.0.1:7897; DIRECT"
          : "DIRECT",
      {}
    );
    expect(resolved).toEqual({
      proxyUrl: "http://127.0.0.1:7897",
      source: "system-pac"
    });
  });

  it("injects HTTP proxy + NODE_USE_ENV_PROXY + loopback NO_PROXY into env for utility workers", () => {
    const env: NodeJS.ProcessEnv = { NO_PROXY: "internal.example.test" };
    applyResolvedSystemProxyToEnv(env, "http://127.0.0.1:7890", {});
    expect(env.HTTPS_PROXY).toBe("http://127.0.0.1:7890");
    expect(env.HTTP_PROXY).toBe("http://127.0.0.1:7890");
    expect(env.ALL_PROXY).toBe("http://127.0.0.1:7890");
    expect(env.NODE_USE_ENV_PROXY).toBe("1");
    expect(env.NO_PROXY).toBe("internal.example.test,localhost,127.0.0.1,::1");
  });

  it("does not assign HTTPS_PROXY for SOCKS proxies so undici stays safe", () => {
    const env: NodeJS.ProcessEnv = {};
    applyResolvedSystemProxyToEnv(env, "socks5h://127.0.0.1:10808", {});
    expect(env.HTTPS_PROXY).toBeUndefined();
    expect(env.ALL_PROXY).toBe("socks5h://127.0.0.1:10808");
    expect(env.SOCKS_PROXY).toBe("socks5h://127.0.0.1:10808");
    expect(resolveEnvProxyUrl(env)).toBe("socks5h://127.0.0.1:10808");
  });
});
