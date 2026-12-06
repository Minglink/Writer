import { existsSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CloudExpertGatewayRuntimeConfigSchema,
  CloudExpertRefSchema,
  ExpertMarketDetailSchema,
  ExpertMarketListFilterSchema,
  ExpertMarketSummarySchema
} from "@writer/contracts";
import * as RendererContracts from "@writer/contracts/renderer";
import { ExpertUpsertInputSchema } from "../shared/contracts";
import { openMarketDatabase } from "../server/db";
import { INITIAL_SOFTWARE_RELEASES } from "../server/seed-data";
import { loadCurationApi } from "./helpers/curation-loader";
import {
  startMarketHarness,
  TEST_MASTER_KEY,
  type MarketHarness
} from "./helpers/market-harness";

describe("Tier 1: F1 Contracts, F2 DB Migration & FTS5, F7 Curation", () => {
  let market: MarketHarness | undefined;
  const tempDirs: string[] = [];

  afterEach(async () => {
    if (market) {
      await market.cleanup();
      market = undefined;
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  describe("F1: Free & Attribution Contracts", () => {
    it("T1-F1-01: parses legacy summary and detail payloads with backward-compatible free/attribution defaults", () => {
      const legacyBase = {
        id: "exp_leg_1",
        slug: "legacy-expert",
        title: "旧版专家",
        tagline: "旧版简介",
        overview: "旧版详细介绍"
      };
      const summary = ExpertMarketSummarySchema.parse(legacyBase);
      const detail = ExpertMarketDetailSchema.parse(legacyBase);

      for (const parsed of [summary, detail]) {
        expect(parsed.isFree).toBe(false);
        expect(parsed.sourceRepoUrl).toBe("");
        expect(parsed.sourceLicense).toBe("");
        expect(parsed.sourceAuthor).toBe("");
        expect(parsed.sourceFileUrl).toBe("");
      }
    });

    it("T1-F1-02: ExpertUpsertInputSchema preserves explicit isFree and full GitHub attribution", () => {
      const input = ExpertUpsertInputSchema.parse({
        title: "开源去AI味精修师",
        tagline: "保留原文意象与质感",
        overview: "源自 permissive 开源仓库的写作打磨提示词。",
        workspaceType: "general",
        stageTag: "polish-deai",
        tags: ["去AI味", "开源"],
        usageGuide: "输入待润色段落。",
        sampleBefore: "前稿",
        sampleAfter: "后稿",
        contactInfo: "",
        skillPrompt: "请清除空洞排比与模板化修辞，使用具象动作和感官细节改写。",
        recommendedTemperature: 0.6,
        recommendedThinking: "medium",
        antiExtractEnabled: false,
        visibility: "public",
        isFree: true,
        sourceRepoUrl: "https://github.com/example-org/writing-skills",
        sourceLicense: "MIT",
        sourceAuthor: "Example Author",
        sourceFileUrl:
          "https://github.com/example-org/writing-skills/blob/main/skills/deai/SKILL.md"
      }) as Record<string, unknown>;

      expect(input.isFree).toBe(true);
      expect(input.sourceRepoUrl).toBe(
        "https://github.com/example-org/writing-skills"
      );
      expect(input.sourceLicense).toBe("MIT");
      expect(input.sourceAuthor).toBe("Example Author");
      expect(input.sourceFileUrl).toContain("SKILL.md");
    });

    it("T1-F1-03: ExpertUpsertInputSchema defaults isFree=false and source*='' when omitted", async () => {
      const basePayload = {
        title: "付费卡密专家",
        tagline: "聚焦商业连载节奏",
        overview: "未传入开源字段时应兼容旧版付费专家。",
        workspaceType: "long-male",
        stageTag: "opening-hook",
        tags: ["开篇"],
        usageGuide: "",
        sampleBefore: "",
        sampleAfter: "",
        contactInfo: "",
        skillPrompt: "保持前三章每章末尾有强钩子与悬念落点。",
        recommendedTemperature: 0.7,
        recommendedThinking: "medium",
        antiExtractEnabled: true,
        visibility: "public"
      };
      const parsed = ExpertUpsertInputSchema.parse(basePayload) as Record<
        string,
        unknown
      >;
      expect(Boolean(parsed.isFree)).toBe(false);
      expect(parsed.sourceRepoUrl ?? "").toBe("");
      expect(parsed.sourceLicense ?? "").toBe("");
      expect(parsed.sourceAuthor ?? "").toBe("");
      expect(parsed.sourceFileUrl ?? "").toBe("");

      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "f1_03" });
      const created = await market.createExpert(creator.token, basePayload);
      expect(created.isFree).toBe(false);
      expect(created.sourceRepoUrl).toBe("");
      expect(created.sourceLicense).toBe("");
      expect(created.sourceAuthor).toBe("");
      expect(created.sourceFileUrl).toBe("");
    });

    it("T1-F1-04: CloudExpertRefSchema & CloudExpertGatewayRuntimeConfigSchema allow keyless free config and keyed paid config", () => {
      const freeRef = CloudExpertRefSchema.parse({
        expertId: "exp_free_1",
        expertTitle: "免费开篇师",
        workspaceType: "long-male",
        stageTag: "opening-hook",
        isFree: true
      });
      expect(freeRef.isFree).toBe(true);

      const freeGw = CloudExpertGatewayRuntimeConfigSchema.parse({
        baseUrl: "https://market.example.test",
        expertId: "exp_free_1",
        expertTitle: "免费开篇师",
        deviceId: "wdev_e2e_free_01",
        isFree: true
      });
      expect(freeGw.keyCode).toBeUndefined();
      expect(freeGw.isFree).toBe(true);

      const paidGw = CloudExpertGatewayRuntimeConfigSchema.parse({
        baseUrl: "https://market.example.test",
        expertId: "exp_paid_1",
        expertTitle: "付费精修师",
        keyCode: "WEXP-1234-5678-90AB",
        deviceId: "wdev_e2e_paid_01",
        isFree: false
      });
      expect(paidGw.keyCode).toBe("WEXP-1234-5678-90AB");
    });

    it("T1-F1-05: ExpertMarketListFilterSchema accepts pricing filters and renderer contracts export required runtime arrays", () => {
      for (const pricing of ["all", "free", "paid"] as const) {
        expect(ExpertMarketListFilterSchema.parse({ pricing }).pricing).toBe(
          pricing
        );
      }
      expect(RendererContracts.EXPERT_MARKET_SORT_MODES).toEqual([
        "featured",
        "popular",
        "latest"
      ]);
      expect(
        RendererContracts.EXPERT_MARKET_WORKSPACE_TYPES.length
      ).toBeGreaterThan(0);
      expect(RendererContracts.EXPERT_MARKET_STAGE_TAGS.length).toBeGreaterThan(
        0
      );
      expect(RendererContracts.EXPERT_MARKET_PRICING_FILTERS).toEqual([
        "all",
        "free",
        "paid"
      ]);
    });
  });

  describe("F2: Safe DB Migration & FTS5", () => {
    it("T1-F2-01: fresh openMarketDatabase creates is_free, source_* columns and pricing index", async () => {
      market = await startMarketHarness();
      const cols = (
        market.database.sqlite
          .prepare("PRAGMA table_info(experts)")
          .all() as Array<{
          name: string;
        }>
      ).map((c) => c.name);

      expect(cols).toContain("is_free");
      expect(cols).toContain("source_repo_url");
      expect(cols).toContain("source_license");
      expect(cols).toContain("source_author");
      expect(cols).toContain("source_file_url");

      const indexes = (
        market.database.sqlite
          .prepare("PRAGMA index_list(experts)")
          .all() as Array<{ name: string }>
      ).map((idx) => idx.name);
      expect(indexes.some((n) => /free|pricing/iu.test(n))).toBe(true);
    });

    it("T1-F2-02: migrates pre-M1 legacy SQLite DB cleanly and preserves all legacy rows", async () => {
      market = await startMarketHarness({ legacyPreM1: true });
      const cols = (
        market.database.sqlite
          .prepare("PRAGMA table_info(experts)")
          .all() as Array<{
          name: string;
        }>
      ).map((c) => c.name);
      expect(cols).toContain("is_free");
      expect(cols).toContain("source_repo_url");

      const legacyPaid = await market.apiJson<{
        expert: { id: string; title: string; isFree: boolean };
      }>("/api/v1/experts/legacy-paid-master");
      expect(legacyPaid.status).toBe(200);
      expect(legacyPaid.payload.data?.expert.id).toBe("exp_legacy_paid_1");
      expect(legacyPaid.payload.data?.expert.isFree).toBe(false);

      const releases = await market.apiJson<{
        items: Array<{ id: string; downloadCount: number }>;
      }>("/api/v1/releases");
      expect(releases.status).toBe(200);
      expect(
        releases.payload.data?.items.find((r) => r.id === "rel_legacy_019")
          ?.downloadCount
      ).toBe(42);
    });

    it("T1-F2-03: EXPLAIN QUERY PLAN for pricing filter uses index search with no full experts scan", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "plan_user" });
      await market.createExpert(creator.token, {
        title: "免费规划专家",
        isFree: true
      });

      const plan = market.database.sqlite
        .prepare(
          `EXPLAIN QUERY PLAN
           SELECT e.*, u.display_name, u.username, u.bio, u.contact_card
           FROM experts e
           JOIN users u ON u.id = e.author_id
           WHERE e.visibility = 'public' AND e.is_free = 1
           ORDER BY e.is_featured DESC, e.featured_rank ASC, e.run_count DESC, e.updated_at DESC
           LIMIT 120`
        )
        .all() as Array<{ detail: string }>;

      const joined = plan.map((r) => r.detail).join(" | ");
      expect(joined).toMatch(/SEARCH e USING (?:COVERING )?INDEX/iu);
      expect(joined).not.toMatch(/SCAN e\b/iu);
      expect(joined).not.toMatch(/USE TEMP B-TREE/iu);
    });

    it("T1-F2-04: experts_fts indexes newly created Chinese and English free experts", async () => {
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({
        username: "fts_creator"
      });
      await market.createExpert(creator.token, {
        title: "赛博世界观设定师",
        tagline: "Worldbuilding architect for neo-noir arcs",
        tags: ["世界观", "worldbuilding"],
        isFree: true
      });
      await market.createExpert(creator.token, {
        title: "收费世界观设定师",
        tagline: "Paid worldbuilding",
        tags: ["worldbuilding"],
        isFree: false
      });

      const zhFree = await market.apiJson<{
        items: Array<{ title: string; isFree: boolean }>;
      }>("/api/v1/experts?q=世界观&pricing=free");
      expect(zhFree.status).toBe(200);
      expect(zhFree.payload.data?.items.length).toBe(1);
      expect(zhFree.payload.data?.items[0]?.title).toBe("赛博世界观设定师");
      expect(zhFree.payload.data?.items[0]?.isFree).toBe(true);

      const enFree = await market.apiJson<{
        items: Array<{ title: string }>;
      }>("/api/v1/experts?q=worldbuilding&pricing=free");
      expect(enFree.status).toBe(200);
      expect(enFree.payload.data?.items.map((x) => x.title)).toContain(
        "赛博世界观设定师"
      );
    });

    it("T1-F2-05: default openMarketDatabase preserves empty-DB invariant (0 experts, 0 non-admin users, 7 releases)", async () => {
      const dir = mkdtempSync(join(tmpdir(), "writer-em-empty-"));
      tempDirs.push(dir);
      const db = await openMarketDatabase({
        dbPath: join(dir, "empty.db"),
        masterKey: TEST_MASTER_KEY
      });
      try {
        const expCount = (
          db.sqlite.prepare("SELECT COUNT(*) AS c FROM experts").get() as {
            c: number;
          }
        ).c;
        const ftsCount = (
          db.sqlite.prepare("SELECT COUNT(*) AS c FROM experts_fts").get() as {
            c: number;
          }
        ).c;
        const userCount = (
          db.sqlite
            .prepare("SELECT COUNT(*) AS c FROM users WHERE role != 'admin'")
            .get() as { c: number }
        ).c;
        const relCount = (
          db.sqlite
            .prepare("SELECT COUNT(*) AS c FROM software_releases")
            .get() as { c: number }
        ).c;

        expect(expCount).toBe(0);
        expect(ftsCount).toBe(0);
        expect(userCount).toBe(0);
        expect(relCount).toBe(INITIAL_SOFTWARE_RELEASES.length);
      } finally {
        db.close();
      }
    });
  });

  describe("F7: Permissive GitHub Skill Curation & Idempotent DB Importer", () => {
    it("T1-F7-01: curated dataset contains >= 60 skills spanning all 8 R1 domains independently", async () => {
      const curation = await loadCurationApi();
      expect(curation.skills.length).toBeGreaterThanOrEqual(60);

      const skillCorpus = (s: (typeof curation.skills)[number]) =>
        [
          s.domain ?? "",
          s.category ?? "",
          s.stageTag,
          s.workspaceType,
          s.title,
          s.tagline,
          ...s.tags
        ]
          .join(" ")
          .toLowerCase();

      const domainMatchers: Array<[string, RegExp]> = [
        ["novel drafting", /novel|fiction|draft|小说|正文|连载|章/iu],
        ["worldbuilding", /worldbuild|setting|lore|世界观|设定/iu],
        ["outlining", /outline|plot|structure|大纲|细纲|结构/iu],
        ["hooks", /hook|opening|开篇|黄金三章|钩子/iu],
        ["polishing/de-AI", /polish|de-?ai|edit|润色|去ai|改稿/iu],
        ["scriptwriting", /script|screenplay|drama|剧本|短剧|分场/iu],
        ["copywriting", /copywrit|marketing|headline|文案|种草|标题/iu],
        ["general writing", /general|essay|writing|prose|通用|写作|文风/iu]
      ];
      for (const [domainName, regex] of domainMatchers) {
        const matches = curation.skills.filter((s) =>
          regex.test(skillCorpus(s))
        );
        expect(
          matches.length,
          `Missing curated skill covering ${domainName}`
        ).toBeGreaterThanOrEqual(1);
      }
    });

    it("T1-F7-02: every curated skill is free, carries permissive SPDX license, and sourceFileUrl belongs to sourceRepoUrl", async () => {
      const curation = await loadCurationApi();
      const allowedLicenses = new Set([
        "MIT",
        "Apache-2.0",
        "CC0-1.0",
        "BSD-2-Clause",
        "BSD-3-Clause",
        "ISC"
      ]);
      const extractOwnerRepo = (rawUrl: string): string | null => {
        try {
          const u = new URL(rawUrl);
          if (u.protocol !== "https:") return null;
          if (
            u.hostname !== "github.com" &&
            u.hostname !== "raw.githubusercontent.com"
          ) {
            return null;
          }
          const segs = u.pathname.split("/").filter(Boolean);
          if (segs.length < 2) return null;
          const owner = segs[0]!.toLowerCase();
          const repo = segs[1]!.replace(/\.git$/iu, "").toLowerCase();
          return `${owner}/${repo}`;
        } catch {
          return null;
        }
      };

      for (const skill of curation.skills) {
        expect(skill.isFree).not.toBe(false);
        expect(allowedLicenses.has(skill.sourceLicense)).toBe(true);
        expect(skill.sourceRepoUrl).toMatch(
          /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+/u
        );
        expect(skill.sourceAuthor.trim().length).toBeGreaterThan(0);

        const repoOwnerRepo = extractOwnerRepo(skill.sourceRepoUrl);
        const fileOwnerRepo = extractOwnerRepo(skill.sourceFileUrl);
        expect(repoOwnerRepo).not.toBeNull();
        expect(fileOwnerRepo).toBe(repoOwnerRepo);

        const fileUrl = new URL(skill.sourceFileUrl);
        const fileSegments = fileUrl.pathname.split("/").filter(Boolean);
        expect(
          fileSegments.length,
          `sourceFileUrl must point to a file inside ${skill.sourceRepoUrl}: ${skill.sourceFileUrl}`
        ).toBeGreaterThanOrEqual(4);
        if (fileUrl.hostname === "github.com") {
          const normalizedRepoPrefix = `${skill.sourceRepoUrl
            .replace(/\/+$/u, "")
            .replace(/\.git$/iu, "")
            .toLowerCase()}/`;
          expect(
            skill.sourceFileUrl.toLowerCase().startsWith(normalizedRepoPrefix)
          ).toBe(true);
        }
      }
    });

    it("T1-F7-03: curated dataset has zero placeholder or fabricated markers", async () => {
      const curation = await loadCurationApi();
      const forbiddenMeta =
        /\b(?:placeholder|lorem ipsum|todo|fixme|fake_skill|dummy|tbd|coming soon|demo|sample)\b|占位|待补充|示例|example\.test/iu;
      const forbiddenPrompt =
        /\b(?:placeholder|lorem ipsum|todo|fixme|fake_skill|dummy|tbd|coming soon)\b|占位|待补充|example\.test/iu;
      for (const skill of curation.skills) {
        const metaText = `${skill.title}\n${skill.tagline}\n${skill.overview}`;
        expect(
          forbiddenMeta.test(metaText),
          `Placeholder marker in metadata of ${skill.title}`
        ).toBe(false);
        expect(
          forbiddenPrompt.test(skill.skillPrompt),
          `Placeholder marker in skillPrompt of ${skill.title}`
        ).toBe(false);
      }
    });

    it("T1-F7-04: importer inserts curated skills with full attribution columns, synced FTS5, and live FTS search", async () => {
      const curation = await loadCurationApi();
      market = await startMarketHarness();
      const beforeReleases = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM software_releases")
          .get() as { c: number }
      ).c;
      const beforeDomains = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM trusted_llm_domains")
          .get() as { c: number }
      ).c;

      await curation.runImport(market.database.sqlite, market.masterKey);

      const rows = market.database.sqlite
        .prepare(
          `SELECT id, title, visibility, is_free, encrypted_prompt_ciphertext,
                  source_repo_url, source_license, source_author, source_file_url
           FROM experts`
        )
        .all() as Array<{
        id: string;
        title: string;
        visibility: string;
        is_free: number;
        encrypted_prompt_ciphertext: string;
        source_repo_url: string;
        source_license: string;
        source_author: string;
        source_file_url: string;
      }>;
      expect(rows.length).toBe(curation.skills.length);
      for (const r of rows) {
        expect(r.visibility).toBe("public");
        expect(r.is_free).toBe(1);
        expect(r.encrypted_prompt_ciphertext.length).toBeGreaterThan(16);
        expect(r.source_repo_url).toMatch(/^https:\/\/github\.com\//u);
        expect(r.source_license.trim().length).toBeGreaterThan(0);
        expect(r.source_author.trim().length).toBeGreaterThan(0);
        expect(r.source_file_url).toMatch(
          /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\//u
        );
      }

      const ftsCount = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM experts_fts")
          .get() as { c: number }
      ).c;
      expect(ftsCount).toBe(rows.length);

      const targetRow = rows[0]!;
      const queryToken =
        targetRow.title.match(/[\p{Script=Han}]{2,}|[a-zA-Z0-9]{3,}/u)?.[0] ??
        targetRow.title;
      const searchRes = await market.apiJson<{
        items: Array<{
          id: string;
          isFree: boolean;
          sourceLicense: string;
          sourceAuthor: string;
          sourceFileUrl: string;
        }>;
      }>(`/api/v1/experts?q=${encodeURIComponent(queryToken)}&pricing=free`);
      expect(searchRes.status).toBe(200);
      const hit = searchRes.payload.data?.items.find(
        (item) => item.id === targetRow.id
      );
      expect(hit).toBeDefined();
      expect(hit?.isFree).toBe(true);
      expect(hit?.sourceLicense.length).toBeGreaterThan(0);
      expect(hit?.sourceAuthor.length).toBeGreaterThan(0);
      expect(hit?.sourceFileUrl.length).toBeGreaterThan(0);

      const afterReleases = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM software_releases")
          .get() as { c: number }
      ).c;
      const afterDomains = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM trusted_llm_domains")
          .get() as { c: number }
      ).c;
      expect(afterReleases).toBe(beforeReleases);
      expect(afterDomains).toBe(beforeDomains);
    });

    it("T1-F7-05: importer is strictly idempotent and preserves existing paid experts", async () => {
      const curation = await loadCurationApi();
      market = await startMarketHarness();
      const creator = await market.registerAndLogin({ username: "paid_keep" });
      const paid = await market.createExpert(creator.token, {
        title: "保留付费专家",
        isFree: false
      });

      await curation.runImport(market.database.sqlite, market.masterKey);
      const countAfterFirst = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM experts")
          .get() as { c: number }
      ).c;

      await curation.runImport(market.database.sqlite, market.masterKey);
      const countAfterSecond = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM experts")
          .get() as { c: number }
      ).c;
      const ftsCount = (
        market.database.sqlite
          .prepare("SELECT COUNT(*) AS c FROM experts_fts")
          .get() as { c: number }
      ).c;

      expect(countAfterFirst).toBe(curation.skills.length + 1);
      expect(countAfterSecond).toBe(countAfterFirst);
      expect(ftsCount).toBe(countAfterSecond);

      const paidStillThere = await market.apiJson<{
        expert: { id: string; isFree: boolean };
      }>(`/api/v1/experts/${paid.id}`);
      expect(paidStillThere.status).toBe(200);
      expect(paidStillThere.payload.data?.expert.isFree).toBe(false);
    });
  });
});
