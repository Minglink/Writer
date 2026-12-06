import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const rootDir = dirname(fileURLToPath(import.meta.url));
const desktopRequire = createRequire(
  resolve(rootDir, "../desktop/package.json")
);

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: [
      {
        find: "@renderer",
        replacement: resolve(rootDir, "../desktop/src/renderer/src")
      },
      {
        find: "@writer/contracts/renderer",
        replacement: resolve(
          rootDir,
          "../../packages/contracts/src/renderer.ts"
        )
      },
      {
        find: "@writer/contracts/external-control",
        replacement: resolve(
          rootDir,
          "../../packages/contracts/src/external-control/index.ts"
        )
      },
      {
        find: "@writer/contracts/system",
        replacement: resolve(rootDir, "../../packages/contracts/src/system.ts")
      },
      {
        find: "@writer/contracts",
        replacement: resolve(rootDir, "../../packages/contracts/src/index.ts")
      },
      {
        find: "@writer/agent-runtime/provider-runtime",
        replacement: resolve(
          rootDir,
          "../../packages/agent-runtime/src/provider-runtime.ts"
        )
      },
      {
        find: "@writer/agent-runtime",
        replacement: resolve(
          rootDir,
          "../../packages/agent-runtime/src/index.ts"
        )
      },
      {
        find: "@writer/shared",
        replacement: resolve(rootDir, "../../packages/shared/src/index.ts")
      },
      {
        find: "electron",
        replacement: resolve(rootDir, "e2e/helpers/electron-stub.ts")
      },
      {
        find: "vue-i18n",
        replacement: desktopRequire.resolve("vue-i18n")
      },
      {
        find: "vitest-environment-e2e-client",
        replacement: resolve(rootDir, "e2e/helpers/e2e-vitest-env.ts")
      }
    ]
  },
  test: {
    environment: "node",
    include: ["e2e/**/*.e2e.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    maxWorkers: 1
  }
});
