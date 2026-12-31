import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

const ICON_VERSION = "?v=3";

const HEAD_TAGS = [
  { tag: "meta", attrs: { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" } },
  { tag: "meta", attrs: { name: "description", content: "Chat de texto, voz, tela e câmera do seu time" } },
  { tag: "meta", attrs: { name: "theme-color", content: "#131215" } },
  { tag: "meta", attrs: { name: "color-scheme", content: "dark" } },
  { tag: "meta", attrs: { name: "tools-app", content: "edge-to-edge" } },
  { tag: "meta", attrs: { name: "mobile-web-app-capable", content: "yes" } },
  { tag: "meta", attrs: { name: "apple-mobile-web-app-capable", content: "yes" } },
  { tag: "meta", attrs: { name: "apple-mobile-web-app-title", content: "Revoada" } },
  { tag: "meta", attrs: { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" } },
  { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" } },
  { tag: "link", attrs: { rel: "apple-touch-icon", href: `/icons/apple-touch-icon.png${ICON_VERSION}` } },
] as const;

export const parrotPwa = (options: { serviceWorker: string }): Plugin => ({
  name: "parrot-pwa",
  apply: "build",
  transformIndexHtml: () => HEAD_TAGS.map((tag) => ({ ...tag, injectTo: "head" as const })),
  generateBundle(_options, bundle) {
    const entry = Object.values(bundle).find((file) => file.type === "chunk" && file.isEntry);
    const styles = Object.keys(bundle).filter((name) => name.endsWith(".css"));
    const icons = ["icon-192", "icon-512", "maskable-192", "maskable-512", "apple-touch-icon"].map((name) => `/icons/${name}.png${ICON_VERSION}`);
    const precache = ["/", "/manifest.webmanifest", ...icons];
    if (entry) precache.push(`/${entry.fileName}`);
    for (const style of styles) precache.push(`/${style}`);

    const version = createHash("sha256").update(precache.join("\n")).digest("hex").slice(0, 12);
    const source = readFileSync(resolve(options.serviceWorker), "utf8")
      .replace("__PARROT_VERSION__", version)
      .replace("__PARROT_PRECACHE__", JSON.stringify(precache));

    this.emitFile({ type: "asset", fileName: "sw.js", source });
  },
});
