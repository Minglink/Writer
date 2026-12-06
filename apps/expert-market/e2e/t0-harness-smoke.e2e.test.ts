// @vitest-environment e2e-client
import { afterEach, describe, expect, it } from "vitest";
import {
  startMarketHarness,
  TEST_API_TOKEN,
  type MarketHarness
} from "./helpers/market-harness";
import {
  createWebUiHarness,
  flushUi,
  nodeText,
  type WebUiHarness
} from "./helpers/web-ui-harness";
import {
  createDesktopMarketEnv,
  mountDesktopExpertMarketPanel,
  type DesktopMarketEnv
} from "./helpers/desktop-harness";

describe("T0 Harness Sanity Smoke", () => {
  let market: MarketHarness | undefined;
  let webUi: WebUiHarness | undefined;
  let desktop: DesktopMarketEnv | undefined;

  afterEach(async () => {
    webUi?.cleanup();
    webUi = undefined;
    desktop?.cleanup();
    desktop = undefined;
    if (market) {
      await market.cleanup();
      market = undefined;
    }
  });

  it("boots ephemeral market server and serves /api/health and /api/v1/site/bootstrap", async () => {
    market = await startMarketHarness({ seedShowcase: true });
    const health = await market.apiJson<{ ok: boolean; service: string }>(
      "/api/health"
    );
    expect(health.status).toBe(200);
    expect(health.payload.data?.ok).toBe(true);

    const boot = await market.apiJson<{
      settings: { siteTitle: string };
      featuredExperts: Array<{ id: string; title: string }>;
    }>("/api/v1/site/bootstrap");
    expect(boot.status).toBe(200);
    expect(boot.payload.data?.settings.siteTitle).toBeTruthy();
    expect(boot.payload.data?.featuredExperts.length).toBeGreaterThan(0);
  });

  it("streams SSE via local Mock LLM and enforces paid-expert 401 baseline", async () => {
    market = await startMarketHarness();
    const creator = await market.registerAndLogin({
      username: "smoke_creator"
    });
    const paid = await market.createExpert(creator.token, {
      title: "烟雾测试付费专家"
    });

    const missingKeySandbox = await market.ssePost(
      `/api/v1/experts/${paid.id}/sandbox`,
      {
        body: {
          upstream: {
            api: "openai-completions",
            baseUrl: market.mockLlm.baseUrl,
            apiKey: TEST_API_TOKEN,
            modelId: "mock-writer-model"
          },
          messages: [{ role: "user", content: "请试笔" }]
        }
      }
    );
    expect(missingKeySandbox.status).toBe(401);

    const keys = await market.mintKeys(creator.token, {
      expertId: paid.id,
      count: 1
    });
    const keyedSandbox = await market.ssePost(
      `/api/v1/experts/${paid.id}/sandbox`,
      {
        body: {
          keyCode: keys[0]!.keyCode,
          deviceId: "dev_smoke_01",
          upstream: {
            api: "openai-completions",
            baseUrl: market.mockLlm.baseUrl,
            apiKey: TEST_API_TOKEN,
            modelId: "mock-writer-model"
          },
          messages: [{ role: "user", content: "请生成一段雨夜打斗。" }]
        }
      }
    );
    expect(keyedSandbox.status).toBe(200);
    expect(keyedSandbox.events.some((e) => e.event === "meta")).toBe(true);
    expect(keyedSandbox.events.some((e) => e.event === "delta")).toBe(true);
    expect(keyedSandbox.events.some((e) => e.event === "done")).toBe(true);
    expect(market.mockLlm.capturedRequests.length).toBe(1);
  });

  it("mounts Web GalleryView against live 127.0.0.1 market server", async () => {
    market = await startMarketHarness({ seedShowcase: true });
    webUi = createWebUiHarness(market.marketUrl);
    const { default: GalleryView } =
      await import("../web/views/GalleryView.vue");
    const mounted = webUi.mountView(GalleryView);
    await flushUi(8, 25);

    const renderedText = nodeText(mounted.root);
    expect(renderedText).toContain("专家市场");
    expect(
      webUi.recordedFetches.some((r) => r.url.includes("/api/v1/experts"))
    ).toBe(true);
  });

  it("boots Desktop ExpertMarketService + Preload IPC + ExpertMarketPanel against live market server", async () => {
    market = await startMarketHarness({ seedShowcase: true });
    desktop = createDesktopMarketEnv(market.marketUrl);

    const snap = await desktop.preloadApi.snapshot();
    expect(snap.configured).toBe(true);
    expect(snap.connected).toBe(true);
    expect(snap.items.length).toBeGreaterThan(0);

    const panel = await mountDesktopExpertMarketPanel({
      writerApi: {
        expertMarket: desktop.preloadApi,
        agentTeams: { list: () => desktop!.teamStore.list() }
      }
    });
    expect(nodeText(panel.root)).toContain("专家市场");
    panel.unmount();
  });
});
