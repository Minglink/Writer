import { resolve } from "node:path";
import { createMarketServer } from "./app";
import { resolveMasterKey } from "./crypto";
import { openMarketDatabase } from "./db";

const port = Number(process.env.PORT ?? "4318");
const host = process.env.HOST ?? "0.0.0.0";
const dbPath =
  process.env.EXPERT_MARKET_DB_PATH ??
  resolve(process.cwd(), "data/expert-market.db");
const webDistDir =
  process.env.EXPERT_MARKET_WEB_DIST ?? resolve(process.cwd(), "dist/web");
const downloadsDir =
  process.env.EXPERT_MARKET_DOWNLOADS_DIR ??
  resolve(process.cwd(), "../desktop/release");

const masterKey = resolveMasterKey(process.env.EXPERT_MASTER_KEY);
const database = await openMarketDatabase({ dbPath, masterKey });
const server = createMarketServer({
  database,
  masterKey,
  webDistDir,
  downloadsDir,
  enforceCaptcha: process.env.EXPERT_MARKET_ENFORCE_CAPTCHA !== "false"
});

server.listen(port, host, () => {
  console.log(
    `[writer-expert-market] Server listening on http://${host}:${port} (db: ${dbPath})`
  );
});

function shutdown(): void {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
