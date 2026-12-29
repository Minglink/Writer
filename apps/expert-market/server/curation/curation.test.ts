import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXPERT_STAGE_TAGS,
  EXPERT_WORKSPACE_TYPES,
  ExpertUpsertInputSchema
} from "../../shared/contracts";
import { runSkillSyncCli } from "../../scripts/import-github-skills";
import { decryptExpertPrompt, resolveMasterKey } from "../crypto";
import { openMarketDatabase, type MarketDatabase } from "../db";
import { ExpertService } from "../services/expert-service";
import { CURATED_GITHUB_SKILLS } from "./dataset";
import { CURATOR_USER_ID, importCuratedSkills } from "./importer";
import {
  buildNormalizedSkillPrompt,
  neutralizeRelativeLinksAndCli,
  sanitizeForbiddenPromptMarkers,
  stripYamlFrontmatter
} from "./sources/normalizer";

const TEST_MASTER_KEY = resolveMasterKey(
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
);

describe("GitHub Permissive Skill Curation & Normalizer", () => {
  it("validates all 120 curated skills against ExpertUpsertInputSchema and R1/F7 coverage invariants", () => {
    expect(CURATED_GITHUB_SKILLS).toHaveLength(120);
    expect(CURATED_GITHUB_SKILLS.length).toBeLessThanOrEqual(120);

    const seenSlugs = new Set<string>();
    const seenSourcePairs = new Set<string>();
    const repos = new Set<string>();
    const workspaces = new Set<string>();
    const stages = new Set<string>();
    const domains = new Set<string>();

    const forbiddenMetaRe =
      /\b(?:placeholder|lorem ipsum|todo|fixme|fake_skill|dummy|tbd|coming soon|demo|sample)\b|占位|待补充|示例|example\.test/iu;
    const forbiddenPromptRe =
      /\b(?:placeholder|lorem ipsum|todo|fixme|fake_skill|dummy|tbd|coming soon)\b|占位|待补充|example\.test/iu;
    const relativeLinkRe =
      /(?:\]\((?:\.\.?\/|references\/)|(?:^|\s)(?:\.\.?\/)[a-zA-Z0-9_-]+\.md)/iu;

    for (const skill of CURATED_GITHUB_SKILLS) {
      ExpertUpsertInputSchema.parse({
        title: skill.title,
        tagline: skill.tagline,
        overview: skill.overview,
        workspaceType: skill.workspaceType,
        stageTag: skill.stageTag,
        tags: [...skill.tags],
        usageGuide: skill.usageGuide,
        sampleBefore: skill.sampleBefore,
        sampleAfter: skill.sampleAfter,
        contactInfo: skill.contactInfo,
        skillPrompt: skill.skillPrompt,
        recommendedTemperature: skill.recommendedTemperature,
        recommendedThinking: skill.recommendedThinking,
        antiExtractEnabled: skill.antiExtractEnabled,
        visibility: skill.visibility,
        isFree: skill.isFree,
        sourceRepoUrl: skill.sourceRepoUrl,
        sourceLicense: skill.sourceLicense,
        sourceAuthor: skill.sourceAuthor,
        sourceFileUrl: skill.sourceFileUrl
      });

      expect(skill.isFree).toBe(true);
      expect(skill.antiExtractEnabled).toBe(false);
      expect(skill.visibility).toBe("public");
      expect(["MIT", "Apache-2.0"]).toContain(skill.sourceLicense);
      expect(skill.sourceAuthor.trim().length).toBeGreaterThan(0);
      expect(skill.sourceRepoUrl).toMatch(
        /^https:\/\/github\.com\/[^/]+\/[^/]+$/u
      );
      expect(
        skill.sourceFileUrl
          .toLowerCase()
          .startsWith(`${skill.sourceRepoUrl.toLowerCase()}/blob/`)
      ).toBe(true);

      expect(seenSlugs.has(skill.slug)).toBe(false);
      seenSlugs.add(skill.slug);

      const pair = `${skill.sourceRepoUrl}::${skill.sourceFileUrl}`;
      expect(seenSourcePairs.has(pair)).toBe(false);
      seenSourcePairs.add(pair);

      expect(
        forbiddenMetaRe.test(
          `${skill.title}\n${skill.tagline}\n${skill.overview}`
        )
      ).toBe(false);
      expect(forbiddenPromptRe.test(skill.skillPrompt)).toBe(false);
      expect(relativeLinkRe.test(skill.skillPrompt)).toBe(false);

      const promptBody = skill.skillPrompt
        .split("\n\n")
        .slice(1)
        .join("\n\n")
        .replace(/https?:\/\/[^\s)>\]"'`]+/giu, "");
      expect(promptBody).not.toMatch(
        /\.claude\b|story\.js|(?:python3?\s+)?(?:[^\s`'"]*\/)?scripts\/[^\s)]+\.py|\.novel\//iu
      );
      expect(promptBody).not.toMatch(/\bstory\s+reindex\b/iu);

      repos.add(skill.sourceRepoUrl);
      workspaces.add(skill.workspaceType);
      stages.add(skill.stageTag);
      domains.add(skill.domain);
    }

    expect(repos.size).toBe(28);
    expect(domains.size).toBe(8);
    for (const ws of EXPERT_WORKSPACE_TYPES) {
      expect(workspaces.has(ws)).toBe(true);
    }
    for (const st of EXPERT_STAGE_TAGS) {
      expect(stages.has(st)).toBe(true);
    }
  });

  it("strips YAML frontmatter, neutralizes relative links & CLI calls, and enforces prompt size cap", () => {
    const raw = `---
name: sample-skill
description: test
---

# Title
Read [guide](references/guide.md) and [helper](../other/helper.py).
Also see ../extra/notes.md and run python3 .novel/scripts/run.py in ~/.claude/skills.`;

    const stripped = stripYamlFrontmatter(raw);
    expect(stripped.startsWith("# Title")).toBe(true);

    const cleaned = neutralizeRelativeLinksAndCli(stripped, {
      sourceRepoUrl: "https://github.com/org/repo",
      branch: "main",
      filePath: "skills/demo/SKILL.md",
      inlinedPaths: new Set(["skills/demo/references/guide.md"])
    });
    expect(cleaned).toContain("**guide**（已内联于文末参考资料）");
    expect(cleaned).toContain(
      "https://github.com/org/repo/blob/main/skills/other/helper.py"
    );
    expect(cleaned).not.toMatch(
      /(?:\]\((?:\.\.?\/|references\/)|(?:^|\s)(?:\.\.?\/)[a-zA-Z0-9_-]+\.md)/iu
    );
    expect(cleaned).not.toContain(".claude/skills");

    const cliSamples = neutralizeRelativeLinksAndCli(
      [
        "Check `.claude/product-marketing.md` before drafting.",
        "Run `story-maintenance/scripts/story.js` or `node <checkout>/bin/story.js`.",
        "Rebuild with `story reindex .` after edits.",
        "Run `python3 scripts/check_prose.py draft.md` and `scripts/finalize_package.py out.md`.",
        "Keep https://github.com/org/repo/blob/main/scripts/check.py intact."
      ].join("\n"),
      {
        sourceRepoUrl: "https://github.com/org/repo",
        branch: "main",
        filePath: "skills/demo/SKILL.md",
        inlinedPaths: new Set()
      }
    );
    expect(cliSamples).toContain(
      "https://github.com/org/repo/blob/main/scripts/check.py"
    );
    const cliSamplesWithoutHttp = cliSamples.replace(/https:\/\/[^\s]+/gu, "");
    expect(cliSamplesWithoutHttp).not.toMatch(
      /\.claude\b|story\.js|\bstory\s+reindex\b|(?:python3?\s+)?(?:[^\s`'"]*\/)?scripts\/[^\s)]+\.py|\.novel\//iu
    );

    const sanitized = sanitizeForbiddenPromptMarkers(
      "Remove forgotten placeholders, TODO items, and 占位 text."
    );
    expect(sanitized).not.toMatch(/\b(placeholder|todo)\b|占位/iu);

    expect(() =>
      buildNormalizedSkillPrompt({
        mainMarkdown: "A".repeat(200),
        inlinedRefs: [],
        sourceRepoUrl: "https://github.com/org/repo",
        branch: "main",
        filePath: "SKILL.md",
        isChinesePreferred: false,
        maxChars: 100
      })
    ).toThrow(/out of bounds/u);
  });

  it("preserves https URLs inside markdown links and parentheses when paths contain scripts/*.py or story.js", () => {
    const ctx = {
      sourceRepoUrl: "https://github.com/org/repo",
      branch: "main",
      filePath: "skills/writing/SKILL.md",
      inlinedPaths: new Set<string>()
    };

    const cases: ReadonlyArray<readonly [string, string]> = [
      [
        "See [runner](https://github.com/org/repo/blob/main/scripts/run.py) now.",
        "See [runner](https://github.com/org/repo/blob/main/scripts/run.py) now."
      ],
      [
        "See [story](https://github.com/org/repo/blob/main/bin/story.js) now.",
        "See [story](https://github.com/org/repo/blob/main/bin/story.js) now."
      ],
      [
        "See [helper](scripts/run.py) for reference.",
        "See [helper](https://github.com/org/repo/blob/main/skills/writing/scripts/run.py) for reference."
      ],
      [
        "See (https://github.com/org/repo/blob/main/scripts/run.py) now.",
        "See (https://github.com/org/repo/blob/main/scripts/run.py) now."
      ],
      [
        "See (https://github.com/org/repo/blob/main/bin/story.js) now.",
        "See (https://github.com/org/repo/blob/main/bin/story.js) now."
      ]
    ];

    for (const [input, expected] of cases) {
      expect(neutralizeRelativeLinksAndCli(input, ctx)).toBe(expected);
    }

    // Combined text also preserves all URLs while still neutralizing bare local CLI invocations
    const combined = neutralizeRelativeLinksAndCli(
      [
        ...cases.map(([input]) => input),
        "Run `python3 scripts/local_only.py` and `node bin/story.js` locally."
      ].join("\n"),
      ctx
    );
    for (const [, expected] of cases) {
      expect(combined).toContain(expected);
    }
    expect(combined).toContain(
      "(cloud workflow: local_only — local CLI omitted)"
    );
    expect(combined).toContain("the cloud story workflow");
  });
});

describe("Curated GitHub Skill SQLite Importer", () => {
  let db: MarketDatabase | undefined;
  const tempDirs: string[] = [];

  afterEach(() => {
    db?.close();
    db = undefined;
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && existsSync(dir)) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    vi.restoreAllMocks();
  });

  it("exits cleanly on --help and -h without creating or mutating a database", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "writer-cli-help-"));
    tempDirs.push(tempDir);
    const dbPath = join(tempDir, "should-not-exist.db");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    for (const flag of ["--help", "-h"]) {
      const res = await runSkillSyncCli([flag, "--db", dbPath]);
      expect(res).toBeUndefined();
      expect(existsSync(dbPath)).toBe(false);
    }

    expect(logSpy).toHaveBeenCalledTimes(2);
    expect(String(logSpy.mock.calls[0]?.[0] ?? "")).toContain(
      "Usage: import-github-skills"
    );
  });

  it("exposes 2-parameter importer signature and supports dry-run without mutating DB", async () => {
    expect(importCuratedSkills.length).toBe(2);

    db = await openMarketDatabase({
      dbPath: ":memory:",
      masterKey: TEST_MASTER_KEY
    });

    const drySummary = await importCuratedSkills(db.sqlite, TEST_MASTER_KEY, {
      dryRun: true
    });
    expect(drySummary).toEqual({
      total: 120,
      inserted: 120,
      updated: 0,
      unchanged: 0,
      dryRun: true,
      curatorUserId: CURATOR_USER_ID
    });

    const expertCount = (
      db.sqlite.prepare("SELECT COUNT(*) AS c FROM experts").get() as {
        c: number;
      }
    ).c;
    const ftsCount = (
      db.sqlite.prepare("SELECT COUNT(*) AS c FROM experts_fts").get() as {
        c: number;
      }
    ).c;
    const curatorRow = db.sqlite
      .prepare("SELECT id FROM users WHERE id = ?")
      .get(CURATOR_USER_ID);
    expect(expertCount).toBe(0);
    expect(ftsCount).toBe(0);
    expect(curatorRow).toBeUndefined();
  });

  it("imports all 120 skills idempotently, keeps FTS5 & human user count clean, and preserves paid experts", async () => {
    db = await openMarketDatabase({
      dbPath: ":memory:",
      masterKey: TEST_MASTER_KEY
    });

    // Seed a paid user & paid expert to verify non-interference
    db.sqlite
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, role, is_system, status, created_at)
         VALUES ('usr_paid_author', 'paid_author', 'paid@example.test', 'hash', 'Paid Author', 'user', 0, 'active', '2026-12-01T00:00:00Z')`
      )
      .run();
    const expertService = new ExpertService(db.sqlite, TEST_MASTER_KEY);
    const paid = expertService.createExpert("usr_paid_author", {
      title: "付费精修师",
      tagline: "保留付费验证链路测试专用专家",
      overview: "用于验证开源导入脚本不会影响已有付费专家条目。",
      workspaceType: "general",
      stageTag: "polish-deai",
      tags: ["付费"],
      usageGuide: "",
      sampleBefore: "",
      sampleAfter: "",
      contactInfo: "",
      skillPrompt: "这是一段用于测试付费专家保留逻辑的系统提示词。",
      recommendedTemperature: 0.7,
      recommendedThinking: "medium",
      antiExtractEnabled: true,
      visibility: "public",
      isFree: false
    });

    const first = await importCuratedSkills(db.sqlite, TEST_MASTER_KEY);
    expect(first).toEqual({
      total: 120,
      inserted: 120,
      updated: 0,
      unchanged: 0,
      dryRun: false,
      curatorUserId: CURATOR_USER_ID
    });

    const totalExperts = (
      db.sqlite.prepare("SELECT COUNT(*) AS c FROM experts").get() as {
        c: number;
      }
    ).c;
    const totalFts = (
      db.sqlite.prepare("SELECT COUNT(*) AS c FROM experts_fts").get() as {
        c: number;
      }
    ).c;
    expect(totalExperts).toBe(121);
    expect(totalFts).toBe(121);

    // Curator user must be system & disabled so human user count stays 1 (usr_paid_author only)
    const humanUsers = (
      db.sqlite
        .prepare(
          "SELECT COUNT(*) AS c FROM users WHERE is_system = 0 AND role = 'user'"
        )
        .get() as { c: number }
    ).c;
    expect(humanUsers).toBe(1);

    // Verify encrypted prompt roundtrip and FTS5 search in both CJK & English
    const firstCurated = CURATED_GITHUB_SKILLS[0]!;
    const storedRow = db.sqlite
      .prepare(
        `SELECT encrypted_prompt_ciphertext, encrypted_prompt_iv, encrypted_prompt_tag, version
         FROM experts WHERE slug = ?`
      )
      .get(firstCurated.slug) as {
      encrypted_prompt_ciphertext: string;
      encrypted_prompt_iv: string;
      encrypted_prompt_tag: string;
      version: number;
    };
    expect(storedRow.version).toBe(1);
    expect(
      decryptExpertPrompt(
        {
          ciphertext: storedRow.encrypted_prompt_ciphertext,
          iv: storedRow.encrypted_prompt_iv,
          authTag: storedRow.encrypted_prompt_tag
        },
        TEST_MASTER_KEY
      )
    ).toBe(firstCurated.skillPrompt);

    const freeCatalog = expertService.listPublic({ pricing: "free" });
    expect(freeCatalog).toHaveLength(120);

    const cjkHits = expertService.listPublic({
      query: "黄金三章",
      pricing: "free"
    });
    expect(cjkHits.length).toBeGreaterThanOrEqual(1);

    const enHits = expertService.listPublic({
      query: "Pinker",
      pricing: "free"
    });
    expect(enHits.some((item) => item.slug === "fabric-pinker-prose")).toBe(
      true
    );

    // Second run must be strictly idempotent
    const second = await importCuratedSkills(db.sqlite, TEST_MASTER_KEY);
    expect(second).toEqual({
      total: 120,
      inserted: 0,
      updated: 0,
      unchanged: 120,
      dryRun: false,
      curatorUserId: CURATOR_USER_ID
    });

    // Paid expert remains untouched
    const paidDetail = expertService.getPublicDetail(paid.id);
    expect(paidDetail.isFree).toBe(false);
    expect(paidDetail.version).toBe(1);

    // Updating a skill increments version while preserving run_count
    db.sqlite
      .prepare("UPDATE experts SET run_count = 42 WHERE slug = ?")
      .run(firstCurated.slug);
    const modifiedSkill = {
      ...firstCurated,
      tagline: "更新后的网文正文扩写定位描述"
    };
    const third = await importCuratedSkills(db.sqlite, TEST_MASTER_KEY, {
      skills: [modifiedSkill]
    });
    expect(third.updated).toBe(1);

    const updatedRow = db.sqlite
      .prepare("SELECT version, run_count, tagline FROM experts WHERE slug = ?")
      .get(firstCurated.slug) as {
      version: number;
      run_count: number;
      tagline: string;
    };
    expect(updatedRow.version).toBe(2);
    expect(updatedRow.run_count).toBe(42);
    expect(updatedRow.tagline).toBe("更新后的网文正文扩写定位描述");
  });
});
