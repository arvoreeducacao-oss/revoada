import { dirname, resolve } from "node:path";
import { AWAY_MOVE_MS, DEFAULT_AWAY_ROOM, enabledExtensions } from "@parrot/shared";

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Variável de ambiente obrigatória: ${name}`);
  return value;
};

const domainsIn = (value: string | undefined) => (value ?? "").split(",").map((domain) => domain.trim().toLowerCase()).filter(Boolean);

const publicUrl = env("PUBLIC_URL", "http://localhost:4000").replace(/\/$/, "");

const secret = (name: string, forDevelopment: string) => {
  const value = process.env[name] || forDevelopment;
  if (value === forDevelopment && publicUrl.startsWith("https:")) throw new Error(`Variável de ambiente obrigatória com PUBLIC_URL em https: ${name}`);
  return value;
};

const dbPath = resolve(env("DB_PATH", "./parrot.db"));

const folder = (name: string, besideDatabase: string) => resolve(process.env[name] ?? resolve(dirname(dbPath), besideDatabase));

const devAuth = process.env.PARROT_DEV_AUTH === "1" && !publicUrl.startsWith("https:");

const loginDomains = domainsIn(process.env.REVOADA_LOGIN_DOMAINS);

const awayRoomName = process.env.PARROT_AWAY_ROOM || DEFAULT_AWAY_ROOM.name;

const wantedExtensions = process.env.REVOADA_EXTENSIONS?.split(",").map((name) => name.trim()).filter(Boolean) ?? null;

const musicPlayerToken = process.env.MUSIC_PLAYER_TOKEN ?? "";

export const config = {
  port: Number(env("PORT", "4000")),
  publicUrl,
  legacyHosts: (process.env.PARROT_LEGACY_HOSTS ?? "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean),
  dbPath,
  avatarsDir: folder("AVATARS_DIR", "avatars"),
  soundsDir: folder("SOUNDS_DIR", "sounds"),
  bannersDir: folder("BANNERS_DIR", "banners"),
  extensions: enabledExtensions(wantedExtensions).filter((id) => id !== "music" || musicPlayerToken !== ""),
  attachmentsDir: folder("ATTACHMENTS_DIR", "attachments"),
  wellnessSoundsDir: process.env.REVOADA_WELLNESS_SOUNDS_DIR ?? "",
  installersDir: process.env.REVOADA_INSTALLERS_DIR ? resolve(process.env.REVOADA_INSTALLERS_DIR) : "",
  sessionSecret: secret("SESSION_SECRET", "dev-session-secret"),
  wsHeartbeatMs: Number(env("WS_HEARTBEAT_MS", "15000")),
  wellnessMinuteMs: Number(env("PARROT_WELLNESS_MINUTE_MS", "60000")),
  awayMoveMs: Number(process.env.PARROT_AWAY_MOVE_MS ?? AWAY_MOVE_MS),
  awayRoom: { name: awayRoomName, label: process.env.REVOADA_AWAY_ROOM_LABEL || awayRoomName },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    callbackOrigin: (process.env.GOOGLE_CALLBACK_ORIGIN ?? env("PUBLIC_URL", "http://localhost:4000")).replace(/\/$/, ""),
    appClientIds: (process.env.GOOGLE_APP_CLIENT_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean),
  },
  livekit: {
    url: env("LIVEKIT_URL", "ws://localhost:7880"),
    apiKey: secret("LIVEKIT_API_KEY", "devkey"),
    apiSecret: secret("LIVEKIT_API_SECRET", "devsecret-devsecret-devsecret-32"),
  },
  news: {
    apiKey: process.env.AI_GATEWAY_API_KEY ?? "",
    gatewayUrl: (process.env.AI_GATEWAY_URL ?? "https://ai-gateway.vercel.sh/v1").replace(/\/$/, ""),
    model: process.env.NEWS_MODEL ?? "anthropic/claude-sonnet-5.5",
    channel: process.env.NEWS_CHANNEL ?? "news",
    from: process.env.NEWS_TIME ?? "06:00",
    until: process.env.NEWS_UNTIL ?? "12:00",
    directory: process.env.REVOADA_NEWS_DIR ?? "",
    slackToken: process.env.NEWS_SLACK_BOT_TOKEN ?? "",
    slackChannel: process.env.NEWS_SLACK_CHANNEL ?? "",
  },
  music: {
    playerToken: musicPlayerToken,
  },
  phoneNotices: {
    url: process.env.PHONE_NOTICES_URL ?? "",
    tokenFile: process.env.PHONE_NOTICES_TOKEN_FILE ?? "",
  },
  webDir: process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : null,
  devAuth,
  gameSites: {
    localhost: devAuth,
    own: (process.env.REVOADA_OWN_SITES ?? "").split(",").map((origin) => origin.trim()).filter(Boolean),
    closedDomains: process.env.REVOADA_CLOSED_DOMAINS === undefined ? loginDomains : domainsIn(process.env.REVOADA_CLOSED_DOMAINS),
  },
  authProxy: process.env.PARROT_AUTH_PROXY === "1",
  botTokens: (process.env.PARROT_BOT_TOKENS ?? "")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [name, token] = pair.split(":");
      if (!name || !token) throw new Error("PARROT_BOT_TOKENS: cada robô é nome:token, separados por vírgula");
      return { name, token };
    }),
  admins: (process.env.PARROT_ADMINS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean),
  loginDomains,
  loginHint: process.env.REVOADA_LOGIN_HINT ?? (loginDomains.length > 0 ? `Conta ${loginDomains.map((domain) => `@${domain}`).join(" ou ")}` : ""),
};
