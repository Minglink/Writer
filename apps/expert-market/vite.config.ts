import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const apiTarget =
  process.env.EXPERT_MARKET_API_ORIGIN ?? "http://127.0.0.1:4318";

export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: "dist/web",
    emptyOutDir: true
  },
  server: {
    port: 5188,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true
      },
      "/v1": {
        target: apiTarget,
        changeOrigin: true
      },
      "/downloads": {
        target: apiTarget,
        changeOrigin: true
      }
    }
  }
});
