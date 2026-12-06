import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

import { assertElectronLaunchAllowed } from "../../../tools/electron-launch-environment.mjs";

assertElectronLaunchAllowed();

const [, , kind, output, electronFlag, fixtureUrl] = process.argv;
const fixtures = { style: "Style", long: "Long" };
if (!fixtures[kind] || !output)
  throw new Error("Expected style|long and output directory");
const root = fileURLToPath(new URL("../../..", import.meta.url));
const suffix = fixtures[kind];

if (electronFlag === "--electron") {
  const { app, BrowserWindow } = await import("electron");
  app.setPath(
    "userData",
    await mkdtemp(join(tmpdir(), `analysis-${kind}-profile-`))
  );
  void app.whenReady().then(async () => {
    const win = new BrowserWindow({
      width: 1200,
      height: 900,
      show: false,
      webPreferences: { backgroundThrottling: false }
    });
    const errors = [];
    win.webContents.on("console-message", (event) => {
      if (event.level === "error") errors.push(event.message);
    });
    const execute = async (
      script,
      step = "visual assertion",
      limit = 30_000
    ) => {
      let timer;
      try {
        return await Promise.race([
          win.webContents.executeJavaScript(script),
          new Promise((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    `Probe timed out during ${kind} ${step}${errors.length ? `; renderer: ${errors.join(" | ")}` : ""}`
                  )
                ),
              limit
            );
            timer.unref();
          })
        ]);
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      await mkdir(output, { recursive: true });
      await win.loadURL(fixtureUrl);
      await execute(
        `new Promise(resolve => { const timer = setInterval(() => { if (window.run${suffix}AnalysisProbe) { clearInterval(timer); resolve(); } }, 20); })`,
        "fixture load"
      );
      // Hidden Windows windows can emit animation frames only once per second.
      const clock = await execute(
        "new Promise(resolve => requestAnimationFrame(start => requestAnimationFrame(end => resolve({ frameIntervalMs: end - start, visibility: document.visibilityState }))))",
        "renderer frame clock"
      );
      const interactions = await execute(
        `run${suffix}AnalysisProbe()`,
        "interaction assertions",
        120_000
      );
      const samples = [];
      for (const [scheme, size, width, height, processOpen] of [
        ["light", 14, 1200, 900, false],
        ["dark", 14, 1200, 900, false],
        ["light", 24, 640, 800, false],
        ["dark", 24, 640, 800, false],
        ["light", 14, 1200, 900, true],
        ["dark", 24, 640, 800, true]
      ]) {
        win.setContentSize(width, height);
        samples.push(
          await execute(
            `show${suffix}AnalysisProbe('${scheme}', ${size}, ${processOpen})`
          )
        );
        await writeFile(
          join(
            output,
            `${scheme}-${size}-${processOpen ? "process" : "page"}.png`
          ),
          (await win.capturePage()).toPNG()
        );
      }
      for (const [scheme, size, width, height] of [
        ["light", 14, 1200, 900],
        ["dark", 24, 640, 800]
      ]) {
        win.setContentSize(width, height);
        await execute(
          `show${suffix}AnalysisProbe('${scheme}', ${size}, false)`
        );
        samples.push(
          await execute(`(async () => {
          const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const trigger = document.querySelector('.analysis-model-trigger');
          if (!trigger || trigger.disabled) throw new Error('Model settings must be available after a run');
          trigger.click();
          await frame();
          const panel = document.querySelector('.analysis-model-panel');
          if (!panel) throw new Error('Model settings panel did not open');
          const control = panel.querySelector('[role="combobox"]');
          control.click();
          await frame();
          const menu = document.getElementById(control.getAttribute('aria-controls'));
          if (!menu) throw new Error('Model menu did not open');
          // Allow Vue's deferred enter transition to start before collecting animations.
          await new Promise(resolve => setTimeout(resolve, 150));
          await Promise.all(menu.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
          await frame();
          for (const element of [panel, menu]) {
            const rect = element.getBoundingClientRect();
            if (rect.left < 0 || rect.right > innerWidth + 1 || rect.top < 0 || rect.bottom > innerHeight + 1 || element.scrollWidth > element.clientWidth + 1)
              throw new Error('Model settings must fit the viewport');
          }
          const menuRect = menu.getBoundingClientRect();
          let clickableOption = false;
          const hits = [];
          for (const option of menu.querySelectorAll('[role="option"]:not(:disabled)')) {
            const rect = option.getBoundingClientRect();
            const top = Math.max(menuRect.top, rect.top);
            const bottom = Math.min(menuRect.bottom, rect.bottom);
            const left = Math.max(menuRect.left, rect.left);
            const right = Math.min(menuRect.right, rect.right);
            if (bottom <= top || right <= left) continue;
            const x = (left + right) / 2;
            const y = (top + bottom) / 2;
            const hit = document.elementFromPoint(x, y);
            hits.push({ x, y, tag: hit?.tagName, classes: hit?.className });
            if (option.contains(hit)) {
              clickableOption = true;
              break;
            }
          }
          if (!clickableOption)
            throw new Error('No visible model option received the pointer: ' + JSON.stringify({
              menuRect: menuRect.toJSON(),
              panelRect: panel.getBoundingClientRect().toJSON(),
              menuZ: getComputedStyle(menu).zIndex,
              menuPointerEvents: getComputedStyle(menu).pointerEvents,
              menuClass: menu.className,
              hits
            }));
          return { scheme: '${scheme}', size: ${size}, modelSettings: true, menuAbovePanel: true };
        })()`)
        );
        await writeFile(
          join(output, `${scheme}-${size}-model-settings.png`),
          (await win.capturePage()).toPNG()
        );
        await execute(`(async () => {
          const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          document.querySelector('.popup-select-menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await frame();
          const panel = document.querySelector('.analysis-model-panel');
          if (!panel) throw new Error('Closing the model menu must keep settings open');
          panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await frame();
          if (document.querySelector('.analysis-model-panel') || document.activeElement !== document.querySelector('.analysis-model-trigger'))
            throw new Error('Closing settings must restore the trigger focus');
        })()`);
      }
      if (errors.length) throw new Error(errors.join("\n"));
      await writeFile(
        join(output, "result.json"),
        JSON.stringify({ interactions, samples, clock }, null, 2)
      );
      console.log(JSON.stringify({ kind, interactions, samples, clock }));
    } catch (error) {
      await writeFile(
        join(output, "failure.png"),
        (await win.capturePage()).toPNG()
      ).catch(() => {});
      console.error(error);
      process.exitCode = 1;
    } finally {
      win.destroy();
      app.exit(process.exitCode ?? 0);
    }
  });
} else {
  const { createServer } = await import("vite");
  const { default: vue } = await import("@vitejs/plugin-vue");
  const require = createRequire(import.meta.url);
  const server = await createServer({
    root,
    configFile: false,
    publicDir: resolve(root, "apps/desktop/src/renderer/public"),
    plugins: [vue()],
    server: { port: 0, hmr: false, watch: null },
    resolve: {
      alias: [
        {
          find: "@writer/contracts/renderer",
          replacement: resolve(root, "packages/contracts/src/renderer.ts")
        }
      ]
    }
  });
  try {
    await server.listen();
    const url = new URL(
      `apps/desktop/scripts/fixtures/${kind}-analysis-probe.html`,
      server.resolvedUrls.local[0]
    );
    await new Promise((resolve, reject) => {
      const child = spawn(
        require("electron"),
        [fileURLToPath(import.meta.url), kind, output, "--electron", url.href],
        { stdio: "inherit" }
      );
      child.once("error", reject);
      child.once("exit", (code, signal) =>
        code === 0
          ? resolve()
          : reject(new Error(`Electron probe exited: ${signal ?? code}`))
      );
    });
  } finally {
    await server.close();
  }
}
