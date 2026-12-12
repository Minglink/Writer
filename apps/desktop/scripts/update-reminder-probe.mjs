import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { prepareSmokeWorkspace } from "./smoke-workspace.mjs";

const script = fileURLToPath(import.meta.url);
const desktop = resolve(dirname(script), "..");
const output = resolve(process.argv[2]);
const baseline = process.argv.includes("--baseline");
if (!process.versions.electron) {
  const { default: electron } = await import("electron");
  const profile = await mkdtemp(join(tmpdir(), "writer-update-ui-"));
  try {
    await prepareSmokeWorkspace(profile);
    for (const mode of ["light", "dark"]) {
      const child = spawnSync(
        electron,
        [script, output, profile, mode, ...(baseline ? ["--baseline"] : [])],
        { cwd: desktop, windowsHide: true, stdio: "inherit", timeout: 90000 }
      );
      assert.equal(child.status, 0, child.error?.message ?? mode);
    }
  } finally {
    await rm(profile, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200
    });
  }
} else {
  const { app, BrowserWindow, ipcMain } = await import("electron");
  const profile = process.argv[3],
    mode = process.argv[4];
  app.setPath("userData", profile);
  app.setPath("documents", profile);
  app.setAppPath(desktop);
  await mkdir(output, { recursive: true });
  let checks = 0,
    downloads = 0,
    installs = 0;
  let state = {
    currentVersion: baseline ? "0.2.4" : "0.2.5",
    status: "idle",
    mandatory: false,
    releaseNotes: [],
    canDownload: false,
    canInstall: false
  };
  const version = "0.2.6";
  const mocks = {
    "get-state": () => state,
    check: () => {
      checks++;
      return (state = {
        ...state,
        status: "available",
        latestVersion: version,
        title: "写作与同步体验改进",
        releaseNotes: ["优化长篇章节切换速度。", "改善网络波动时的同步提示。"],
        canDownload: true
      });
    },
    download: async (event) => {
      downloads++;
      event.sender.send("writer:update:state", {
        ...state,
        status: "downloading",
        canDownload: false,
        percent: 45,
        transferred: 4500000,
        total: 10000000
      });
      await delay(1100);
      return (state = {
        ...state,
        status: "downloaded",
        canDownload: false,
        canInstall: true
      });
    },
    install: () => {
      installs++;
    }
  };
  const register = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, callback) =>
    register(
      channel,
      channel.startsWith("writer:update:")
        ? (mocks[channel.slice(14)] ?? callback)
        : callback
    );
  await import("../out/main/index.js");
  async function run() {
    let win;
    for (let i = 0; i < 200 && !win; i++) {
      win = BrowserWindow.getAllWindows()[0];
      await delay(60);
    }
    assert(win);
    win.webContents.setBackgroundThrottling(false);
    win.setContentSize(1200, 800);
    win.hide();
    const js = (expr) => win.webContents.executeJavaScript(expr, true);
    const wait = async (expr) => {
      for (let i = 0; i < 200; i++) {
        if (await js(expr)) return;
        await delay(60);
      }
      throw Error(
        expr +
          " checks=" +
          checks +
          " " +
          (await js(
            "document.visibilityState+' '+document.body.innerText.slice(-250)"
          ))
      );
    };
    const button = (label) =>
      "Array.from(document.querySelectorAll('button')).find(el=>el.textContent.trim()===" +
      JSON.stringify(label) +
      ")";
    const click = async (label) => {
      await wait("!!" + button(label));
      await js(button(label) + ".click()");
    };
    const shot = async (label) => {
      await delay(270);
      await writeFile(
        join(output, mode + "-" + label + ".png"),
        (await win.capturePage()).toPNG()
      );
    };
    const home = "!!document.querySelector('.account-identity-button')";
    const dialog = "!!document.querySelector('.update-dialog')";
    const manual = async () => {
      await js("document.querySelector('.account-identity-button').click()");
      await shot("03-menu");
      await click("版本更新");
      await wait(dialog);
    };
    await wait(home);
    await delay(1800);
    if (baseline) {
      assert.equal(checks, 0);
      await shot("01-start");
      await manual();
    } else {
      await wait(dialog);
      assert.equal(checks, 1);
      assert.equal(downloads, 0);
    }
    await shot("02-update");
    if (!baseline && mode === "light") {
      await click("跳过此版本");
      assert.equal(await js(dialog), false);
      await js("location.reload()");
      await delay(2400);
      await wait(home);
      await delay(1600);
      assert.equal(await js(dialog), false);
      assert.equal(checks, 2);
      await shot("01-skipped");
      await manual();
      await click("24 小时后提醒");
      await manual();
      await click("后台下载更新");
      await wait("!!document.querySelector('[role=progressbar]')");
      await shot("04-download");
      await wait("!!" + button("重启并安装"));
      await shot("05-install");
      await click("重启并安装");
      await delay(150);
      assert.equal(installs, 1);
      assert.equal(downloads, 1);
    }
    if (mode === "light") {
      await js(
        "(async()=>{localStorage.removeItem('writer.update.reminder');const {settings}=await window.writer.appearance.list();await window.writer.appearance.save({...settings,mode:'dark'})})()"
      );
    }
    console.log(mode, { checks, downloads, installs });
  }
  void run().then(
    () => app.exit(0),
    (error) => {
      console.error(error);
      app.exit(1);
    }
  );
}
