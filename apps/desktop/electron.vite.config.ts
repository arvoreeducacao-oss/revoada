import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { appFrameOrigin, buildTarget, frameOrigin } from "./build-target";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  main: { define: buildTarget, plugins: [externalizeDepsPlugin({ exclude: ["@parrot/shared"] })] },
  preload: { plugins: [externalizeDepsPlugin({ exclude: ["@parrot/shared"] })] },
  renderer: {
    plugins: [react(), frameOrigin(appFrameOrigin)],
    define: { __PARROT_WEB_VERSION__: JSON.stringify(pkg.version) },
    resolve: { alias: { "@": resolve(__dirname, "src/renderer") } },
  },
});
