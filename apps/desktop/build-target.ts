import type { Plugin } from "vite";

const serverUrl = process.env.REVOADA_SERVER_URL?.replace(/\/$/, "");

export const buildTarget = {
  __REVOADA_SERVER_URL__: JSON.stringify(serverUrl ?? "http://localhost:4000"),
  __REVOADA_DICTATION_APPS__: JSON.stringify((process.env.REVOADA_DICTATION_APPS ?? "").split(",").map((id) => id.trim()).filter(Boolean)),
};

export const appFrameOrigin = serverUrl ? new URL(serverUrl).origin : "https:";

export const frameOrigin = (origin: string): Plugin => ({
  name: "revoada-frame-origin",
  transformIndexHtml: { order: "pre", handler: (html) => html.replace("%REVOADA_FRAME_ORIGIN%", origin) },
});
