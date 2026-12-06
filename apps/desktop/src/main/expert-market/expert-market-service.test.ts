import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  STARTER_LONG_AI_WRITING_TEAM_ID,
  STARTER_SCRIPT_AI_WRITING_TEAM_ID,
  STARTER_SHORT_AI_WRITING_TEAM_ID
} from "@writer/contracts";
import { AgentTeamConfigStore } from "../agent-team-config-store";
import { ExpertMarketService } from "./expert-market-service";

describe("ExpertMarketService", () => {
  let rootDir = "";

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), "writer-expert-market-svc-"));
  });

  afterEach(async () => {
    if (rootDir) {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it("encrypts WEXP keys at rest with safeStorage, preserves lazy activation, and mounts cloud experts into teams", async () => {
    const rawSecretKey = "WEXP-8K3M-9P2Q-4R7V";
    const verifyBodies: Array<Record<string, unknown>> = [];

    const mockStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (val: string) =>
        Buffer.from(`ENC:${Buffer.from(val, "utf8").toString("hex")}`, "utf8"),
      decryptString: (buf: Buffer) => {
        const str = buf.toString("utf8");
        if (!str.startsWith("ENC:")) throw new Error("Invalid ciphertext");
        return Buffer.from(str.slice(4), "hex").toString("utf8");
      }
    };

    const mockFetcher = async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: {
                siteTitle: "作家 · 专家市场",
                announcementText: "测试公告"
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts") {
        return new Response(
          JSON.stringify({
            data: {
              items: [
                {
                  id: "exp_test_1",
                  slug: "golden-opening",
                  title: "黄金三章宗师",
                  tagline: "强追读开局",
                  overview: "专治开篇慢热。",
                  workspaceType: "long-male",
                  stageTag: "opening-hook",
                  tags: ["开局"],
                  authorId: "usr_1",
                  authorName: "官方馆藏",
                  authorUsername: "curator",
                  recommendedTemperature: 0.7,
                  recommendedThinking: "medium",
                  antiExtractEnabled: true,
                  isFeatured: true,
                  version: 1,
                  activationCount: 10,
                  runCount: 88,
                  hasSampleComparison: true,
                  updatedAt: "2026-12-04T00:00:00.000Z"
                }
              ]
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts/exp_test_1") {
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                id: "exp_test_1",
                slug: "golden-opening",
                title: "黄金三章宗师",
                tagline: "强追读开局",
                overview: "专治开篇慢热。",
                workspaceType: "long-male",
                stageTag: "opening-hook",
                tags: ["开局"],
                authorId: "usr_1",
                authorName: "官方馆藏",
                authorUsername: "curator",
                recommendedTemperature: 0.7,
                recommendedThinking: "medium",
                antiExtractEnabled: true,
                isFeatured: true,
                version: 1,
                activationCount: 10,
                runCount: 88,
                hasSampleComparison: true,
                updatedAt: "2026-12-04T00:00:00.000Z",
                usageGuide: "输入前三章粗纲即可。",
                sampleBefore: "旧开篇",
                sampleAfter: "新开篇",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/keys/verify") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >;
        verifyBodies.push(parsed);
        return new Response(
          JSON.stringify({
            data: {
              license: {
                id: "lic_test_1",
                keyCode: rawSecretKey,
                expertId: "exp_test_1",
                expertTitle: "黄金三章宗师",
                expertSlug: "golden-opening",
                workspaceType: "long-male",
                stageTag: "opening-hook",
                authorName: "官方馆藏",
                planType: "days",
                durationDays: 30,
                maxDevices: 2,
                boundDeviceCount: 1,
                status: "unused",
                activatedAt: null,
                expiresAt: null,
                remainingDays: 30,
                usageCount: 0
              },
              expert: { id: "exp_test_1", title: "黄金三章宗师" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/experts/unlocked") {
        return new Response(JSON.stringify({ data: { items: [] } }), {
          status: 200
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const teamStore = new AgentTeamConfigStore(rootDir);
    const service = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage,
      agentTeamConfigStore: teamStore
    });

    const afterAdd = await service.addKey({ keyCode: rawSecretKey });
    expect(verifyBodies[0]?.activateNow).toBe(false);
    expect(afterAdd.vaultItems).toHaveLength(1);
    expect(afterAdd.vaultItems[0]?.keyCodeMasked).toBe("WEXP-8K3M-****-4R7V");

    const diskVaultRaw = await readFile(
      join(rootDir, "config", "expert-market-vault.json"),
      "utf8"
    );
    expect(diskVaultRaw).not.toContain(rawSecretKey);

    await service.setActiveExpert("exp_test_1");
    const activeGateway = await service.resolveActiveSessionGateway();
    expect(activeGateway).toMatchObject({
      baseUrl: "https://market.example.test",
      expertId: "exp_test_1",
      expertTitle: "黄金三章宗师",
      keyCode: rawSecretKey
    });

    const mountRes = await service.mountToTeam({ expertId: "exp_test_1" });
    expect(mountRes.subagentId).toBe("cloud_golden-opening");

    const teams = await teamStore.list();
    const targetTeam = teams.teams.find((t) => t.id === mountRes.teamId);
    const mountedSubagent = targetTeam?.settings.teams[0]?.subagents.find(
      (s) => s.id === "cloud_golden-opening"
    );
    expect(mountedSubagent?.cloudExpert).toEqual({
      expertId: "exp_test_1",
      expertTitle: "黄金三章宗师",
      workspaceType: "long-male",
      stageTag: "opening-hook"
    });
    expect(mountedSubagent?.agentMode).toBe("standard");
    expect(mountedSubagent?.temperature).toBeUndefined();
    const overlappingStarter = targetTeam?.settings.teams[0]?.subagents.find(
      (s) => s.id === "chapter_craftsman"
    );
    expect(overlappingStarter?.enabled).toBe(false);
    expect(await service.getActiveExpertRef()).toMatchObject({
      expertId: "exp_test_1",
      stageTag: "opening-hook"
    });
  });

  it("supports keyless free expert discovery, activation, team mounting, restart persistence, and paid key gating", async () => {
    const requestedUrls: string[] = [];
    let nowMs = Date.parse("2026-12-04T00:00:00.000Z");
    let freeExpertIsFree = true;
    let unlockedReturnPaidOnly = false;

    const freeSummary = {
      id: "exp_free_1",
      slug: "free-opening-hook",
      title: "开源黄金三章破局师",
      tagline: "三章钩子结构",
      overview: "来自 permissive 开源仓库的开篇指南。",
      workspaceType: "long-male",
      stageTag: "opening-hook",
      tags: ["开局", "开源"],
      authorId: "usr_oss",
      authorName: "Alice Writer",
      authorUsername: "alice",
      recommendedTemperature: 0.7,
      recommendedThinking: "medium",
      antiExtractEnabled: false,
      isFeatured: true,
      isFree: freeExpertIsFree,
      sourceRepoUrl: "https://github.com/example-org/open-novel-skills",
      sourceLicense: "MIT",
      sourceAuthor: "Alice Writer",
      sourceFileUrl:
        "https://github.com/example-org/open-novel-skills/blob/main/opening.md",
      version: 1,
      activationCount: 0,
      runCount: 42,
      hasSampleComparison: false,
      updatedAt: "2026-12-04T00:00:00.000Z"
    };

    const paidSummary = {
      id: "exp_paid_1",
      slug: "paid-auditor",
      title: "付费连续性审校官",
      tagline: "防吃书审校",
      overview: "需要卡密解锁。",
      workspaceType: "long-male",
      stageTag: "continuity-audit",
      tags: ["审稿"],
      authorId: "usr_pro",
      authorName: "Pro Studio",
      authorUsername: "pro",
      recommendedTemperature: 0.4,
      recommendedThinking: "high",
      antiExtractEnabled: true,
      isFeatured: false,
      isFree: false,
      sourceRepoUrl: "",
      sourceLicense: "",
      sourceAuthor: "",
      sourceFileUrl: "",
      version: 1,
      activationCount: 12,
      runCount: 99,
      hasSampleComparison: false,
      updatedAt: "2026-12-04T00:00:00.000Z"
    };

    const mockStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (val: string) =>
        Buffer.from(`ENC:${Buffer.from(val, "utf8").toString("hex")}`, "utf8"),
      decryptString: (buf: Buffer) => {
        const str = buf.toString("utf8");
        if (!str.startsWith("ENC:")) throw new Error("Invalid ciphertext");
        return Buffer.from(str.slice(4), "hex").toString("utf8");
      }
    };

    const mockFetcher = async (input: string) => {
      requestedUrls.push(input);
      const url = new URL(input);
      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: { siteTitle: "作家 · 专家市场", announcementText: "" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts") {
        const pricing = url.searchParams.get("pricing");
        const liveFree = { ...freeSummary, isFree: freeExpertIsFree };
        const items =
          pricing === "free"
            ? liveFree.isFree
              ? [liveFree]
              : []
            : pricing === "paid"
              ? liveFree.isFree
                ? [paidSummary]
                : [liveFree, paidSummary]
              : [liveFree, paidSummary];
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      if (url.pathname === "/api/v1/experts/exp_free_1") {
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                ...freeSummary,
                isFree: freeExpertIsFree,
                usageGuide: "输入前三章粗纲。",
                sampleBefore: "",
                sampleAfter: "",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts/exp_paid_1") {
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                ...paidSummary,
                usageGuide: "付费使用。",
                sampleBefore: "",
                sampleAfter: "",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/keys/verify") {
        return new Response(
          JSON.stringify({
            data: {
              license: {
                id: "lic_paid_1",
                keyCode: "WEXP-PAID-1111-2222",
                expertId: "exp_paid_1",
                expertTitle: "付费连续性审校官",
                expertSlug: "paid-auditor",
                workspaceType: "long-male",
                stageTag: "continuity-audit",
                authorName: "Pro Studio",
                planType: "days",
                durationDays: 30,
                maxDevices: 2,
                boundDeviceCount: 1,
                status: "active",
                activatedAt: "2026-12-04T00:00:00.000Z",
                expiresAt: "2027-01-03T00:00:00.000Z",
                remainingDays: 30,
                usageCount: 1
              },
              expert: { id: "exp_paid_1", title: "付费连续性审校官" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/experts/unlocked") {
        const items = unlockedReturnPaidOnly
          ? [
              {
                license: {
                  id: "lic_paid_1",
                  keyCode: "WEXP-PAID-1111-2222",
                  expertId: "exp_paid_1",
                  expertTitle: "付费连续性审校官",
                  expertSlug: "paid-auditor",
                  workspaceType: "long-male",
                  stageTag: "continuity-audit",
                  authorName: "Pro Studio",
                  planType: "days",
                  durationDays: 30,
                  maxDevices: 2,
                  boundDeviceCount: 1,
                  status: "revoked",
                  activatedAt: "2026-12-04T00:00:00.000Z",
                  expiresAt: "2027-01-03T00:00:00.000Z",
                  remainingDays: 0,
                  usageCount: 1
                },
                expert: { id: "exp_paid_1", title: "付费连续性审校官" }
              }
            ]
          : [];
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const teamStore = new AgentTeamConfigStore(rootDir);
    const service = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage,
      agentTeamConfigStore: teamStore,
      now: () => nowMs
    });

    const freeSnap = await service.snapshot({ pricing: "free" });
    expect(
      requestedUrls.some(
        (u) => new URL(u).searchParams.get("pricing") === "free"
      )
    ).toBe(true);
    expect(freeSnap.items).toHaveLength(1);
    expect(freeSnap.items[0]).toMatchObject({
      id: "exp_free_1",
      isFree: true,
      sourceAuthor: "Alice Writer",
      sourceLicense: "MIT",
      sourceRepoUrl: "https://github.com/example-org/open-novel-skills"
    });

    await expect(service.setActiveExpert("exp_paid_1")).rejects.toThrow(
      /卡密/u
    );
    await expect(
      service.mountToTeam({ expertId: "exp_paid_1" })
    ).rejects.toThrow(/卡密/u);
    expect(await service.resolveGatewayForExpert("exp_paid_1")).toBeUndefined();

    const afterActivate = await service.setActiveExpert("exp_free_1");
    expect(afterActivate.activeExpert).toMatchObject({
      expertId: "exp_free_1",
      isFree: true
    });
    expect(await service.getActiveExpertRef()).toMatchObject({
      expertId: "exp_free_1",
      isFree: true
    });
    const freeGateway = await service.resolveActiveSessionGateway();
    expect(freeGateway).toMatchObject({
      baseUrl: "https://market.example.test",
      expertId: "exp_free_1",
      expertTitle: "开源黄金三章破局师",
      isFree: true
    });
    expect(freeGateway?.keyCode).toBeUndefined();

    const mountRes = await service.mountToTeam({ expertId: "exp_free_1" });
    expect(mountRes.subagentId).toBe("cloud_free-opening-hook");
    const teams = await teamStore.list();
    const targetTeam = teams.teams.find((t) => t.id === mountRes.teamId);
    const mountedSubagent = targetTeam?.settings.teams[0]?.subagents.find(
      (s) => s.id === "cloud_free-opening-hook"
    );
    expect(mountedSubagent?.cloudExpert).toMatchObject({
      expertId: "exp_free_1",
      isFree: true
    });
    expect(
      targetTeam?.settings.teams[0]?.subagents.find(
        (s) => s.id === "chapter_craftsman"
      )?.enabled
    ).toBe(false);

    const restarted = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage,
      agentTeamConfigStore: new AgentTeamConfigStore(rootDir),
      now: () => nowMs
    });
    expect(await restarted.getActiveExpertRef()).toMatchObject({
      expertId: "exp_free_1",
      isFree: true
    });
    const restartedGw = await restarted.resolveGatewayForExpert("exp_free_1");
    expect(restartedGw?.isFree).toBe(true);
    expect(restartedGw?.keyCode).toBeUndefined();

    await restarted.addKey({ keyCode: "WEXP-PAID-1111-2222" });
    unlockedReturnPaidOnly = true;
    nowMs += 120_000;
    const syncedSnap = await restarted.snapshot();
    expect(syncedSnap.activeExpert?.expertId).toBe("exp_free_1");
    expect(
      await restarted.resolveGatewayForExpert("exp_paid_1")
    ).toBeUndefined();

    freeExpertIsFree = false;
    const reconciledSnap = await restarted.snapshot();
    expect(reconciledSnap.activeExpert).toBeNull();
    expect(await restarted.getActiveExpertRef()).toBeUndefined();
    expect(
      await restarted.resolveGatewayForExpert("exp_free_1")
    ).toBeUndefined();
  });

  it("loads legacy pre-M3 expert-market-vault.json without freeExperts or isFree fields", async () => {
    await mkdir(join(rootDir, "config"), { recursive: true });
    await writeFile(
      join(rootDir, "config", "expert-market-vault.json"),
      JSON.stringify({
        version: 1,
        deviceId: "wdev_legacy_1234",
        activeExpert: {
          expertId: "exp_paid_legacy",
          expertTitle: "旧版专家",
          workspaceType: "long-male",
          stageTag: "opening-hook"
        },
        entries: []
      }),
      "utf8"
    );

    const service = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: async () =>
        new Response(JSON.stringify({ data: {} }), { status: 200 })
    });
    expect(await service.getActiveExpertRef()).toBeUndefined();
  });

  it("reconciles free-to-paid transitions via detail() and filtered snapshot() on disk across restarts", async () => {
    let isFreeOnServer = true;
    let detailStatus = 200;

    const expertBase = {
      id: "exp_f2p",
      slug: "f2p-expert",
      title: "可变价专家",
      tagline: "开篇优化",
      overview: "测试免费转付费。",
      workspaceType: "long-male",
      stageTag: "opening-hook",
      tags: ["开局"],
      authorId: "usr_1",
      authorName: "Alice",
      authorUsername: "alice",
      recommendedTemperature: 0.7,
      recommendedThinking: "medium",
      antiExtractEnabled: false,
      isFeatured: false,
      sourceRepoUrl: "https://github.com/example-org/open-novel-skills",
      sourceLicense: "MIT",
      sourceAuthor: "Alice",
      sourceFileUrl:
        "https://github.com/example-org/open-novel-skills/blob/main/skill.md",
      version: 1,
      activationCount: 0,
      runCount: 5,
      hasSampleComparison: false,
      updatedAt: "2026-12-04T00:00:00.000Z"
    };

    const mockFetcher = async (input: string) => {
      const url = new URL(input);
      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: { siteTitle: "作家 · 专家市场", announcementText: "" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts") {
        const pricing = url.searchParams.get("pricing");
        const live = { ...expertBase, isFree: isFreeOnServer };
        const items = pricing === "free" ? (live.isFree ? [live] : []) : [live];
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      if (url.pathname === "/api/v1/experts/exp_f2p") {
        if (detailStatus !== 200) {
          return new Response("Unavailable", { status: detailStatus });
        }
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                ...expertBase,
                isFree: isFreeOnServer,
                usageGuide: "",
                sampleBefore: "",
                sampleAfter: "",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const teamStore = new AgentTeamConfigStore(rootDir);
    const svc1 = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: teamStore
    });

    await svc1.setActiveExpert("exp_f2p");
    await svc1.mountToTeam({ expertId: "exp_f2p" });

    // Transient detail failure during filtered snapshot preserves persisted free state.
    isFreeOnServer = false;
    detailStatus = 503;
    const offlineFiltered = await svc1.snapshot({ pricing: "free" });
    expect(offlineFiltered.activeExpert).toMatchObject({
      expertId: "exp_f2p",
      isFree: true
    });

    // Once detail succeeds with isFree: false, filtered snapshot reconciles disk immediately.
    detailStatus = 200;
    const filteredSnap = await svc1.snapshot({ pricing: "free" });
    expect(filteredSnap.activeExpert).toBeNull();
    expect(await svc1.getActiveExpertRef()).toBeUndefined();

    const rawVault = JSON.parse(
      await readFile(
        join(rootDir, "config", "expert-market-vault.json"),
        "utf8"
      )
    ) as { activeExpert: unknown; freeExperts?: Record<string, unknown> };
    expect(rawVault.activeExpert).toBeNull();
    expect(rawVault.freeExperts).toBeUndefined();

    // After restart, activeExpert and gateway stay cleared.
    const svc2 = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: new AgentTeamConfigStore(rootDir)
    });
    expect(await svc2.getActiveExpertRef()).toBeUndefined();
    expect(await svc2.resolveGatewayForExpert("exp_f2p")).toBeUndefined();

    // Direct detail() call when valid vault entry exists strips isFree without dropping activeExpert.
    const mockStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (val: string) => Buffer.from(val, "utf8"),
      decryptString: (buf: Buffer) => buf.toString("utf8")
    };
    await writeFile(
      join(rootDir, "config", "expert-market-vault.json"),
      JSON.stringify({
        version: 1,
        deviceId: "wdev_paid_reconcile",
        activeExpert: {
          expertId: "exp_f2p",
          expertTitle: "可变价专家",
          workspaceType: "long-male",
          stageTag: "opening-hook",
          isFree: true
        },
        freeExperts: {
          exp_f2p: {
            expertId: "exp_f2p",
            expertTitle: "可变价专家",
            workspaceType: "long-male",
            stageTag: "opening-hook",
            isFree: true
          }
        },
        entries: [
          {
            id: "lic_f2p",
            keyCodeMasked: "WEXP-TEST-****-1234",
            expertId: "exp_f2p",
            expertTitle: "可变价专家",
            expertSlug: "f2p-expert",
            workspaceType: "long-male",
            stageTag: "opening-hook",
            authorName: "Alice",
            planType: "lifetime",
            durationDays: null,
            maxDevices: 2,
            boundDeviceCount: 1,
            status: "active",
            activatedAt: "2026-12-04T00:00:00.000Z",
            expiresAt: null,
            remainingDays: null,
            usageCount: 0,
            addedAt: "2026-12-04T00:00:00.000Z",
            encryptedKeyCode: Buffer.from(
              "WEXP-TEST-5678-1234",
              "utf8"
            ).toString("base64")
          }
        ]
      }),
      "utf8"
    );
    const svc3 = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage
    });
    const detailRes = await svc3.detail("exp_f2p");
    expect(detailRes.isFree).toBe(false);
    const activeAfterDetail = await svc3.getActiveExpertRef();
    expect(activeAfterDetail).toEqual({
      expertId: "exp_f2p",
      expertTitle: "可变价专家",
      workspaceType: "long-male",
      stageTag: "opening-hook"
    });
    const gwWithKey = await svc3.resolveActiveSessionGateway();
    expect(gwWithKey?.keyCode).toBe("WEXP-TEST-5678-1234");
    expect(gwWithKey?.isFree).toBeUndefined();
  });

  it("validates mounted teamStore free subagent refs against live detail() across restarts", async () => {
    let isFreeOnServer = true;
    let detailOffline = false;

    const expertBase = {
      id: "exp_team_f2p",
      slug: "team-f2p",
      title: "团队可变价专家",
      tagline: "团队挂载测试",
      overview: "测试重启后校验 teamStore 挂载引用。",
      workspaceType: "long-male",
      stageTag: "opening-hook",
      tags: [],
      authorId: "usr_1",
      authorName: "Alice",
      authorUsername: "alice",
      recommendedTemperature: 0.7,
      recommendedThinking: "medium",
      antiExtractEnabled: false,
      isFeatured: false,
      sourceRepoUrl: "",
      sourceLicense: "",
      sourceAuthor: "",
      sourceFileUrl: "",
      version: 1,
      activationCount: 0,
      runCount: 1,
      hasSampleComparison: false,
      updatedAt: "2026-12-04T00:00:00.000Z"
    };

    const mockFetcher = async (input: string) => {
      const url = new URL(input);
      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: { siteTitle: "作家 · 专家市场", announcementText: "" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts") {
        return new Response(
          JSON.stringify({
            data: { items: [{ ...expertBase, isFree: isFreeOnServer }] }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts/exp_team_f2p") {
        if (detailOffline) {
          return new Response("Offline", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                ...expertBase,
                isFree: isFreeOnServer,
                usageGuide: "",
                sampleBefore: "",
                sampleAfter: "",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const teamStore = new AgentTeamConfigStore(rootDir);
    const svc1 = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: teamStore
    });
    const mountRes = await svc1.mountToTeam({ expertId: "exp_team_f2p" });

    // Offline restart preserves persisted teamStore freeRef fallback.
    detailOffline = true;
    const offlineRestart = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: new AgentTeamConfigStore(rootDir)
    });
    const offlineGw =
      await offlineRestart.resolveGatewayForExpert("exp_team_f2p");
    expect(offlineGw?.isFree).toBe(true);
    expect(offlineGw?.keyCode).toBeUndefined();

    // Online restart when expert is still free resolves keyless gateway.
    detailOffline = false;
    const onlineFreeRestart = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: new AgentTeamConfigStore(rootDir)
    });
    const onlineFreeGw =
      await onlineFreeRestart.resolveGatewayForExpert("exp_team_f2p");
    expect(onlineFreeGw?.isFree).toBe(true);

    // Server flips expert to paid without a prior snapshot(): restart must validate via detail(), return undefined, and strip teamStore.isFree.
    isFreeOnServer = false;
    const paidRestartStore = new AgentTeamConfigStore(rootDir);
    const paidRestart = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: paidRestartStore
    });
    expect(
      await paidRestart.resolveGatewayForExpert("exp_team_f2p")
    ).toBeUndefined();

    const teamsAfter = await paidRestartStore.list();
    const teamAfter = teamsAfter.teams.find((t) => t.id === mountRes.teamId);
    const mountedAfter = teamAfter?.settings.teams[0]?.subagents.find(
      (s) => s.id === mountRes.subagentId
    );
    expect(mountedAfter?.cloudExpert?.isFree).toBeUndefined();

    // Also verify unfiltered snapshot() clears freeExperts & teamStore.isFree immediately.
    isFreeOnServer = true;
    await svc1.mountToTeam({ expertId: "exp_team_f2p" });
    isFreeOnServer = false;
    await svc1.snapshot();
    const afterSnapRestartStore = new AgentTeamConfigStore(rootDir);
    const afterSnapRestart = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: afterSnapRestartStore
    });
    expect(
      await afterSnapRestart.resolveGatewayForExpert("exp_team_f2p")
    ).toBeUndefined();
    const teamsAfterSnap = await afterSnapRestartStore.list();
    const teamAfterSnap = teamsAfterSnap.teams.find(
      (t) => t.id === mountRes.teamId
    );
    expect(
      teamAfterSnap?.settings.teams[0]?.subagents.find(
        (s) => s.id === mountRes.subagentId
      )?.cloudExpert?.isFree
    ).toBeUndefined();
  });

  it("ignores mismatched freeExperts map keys in loadState()", async () => {
    await mkdir(join(rootDir, "config"), { recursive: true });
    await writeFile(
      join(rootDir, "config", "expert-market-vault.json"),
      JSON.stringify({
        version: 1,
        deviceId: "wdev_mismatch_1234",
        activeExpert: null,
        entries: [],
        freeExperts: {
          exp_target_paid: {
            expertId: "exp_other_free",
            expertTitle: "Mismatched",
            workspaceType: "long-male",
            stageTag: "opening-hook",
            isFree: true
          }
        }
      }),
      "utf8"
    );

    const service = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: async () => new Response("Not Found", { status: 404 })
    });
    expect(
      await service.resolveGatewayForExpert("exp_target_paid")
    ).toBeUndefined();
  });

  it("reconciles server-omitted revoked keys in /unlocked, preserves valid keys on corrupt activeExpert/entry, and clears 404 free experts on online snapshot", async () => {
    const mockStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (val: string) =>
        Buffer.from(`ENC:${Buffer.from(val, "utf8").toString("hex")}`, "utf8"),
      decryptString: (buf: Buffer) => {
        const str = buf.toString("utf8");
        if (!str.startsWith("ENC:")) throw new Error("Invalid ciphertext");
        return Buffer.from(str.slice(4), "hex").toString("utf8");
      }
    };

    let nowMs = Date.parse("2026-12-04T00:00:00.000Z");
    let unlockedMode: "both" | "only_b" | "none" = "both";
    let freeExpertHttpStatus: 200 | 503 | 404 = 200;

    const freeExpertPayload = {
      id: "exp_free_del",
      slug: "free-del",
      title: "可下架免费专家",
      tagline: "测试404清理",
      overview: "验证404与503恢复逻辑。",
      workspaceType: "long-male",
      stageTag: "opening-hook",
      tags: [],
      authorId: "usr_1",
      authorName: "Alice",
      authorUsername: "alice",
      recommendedTemperature: 0.7,
      recommendedThinking: "medium",
      antiExtractEnabled: false,
      isFeatured: false,
      isFree: true,
      sourceRepoUrl: "",
      sourceLicense: "",
      sourceAuthor: "",
      sourceFileUrl: "",
      version: 1,
      activationCount: 0,
      runCount: 1,
      hasSampleComparison: false,
      updatedAt: "2026-12-04T00:00:00.000Z"
    };

    const makeLicense = (
      id: string,
      keyCode: string,
      expertId: string,
      expertTitle: string
    ) => ({
      id,
      keyCode,
      expertId,
      expertTitle,
      expertSlug: expertId,
      workspaceType: "long-male",
      stageTag: "opening-hook",
      authorName: "Studio",
      planType: "days",
      durationDays: 30,
      maxDevices: 2,
      boundDeviceCount: 1,
      status: "unused",
      activatedAt: null,
      expiresAt: null,
      remainingDays: 30,
      usageCount: 0
    });

    const mockFetcher = async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: { siteTitle: "作家 · 专家市场", announcementText: "" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts") {
        const items = freeExpertHttpStatus === 200 ? [freeExpertPayload] : [];
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      if (url.pathname === "/api/v1/experts/exp_free_del") {
        if (freeExpertHttpStatus !== 200) {
          return new Response(
            JSON.stringify({ error: { message: "Unavailable" } }),
            { status: freeExpertHttpStatus }
          );
        }
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                ...freeExpertPayload,
                usageGuide: "",
                sampleBefore: "",
                sampleAfter: "",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/keys/verify") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          keyCode: string;
        };
        if (body.keyCode === "WEXP-KEYA-1111-AAAA") {
          return new Response(
            JSON.stringify({
              data: {
                license: makeLicense(
                  "lic_a",
                  "WEXP-KEYA-1111-AAAA",
                  "exp_paid_a",
                  "付费专家A"
                ),
                expert: { id: "exp_paid_a", title: "付费专家A" }
              }
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            data: {
              license: makeLicense(
                "lic_b",
                "WEXP-KEYB-2222-BBBB",
                "exp_paid_b",
                "付费专家B"
              ),
              expert: { id: "exp_paid_b", title: "付费专家B" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/experts/unlocked") {
        const itemA = {
          license: makeLicense(
            "lic_a",
            "WEXP-KEYA-1111-AAAA",
            "exp_paid_a",
            "付费专家A"
          ),
          expert: { id: "exp_paid_a", title: "付费专家A" }
        };
        const itemB = {
          license: makeLicense(
            "lic_b",
            "WEXP-KEYB-2222-BBBB",
            "exp_paid_b",
            "付费专家B"
          ),
          expert: { id: "exp_paid_b", title: "付费专家B" }
        };
        const items =
          unlockedMode === "both"
            ? [itemA, itemB]
            : unlockedMode === "only_b"
              ? [itemB]
              : [];
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const teamStore = new AgentTeamConfigStore(rootDir);
    const svc = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage,
      agentTeamConfigStore: teamStore,
      now: () => nowMs
    });

    await svc.addKey({ keyCode: "WEXP-KEYA-1111-AAAA" });
    await svc.addKey({ keyCode: "WEXP-KEYB-2222-BBBB" });
    await svc.setActiveExpert("exp_paid_a");

    // Server omits revoked key A while keeping B
    unlockedMode = "only_b";
    nowMs += 120_000;
    const snapPartial = await svc.snapshot();
    expect(snapPartial.activeExpert).toBeNull();
    expect(snapPartial.vaultItems.find((i) => i.id === "lic_a")?.status).toBe(
      "revoked"
    );
    expect(
      snapPartial.vaultItems.find((i) => i.id === "lic_a")?.remainingDays
    ).toBe(0);
    expect(snapPartial.vaultItems.find((i) => i.id === "lic_b")?.status).toBe(
      "unused"
    );

    // Server omits all keys (returns [])
    await svc.setActiveExpert("exp_paid_b");
    unlockedMode = "none";
    nowMs += 120_000;
    const snapEmpty = await svc.snapshot();
    expect(snapEmpty.activeExpert).toBeNull();
    expect(snapEmpty.vaultItems.find((i) => i.id === "lic_b")?.status).toBe(
      "revoked"
    );

    // GAP-04: Corrupt activeExpert + corrupt entry must not wipe valid vault entries
    const vaultPath = join(rootDir, "config", "expert-market-vault.json");
    const diskVault = JSON.parse(await readFile(vaultPath, "utf8")) as {
      activeExpert: unknown;
      entries: unknown[];
    };
    diskVault.activeExpert = { expertId: "" };
    diskVault.entries.push({ id: "", encryptedKeyCode: "broken" });
    await writeFile(vaultPath, JSON.stringify(diskVault), "utf8");

    const reloaded = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage,
      agentTeamConfigStore: teamStore,
      now: () => nowMs
    });
    const corruptSnap = await reloaded.snapshot();
    expect(corruptSnap.activeExpert).toBeNull();
    expect(corruptSnap.vaultItems).toHaveLength(2);

    // GAP-05: 503 preserves active free expert, 404 clears activeExpert + freeExperts + teamStore.isFree
    await reloaded.setActiveExpert("exp_free_del");
    const mountRes = await reloaded.mountToTeam({ expertId: "exp_free_del" });
    freeExpertHttpStatus = 503;
    const snap503 = await reloaded.snapshot();
    expect(snap503.activeExpert?.expertId).toBe("exp_free_del");

    freeExpertHttpStatus = 404;
    const snap404 = await reloaded.snapshot();
    expect(snap404.activeExpert).toBeNull();
    expect(await reloaded.getActiveExpertRef()).toBeUndefined();
    const teamsAfter = await teamStore.list();
    const teamAfter = teamsAfter.teams.find((t) => t.id === mountRes.teamId);
    expect(
      teamAfter?.settings.teams[0]?.subagents.find(
        (s) => s.id === mountRes.subagentId
      )?.cloudExpert?.isFree
    ).toBeUndefined();
  });

  it("reconciles activeExpert & teamStore metadata on live/filtered snapshot and batches >100 vault entries in chunks of 100", async () => {
    const mockStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (val: string) =>
        Buffer.from(`ENC:${Buffer.from(val, "utf8").toString("hex")}`, "utf8"),
      decryptString: (buf: Buffer) => {
        const str = buf.toString("utf8");
        if (!str.startsWith("ENC:")) throw new Error("Invalid ciphertext");
        return Buffer.from(str.slice(4), "hex").toString("utf8");
      }
    };

    const unlockedBatches: string[][] = [];
    let liveExpert = {
      id: "exp_sync_meta",
      slug: "sync-meta",
      title: "初始免费长篇专家",
      tagline: "同步元数据",
      overview: "验证频道与标题同步。",
      workspaceType: "long-male",
      stageTag: "opening-hook",
      tags: ["同步"],
      authorId: "usr_1",
      authorName: "Alice",
      authorUsername: "alice",
      recommendedTemperature: 0.7,
      recommendedThinking: "medium",
      antiExtractEnabled: false,
      isFeatured: false,
      isFree: true,
      sourceRepoUrl: "",
      sourceLicense: "",
      sourceAuthor: "",
      sourceFileUrl: "",
      version: 1,
      activationCount: 0,
      runCount: 1,
      hasSampleComparison: false,
      updatedAt: "2026-12-04T00:00:00.000Z"
    };

    const totalKeys = 102;
    const entries = Array.from({ length: totalKeys }, (_, idx) => {
      const code = `WEXP-TEST-${String(idx).padStart(4, "0")}-AAAA`;
      return {
        id: `lic_chunk_${idx}`,
        keyCodeMasked: `WEXP-TEST-****-AAAA`,
        expertId: `exp_paid_${idx}`,
        expertTitle: `付费专家_${idx}`,
        expertSlug: `paid-${idx}`,
        workspaceType: "long-male",
        stageTag: "opening-hook",
        authorName: "Studio",
        planType: "days",
        durationDays: 30,
        maxDevices: 2,
        boundDeviceCount: 0,
        status: "unused",
        activatedAt: null,
        expiresAt: null,
        remainingDays: 30,
        usageCount: 0,
        addedAt: "2026-12-04T00:00:00.000Z",
        encryptedKeyCode: Buffer.from(
          `ENC:${Buffer.from(code, "utf8").toString("hex")}`,
          "utf8"
        ).toString("base64")
      };
    });

    await mkdir(join(rootDir, "config"), { recursive: true });
    await writeFile(
      join(rootDir, "config", "expert-market-vault.json"),
      JSON.stringify({
        version: 1,
        deviceId: "wdev_batch_102",
        activeExpert: null,
        entries
      }),
      "utf8"
    );

    const mockFetcher = async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: { siteTitle: "作家 · 专家市场", announcementText: "" }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/experts") {
        const wsFilter = url.searchParams.get("workspaceType");
        const items =
          !wsFilter || wsFilter === liveExpert.workspaceType
            ? [liveExpert]
            : [];
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      if (url.pathname === "/api/v1/experts/exp_sync_meta") {
        return new Response(
          JSON.stringify({
            data: {
              expert: {
                ...liveExpert,
                usageGuide: "",
                sampleBefore: "",
                sampleAfter: "",
                contactInfo: "",
                authorBio: ""
              }
            }
          }),
          { status: 200 }
        );
      }
      if (url.pathname === "/api/v1/client/experts/unlocked") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          keyCodes: string[];
        };
        unlockedBatches.push(body.keyCodes);
        const items = body.keyCodes
          .filter((code) => code !== "WEXP-TEST-0101-AAAA")
          .map((code) => {
            const idx = Number(code.split("-")[2]);
            return {
              license: {
                id: `lic_chunk_${idx}`,
                keyCode: code,
                expertId: `exp_paid_${idx}`,
                expertTitle: `付费专家_${idx}`,
                expertSlug: `paid-${idx}`,
                workspaceType: "long-male",
                stageTag: "opening-hook",
                authorName: "Studio",
                planType: "days",
                durationDays: 30,
                maxDevices: 2,
                boundDeviceCount: 0,
                status: "unused",
                activatedAt: null,
                expiresAt: null,
                remainingDays: 30,
                usageCount: 0
              },
              expert: { id: `exp_paid_${idx}`, title: `付费专家_${idx}` }
            };
          });
        return new Response(JSON.stringify({ data: { items } }), {
          status: 200
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const teamStore = new AgentTeamConfigStore(rootDir);
    const svc = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage,
      agentTeamConfigStore: teamStore
    });

    // GAP-11: >100 entries batched as [100, 2] and entry #102 reconciled as revoked
    const snapBatch = await svc.snapshot();
    expect(unlockedBatches.map((b) => b.length)).toEqual([100, 2]);
    expect(
      snapBatch.vaultItems.find((i) => i.id === "lic_chunk_101")?.status
    ).toBe("revoked");
    expect(
      snapBatch.vaultItems.find((i) => i.id === "lic_chunk_0")?.status
    ).toBe("unused");

    // GAP-10: activeExpert and mounted teamStore reconcile on list-backed and filtered snapshots
    await svc.setActiveExpert("exp_sync_meta");
    const mountRes = await svc.mountToTeam({ expertId: "exp_sync_meta" });

    liveExpert = {
      ...liveExpert,
      title: "改版后剧本免费专家",
      workspaceType: "script",
      stageTag: "draft-writing"
    };

    // Filtered snapshot where list() omits exp_sync_meta still reconciles via detail()
    const filteredSnap = await svc.snapshot({ workspaceType: "long-male" });
    expect(filteredSnap.activeExpert).toMatchObject({
      expertId: "exp_sync_meta",
      expertTitle: "改版后剧本免费专家",
      workspaceType: "script",
      stageTag: "draft-writing",
      isFree: true
    });

    const teamsAfterFiltered = await teamStore.list();
    const mountedTeam = teamsAfterFiltered.teams.find(
      (t) => t.id === mountRes.teamId
    );
    expect(
      mountedTeam?.settings.teams[0]?.subagents.find(
        (s) => s.id === mountRes.subagentId
      )?.cloudExpert
    ).toMatchObject({
      expertId: "exp_sync_meta",
      expertTitle: "改版后剧本免费专家",
      workspaceType: "script",
      stageTag: "draft-writing",
      isFree: true
    });

    // List-backed snapshot also reconciles subsequent metadata updates
    liveExpert = {
      ...liveExpert,
      title: "最终短篇润色免费专家",
      workspaceType: "short-viral",
      stageTag: "polish-deai"
    };
    const unfilteredSnap = await svc.snapshot();
    expect(unfilteredSnap.activeExpert).toMatchObject({
      expertId: "exp_sync_meta",
      expertTitle: "最终短篇润色免费专家",
      workspaceType: "short-viral",
      stageTag: "polish-deai",
      isFree: true
    });
  });

  it("clones and reuses custom expert writing teams instead of mutating built-in starter teams in place", async () => {
    const experts: Record<string, [string, string, string]> = {
      exp_lh: ["长篇开篇专家", "long-male", "opening-hook"],
      exp_lp: ["长篇去味专家", "long-male", "polish-deai"],
      exp_sh: ["短篇导语专家", "short-viral", "opening-hook"],
      exp_sc: ["短剧三秒专家", "script", "opening-hook"]
    };
    const mockFetcher = async (input: string) => {
      const id = new URL(input).pathname.split("/").pop() ?? "";
      const meta = experts[id];
      if (!meta) return new Response("Not Found", { status: 404 });
      const [title, workspaceType, stageTag] = meta;
      const expert = Object.assign(
        { id, slug: id, title, tagline: title, overview: title },
        { workspaceType, stageTag, tags: [], authorId: "u1", authorName: "C" },
        { authorUsername: "c", recommendedTemperature: 0.7, isFree: true },
        {
          recommendedThinking: "medium",
          antiExtractEnabled: false,
          version: 1
        },
        { isFeatured: true, activationCount: 0, runCount: 1, usageGuide: "" },
        { hasSampleComparison: false, updatedAt: "2026-12-05T00:00:00.000Z" }
      );
      return new Response(JSON.stringify({ data: { expert } }), {
        status: 200
      });
    };
    const teamStore = new AgentTeamConfigStore(rootDir);
    const svc = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      agentTeamConfigStore: teamStore
    });

    const res1 = await svc.mountToTeam({ expertId: "exp_lh" });
    expect(res1.teamId).not.toBe(STARTER_LONG_AI_WRITING_TEAM_ID);
    expect(res1.teamName).toBe("专家定制写文团·长篇");
    await teamStore.setEnabled({
      teamId: STARTER_LONG_AI_WRITING_TEAM_ID,
      enabled: true
    });
    expect((await svc.mountToTeam({ expertId: "exp_lp" })).teamId).toBe(
      res1.teamId
    );
    expect(
      (
        await svc.mountToTeam({
          expertId: "exp_lh",
          teamId: STARTER_LONG_AI_WRITING_TEAM_ID
        })
      ).teamId
    ).toBe(res1.teamId);
    const shortRes = await svc.mountToTeam({ expertId: "exp_sh" });
    const scriptRes = await svc.mountToTeam({ expertId: "exp_sc" });
    expect([shortRes.teamName, scriptRes.teamName]).toEqual([
      "专家定制写文团·短篇",
      "专家定制写文团·短剧"
    ]);

    const snap = await teamStore.list();
    expect(snap.enabledTeamIds).toMatchObject({
      long: res1.teamId,
      short: shortRes.teamId,
      script: scriptRes.teamId
    });
    for (const id of [
      STARTER_LONG_AI_WRITING_TEAM_ID,
      STARTER_SHORT_AI_WRITING_TEAM_ID,
      STARTER_SCRIPT_AI_WRITING_TEAM_ID
    ]) {
      const subs = snap.teams.find((t) => t.id === id)!.settings.teams[0]!
        .subagents;
      expect(subs.every((s) => s.enabled && !s.cloudExpert)).toBe(true);
    }
    const cloneIds = new Map(
      snap.teams
        .find((t) => t.id === res1.teamId)!
        .settings.teams[0]!.subagents.map((s) => [s.id, s.enabled])
    );
    expect(cloneIds.get("chapter_craftsman")).toBe(false);
    expect(cloneIds.get("deai_voice_polisher")).toBe(false);
  });
});
