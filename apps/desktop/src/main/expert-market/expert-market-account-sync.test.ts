import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ExpertMarketService } from "./expert-market-service";

describe("ExpertMarketService account login, cloud asset sync, and owner debug", () => {
  let rootDir = "";

  beforeEach(async () => {
    rootDir = await mkdtemp(join(tmpdir(), "writer-em-account-"));
  });

  afterEach(async () => {
    if (rootDir) {
      await rm(rootDir, { recursive: true, force: true });
    }
  });

  it("encrypts session token via DPAPI, syncs cloud bound keys/favorites/myExperts, and resolves owner-debug gateway", async () => {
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

    const syncedLocalKeyBatches: string[][] = [];
    const favoriteSet = new Set<string>(["exp_public_free"]);
    const rawSessionToken = "sess_secret_token_alpha_999";
    const cloudKeyCode = "WEXP-CLUD-7788-9900";

    const mockFetcher = async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const authHeader =
        init?.headers &&
        typeof (init.headers as Record<string, string>).Authorization ===
          "string"
          ? (init.headers as Record<string, string>).Authorization
          : "";

      if (url.pathname === "/api/v1/auth/captcha") {
        return new Response(
          JSON.stringify({
            data: {
              captchaToken: "cap_tok_12345678",
              svgDataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
              expiresInSeconds: 300
            }
          }),
          { status: 200 }
        );
      }

      if (url.pathname === "/api/v1/auth/login") {
        return new Response(
          JSON.stringify({
            data: {
              token: rawSessionToken,
              expiresAt: "2099-01-01T00:00:00.000Z",
              user: {
                id: "usr_author_1",
                username: "novel_master",
                email: "author@example.test",
                displayName: "墨海执笔人",
                bio: "百万字连载作者",
                contactCard: "",
                role: "user",
                createdAt: "2026-12-05T00:00:00.000Z"
              }
            }
          }),
          { status: 200 }
        );
      }

      if (url.pathname === "/api/v1/client/account/sync-keys") {
        expect(authHeader).toBe(`Bearer ${rawSessionToken}`);
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          keyCodes?: string[];
        };
        syncedLocalKeyBatches.push(body.keyCodes ?? []);
        return new Response(JSON.stringify({ data: { boundKeys: [] } }), {
          status: 200
        });
      }

      if (url.pathname === "/api/v1/client/account/sync") {
        expect(authHeader).toBe(`Bearer ${rawSessionToken}`);
        return new Response(
          JSON.stringify({
            data: {
              user: {
                id: "usr_author_1",
                username: "novel_master",
                email: "author@example.test",
                displayName: "墨海执笔人",
                bio: "百万字连载作者",
                contactCard: "",
                role: "user",
                createdAt: "2026-12-05T00:00:00.000Z"
              },
              boundKeys: [
                {
                  id: "lic_cloud_1",
                  keyCode: cloudKeyCode,
                  expertId: "exp_paid_pro",
                  expertTitle: "高阶断章宗师",
                  expertSlug: "paid-pro",
                  workspaceType: "long-male",
                  stageTag: "opening-hook",
                  authorName: "他山之石",
                  planType: "lifetime",
                  durationDays: null,
                  maxDevices: 2,
                  boundDeviceCount: 1,
                  status: "active",
                  activatedAt: "2026-12-05T00:00:00.000Z",
                  expiresAt: null,
                  remainingDays: null,
                  usageCount: 3
                }
              ],
              favoriteExpertIds: [...favoriteSet],
              myExperts: [
                {
                  id: "exp_my_draft",
                  slug: "my-secret-draft",
                  title: "自研未公开草稿专家",
                  tagline: "内部调试秘技",
                  overview: "仅作者本人可用",
                  workspaceType: "long-male",
                  stageTag: "draft-writing",
                  tags: ["自研"],
                  authorId: "usr_author_1",
                  authorName: "墨海执笔人",
                  authorUsername: "novel_master",
                  visibility: "draft",
                  isFree: false,
                  recommendedTemperature: 0.7,
                  recommendedThinking: "medium",
                  antiExtractEnabled: true
                }
              ]
            }
          }),
          { status: 200 }
        );
      }

      if (url.pathname.startsWith("/api/v1/me/favorites/")) {
        expect(authHeader).toBe(`Bearer ${rawSessionToken}`);
        const id = decodeURIComponent(url.pathname.split("/").pop()!);
        if (init?.method === "PUT") favoriteSet.add(id);
        if (init?.method === "DELETE") favoriteSet.delete(id);
        return new Response(
          JSON.stringify({ data: { expertIds: [...favoriteSet] } }),
          { status: 200 }
        );
      }

      if (url.pathname === "/api/v1/site/bootstrap") {
        return new Response(
          JSON.stringify({
            data: {
              settings: {
                siteTitle: "作家 · 专家市场",
                announcementText: ""
              },
              gatewayCapabilities: {
                allowLocalUpstream: true,
                hasManagedUpstream: false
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
                  id: "exp_public_free",
                  slug: "public-free",
                  title: "开源免费扩写专家",
                  workspaceType: "general",
                  stageTag: "draft-writing",
                  isFree: true
                }
              ]
            }
          }),
          { status: 200 }
        );
      }

      if (url.pathname === "/api/v1/auth/logout") {
        return new Response(JSON.stringify({ data: { ok: true } }), {
          status: 200
        });
      }

      return new Response(JSON.stringify({ error: { message: "Not found" } }), {
        status: 404
      });
    };

    const service = new ExpertMarketService(rootDir, {
      baseUrl: "https://market.example.test",
      fetcher: mockFetcher,
      secureStorage: mockStorage
    });

    const cap = await service.captcha();
    expect(cap.captchaToken).toBe("cap_tok_12345678");

    const loginRes = await service.login({
      identifier: "novel_master",
      password: "Password123!",
      captchaToken: cap.captchaToken,
      captchaAnswer: "42"
    });

    expect(loginRes.snapshot.account.authenticated).toBe(true);
    expect(loginRes.snapshot.account.user?.displayName).toBe("墨海执笔人");
    expect(loginRes.snapshot.allowLocalUpstream).toBe(true);
    expect(loginRes.snapshot.vaultItems).toHaveLength(1);
    expect(loginRes.snapshot.vaultItems[0]?.expertId).toBe("exp_paid_pro");
    expect(loginRes.snapshot.myExperts).toHaveLength(1);
    expect(loginRes.snapshot.myExperts[0]?.visibility).toBe("draft");

    // Verify raw session token and raw WEXP key are never stored in plaintext on disk
    const vaultRaw = await readFile(
      join(rootDir, "config", "expert-market-vault.json"),
      "utf8"
    );
    expect(vaultRaw).not.toContain(rawSessionToken);
    expect(vaultRaw).not.toContain(cloudKeyCode);

    // Toggle favorite syncs to server
    const afterFav = await service.toggleFavorite({
      expertId: "exp_paid_pro",
      favorited: true
    });
    expect(afterFav.favoriteExpertIds).toContain("exp_paid_pro");

    // Creator can pin and resolve gateway for their own draft expert without a WEXP key
    const pinnedDraft = await service.setActiveExpert("exp_my_draft");
    expect(pinnedDraft.activeExpert?.expertId).toBe("exp_my_draft");
    expect(pinnedDraft.activeExpert?.isOwnerOwned).toBe(true);

    const draftGateway = await service.resolveActiveSessionGateway();
    expect(draftGateway).toMatchObject({
      expertId: "exp_my_draft",
      sessionToken: rawSessionToken,
      isOwnerDebug: true,
      allowLocalUpstream: true
    });

    // Logout clears session and unpins owner-only draft expert
    const afterLogout = await service.logout();
    expect(afterLogout.account.authenticated).toBe(false);
    expect(afterLogout.activeExpert).toBeNull();
  });
});
