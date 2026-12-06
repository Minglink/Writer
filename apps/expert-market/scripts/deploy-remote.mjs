import { spawn } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const host = process.env.DEPLOY_HOST?.trim();
const user = process.env.DEPLOY_USER?.trim() || "root";
const port = process.env.DEPLOY_PORT?.trim() || "22";

if (!host) {
  console.error(
    "Missing DEPLOY_HOST environment variable (e.g. DEPLOY_HOST=market.example.test)."
  );
  process.exit(1);
}

const packageRoot = resolve(import.meta.dirname, "..");
const stageRoot = join(tmpdir(), `writer-expert-market-stage-${Date.now()}`);
const stageFilesDir = join(stageRoot, "bundle");
const tarballPath = join(stageRoot, "bundle.tar.gz");
const askpassPath = join(stageRoot, "askpass.cmd");

mkdirSync(join(stageFilesDir, "deploy"), { recursive: true });
cpSync(join(packageRoot, "dist"), join(stageFilesDir, "dist"), {
  recursive: true
});

for (const name of [
  "nginx-expert-market.conf",
  "writer-expert-market.service",
  "provision-ubuntu.sh"
]) {
  const raw = readFileSync(join(packageRoot, "deploy", name), "utf8");
  writeFileSync(
    join(stageFilesDir, "deploy", name),
    raw.replace(/\r\n/gu, "\n"),
    "utf8"
  );
}

writeFileSync(askpassPath, "@echo off\r\necho %DEPLOY_SSH_PASS%\r\n", "utf8");

function runProc(cmd, args, options = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, {
      stdio: options.stdinBuffer ? ["pipe", "inherit", "inherit"] : "inherit",
      env: options.env ?? process.env
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${cmd} exited with code ${code}`));
    });
    if (options.stdinBuffer && child.stdin) {
      child.stdin.on("error", () => {});
      child.stdin.end(options.stdinBuffer);
    }
  });
}

try {
  await runProc("tar", ["-czf", tarballPath, "-C", stageFilesDir, "."]);

  const sshEnv = { ...process.env };
  if (process.env.DEPLOY_SSH_PASS) {
    sshEnv.SSH_ASKPASS = askpassPath;
    sshEnv.SSH_ASKPASS_REQUIRE = "force";
    sshEnv.DISPLAY = "1";
  }

  const tarBuffer = readFileSync(tarballPath);
  const remoteCmd =
    "mkdir -p /opt/writer-expert-market && rm -rf /opt/writer-expert-market/dist && tar -xzf - -C /opt/writer-expert-market && chmod +x /opt/writer-expert-market/deploy/provision-ubuntu.sh && bash /opt/writer-expert-market/deploy/provision-ubuntu.sh";

  await runProc(
    "ssh",
    [
      "-p",
      port,
      "-o",
      "StrictHostKeyChecking=accept-new",
      "-o",
      "ConnectTimeout=20",
      `${user}@${host}`,
      remoteCmd
    ],
    { env: sshEnv, stdinBuffer: tarBuffer }
  );
} finally {
  rmSync(stageRoot, { recursive: true, force: true });
}
