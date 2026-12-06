import { existsSync, readdirSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export interface CuratedSkillRecord {
  readonly slug?: string;
  readonly title: string;
  readonly tagline: string;
  readonly overview: string;
  readonly workspaceType: string;
  readonly stageTag: string;
  readonly tags: readonly string[];
  readonly skillPrompt: string;
  readonly recommendedTemperature: number;
  readonly recommendedThinking: string;
  readonly sourceRepoUrl: string;
  readonly sourceLicense: string;
  readonly sourceAuthor: string;
  readonly sourceFileUrl: string;
  readonly domain?: string;
  readonly category?: string;
  readonly isFree?: boolean;
}

export interface LoadedCurationApi {
  readonly skills: readonly CuratedSkillRecord[];
  readonly runImport: (
    sqlite: DatabaseSync,
    masterKey: Buffer
  ) => Promise<unknown>;
}

const helpersDir = dirname(fileURLToPath(import.meta.url));
const marketRoot = resolve(helpersDir, "../..");

function isSkillArray(val: unknown): val is CuratedSkillRecord[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    typeof val[0] === "object" &&
    val[0] !== null &&
    "skillPrompt" in val[0] &&
    "sourceRepoUrl" in val[0]
  );
}

export async function loadCurationApi(): Promise<LoadedCurationApi> {
  const curationDir = join(marketRoot, "server", "curation");
  if (!existsSync(curationDir)) {
    throw new Error(
      `M4 curation module not implemented yet: missing ${curationDir}`
    );
  }

  const tsFiles = readdirSync(curationDir)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .map((f) => join(curationDir, f));

  const importScriptPath = join(
    marketRoot,
    "scripts",
    "import-github-skills.ts"
  );
  if (existsSync(importScriptPath)) {
    tsFiles.push(importScriptPath);
  }

  let skills: readonly CuratedSkillRecord[] | undefined;
  let importerFn:
    ((...args: unknown[]) => unknown | Promise<unknown>) | undefined;

  for (const file of tsFiles) {
    const mod = (await import(
      /* @vite-ignore */ pathToFileURL(file).href
    )) as Record<string, unknown>;
    for (const [key, exported] of Object.entries(mod)) {
      if (!skills && isSkillArray(exported)) {
        skills = exported;
      } else if (
        !skills &&
        typeof exported === "function" &&
        /load|get|curated|skills/iu.test(key) &&
        exported.length === 0
      ) {
        try {
          const res = await exported();
          if (isSkillArray(res)) skills = res;
        } catch {
          // Ignore non-getter functions.
        }
      }
      if (
        !importerFn &&
        typeof exported === "function" &&
        /import/iu.test(key)
      ) {
        importerFn = exported as (...args: unknown[]) => unknown;
      }
    }
  }

  if (!skills) {
    throw new Error(
      "M4 curation dataset not found in server/curation/*.ts (expected exported skill array with skillPrompt & sourceRepoUrl)"
    );
  }
  if (!importerFn) {
    throw new Error(
      "M4 curation importer function not found in server/curation/*.ts or scripts/import-github-skills.ts"
    );
  }

  const prefersObjectSignature = (
    fn: (...args: unknown[]) => unknown
  ): boolean => {
    if (fn.length >= 2) return false;
    const src = Function.prototype.toString.call(fn).trim();
    const openIdx = src.indexOf("(");
    if (openIdx >= 0) {
      let depth = 0;
      let closeIdx = -1;
      for (let i = openIdx; i < src.length; i++) {
        const ch = src[i];
        if (ch === "(") depth++;
        else if (ch === ")") {
          depth--;
          if (depth === 0) {
            closeIdx = i;
            break;
          }
        }
      }
      if (closeIdx > openIdx) {
        const params = src.slice(openIdx + 1, closeIdx).trim();
        if (params.startsWith("{")) return true;
        let brace = 0;
        let bracket = 0;
        let paren = 0;
        for (const ch of params) {
          if (ch === "{") brace++;
          else if (ch === "}") brace--;
          else if (ch === "[") bracket++;
          else if (ch === "]") bracket--;
          else if (ch === "(") paren++;
          else if (ch === ")") paren--;
          else if (ch === "," && brace === 0 && bracket === 0 && paren === 0) {
            return false;
          }
        }
      }
    }
    return fn.length <= 1;
  };

  return {
    skills,
    async runImport(sqlite, masterKey) {
      if (prefersObjectSignature(importerFn!)) {
        return await importerFn!({ sqlite, db: sqlite, masterKey });
      }
      return await importerFn!(sqlite, masterKey);
    }
  };
}
