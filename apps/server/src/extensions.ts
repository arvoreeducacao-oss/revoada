import type { FastifyInstance } from "fastify";
import type { ExtensionId } from "@parrot/shared";
import { config } from "./config.js";
import { registerMusicRoutes } from "./music.js";
import { startNews } from "./news.js";
import { registerStoreGameRoutes } from "./store-games.js";

const EXTENSIONS: Record<ExtensionId, (app: FastifyInstance) => void | Promise<void>> = {
  news: startNews,
  music: registerMusicRoutes,
  store: registerStoreGameRoutes,
};

export const registerExtensions = async (app: FastifyInstance) => {
  if (!config.music.playerToken) app.log.info("música desligada: falta MUSIC_PLAYER_TOKEN");
  for (const id of config.extensions) await EXTENSIONS[id](app);
  app.log.info(`extensões ligadas: ${config.extensions.join(", ") || "nenhuma"}`);
};
