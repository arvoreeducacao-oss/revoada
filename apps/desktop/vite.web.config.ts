import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { frameOrigin } from "./build-target";
import { parrotPwa } from "./pwa/plugin";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  root: resolve(__dirname, "src/renderer"),
  publicDir: resolve(__dirname, "src/renderer/public"),
  base: "/",
  plugins: [react(), frameOrigin(""), parrotPwa({ serviceWorker: resolve(__dirname, "pwa/service-worker.js") })],
  define: { __PARROT_WEB_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { "@": resolve(__dirname, "src/renderer") } },
  worker: { format: "es" },
  build: { outDir: resolve(__dirname, "out/web"), emptyOutDir: true, target: "es2022" },
});
