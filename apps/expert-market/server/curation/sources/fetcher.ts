import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ExpertUpsertInputSchema } from "../../../shared/contracts";
import type { CuratedManifestEntry, CuratedSkillRecord } from "../types";
import { CURATED_SKILL_MANIFEST } from "./manifest";
import { buildNormalizedSkillPrompt } from "./normalizer";

const FORBIDDEN_META_RE =
  /\b(?:placeholder|lorem ipsum|todo|fixme|fake_skill|dummy|tbd|coming soon|demo|sample)\b|占位|待补充|示例|example\.test/iu;

function encodePathSegments(filePath: string): string {
  return filePath
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function buildRawGithubUrl(
  sourceRepoUrl: string,
  branch: string,
  filePath: string
): string {
  const parsed = new URL(sourceRepoUrl);
  const segs = parsed.pathname.split("/").filter(Boolean);
  const owner = segs[0];
  const repo = segs[1]?.replace(/\.git$/iu, "");
  if (!owner || !repo) {
    throw new Error(`Invalid GitHub repository URL: ${sourceRepoUrl}`);
  }
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encodePathSegments(filePath)}`;
}

export function buildBlobGithubUrl(
  sourceRepoUrl: string,
  branch: string,
  filePath: string
): string {
  const repoBase = sourceRepoUrl.replace(/\/+$/u, "").replace(/\.git$/iu, "");
  return `${repoBase}/blob/${encodeURIComponent(branch)}/${encodePathSegments(filePath)}`;
}

async function fetchTextWithRetry(url: string, attempts = 3): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Writer-Expert-Market-Curation/1.0"
        },
        signal: AbortSignal.timeout(30_000)
      });
      if (!response.ok) {
        throw new Error(
          `HTTP ${response.status} ${response.statusText} for ${url}`
        );
      }
      const text = await response.text();
      if (text.trim().length === 0) {
        throw new Error(`Empty response body for ${url}`);
      }
      return text;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      const item = items[idx];
      if (item !== undefined) {
        results[idx] = await worker(item, idx);
      }
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function assertLicenseTextMatches(
  repoUrl: string,
  declaredLicense: "MIT" | "Apache-2.0",
  licenseText: string
): void {
  if (declaredLicense === "MIT") {
    const ok =
      /Permission is hereby granted, free of charge/iu.test(licenseText) ||
      /MIT License/iu.test(licenseText);
    if (!ok) {
      throw new Error(`MIT license verification failed for ${repoUrl}`);
    }
    return;
  }
  const ok =
    /Apache License/iu.test(licenseText) && /Version 2\.0/iu.test(licenseText);
  if (!ok) {
    throw new Error(`Apache-2.0 license verification failed for ${repoUrl}`);
  }
}

function isEntryChinesePreferred(entry: CuratedManifestEntry): boolean {
  return /[\p{Script=Han}]/u.test(entry.title);
}

export async function fetchCuratedSkillsFromGitHub(options?: {
  readonly concurrency?: number;
  readonly manifest?: readonly CuratedManifestEntry[];
}): Promise<CuratedSkillRecord[]> {
  const manifest = options?.manifest ?? CURATED_SKILL_MANIFEST;
  const concurrency = options?.concurrency ?? 6;

  // 1. Verify LICENSE files for all unique repositories
  const repoLicenseTargets = new Map<
    string,
    { repoUrl: string; branch: string; license: "MIT" | "Apache-2.0" }
  >();
  for (const entry of manifest) {
    if (!repoLicenseTargets.has(entry.sourceRepoUrl)) {
      repoLicenseTargets.set(entry.sourceRepoUrl, {
        repoUrl: entry.sourceRepoUrl,
        branch: entry.branch,
        license: entry.sourceLicense
      });
    }
  }

  await mapWithConcurrency(
    Array.from(repoLicenseTargets.values()),
    concurrency,
    async (target) => {
      const licenseUrl = buildRawGithubUrl(
        target.repoUrl,
        target.branch,
        "LICENSE"
      );
      const licenseText = await fetchTextWithRetry(licenseUrl);
      assertLicenseTextMatches(target.repoUrl, target.license, licenseText);
    }
  );

  // 2. Deduplicate raw file fetches across main files & shared references
  const rawCache = new Map<string, string>();
  const uniqueFetchKeys = new Map<
    string,
    { repoUrl: string; branch: string; path: string }
  >();
  for (const entry of manifest) {
    const mainKey = `${entry.sourceRepoUrl}::${entry.branch}::${entry.filePath}`;
    uniqueFetchKeys.set(mainKey, {
      repoUrl: entry.sourceRepoUrl,
      branch: entry.branch,
      path: entry.filePath
    });
    for (const refPath of entry.referencePaths ?? []) {
      const refKey = `${entry.sourceRepoUrl}::${entry.branch}::${refPath}`;
      uniqueFetchKeys.set(refKey, {
        repoUrl: entry.sourceRepoUrl,
        branch: entry.branch,
        path: refPath
      });
    }
  }

  await mapWithConcurrency(
    Array.from(uniqueFetchKeys.entries()),
    concurrency,
    async ([key, target]) => {
      const url = buildRawGithubUrl(target.repoUrl, target.branch, target.path);
      const text = await fetchTextWithRetry(url);
      rawCache.set(key, text);
    }
  );

  // 3. Normalize, validate schema & authenticity invariants for every skill
  const seenSlugs = new Set<string>();
  const seenSourcePairs = new Set<string>();
  const records: CuratedSkillRecord[] = [];

  for (const entry of manifest) {
    if (seenSlugs.has(entry.slug)) {
      throw new Error(`Duplicate curated slug: ${entry.slug}`);
    }
    seenSlugs.add(entry.slug);

    const sourceFileUrl = buildBlobGithubUrl(
      entry.sourceRepoUrl,
      entry.branch,
      entry.filePath
    );
    const pairKey = `${entry.sourceRepoUrl}::${sourceFileUrl}`;
    if (seenSourcePairs.has(pairKey)) {
      throw new Error(`Duplicate curated source pair: ${pairKey}`);
    }
    seenSourcePairs.add(pairKey);

    const metaCorpus = `${entry.title}\n${entry.tagline}\n${entry.overview}`;
    if (FORBIDDEN_META_RE.test(metaCorpus)) {
      throw new Error(`Forbidden metadata marker in ${entry.slug}`);
    }

    const mainKey = `${entry.sourceRepoUrl}::${entry.branch}::${entry.filePath}`;
    const mainMarkdown = rawCache.get(mainKey);
    if (!mainMarkdown) {
      throw new Error(`Missing fetched main markdown for ${entry.slug}`);
    }

    const inlinedRefs = (entry.referencePaths ?? []).map((refPath) => {
      const refKey = `${entry.sourceRepoUrl}::${entry.branch}::${refPath}`;
      const content = rawCache.get(refKey);
      if (!content) {
        throw new Error(
          `Missing fetched reference ${refPath} for ${entry.slug}`
        );
      }
      return { repoPath: refPath, content };
    });

    const skillPrompt = buildNormalizedSkillPrompt({
      mainMarkdown,
      inlinedRefs,
      sourceRepoUrl: entry.sourceRepoUrl,
      branch: entry.branch,
      filePath: entry.filePath,
      isChinesePreferred: isEntryChinesePreferred(entry)
    });

    const record: CuratedSkillRecord = {
      slug: entry.slug,
      domain: entry.domain,
      title: entry.title,
      tagline: entry.tagline,
      overview: entry.overview,
      workspaceType: entry.workspaceType,
      stageTag: entry.stageTag,
      tags: [...entry.tags],
      usageGuide: entry.usageGuide,
      sampleBefore: "",
      sampleAfter: "",
      contactInfo: "",
      skillPrompt,
      recommendedTemperature: entry.recommendedTemperature,
      recommendedThinking: entry.recommendedThinking,
      antiExtractEnabled: false,
      visibility: "public",
      isFree: true,
      sourceRepoUrl: entry.sourceRepoUrl,
      sourceLicense: entry.sourceLicense,
      sourceAuthor: entry.sourceAuthor,
      sourceFileUrl
    };

    ExpertUpsertInputSchema.parse({
      title: record.title,
      tagline: record.tagline,
      overview: record.overview,
      workspaceType: record.workspaceType,
      stageTag: record.stageTag,
      tags: [...record.tags],
      usageGuide: record.usageGuide,
      sampleBefore: record.sampleBefore,
      sampleAfter: record.sampleAfter,
      contactInfo: record.contactInfo,
      skillPrompt: record.skillPrompt,
      recommendedTemperature: record.recommendedTemperature,
      recommendedThinking: record.recommendedThinking,
      antiExtractEnabled: record.antiExtractEnabled,
      visibility: record.visibility,
      isFree: record.isFree,
      sourceRepoUrl: record.sourceRepoUrl,
      sourceLicense: record.sourceLicense,
      sourceAuthor: record.sourceAuthor,
      sourceFileUrl: record.sourceFileUrl
    });

    records.push(record);
  }

  return records;
}

export async function fetchAndMaterializeCuratedSkills(options?: {
  readonly writeSnapshot?: boolean;
  readonly snapshotPath?: string;
  readonly concurrency?: number;
}): Promise<CuratedSkillRecord[]> {
  const records = await fetchCuratedSkillsFromGitHub({
    ...(options?.concurrency !== undefined
      ? { concurrency: options.concurrency }
      : {})
  });
  if (options?.writeSnapshot !== false) {
    const targetPath =
      options?.snapshotPath ??
      fileURLToPath(new URL("./curated-skills.json", import.meta.url));
    writeFileSync(targetPath, `${JSON.stringify(records, null, 2)}\n`, "utf8");
  }
  return records;
}
