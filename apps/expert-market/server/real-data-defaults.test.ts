import type { AddressInfo } from "node:net";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMarketServer } from "./app";
import { resolveMasterKey } from "./crypto";
import { openMarketDatabase, type MarketDatabase } from "./db";
import { INITIAL_SOFTWARE_RELEASES } from "./seed-data";

describe("Production Real-Data Defaults & Download Asset Serving", () => {
  let tempDir = "";
  let downloadsDir = "";
  let database: MarketDatabase;
  let baseUrl = "";
  let closeServer: (() => Promise<void>) | null = null;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "writer-real-data-"));
    downloadsDir = join(tempDir, "downloads");
    const webDistDir = join(tempDir, "web");
    mkdirSync(downloadsDir, { recursive: true });
    mkdirSync(webDistDir, { recursive: true });
    writeFileSync(
      join(webDistDir, "index.html"),
      "<!doctype html><title>Writer</title>",
      "utf8"
    );
    writeFileSync(
      join(downloadsDir, "Writer-0.2.0-win-x64.exe"),
      Buffer.from("MZ-real-installer-payload")
    );
    writeFileSync(join(tempDir, "secret.txt"), "top-secret", "utf8");

    const masterKey = resolveMasterKey(
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    );
    database = await openMarketDatabase({
      dbPath: join(tempDir, "prod.db"),
      masterKey
    });

    const server = createMarketServer({
      database,
      masterKey,
      webDistDir,
      downloadsDir
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
  });

  afterEach(async () => {
    if (closeServer) await closeServer();
    database.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("starts with zero fake showcase experts, zero fake curator user, zero fake counts, and real release SHA-256s", async () => {
    const curatorRow = database.sqlite
      .prepare("SELECT id FROM users WHERE id = 'usr_official_curator'")
      .get();
    expect(curatorRow).toBeUndefined();

    const ftsCount = database.sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM experts_fts")
      .get() as { cnt: number };
    expect(ftsCount.cnt).toBe(0);

    const bootRes = await fetch(`${baseUrl}/api/v1/site/bootstrap`);
    expect(bootRes.status).toBe(200);
    const { data: bootData } = (await bootRes.json()) as {
      data: {
        latestRelease: {
          version: string;
          winX64Url: string;
          sha256Text: string;
          downloadCount: number;
        };
        featuredExperts: unknown[];
      };
    };
    expect(bootData.featuredExperts).toEqual([]);
    expect(bootData.latestRelease.version).toBe("0.2.0");
    expect(bootData.latestRelease.winX64Url).toBe(
      "/downloads/Writer-0.2.0-win-x64.exe"
    );
    expect(bootData.latestRelease.sha256Text).toMatch(/^[0-9a-f]{64}$/u);
    expect(bootData.latestRelease.sha256Text).toBe(
      INITIAL_SOFTWARE_RELEASES[0]?.sha256Text
    );
    expect(bootData.latestRelease.downloadCount).toBe(0);

    const relsRes = await fetch(`${baseUrl}/api/v1/releases`);
    const { data: relsData } = (await relsRes.json()) as {
      data: {
        items: Array<{
          version: string;
          sha256Text: string;
          downloadCount: number;
        }>;
      };
    };
    expect(relsData.items.map((r) => r.version)).toEqual([
      "0.2.0",
      "0.1.8",
      "0.1.7",
      "0.1.5",
      "0.1.4",
      "0.1.2",
      "0.1.0"
    ]);
    for (const rel of relsData.items) {
      expect(rel.downloadCount).toBe(0);
      expect(rel.sha256Text).toMatch(/^[0-9a-f]{64}$/u);
    }

    const wmLogin = await fetch(`${baseUrl}/api/v1/admin/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "webmaster",
        password: "WriterMaster2026!"
      })
    });
    const { data: wmData } = (await wmLogin.json()) as {
      data: { token: string };
    };

    const ovRes = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { "X-Webmaster-Token": wmData.token }
    });
    const { data: ovData } = (await ovRes.json()) as {
      data: {
        stats: {
          userCount: number;
          expertCount: number;
          publicExpertCount: number;
          featuredExpertCount: number;
          totalRunCount: number;
          totalDownloadCount: number;
        };
      };
    };
    expect(ovData.stats.userCount).toBe(0);
    expect(ovData.stats.expertCount).toBe(0);
    expect(ovData.stats.publicExpertCount).toBe(0);
    expect(ovData.stats.featuredExpertCount).toBe(0);
    expect(ovData.stats.totalRunCount).toBe(0);
    expect(ovData.stats.totalDownloadCount).toBe(0);

    const adminUsersEmptyRes = await fetch(`${baseUrl}/api/v1/admin/users`, {
      headers: { "X-Webmaster-Token": wmData.token }
    });
    const { data: adminUsersEmptyData } = (await adminUsersEmptyRes.json()) as {
      data: { items: Array<{ username: string; email: string }> };
    };
    expect(adminUsersEmptyData.items).toEqual([]);

    const realUserReg = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "real_writer",
        email: "real_writer@example.test",
        displayName: "真实写手",
        password: "Password123!"
      })
    });
    expect(realUserReg.status).toBe(201);

    const ovAfterReg = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { "X-Webmaster-Token": wmData.token }
    });
    const { data: ovAfterRegData } = (await ovAfterReg.json()) as {
      data: { stats: { userCount: number } };
    };
    expect(ovAfterRegData.stats.userCount).toBe(1);

    const editHistRes = await fetch(
      `${baseUrl}/api/v1/admin/releases/rel_writer_018`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "X-Webmaster-Token": wmData.token
        },
        body: JSON.stringify({
          version: "0.1.8",
          title: "Writer 0.1.8",
          channel: "stable",
          winX64Url:
            "https://github.com/Minglink/Writer/releases/download/v0.1.8/Writer-0.1.8-win-x64.exe",
          winArm64Url: "",
          macosUrl: "",
          fileSizeText: "101.9 MB",
          sha256Text:
            "cdb2a20f98556956dadd304aa9e55f191b2de4621ca7ff44f3f262956b3b5d6d",
          releaseNotesMd: "### 更新内容\n- 校验编辑历史版本保留原始发布日期。",
          isLatest: false
        })
      }
    );
    expect(editHistRes.status).toBe(200);
    const { data: editHistData } = (await editHistRes.json()) as {
      data: { release: { publishedAt: string } };
    };
    expect(editHistData.release.publishedAt).toBe("2026-11-28T12:54:40.000Z");
  });

  it("serves real installer binaries under /downloads/ and rejects path traversal, malformed URIs, or SPA fallback on missing binaries", async () => {
    const headRes = await fetch(
      `${baseUrl}/downloads/Writer-0.2.0-win-x64.exe`,
      { method: "HEAD" }
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("content-length")).toBe("25");
    expect(headRes.headers.get("content-disposition")).toContain(
      'attachment; filename="Writer-0.2.0-win-x64.exe"'
    );

    const getRes = await fetch(`${baseUrl}/downloads/Writer-0.2.0-win-x64.exe`);
    expect(getRes.status).toBe(200);
    expect(await getRes.text()).toBe("MZ-real-installer-payload");

    const missingBin = await fetch(
      `${baseUrl}/downloads/Writer-9.9.9-win-x64.exe`
    );
    expect(missingBin.status).toBe(404);

    const traversal = await fetch(`${baseUrl}/downloads/..%2Fsecret.txt`);
    expect(traversal.status).toBe(404);

    const malformedDownload = await fetch(`${baseUrl}/downloads/%E0%A4%A.exe`);
    expect(malformedDownload.status).toBe(404);

    const malformedApi = await fetch(`${baseUrl}/api/v1/experts/%E0%A4%A`);
    expect(malformedApi.status).toBe(400);
  });
});
