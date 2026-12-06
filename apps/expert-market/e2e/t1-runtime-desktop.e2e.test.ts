// @vitest-environment e2e-client
import { Buffer } from "node:buffer";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildProviderRuntime,
  buildWorkspaceProviderRuntimes
} from "@writer/agent-runtime/provider-runtime";
import {
  ExpertMarketSnapshotSchema,
  type AgentProviderRuntimeConfig,
  type ExpertMarketDetail,
  type ExpertMarketListFilter,
  type ExpertMarketSummary
} from "@writer/contracts";
import { resolveExpertMarketCopy } from "../../desktop/src/renderer/src/components/expert-market/expertMarketCopy";
import { activeCloudExpert } from "../../desktop/src/renderer/src/stores/activeCloudExpert";
import {
  createDesktopMarketEnv,
  mountDesktopExpertMarketPanel,
  type DesktopMarketEnv,
  type DesktopRendererWriterDouble
} from "./helpers/desktop-harness";
import { TEST_API_TOKEN } from "./helpers/market-harness";
import {
  clickNode,
  findByClass,
  findButtonByText,
  flushUi,
  nodeText
} from "./helpers/web-ui-harness";

interface CapturedPiRequest {
  readonly url: string;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly body: Record<string, unknown>;
}

async function startCaptureGatewayServer(
  handler: (
    req: CapturedPiRequest,
    res: import("node:http").ServerResponse
  ) => void
): Promise<{
  baseUrl: string;
  captured: CapturedPiRequest[];
  close: () => Promise<void>;
}> {
  const captured: CapturedPiRequest[] = [];
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    const body = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const record: CapturedPiRequest = {
      url: req.url ?? "/",
      headers: { ...req.headers },
      body
    };
    captured.push(record);
    handler(record, res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    captured,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      })
  };
}

function makePiDoneAssistantMsg(text: string) {
  return {
    role: "assistant",
    api: "openai-completions",
    provider: "custom",
    model: "mock-model",
    timestamp: Date.now(),
    stopReason: "stop",
    content: [{ type: "text", text }],
    usage: {
      input: 10,
      output: 12,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 22,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }
    }
  };
}

function makeBaseRuntimeConfig(
  upstreamUrl: string,
  cloudExpert?: AgentProviderRuntimeConfig["cloudExpert"]
): AgentProviderRuntimeConfig {
  return {
    id: "rt_e2e_1",
    label: "E2E Runtime",
    provider: "custom",
    modelId: "mock-model",
    api: "openai-completions",
    baseUrl: `${upstreamUrl}/v1`,
    apiKey: TEST_API_TOKEN,
    reasoning: false,
    defaultThinkingLevel: "off",
    thinkingLevelOptions: ["low", "medium"],
    temperatureOptions: [0.1, 0.7, 1],
    contextWindow: 32_768,
    maxTokens: 4_096,
    ...(cloudExpert ? { cloudExpert } : {})
  };
}

function makeFreeSummary(
  overrides: Partial<ExpertMarketSummary> = {}
): ExpertMarketSummary {
  return {
    id: "exp_free_1",
    slug: "free-opening-hook",
    title: "开源黄金三章破局师",
    tagline: "聚焦前三章冲突起势",
    overview: "提取自 permissive 开源小说技法仓库，无需卡密即可直接使用。",
    workspaceType: "long-male",
    stageTag: "opening-hook",
    tags: ["开源", "黄金三章"],
    authorId: "usr_oss_curator",
    authorName: "开源馆藏",
    authorUsername: "oss_curator",
    recommendedTemperature: 0.7,
    recommendedThinking: "medium",
    antiExtractEnabled: false,
    isFree: true,
    sourceRepoUrl: "https://github.com/example-org/novel-skills",
    sourceLicense: "MIT",
    sourceAuthor: "Alice Writer",
    sourceFileUrl:
      "https://github.com/example-org/novel-skills/blob/main/skills/hook.md",
    isFeatured: true,
    version: 1,
    activationCount: 0,
    runCount: 18,
    hasSampleComparison: true,
    updatedAt: "2026-12-04T00:00:00.000Z",
    ...overrides
  };
}

function makePaidSummary(
  overrides: Partial<ExpertMarketSummary> = {}
): ExpertMarketSummary {
  return {
    id: "exp_paid_1",
    slug: "paid-continuity-pro",
    title: "付费连续性审校官",
    tagline: "长篇伏笔与数值强校验",
    overview: "需要绑定 WEXP 卡密方可启用。",
    workspaceType: "long-male",
    stageTag: "continuity-audit",
    tags: ["付费", "审校"],
    authorId: "usr_paid_author",
    authorName: "付费主理人",
    authorUsername: "paid_author",
    recommendedTemperature: 0.3,
    recommendedThinking: "high",
    antiExtractEnabled: true,
    isFree: false,
    sourceRepoUrl: "",
    sourceLicense: "",
    sourceAuthor: "",
    sourceFileUrl: "",
    isFeatured: false,
    version: 1,
    activationCount: 4,
    runCount: 30,
    hasSampleComparison: false,
    updatedAt: "2026-12-04T00:00:00.000Z",
    ...overrides
  };
}

describe("Tier 1: F5 Agent Runtime & F6 Desktop Main/Renderer", () => {
  const closers: Array<() => Promise<void> | void> = [];
  let desktopEnv: DesktopMarketEnv | undefined;

  afterEach(async () => {
    desktopEnv?.cleanup();
    desktopEnv = undefined;
    activeCloudExpert.value = null;
    while (closers.length > 0) {
      await closers.pop()?.();
    }
  });

  describe("F5: Agent Runtime Optional Key Header", () => {
    it("T1-F5-01: keyless free expert omits X-Expert-Key header and keyCode body field", async () => {
      const gw = await startCaptureGatewayServer((_req, res) => {
        const msg = makePiDoneAssistantMsg("无密开篇生成成功。");
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8"
        });
        res.write(
          `event: pi\ndata: ${JSON.stringify({ type: "start", partial: msg })}\n\n`
        );
        res.write(
          `event: pi\ndata: ${JSON.stringify({
            type: "text_delta",
            contentIndex: 0,
            delta: "无密开篇生成成功。",
            partial: msg
          })}\n\n`
        );
        res.write(
          `event: pi\ndata: ${JSON.stringify({ type: "done", reason: "stop", message: msg })}\n\n`
        );
        res.end();
      });
      closers.push(gw.close);

      const cfg = makeBaseRuntimeConfig(gw.baseUrl, {
        baseUrl: gw.baseUrl,
        expertId: "exp_free_1",
        expertTitle: "Free Hook",
        deviceId: "wdev_test_01",
        isFree: true
      });
      const { model, streamFn } = buildProviderRuntime(cfg, 0.7, "off");
      const stream = await streamFn(model, {
        systemPrompt: "系统规则",
        messages: [{ role: "user", content: "写开篇", timestamp: Date.now() }]
      });

      const events: Array<{ type: string }> = [];
      for await (const ev of stream) {
        events.push(ev);
      }

      expect(gw.captured).toHaveLength(1);
      expect(gw.captured[0]!.headers["x-expert-key"]).toBeUndefined();
      expect("keyCode" in gw.captured[0]!.body).toBe(false);
      expect(events.some((e) => e.type === "text_delta")).toBe(true);
      expect(events.some((e) => e.type === "done")).toBe(true);
    });

    it("T1-F5-02: whitespace-only keyCode is treated as keyless and omitted", async () => {
      const gw = await startCaptureGatewayServer((_req, res) => {
        const msg = makePiDoneAssistantMsg("空白卡密忽略成功。");
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8"
        });
        res.write(
          `event: pi\ndata: ${JSON.stringify({ type: "done", reason: "stop", message: msg })}\n\n`
        );
        res.end();
      });
      closers.push(gw.close);

      const cfg = makeBaseRuntimeConfig(gw.baseUrl, {
        baseUrl: gw.baseUrl,
        expertId: "exp_free_ws",
        expertTitle: "Free Whitespace",
        keyCode: "   ",
        deviceId: "wdev_test_02",
        isFree: true
      });
      const { model, streamFn } = buildProviderRuntime(cfg, 0.7, "off");
      const stream = await streamFn(model, {
        messages: [{ role: "user", content: "测试", timestamp: Date.now() }]
      });
      for await (const _ev of stream) {
        // Drain stream.
      }

      expect(gw.captured[0]!.headers["x-expert-key"]).toBeUndefined();
      expect("keyCode" in gw.captured[0]!.body).toBe(false);
    });

    it("T1-F5-03: paid expert still attaches X-Expert-Key header and keyCode body field", async () => {
      const gw = await startCaptureGatewayServer((_req, res) => {
        const msg = makePiDoneAssistantMsg("付费校验通过。");
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8"
        });
        res.write(
          `event: pi\ndata: ${JSON.stringify({ type: "done", reason: "stop", message: msg })}\n\n`
        );
        res.end();
      });
      closers.push(gw.close);

      const cfg = makeBaseRuntimeConfig(gw.baseUrl, {
        baseUrl: gw.baseUrl,
        expertId: "exp_paid_1",
        expertTitle: "Paid Pro",
        keyCode: "WEXP-TEST-1111-2222",
        deviceId: "wdev_test_03",
        isFree: false
      });
      const { model, streamFn } = buildProviderRuntime(cfg, 0.7, "off");
      const stream = await streamFn(model, {
        messages: [{ role: "user", content: "测试", timestamp: Date.now() }]
      });
      for await (const _ev of stream) {
        // Drain stream.
      }

      expect(gw.captured[0]!.headers["x-expert-key"]).toBe(
        "WEXP-TEST-1111-2222"
      );
      expect(gw.captured[0]!.body.keyCode).toBe("WEXP-TEST-1111-2222");
    });

    it("T1-F5-04: HTTP 401 from gateway emits structured error event with status code", async () => {
      const gw = await startCaptureGatewayServer((_req, res) => {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: {
              code: "missing_expert_key",
              message: "调用该云端创作专家需要提供有效的专家卡密。"
            }
          })
        );
      });
      closers.push(gw.close);

      const cfg = makeBaseRuntimeConfig(gw.baseUrl, {
        baseUrl: gw.baseUrl,
        expertId: "exp_paid_missing",
        expertTitle: "Paid Missing",
        deviceId: "wdev_test_04"
      });
      const { model, streamFn } = buildProviderRuntime(cfg, 0.7, "off");
      const stream = await streamFn(model, {
        messages: [{ role: "user", content: "测试", timestamp: Date.now() }]
      });

      const events: Array<{
        type: string;
        reason?: string;
        error?: { stopReason?: string; errorMessage?: string };
      }> = [];
      for await (const ev of stream) {
        events.push(ev as never);
      }

      const errEvent = events.find((e) => e.type === "error");
      expect(errEvent).toBeDefined();
      expect(errEvent?.reason).toBe("error");
      expect(errEvent?.error?.stopReason).toBe("error");
      expect(errEvent?.error?.errorMessage).toContain("401");
    });

    it("T1-F5-05: handles premature SSE socket close and caller AbortSignal cleanly", async () => {
      let mode: "premature" | "hang" = "premature";
      const gw = await startCaptureGatewayServer((_req, res) => {
        if (mode === "premature") {
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.flushHeaders();
          res.write(
            `event: pi\ndata: ${JSON.stringify({
              type: "start",
              partial: makePiDoneAssistantMsg("")
            })}\n\n`
          );
          globalThis.setTimeout(() => {
            res.end();
          }, 15);
          return;
        }
        res.writeHead(200, { "Content-Type": "text/event-stream" });
      });
      closers.push(gw.close);

      const cfg = makeBaseRuntimeConfig(gw.baseUrl, {
        baseUrl: gw.baseUrl,
        expertId: "exp_free_err",
        expertTitle: "Free Err",
        deviceId: "wdev_test_05",
        isFree: true
      });
      const { model, streamFn } = buildProviderRuntime(cfg, 0.7, "off");

      const streamA = await streamFn(model, {
        messages: [{ role: "user", content: "测试中断", timestamp: Date.now() }]
      });
      const eventsA: Array<{
        type: string;
        error?: { errorMessage?: string };
      }> = [];
      for await (const ev of streamA) {
        eventsA.push(ev as never);
      }
      expect(
        eventsA.find((e) => e.type === "error")?.error?.errorMessage
      ).toContain("云端专家数据流提前中断");

      mode = "hang";
      const ac = new AbortController();
      const streamB = await streamFn(
        model,
        {
          messages: [
            { role: "user", content: "测试取消", timestamp: Date.now() }
          ]
        },
        { signal: ac.signal }
      );
      ac.abort();
      const eventsB: Array<{
        type: string;
        reason?: string;
        error?: { stopReason?: string };
      }> = [];
      for await (const ev of streamB) {
        eventsB.push(ev as never);
      }
      const abortErr = eventsB.find((e) => e.type === "error");
      expect(abortErr?.reason).toBe("aborted");
      expect(abortErr?.error?.stopReason).toBe("aborted");
    });

    it("T1-F5-06: buildWorkspaceProviderRuntimes keeps keyless cloudExpert on streamFn and strips it on spawnStreamFn", async () => {
      const gw = await startCaptureGatewayServer((req, res) => {
        if (req.url.includes("/pi-stream")) {
          const msg = makePiDoneAssistantMsg("主会话走云端");
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          res.write(
            `event: pi\ndata: ${JSON.stringify({ type: "done", reason: "stop", message: msg })}\n\n`
          );
          res.end();
          return;
        }
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(
          `data: ${JSON.stringify({
            id: "chatcmpl_spawn",
            object: "chat.completion.chunk",
            choices: [
              {
                index: 0,
                delta: { content: "子代理直连" },
                finish_reason: "stop"
              }
            ]
          })}\n\n`
        );
        res.write("data: [DONE]\n\n");
        res.end();
      });
      closers.push(gw.close);

      const cfg = makeBaseRuntimeConfig(gw.baseUrl, {
        baseUrl: gw.baseUrl,
        expertId: "exp_free_ws_rt",
        expertTitle: "Free Workspace",
        deviceId: "wdev_test_06",
        isFree: true
      });
      const { model, streamFn, spawnStreamFn } = buildWorkspaceProviderRuntimes(
        cfg,
        0.7,
        "off"
      );

      for await (const _ev of await streamFn(model, {
        messages: [{ role: "user", content: "主Turn", timestamp: Date.now() }]
      })) {
        // Drain.
      }
      for await (const _ev of await spawnStreamFn(model, {
        messages: [{ role: "user", content: "子Turn", timestamp: Date.now() }]
      })) {
        // Drain.
      }

      expect(gw.captured).toHaveLength(2);
      expect(gw.captured[0]!.url).toContain(
        "/api/v1/client/experts/exp_free_ws_rt/pi-stream"
      );
      expect(gw.captured[0]!.headers["x-expert-key"]).toBeUndefined();
      expect(gw.captured[1]!.url).toContain("/v1/chat/completions");
    });
  });

  describe("F6-Main: Desktop ExpertMarketService Keyless Free Support", () => {
    async function startDoubleMarketServer() {
      const seenQueries: string[] = [];
      let unlockedOnlyPaid = false;
      let unlockedPaidStatus: "active" | "revoked" | "expired" = "active";
      const freeItem = makeFreeSummary();
      const paidItem = makePaidSummary();

      const server = createServer(async (req, res) => {
        const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        const rawBody = Buffer.concat(chunks).toString("utf8");
        const body = rawBody.trim()
          ? (JSON.parse(rawBody) as Record<string, unknown>)
          : {};
        if (parsed.pathname === "/api/v1/site/bootstrap") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: {
                settings: {
                  siteTitle: "作家 · 专家市场",
                  announcementText: ""
                },
                featuredExperts: [freeItem]
              }
            })
          );
          return;
        }
        if (parsed.pathname === "/api/v1/experts") {
          seenQueries.push(parsed.search);
          const pricing = parsed.searchParams.get("pricing") ?? "all";
          const items =
            pricing === "free"
              ? [freeItem]
              : pricing === "paid"
                ? [paidItem]
                : [freeItem, paidItem];
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ data: { items } }));
          return;
        }
        if (parsed.pathname === `/api/v1/experts/${freeItem.id}`) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: {
                expert: {
                  ...freeItem,
                  usageGuide: "免费直接使用",
                  sampleBefore: "",
                  sampleAfter: "",
                  contactInfo: "",
                  authorBio: ""
                }
              }
            })
          );
          return;
        }
        if (parsed.pathname === `/api/v1/experts/${paidItem.id}`) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: {
                expert: {
                  ...paidItem,
                  usageGuide: "",
                  sampleBefore: "",
                  sampleAfter: "",
                  contactInfo: "",
                  authorBio: ""
                }
              }
            })
          );
          return;
        }
        if (parsed.pathname === "/api/v1/client/keys/verify") {
          const requestedKey = String(body.keyCode ?? "").toUpperCase();
          if (requestedKey.includes("REVOKED")) {
            res.writeHead(403, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                error: {
                  code: "license_revoked",
                  message: "该卡密已被停用。"
                }
              })
            );
            return;
          }
          if (requestedKey.includes("EXPIRED")) {
            res.writeHead(403, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                error: {
                  code: "license_expired",
                  message: "该卡密已过期。"
                }
              })
            );
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: {
                license: {
                  id: "lic_paid_1",
                  keyCode: "WEXP-PAID-1111-2222",
                  expertId: paidItem.id,
                  expertTitle: paidItem.title,
                  expertSlug: paidItem.slug,
                  workspaceType: paidItem.workspaceType,
                  stageTag: paidItem.stageTag,
                  authorName: paidItem.authorName,
                  planType: "lifetime",
                  durationDays: null,
                  maxDevices: 2,
                  boundDeviceCount: 1,
                  status: "active",
                  activatedAt: "2026-12-01T00:00:00.000Z",
                  expiresAt: null,
                  remainingDays: null,
                  usageCount: 0
                },
                expert: paidItem
              }
            })
          );
          return;
        }
        if (parsed.pathname === "/api/v1/client/experts/unlocked") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              data: {
                items: unlockedOnlyPaid
                  ? [
                      {
                        license: {
                          id: "lic_paid_1",
                          keyCode: "WEXP-PAID-1111-2222",
                          expertId: paidItem.id,
                          expertTitle: paidItem.title,
                          expertSlug: paidItem.slug,
                          workspaceType: paidItem.workspaceType,
                          stageTag: paidItem.stageTag,
                          authorName: paidItem.authorName,
                          planType: "lifetime",
                          durationDays: null,
                          maxDevices: 2,
                          boundDeviceCount: 1,
                          status: unlockedPaidStatus,
                          activatedAt: "2026-12-01T00:00:00.000Z",
                          expiresAt: null,
                          remainingDays: null,
                          usageCount: 1
                        },
                        expert: paidItem
                      }
                    ]
                  : []
              }
            })
          );
          return;
        }
        res.writeHead(404);
        res.end();
      });

      await new Promise<void>((resolve) => {
        server.listen(0, "127.0.0.1", () => resolve());
      });
      const addr = server.address() as AddressInfo;
      const url = `http://127.0.0.1:${addr.port}`;
      closers.push(
        () =>
          new Promise<void>((resolve, reject) => {
            server.close((err) => (err ? reject(err) : resolve()));
          })
      );
      return {
        url,
        seenQueries,
        setUnlockedOnlyPaid: (val: boolean) => {
          unlockedOnlyPaid = val;
        },
        setUnlockedPaidStatus: (val: "active" | "revoked" | "expired") => {
          unlockedPaidStatus = val;
        }
      };
    }

    it("T1-F6M-01: list & snapshot forward pricing filter and preserve isFree + attribution", async () => {
      const double = await startDoubleMarketServer();
      desktopEnv = createDesktopMarketEnv(double.url);

      const freeSnap = await desktopEnv.service.snapshot({ pricing: "free" });
      expect(double.seenQueries.some((q) => q.includes("pricing=free"))).toBe(
        true
      );
      expect(freeSnap.items).toHaveLength(1);
      expect(freeSnap.items[0]!.isFree).toBe(true);
      expect(freeSnap.items[0]!.sourceLicense).toBe("MIT");
      expect(freeSnap.items[0]!.sourceAuthor).toBe("Alice Writer");

      const allItems = await desktopEnv.service.list();
      expect(allItems).toHaveLength(2);
    });

    it("T1-F6M-02: setActiveExpert works for free expert with empty vault and persists across restart", async () => {
      const double = await startDoubleMarketServer();
      desktopEnv = createDesktopMarketEnv(double.url);

      const snap = await desktopEnv.service.setActiveExpert("exp_free_1");
      expect(snap.activeExpert).toMatchObject({
        expertId: "exp_free_1",
        isFree: true
      });
      expect(snap.vaultItems).toHaveLength(0);

      const vaultRaw = await readFile(
        join(desktopEnv.userDataDir, "config", "expert-market-vault.json"),
        "utf8"
      );
      expect(vaultRaw).not.toContain("WEXP-");

      const restarted = desktopEnv.recreateService();
      const ref = await restarted.getActiveExpertRef();
      expect(ref?.expertId).toBe("exp_free_1");
      expect(ref?.isFree).toBe(true);

      const gw = await restarted.resolveActiveSessionGateway();
      expect(gw).toBeDefined();
      expect(gw?.expertId).toBe("exp_free_1");
      expect(gw?.keyCode).toBeUndefined();
      expect(gw?.isFree).toBe(true);
    });

    it("T1-F6M-03: rejects paid expert without/with revoked/expired key, returns undefined gateway, and handles removeKey", async () => {
      const double = await startDoubleMarketServer();
      let nowMs = Date.parse("2026-12-04T00:00:00.000Z");
      desktopEnv = createDesktopMarketEnv(double.url, { now: () => nowMs });
      const beforeTeams = await desktopEnv.teamStore.list();

      await expect(
        desktopEnv.service.setActiveExpert("exp_paid_1")
      ).rejects.toThrow(/卡密/u);
      await expect(
        desktopEnv.service.mountToTeam({ expertId: "exp_paid_1" })
      ).rejects.toThrow(/卡密/u);
      expect(
        await desktopEnv.service.resolveGatewayForExpert("exp_paid_1")
      ).toBeUndefined();

      await expect(
        desktopEnv.service.addKey({ keyCode: "WEXP-REVOKED-1111" })
      ).rejects.toThrow(/停用/u);
      await expect(
        desktopEnv.service.addKey({ keyCode: "WEXP-EXPIRED-1111" })
      ).rejects.toThrow(/过期/u);

      const addedSnap = await desktopEnv.service.addKey({
        keyCode: "WEXP-PAID-1111-2222"
      });
      expect(addedSnap.vaultItems).toHaveLength(1);
      const validGw =
        await desktopEnv.service.resolveGatewayForExpert("exp_paid_1");
      expect(validGw?.keyCode).toBe("WEXP-PAID-1111-2222");

      await desktopEnv.service.setActiveExpert("exp_paid_1");
      const removedSnap = await desktopEnv.service.removeKey(
        addedSnap.vaultItems[0]!.id
      );
      expect(removedSnap.vaultItems).toHaveLength(0);
      expect(removedSnap.activeExpert).toBeNull();
      expect(await desktopEnv.service.getActiveExpertRef()).toBeUndefined();
      expect(
        await desktopEnv.service.resolveGatewayForExpert("exp_paid_1")
      ).toBeUndefined();
      await expect(
        desktopEnv.service.setActiveExpert("exp_paid_1")
      ).rejects.toThrow(/卡密/u);

      await desktopEnv.service.addKey({ keyCode: "WEXP-PAID-1111-2222" });
      double.setUnlockedOnlyPaid(true);
      for (const badStatus of ["revoked", "expired"] as const) {
        double.setUnlockedPaidStatus(badStatus);
        nowMs += 120_000;
        await desktopEnv.service.snapshot();
        expect(
          await desktopEnv.service.resolveGatewayForExpert("exp_paid_1")
        ).toBeUndefined();
        await expect(
          desktopEnv.service.setActiveExpert("exp_paid_1")
        ).rejects.toThrow(/卡密/u);
        await expect(
          desktopEnv.service.mountToTeam({ expertId: "exp_paid_1" })
        ).rejects.toThrow(/卡密/u);
      }

      const afterTeams = await desktopEnv.teamStore.list();
      expect(afterTeams.teams.length).toBe(beforeTeams.teams.length);
    });

    it("T1-F6M-04: mountToTeam mounts free expert keyless, disables overlapping starter, and enables team", async () => {
      const double = await startDoubleMarketServer();
      desktopEnv = createDesktopMarketEnv(double.url);

      const res = await desktopEnv.service.mountToTeam({
        expertId: "exp_free_1"
      });
      expect(res.subagentId).toBe("cloud_free-opening-hook");

      const catalog = await desktopEnv.teamStore.list();
      const targetTeam = catalog.teams.find((t) => t.id === res.teamId);
      expect(targetTeam).toBeDefined();
      const group = targetTeam!.settings.teams[0]!;
      const mounted = group.subagents.find((s) => s.id === res.subagentId);
      expect(mounted?.cloudExpert).toMatchObject({
        expertId: "exp_free_1",
        isFree: true
      });
      const starterChapter = group.subagents.find(
        (s) => s.id === "chapter_craftsman"
      );
      expect(starterChapter?.enabled).toBe(false);
    });

    it("T1-F6M-05: resolveGatewayForExpert returns keyless CloudExpertGatewayRuntimeConfig for free expert", async () => {
      const double = await startDoubleMarketServer();
      desktopEnv = createDesktopMarketEnv(double.url);

      await desktopEnv.service.mountToTeam({ expertId: "exp_free_1" });
      const gw = await desktopEnv.service.resolveGatewayForExpert("exp_free_1");
      expect(gw).toBeDefined();
      expect(gw?.expertId).toBe("exp_free_1");
      expect(gw?.isFree).toBe(true);
      expect(gw?.keyCode).toBeUndefined();
      expect(gw?.baseUrl).toBe(double.url);
    });

    it("T1-F6M-06: syncVaultIfNeeded does not clear active free expert when paid vault syncs", async () => {
      const double = await startDoubleMarketServer();
      double.setUnlockedOnlyPaid(true);
      let nowMs = Date.parse("2026-12-04T00:00:00.000Z");
      desktopEnv = createDesktopMarketEnv(double.url, { now: () => nowMs });

      await desktopEnv.service.addKey({ keyCode: "WEXP-PAID-1111-2222" });
      await desktopEnv.service.setActiveExpert("exp_free_1");

      nowMs += 120_000;
      const snap = await desktopEnv.service.snapshot();
      expect(snap.activeExpert?.expertId).toBe("exp_free_1");
      expect((await desktopEnv.service.getActiveExpertRef())?.expertId).toBe(
        "exp_free_1"
      );
    });
  });

  describe("F6-Renderer: ExpertMarketPanel.vue & expertMarketCopy.ts", () => {
    function makeWriterDouble(options: { english?: boolean } = {}): {
      api: DesktopRendererWriterDouble;
      calls: {
        listFilters: ExpertMarketListFilter[];
        setActiveIds: Array<string | null>;
        mountIds: string[];
      };
    } {
      const freeItem = options.english
        ? makeFreeSummary({
            title: "Open Opening Hook",
            tagline: "Craft compelling first-chapter tension",
            overview: "Curated permissive open-source writing skill.",
            tags: ["open-source", "hooks"],
            authorName: "OSS Curator"
          })
        : makeFreeSummary();
      const paidItem = options.english
        ? makePaidSummary({
            title: "Pro Continuity Auditor",
            tagline: "Deep continuity verification for long fiction",
            overview: "Requires a valid WEXP license key.",
            tags: ["paid", "audit"],
            authorName: "Pro Studio"
          })
        : makePaidSummary();
      let activeExpert: ExpertMarketSnapshot["activeExpert"] = null;
      const calls = {
        listFilters: [] as ExpertMarketListFilter[],
        setActiveIds: [] as Array<string | null>,
        mountIds: [] as string[]
      };
      const buildSnapshot = (
        items: ExpertMarketSummary[]
      ): ExpertMarketSnapshot =>
        ExpertMarketSnapshotSchema.parse({
          configured: true,
          connected: true,
          latencyMs: 12,
          siteTitle: options.english
            ? "Writer Expert Market"
            : "作家 · 专家市场",
          announcementText: "",
          activeExpert,
          vaultItems: [],
          items
        });

      const filterItems = (f: ExpertMarketListFilter = {}) => {
        if (f.pricing === "free") return [freeItem];
        if (f.pricing === "paid") return [paidItem];
        return [freeItem, paidItem];
      };

      const api: DesktopRendererWriterDouble = {
        expertMarket: {
          snapshot: async (f = {}) => buildSnapshot(filterItems(f)),
          list: async (f = {}) => {
            calls.listFilters.push(f);
            return filterItems(f);
          },
          detail: async (idOrSlug) => {
            const base =
              idOrSlug === paidItem.id || idOrSlug === paidItem.slug
                ? paidItem
                : freeItem;
            return {
              ...base,
              usageGuide: options.english
                ? "Paste your chapter outline."
                : "输入梗概即可",
              sampleBefore: "",
              sampleAfter: "",
              contactInfo: "",
              authorBio: ""
            } satisfies ExpertMarketDetail;
          },
          inspectKey: async () => {
            throw new Error("Unused");
          },
          addKey: async () => buildSnapshot([freeItem, paidItem]),
          removeKey: async () => buildSnapshot([freeItem, paidItem]),
          setActiveExpert: async (expertId) => {
            calls.setActiveIds.push(expertId);
            activeExpert = expertId
              ? {
                  expertId,
                  expertTitle: freeItem.title,
                  workspaceType: freeItem.workspaceType,
                  stageTag: freeItem.stageTag,
                  isFree: true
                }
              : null;
            return buildSnapshot([freeItem, paidItem]);
          },
          mountToTeam: async (input) => {
            calls.mountIds.push(input.expertId);
            return {
              teamId: "starter_long",
              teamName: "长篇通用团队",
              subagentId: "cloud_free-opening-hook",
              subagentName: `云端·${freeItem.title}`
            };
          }
        },
        agentTeams: {
          list: async () =>
            ({
              activeBookTeamIds: {},
              enabledTeamIds: {},
              teams: [],
              builtinSubagents: {
                skill: { enabled: true, description: "" },
                material: { enabled: true, description: "" },
                team: { enabled: true, description: "" }
              }
            }) as never
        }
      };
      return { api, calls };
    }

    it("T1-F6R-01: renders free badge and open-source attribution on free card, lockedBadge on paid card", async () => {
      const { api } = makeWriterDouble();
      const panel = await mountDesktopExpertMarketPanel({ writerApi: api });
      closers.push(panel.unmount);

      const cards = findByClass(panel.root, "em-card");
      expect(cards).toHaveLength(2);
      const freeCard = cards.find((c) =>
        nodeText(c).includes("开源黄金三章破局师")
      );
      const paidCard = cards.find((c) =>
        nodeText(c).includes("付费连续性审校官")
      );

      const freeText = nodeText(freeCard!);
      expect(freeText).toContain("Alice Writer");
      expect(freeText).toContain("MIT");
      expect(freeText).toMatch(/免费|Free/u);
      expect(freeText).not.toContain("凭卡解锁");
      expect(nodeText(paidCard!)).toContain("凭卡解锁");
    });

    it("T1-F6R-02: free card renders setActiveBtn & mountTeamBtn without vault key; paid card renders bindUnlockBtn", async () => {
      const { api } = makeWriterDouble();
      const panel = await mountDesktopExpertMarketPanel({ writerApi: api });
      closers.push(panel.unmount);

      const cards = findByClass(panel.root, "em-card");
      const freeCard = cards.find((c) =>
        nodeText(c).includes("开源黄金三章破局师")
      )!;
      const paidCard = cards.find((c) =>
        nodeText(c).includes("付费连续性审校官")
      )!;

      expect(findButtonByText(freeCard, "设为当前执笔")).toBeDefined();
      expect(findButtonByText(freeCard, "加入写文团队")).toBeDefined();
      expect(findButtonByText(freeCard, "输入卡密解锁")).toBeUndefined();

      expect(findButtonByText(paidCard, "输入卡密解锁")).toBeDefined();
      expect(findButtonByText(paidCard, "设为当前执笔")).toBeUndefined();
    });

    it("T1-F6R-03: clicking setActiveBtn & mountTeamBtn on free expert calls IPC, updates activeCloudExpert, emits catalogChange", async () => {
      const { api, calls } = makeWriterDouble();
      const panel = await mountDesktopExpertMarketPanel({ writerApi: api });
      closers.push(panel.unmount);

      const freeCard = findByClass(panel.root, "em-card").find((c) =>
        nodeText(c).includes("开源黄金三章破局师")
      )!;
      await clickNode(findButtonByText(freeCard, "设为当前执笔")!);
      await flushUi(5, 15);
      expect(calls.setActiveIds).toEqual(["exp_free_1"]);
      expect(activeCloudExpert.value?.expertId).toBe("exp_free_1");

      await clickNode(findButtonByText(freeCard, "加入写文团队")!);
      await flushUi(5, 15);
      expect(calls.mountIds).toEqual(["exp_free_1"]);
      expect(panel.catalogEvents).toHaveLength(1);
    });

    it("T1-F6R-04: pricing filter pills trigger expertMarket.list({ pricing })", async () => {
      const { api, calls } = makeWriterDouble();
      const panel = await mountDesktopExpertMarketPanel({ writerApi: api });
      closers.push(panel.unmount);

      const freePill =
        findButtonByText(panel.root, "免费开源") ??
        findButtonByText(panel.root, "免费");
      expect(freePill).toBeDefined();
      await clickNode(freePill!);
      await flushUi(5, 15);
      expect(calls.listFilters.at(-1)?.pricing).toBe("free");

      const paidPill =
        findButtonByText(panel.root, "付费卡密") ??
        findButtonByText(panel.root, "付费");
      expect(paidPill).toBeDefined();
      await clickNode(paidPill!);
      await flushUi(5, 15);
      expect(calls.listFilters.at(-1)?.pricing).toBe("paid");
    });

    it("T1-F6R-05: detail modal displays open-source attribution and keyless action buttons when vault is empty", async () => {
      const { api } = makeWriterDouble();
      const panel = await mountDesktopExpertMarketPanel({ writerApi: api });
      closers.push(panel.unmount);

      const freeCard = findByClass(panel.root, "em-card").find((c) =>
        nodeText(c).includes("开源黄金三章破局师")
      )!;
      await clickNode(findButtonByText(freeCard, "详情与样章")!);
      await flushUi(6, 20);

      const modal = findByClass(panel.root, "em-modal-wide")[0];
      expect(modal).toBeDefined();
      const modalText = nodeText(modal!);
      expect(modalText).toContain("Alice Writer");
      expect(modalText).toContain("MIT");
      expect(findButtonByText(modal!, "加入写文团队")).toBeDefined();
      expect(findButtonByText(modal!, "设为当前执笔")).toBeDefined();
    });

    it("T1-F6R-06: en-US and zh-CN copy resolve cleanly without Han leakage in en-US", async () => {
      const enCopy = resolveExpertMarketCopy("en-US");
      const zhCopy = resolveExpertMarketCopy("zh-CN");
      expect(zhCopy.title).toBe("专家市场");
      expect(enCopy.title).toBe("Expert Market");

      const hanRegex = /\p{Script=Han}/u;
      for (const [key, val] of Object.entries(enCopy)) {
        if (typeof val === "string") {
          expect(hanRegex.test(val), `Han char leaked in en-US.${key}`).toBe(
            false
          );
        }
      }

      const { api } = makeWriterDouble({ english: true });
      const panel = await mountDesktopExpertMarketPanel({
        writerApi: api,
        locale: "en-US"
      });
      closers.push(panel.unmount);
      const renderedText = nodeText(panel.root);
      expect(renderedText).toContain("Expert Market");
      expect(
        hanRegex.test(renderedText),
        `Han char leaked in rendered en-US ExpertMarketPanel: ${renderedText}`
      ).toBe(false);
    });
  });
});
