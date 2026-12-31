import { config } from "./config.js";
import { channels } from "./db.js";

export const newsChannel = () => channels.all().find((channel) => channel.kind === "text" && channel.name === config.news.channel);
