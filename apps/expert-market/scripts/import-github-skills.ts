import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CuratedImportSummary,
  CuratedSkillRecord
} from "../server/curation/types";

interface CliOptions {
  readonly dbPath: string;
  readonly masterKeyRaw: string | undefined;
  readonly envFile: string | undefined;
  readonly refresh: boolean;
  readonly dryRun: boolean;
  readonly help: boolean;
}

const USAGE_TEXT =
  "Usage: import-github-skills [--db <path>] [--master-key <key>] [--env-file <path>] [--offline|--refresh] [--dry-run] [--help]";

function parseEnvFile(filePath: string): Record<string, string> {
  const absPath = resolve(process.cwd(), filePath);
  if (!existsSync(absPath)) {
    throw new Error(`Env file not found: ${absPath}`);
  }
  const content = readFileSync(absPath, "utf8");
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) {
      result[key] = val;
    }
  }
  return result;
}

function parseCliArgs(rawArgs: readonly string[]): CliOptions {
  const args = rawArgs[0] === "--" ? rawArgs.slice(1) : rawArgs;
  let dbArg: string | undefined;
  let masterKeyArg: string | undefined;
  let envFile: string | undefined;
  let refresh = false;
  let dryRun = false;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (!token) continue;
    if (token === "--refresh") {
      refresh = true;
    } else if (token === "--offline") {
      refresh = false;
    } else if (token === "--dry-run") {
      dryRun = true;
    } else if (token === "--db") {
      const next = args[++i];
      if (!next) throw new Error("Missing value for --db");
      dbArg = next;
    } else if (token.startsWith("--db=")) {
      dbArg = token.slice("--db=".length);
    } else if (token === "--master-key") {
      const next = args[++i];
      if (!next) throw new Error("Missing value for --master-key");
      masterKeyArg = next;
    } else if (token.startsWith("--master-key=")) {
      masterKeyArg = token.slice("--master-key=".length);
    } else if (token === "--env-file") {
      const next = args[++i];
      if (!next) throw new Error("Missing value for --env-file");
      envFile = next;
    } else if (token.startsWith("--env-file=")) {
      envFile = token.slice("--env-file=".length);
    } else if (token === "--help" || token === "-h") {
      console.log(USAGE_TEXT);
      return {
        dbPath: "",
        masterKeyRaw: undefined,
        envFile: undefined,
        refresh: false,
        dryRun: false,
        help: true
      };
    } else {
      throw new Error(`Unknown CLI argument: ${token}`);
    }
  }

  const fileEnv = envFile ? parseEnvFile(envFile) : {};
  const dbPath = resolve(
    process.cwd(),
    dbArg ??
      process.env.EXPERT_MARKET_DB_PATH ??
      fileEnv.EXPERT_MARKET_DB_PATH ??
      "data/expert-market.db"
  );
  const masterKeyRaw =
    masterKeyArg ?? process.env.EXPERT_MASTER_KEY ?? fileEnv.EXPERT_MASTER_KEY;

  return {
    dbPath,
    masterKeyRaw,
    envFile,
    refresh,
    dryRun,
    help: false
  };
}

export async function runSkillSyncCli(
  argv: readonly string[] = process.argv.slice(2)
): Promise<CuratedImportSummary | undefined> {
  const opts = parseCliArgs(argv);
  if (opts.help) {
    return undefined;
  }
  const { resolveMasterKey } = await import("../server/crypto");
  const { openMarketDatabase } = await import("../server/db");
  const { importCuratedSkills } = await import("../server/curation/importer");

  const masterKey = resolveMasterKey(opts.masterKeyRaw);
  let refreshedSkills: readonly CuratedSkillRecord[] | undefined;

  if (opts.refresh) {
    const { fetchAndMaterializeCuratedSkills } =
      await import("../server/curation/sources/fetcher");
    refreshedSkills = await fetchAndMaterializeCuratedSkills({
      writeSnapshot: !opts.dryRun
    });
  }

  const marketDb = await openMarketDatabase({
    dbPath: opts.dbPath,
    masterKey
  });
  try {
    const summary = await importCuratedSkills(marketDb.sqlite, masterKey, {
      dryRun: opts.dryRun,
      ...(refreshedSkills ? { skills: refreshedSkills } : {})
    });
    console.log(
      JSON.stringify({
        dbPath: opts.dbPath,
        mode: opts.refresh ? "refresh" : "offline",
        ...summary
      })
    );
    return summary;
  } finally {
    marketDb.close();
  }
}

function safeRealpath(filePath: string): string {
  try {
    return realpathSync(filePath);
  } catch {
    return resolve(filePath);
  }
}

const resolvedSelf = safeRealpath(fileURLToPath(import.meta.url));
const resolvedArgv = process.argv[1] ? safeRealpath(process.argv[1]) : "";
const isSameEntry =
  process.platform === "win32"
    ? resolvedArgv.toLowerCase() === resolvedSelf.toLowerCase()
    : resolvedArgv === resolvedSelf;

if (
  resolvedArgv &&
  /import-github-skills\.(?:ts|mjs)$/u.test(resolvedSelf) &&
  isSameEntry
) {
  runSkillSyncCli(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
