import { writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { build } from "vite";

const nodeExternals = [
  ...builtinModules,
  ...builtinModules.map((mod) => `node:${mod}`)
];

await build({
  configFile: false,
  ssr: {
    noExternal: true,
    external: nodeExternals
  },
  build: {
    ssr: "server/index.ts",
    outDir: "dist/server",
    emptyOutDir: true,
    target: "node24",
    minify: false,
    rollupOptions: {
      external: (id) => id.startsWith("node:") || builtinModules.includes(id),
      output: {
        entryFileNames: "index.mjs",
        format: "es"
      }
    }
  }
});

await build({
  configFile: false,
  publicDir: false,
  ssr: {
    noExternal: true,
    external: nodeExternals
  },
  build: {
    ssr: "scripts/import-github-skills.ts",
    outDir: "dist/server",
    emptyOutDir: false,
    target: "node24",
    minify: false,
    rollupOptions: {
      external: (id) => id.startsWith("node:") || builtinModules.includes(id),
      output: {
        entryFileNames: "import-github-skills.mjs",
        format: "es"
      }
    }
  }
});

writeFileSync(
  "dist/package.json",
  JSON.stringify(
    { name: "@writer/expert-market", version: "0.2.0", type: "module" },
    null,
    2
  ) + "\n",
  "utf8"
);
