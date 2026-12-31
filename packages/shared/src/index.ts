import type { WellnessKind, WellnessRoom, WellnessSounds } from "./wellness.js";
import type { StoreGameSession } from "./store-games.js";
import type { ExtensionId } from "./extensions.js";
import type { MusicNotice } from "./music.js";
import type { AwayRoom, VoiceMoveReason } from "./away.js";
import type { BubbleInfo, BubbleInvite } from "./bubble.js";
import { isNewsTopicId, newsTopicsInOrder, type NewsTopic } from "./news-topics.js";
export const emailDomain = (email: string) => email.toLowerCase().split("@").pop() ?? "";
export const shortEmail = (email: string, mine: string) => (emailDomain(email) === emailDomain(mine) ? email.slice(0, email.lastIndexOf("@")) : email);
export const LOGIN_OPTIONS_PATH = "/auth/options";
export interface LoginOptions { hint: string }
export const DEEP_LINK_SCHEME = "parrot";

export type ChannelKind = "text" | "voice";

export interface ProfileOption {
  id: string;
  label: string;
}

export const PROFILE_FONTS = [
  { id: "default", label: "Padrão", family: null },
  { id: "bangers", label: "Bangers", family: "Bangers" },
  { id: "pacifico", label: "Pacifico", family: "Pacifico" },
  { id: "press-start", label: "Press Start", family: "Press Start 2P" },
  { id: "lobster", label: "Lobster", family: "Lobster" },
  { id: "orbitron", label: "Orbitron", family: "Orbitron" },
  { id: "marker", label: "Marker", family: "Permanent Marker" },
  { id: "caveat", label: "Caveat", family: "Caveat" },
  { id: "cinzel", label: "Cinzel", family: "Cinzel" },
  { id: "fredoka", label: "Fredoka", family: "Fredoka" },
  { id: "monoton", label: "Monoton", family: "Monoton" },
] as const satisfies readonly (ProfileOption & { family: string | null })[];

export const PROFILE_NAME_STYLES = [
  { id: "plain", label: "Sem cor" },
  { id: "violet", label: "Violeta" },
  { id: "sunset", label: "Pôr do sol" },
  { id: "aurora", label: "Aurora" },
  { id: "fire", label: "Fogo" },
  { id: "ocean", label: "Oceano" },
  { id: "mint", label: "Menta" },
  { id: "gold", label: "Ouro" },
  { id: "candy", label: "Doce" },
  { id: "rainbow", label: "Arco-íris" },
  { id: "ice", label: "Gelo" },
] as const satisfies readonly ProfileOption[];

export const PROFILE_BACKGROUNDS = [
  { id: "none", label: "Nenhum" },
  { id: "aurora", label: "Aurora" },
  { id: "nebula", label: "Nebulosa" },
  { id: "stars", label: "Estrelas" },
  { id: "waves", label: "Ondas" },
  { id: "sunset", label: "Pôr do sol" },
  { id: "lava", label: "Lava" },
  { id: "grid", label: "Grade" },
  { id: "rain", label: "Chuva" },
  { id: "confetti", label: "Confete" },
  { id: "matrix", label: "Matrix" },
] as const satisfies readonly ProfileOption[];

export const PROFILE_FRAMES = [
  { id: "none", label: "Nenhuma" },
  { id: "ring", label: "Anel" },
  { id: "spin", label: "Giro" },
  { id: "glow", label: "Brilho" },
  { id: "dashed", label: "Tracejada" },
  { id: "double", label: "Dupla" },
  { id: "neon", label: "Neon" },
  { id: "gold", label: "Ouro" },
  { id: "holo", label: "Holográfica" },
  { id: "pixel", label: "Pixel" },
  { id: "flame", label: "Chamas" },
] as const satisfies readonly ProfileOption[];

export type ProfileFontId = (typeof PROFILE_FONTS)[number]["id"];
export type ProfileNameStyleId = (typeof PROFILE_NAME_STYLES)[number]["id"];
export type ProfileBackgroundId = (typeof PROFILE_BACKGROUNDS)[number]["id"];
export type ProfileFrameId = (typeof PROFILE_FRAMES)[number]["id"];

export interface UserProfile {
  font: ProfileFontId;
  nameStyle: ProfileNameStyleId;
  background: ProfileBackgroundId;
  frame: ProfileFrameId;
  pronouns: string;
  bio: string;
  bannerUrl: string | null;
}

export const DEFAULT_PROFILE: UserProfile = { font: "default", nameStyle: "plain", background: "none", frame: "none", pronouns: "", bio: "", bannerUrl: null };
export const PROFILE_BIO_MAX = 190;
export const PROFILE_PRONOUNS_MAX = 40;
export const BANNER_MAX_BYTES = 8 * 1024 * 1024;
export const BANNER_WIDTH = 1200;
export const BANNER_HEIGHT = 480;

const pickOption = <T extends string>(options: readonly { id: T }[], value: unknown, fallback: T): T => (options.some((o) => o.id === value) ? (value as T) : fallback);
const cleanText = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanMultiline = (value: unknown, max: number) => String(value ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

export const sanitizeProfile = (input: unknown, current: UserProfile = DEFAULT_PROFILE): UserProfile => {
  const patch = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof UserProfile, unknown>>;
  return {
    font: pickOption(PROFILE_FONTS, patch.font ?? current.font, DEFAULT_PROFILE.font),
    nameStyle: pickOption(PROFILE_NAME_STYLES, patch.nameStyle ?? current.nameStyle, DEFAULT_PROFILE.nameStyle),
    background: pickOption(PROFILE_BACKGROUNDS, patch.background ?? current.background, DEFAULT_PROFILE.background),
    frame: pickOption(PROFILE_FRAMES, patch.frame ?? current.frame, DEFAULT_PROFILE.frame),
    pronouns: patch.pronouns === undefined ? current.pronouns : cleanText(patch.pronouns, PROFILE_PRONOUNS_MAX),
    bio: patch.bio === undefined ? current.bio : cleanMultiline(patch.bio, PROFILE_BIO_MAX),
    bannerUrl: current.bannerUrl,
  };
};

export const PRESENCE_STATUSES = [
  { id: "online", label: "Disponível", hint: "" },
  { id: "idle", label: "Ausente", hint: "Você está por aí, mas não na frente da tela." },
  { id: "dnd", label: "Não perturbe", hint: "Sem menções e lembretes. Cutucadas e os sons da chamada continuam." },
  { id: "invisible", label: "Invisível", hint: "Você aparece offline, mas usa a Revoada normal." },
] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number]["id"];
export const STATUS_TEXT_MAX = 60;
export const presenceLabel = (status: PresenceStatus) => PRESENCE_STATUSES.find((s) => s.id === status)?.label ?? "Disponível";
export const isDoNotDisturb = (user: { status: PresenceStatus } | null | undefined) => user?.status === "dnd";
export const sanitizePresence = (value: unknown): PresenceStatus => (PRESENCE_STATUSES.some((s) => s.id === value) ? (value as PresenceStatus) : "online");
export const sanitizeStatusText = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, STATUS_TEXT_MAX);

const STATUS_EMOJI_MAX_LENGTH = 32;
const EMOJI_GRAPHEME = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export const sanitizeStatusEmoji = (value: unknown) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const first = graphemes.segment(raw)[Symbol.iterator]().next().value?.segment ?? "";
  return first.length <= STATUS_EMOJI_MAX_LENGTH && EMOJI_GRAPHEME.test(first) ? first : "";
};

export const STATUS_TIME_ZONE = "America/Sao_Paulo";
export const STATUS_MINUTES_MAX = 24 * 60;
export type StatusFor = number | "today" | "never";
export const STATUS_DURATIONS: readonly { id: string; label: string; value: StatusFor }[] = [
  { id: "15m", label: "15 min", value: 15 },
  { id: "30m", label: "30 min", value: 30 },
  { id: "1h", label: "1 h", value: 60 },
  { id: "2h", label: "2 h", value: 120 },
  { id: "today", label: "Hoje", value: "today" },
  { id: "never", label: "Nunca", value: "never" },
];
export const STATUS_PRESETS: readonly { emoji: string; text: string; minutes: number; label: string }[] = [
  { emoji: "🍔", text: "Comendo", minutes: 15, label: "15 min" },
  { emoji: "📅", text: "Reunião", minutes: 30, label: "30 min" },
  { emoji: "🎧", text: "Foco", minutes: 60, label: "1 h" },
  { emoji: "☕", text: "Café", minutes: 10, label: "10 min" },
];

export const sanitizeStatusFor = (value: unknown): StatusFor | null => {
  if (value === "today" || value === "never") return value;
  const minutes = typeof value === "number" ? value : Number.NaN;
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= STATUS_MINUTES_MAX ? minutes : null;
};

const zoneOffset = (at: Date, timeZone: string) => {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "";
  const match = name.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return match ? `${match[1]}:${match[2] ?? "00"}` : "-03:00";
};

export const endOfDayIn = (at: Date, timeZone = STATUS_TIME_ZONE) => {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  return new Date(`${day}T23:59:59.999${zoneOffset(at, timeZone)}`);
};

export const resolveStatusExpiry = (statusFor: StatusFor, now: Date): string | null => {
  if (statusFor === "never") return null;
  if (statusFor === "today") return endOfDayIn(now).toISOString();
  return new Date(now.getTime() + statusFor * 60_000).toISOString();
};

export const isStatusExpired = (expiresAt: string | null | undefined, now = Date.now()) => Boolean(expiresAt) && Date.parse(expiresAt!) <= now;

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  isBot: boolean;
  profile: UserProfile;
  status: PresenceStatus;
  statusText: string;
  statusEmoji: string;
  statusExpiresAt: string | null;
  isAdmin?: boolean;
  melody?: number;
}

export const STATUS_FALLBACK_EMOJI = "💬";
export const customStatusOf = (user: Pick<User, "statusText" | "statusEmoji" | "statusExpiresAt"> | null | undefined, now = Date.now()) => {
  if (!user || (!user.statusText && !user.statusEmoji) || isStatusExpired(user.statusExpiresAt, now)) return null;
  return { emoji: user.statusEmoji || STATUS_FALLBACK_EMOJI, text: user.statusText, expiresAt: user.statusExpiresAt };
};

export const statusClockTime = (expiresAt: string, timeZone?: string) => new Date(expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone });

export interface Channel {
  id: string;
  name: string;
  kind: ChannelKind;
  position: number;
  userLimit: number | null;
  bubble?: BubbleInfo;
}

export const VOICE_USER_LIMIT_MIN = 2;
export const VOICE_USER_LIMIT_MAX = 99;

export const parseVoiceUserLimit = (value: unknown): { ok: true; limit: number | null } | { ok: false } => {
  if (value === undefined || value === null || value === "") return { ok: true, limit: null };
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < VOICE_USER_LIMIT_MIN || limit > VOICE_USER_LIMIT_MAX) return { ok: false };
  return { ok: true, limit };
};

export interface Reaction {
  emoji: string;
  userIds: string[];
}

export interface ReplyPreview {
  id: string;
  author: User;
  content: string;
}

export interface Attachment {
  id: string;
  url: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
}

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const ATTACHMENTS_PER_MESSAGE = 5;
export const ATTACHMENT_IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const ATTACHMENT_VIDEO_MIMES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const ATTACHMENT_EXT_BY_MIME: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
export const isAttachmentImageMime = (mime: string): mime is (typeof ATTACHMENT_IMAGE_MIMES)[number] => (ATTACHMENT_IMAGE_MIMES as readonly string[]).includes(mime.toLowerCase());
export const isAttachmentVideoMime = (mime: string): mime is (typeof ATTACHMENT_VIDEO_MIMES)[number] => (ATTACHMENT_VIDEO_MIMES as readonly string[]).includes(mime.toLowerCase());
export const attachmentMaxBytes = (mime: string) => (isAttachmentVideoMime(mime) ? ATTACHMENT_VIDEO_MAX_BYTES : ATTACHMENT_MAX_BYTES);
export const ATTACHMENT_BLOCKED_EXT = ["exe", "dmg", "app", "sh", "bat", "cmd", "msi", "scr", "js", "jar", "com", "pkg"] as const;
export const attachmentExtension = (name: string) => (name.match(/\.([a-z0-9]{1,8})$/i)?.[1] ?? "").toLowerCase();
export const isAttachmentBlocked = (name: string) => (ATTACHMENT_BLOCKED_EXT as readonly string[]).includes(attachmentExtension(name));
export const MESSAGE_CONTENT_MAX = 4000;
export const CHANNEL_MEDIA_KINDS = ["all", "image", "media", "file"] as const;
export type ChannelMediaKind = (typeof CHANNEL_MEDIA_KINDS)[number];
export const CHANNEL_MEDIA_PAGE = 60;
export const isAttachmentAudioMime = (mime: string) => mime.toLowerCase().startsWith("audio/");
export const attachmentMediaKind = (mime: string): Exclude<ChannelMediaKind, "all"> => (isAttachmentImageMime(mime) ? "image" : isAttachmentVideoMime(mime) || isAttachmentAudioMime(mime) ? "media" : "file");

export interface ChannelMediaItem {
  attachment: Attachment;
  messageId: string;
  channelId: string;
  author: User;
  createdAt: string;
}

export const CARD_ACTION_ICONS = ["play", "pause", "skip", "stop", "radio", "queue", "thumbsDown", "replay", "plus", "trash", "up", "enter", "leave", "help", "back10", "forward10", "mic"] as const;
export type CardActionIcon = (typeof CARD_ACTION_ICONS)[number];
export const CARD_ACTION_STYLES = ["primary", "secondary", "danger", "success"] as const;
export type CardActionStyle = (typeof CARD_ACTION_STYLES)[number];

export interface CardAction {
  id: string;
  label: string;
  icon?: CardActionIcon;
  style?: CardActionStyle;
  active?: boolean;
  disabled?: boolean;
}

export interface CardTrack {
  title: string;
  url: string | null;
  thumbUrl: string | null;
  durationMs: number | null;
  by: string;
  radio: boolean;
  source: string;
}

export type PlayerState = "playing" | "paused" | "ended" | "skipped" | "stopped";
export const PLAYER_STATE_LABELS: Record<PlayerState, string> = { playing: "Tocando agora", paused: "Pausada", ended: "Tocou", skipped: "Pulada", stopped: "Parada" };
export const CARD_TONES = ["info", "success", "warn", "error", "muted"] as const;
export type CardTone = (typeof CARD_TONES)[number];
export interface NewsItem {
  topic: string;
  headline: string;
  summary: string;
  take: string;
  url: string | null;
  source: string;
  imageUrl: string | null;
}

export type MessageCard =
  | { kind: "player"; track: CardTrack; state: PlayerState; positionMs: number; at: string; radio: boolean; queueLength: number; seekable: boolean; actions: CardAction[] }
  | { kind: "queued"; track: CardTrack; position: number; actions: CardAction[] }
  | { kind: "queue"; current: CardTrack | null; items: CardTrack[]; radio: boolean; actions: CardAction[] }
  | { kind: "note"; tone: CardTone; emoji: string; title: string; text: string; actions: CardAction[] }
  | { kind: "help"; title: string; sections: { title: string; lines: string[] }[]; actions: CardAction[] }
  | { kind: "news"; title: string; date: string; intro: string; items: NewsItem[]; actions: CardAction[] };

export const CARD_MAX_ACTIONS = 8;
export const CARD_MAX_QUEUE_ITEMS = 25;
export const CARD_MAX_NEWS_ITEMS = 12;
export interface NewsEntry extends NewsItem {
  id: string;
  highlight: boolean;
}
export interface NewsEdition {
  day: string;
  title: string;
  date: string;
  intro: string;
  items: NewsEntry[];
}
export interface NewsPage {
  channelId: string | null;
  editions: NewsEdition[];
  seen: string[];
  hasMore: boolean;
}
export const NEWS_PAGE_DAYS = 7;
export const NEWS_SEEN_MAX = 200;
export const newsEntryId = (day: string, index: number) => `${day}-${index + 1}`;
export const isNewsEntryId = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}-\d{1,3}$/.test(value);
export const isNewsDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
export const CARD_ACTION_ID_MAX = 64;
const CARD_TEXT_MAX = 300;
const CARD_TITLE_MAX = 200;

const cardText = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cardUrl = (value: unknown) => (typeof value === "string" && /^https?:\/\/\S+$/.test(value) ? value.slice(0, 500) : null);
const cardNumber = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : fallback);
const cardBool = (value: unknown) => value === true;
const pickPlain = <T extends string>(options: readonly T[], value: unknown, fallback: T): T => (options.includes(value as T) ? (value as T) : fallback);

const sanitizeCardActions = (value: unknown): CardAction[] =>
  (Array.isArray(value) ? value : [])
    .slice(0, CARD_MAX_ACTIONS)
    .map((raw): CardAction | null => {
      const item = (raw && typeof raw === "object" ? raw : {}) as Partial<CardAction>;
      const id = cardText(item.id, CARD_ACTION_ID_MAX);
      const label = cardText(item.label, 40);
      if (!id || !label) return null;
      const action: CardAction = { id, label };
      if (item.icon !== undefined && (CARD_ACTION_ICONS as readonly string[]).includes(item.icon)) action.icon = item.icon;
      if (item.style !== undefined && (CARD_ACTION_STYLES as readonly string[]).includes(item.style)) action.style = item.style;
      if (cardBool(item.active)) action.active = true;
      if (cardBool(item.disabled)) action.disabled = true;
      return action;
    })
    .filter((a): a is CardAction => a !== null);

const sanitizeCardTrack = (value: unknown): CardTrack | null => {
  const item = (value && typeof value === "object" ? value : {}) as Partial<CardTrack>;
  const title = cardText(item.title, CARD_TITLE_MAX);
  if (!title) return null;
  const durationMs = typeof item.durationMs === "number" && Number.isFinite(item.durationMs) && item.durationMs > 0 ? Math.round(item.durationMs) : null;
  return { title, url: cardUrl(item.url), thumbUrl: cardUrl(item.thumbUrl), durationMs, by: cardText(item.by, 80), radio: cardBool(item.radio), source: cardText(item.source, 40) };
};

export const sanitizeNewsItem = (value: unknown): NewsItem | null => {
  const item = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof NewsItem, unknown>>;
  const headline = cardText(item.headline, CARD_TITLE_MAX);
  if (!headline) return null;
  return { topic: isNewsTopicId(item.topic) ? item.topic : "news", headline, summary: cardText(item.summary, 500), take: cardText(item.take, 240), url: cardUrl(item.url), source: cardText(item.source, 60), imageUrl: cardUrl(item.imageUrl) };
};

export const sanitizeCard = (input: unknown): MessageCard | null => {
  const raw = (input && typeof input === "object" ? input : null) as Record<string, unknown> | null;
  if (!raw) return null;
  const actions = sanitizeCardActions(raw.actions);
  switch (raw.kind) {
    case "player": {
      const track = sanitizeCardTrack(raw.track);
      if (!track) return null;
      const at = typeof raw.at === "string" && !Number.isNaN(Date.parse(raw.at)) ? new Date(raw.at).toISOString() : new Date().toISOString();
      return { kind: "player", track, state: pickPlain(["playing", "paused", "ended", "skipped", "stopped"] as const, raw.state, "playing"), positionMs: cardNumber(raw.positionMs, 0), at, radio: cardBool(raw.radio), queueLength: cardNumber(raw.queueLength, 0), seekable: cardBool(raw.seekable), actions };
    }
    case "queued": {
      const track = sanitizeCardTrack(raw.track);
      if (!track) return null;
      return { kind: "queued", track, position: Math.max(1, cardNumber(raw.position, 1)), actions };
    }
    case "queue": {
      const items = (Array.isArray(raw.items) ? raw.items : []).slice(0, CARD_MAX_QUEUE_ITEMS).map(sanitizeCardTrack).filter((t): t is CardTrack => t !== null);
      return { kind: "queue", current: sanitizeCardTrack(raw.current), items, radio: cardBool(raw.radio), actions };
    }
    case "note": {
      const title = cardText(raw.title, CARD_TITLE_MAX);
      if (!title) return null;
      return { kind: "note", tone: pickPlain(CARD_TONES, raw.tone, "info"), emoji: [...cardText(raw.emoji, 8)].slice(0, 2).join(""), title, text: cardText(raw.text, CARD_TEXT_MAX), actions };
    }
    case "help": {
      const sections = (Array.isArray(raw.sections) ? raw.sections : []).slice(0, 8).map((section) => {
        const item = (section && typeof section === "object" ? section : {}) as { title?: unknown; lines?: unknown };
        return { title: cardText(item.title, 80), lines: (Array.isArray(item.lines) ? item.lines : []).slice(0, 12).map((line) => cardText(line, CARD_TEXT_MAX)).filter(Boolean) };
      });
      return { kind: "help", title: cardText(raw.title, CARD_TITLE_MAX) || "Ajuda", sections, actions };
    }
    case "news": {
      const items = (Array.isArray(raw.items) ? raw.items : []).slice(0, CARD_MAX_NEWS_ITEMS).map(sanitizeNewsItem).filter((item): item is NewsItem => item !== null);
      if (items.length === 0) return null;
      return { kind: "news", title: cardText(raw.title, 80) || "Notícias", date: cardText(raw.date, 80), intro: cardText(raw.intro, CARD_TEXT_MAX), items, actions };
    }
    default:
      return null;
  }
};

export const cardHidesContent = (card: MessageCard | null | undefined) => card?.kind === "news";

export const newsCardText = (card: Extract<MessageCard, { kind: "news" }>, topics: readonly NewsTopic[]) => {
  let text = [`**${[card.title, card.date].filter(Boolean).join(" · ")}**`, card.intro].filter(Boolean).join("\n").slice(0, MESSAGE_CONTENT_MAX);
  for (const topic of newsTopicsInOrder(card.items, topics)) {
    let section = `\n\n**${topic.title}**`;
    let fitted = 0;
    for (const item of card.items.filter((candidate) => candidate.topic === topic.id)) {
      const line = `\n- ${item.headline}${item.url ? ` ${item.url}` : ""}`;
      if (text.length + section.length + line.length > MESSAGE_CONTENT_MAX) continue;
      section += line;
      fitted++;
    }
    if (fitted > 0) text += section;
  }
  return text;
};

export interface Message {
  id: string;
  channelId: string;
  author: User;
  content: string;
  attachments: Attachment[];
  card: MessageCard | null;
  createdAt: string;
  editedAt: string | null;
  replyTo: ReplyPreview | null;
  reactions: Reaction[];
}

export type PlayerCard = Extract<MessageCard, { kind: "player" }>;

export interface StageQueueItem {
  track: CardTrack;
  actions: CardAction[];
}

export interface VoiceStage {
  player: PlayerCard | null;
  queue: StageQueueItem[];
  radio: boolean;
  listening: boolean;
  searching: string;
  lastAct: string;
  actions: CardAction[];
  updatedAt: string;
}

export const STAGE_MAX_QUEUE = 50;

export const sanitizeStage = (input: unknown): VoiceStage | null => {
  const raw = (input && typeof input === "object" ? input : null) as Record<string, unknown> | null;
  if (!raw) return null;
  const playerCard = raw.player === null || raw.player === undefined ? null : sanitizeCard({ ...(raw.player as object), kind: "player" });
  const player = playerCard && playerCard.kind === "player" ? playerCard : null;
  const queue = (Array.isArray(raw.queue) ? raw.queue : [])
    .slice(0, STAGE_MAX_QUEUE)
    .map((item): StageQueueItem | null => {
      const entry = (item && typeof item === "object" ? item : {}) as { track?: unknown; actions?: unknown };
      const track = sanitizeCardTrack(entry.track);
      return track ? { track, actions: sanitizeCardActions(entry.actions) } : null;
    })
    .filter((item): item is StageQueueItem => item !== null);
  const searching = cardText(raw.searching, CARD_TITLE_MAX);
  const actions = sanitizeCardActions(raw.actions);
  if (!player && queue.length === 0 && !searching && actions.length === 0) return null;
  return { player, queue, radio: cardBool(raw.radio), listening: cardBool(raw.listening), searching, lastAct: cardText(raw.lastAct, CARD_TITLE_MAX), actions, updatedAt: new Date().toISOString() };
};

export const stageActionIds = (stage: VoiceStage) => new Set([...(stage.player?.actions ?? []), ...stage.actions, ...stage.queue.flatMap((item) => item.actions)].filter((a) => !a.disabled).map((a) => a.id));

export const SEEK_ACTION_PREFIX = "seek:";
export const seekActionId = (positionMs: number) => `${SEEK_ACTION_PREFIX}${Math.max(0, Math.round(positionMs))}`;
export const seekTargetOf = (actionId: string) => {
  if (!actionId.startsWith(SEEK_ACTION_PREFIX)) return null;
  const ms = Number(actionId.slice(SEEK_ACTION_PREFIX.length));
  return Number.isSafeInteger(ms) && ms >= 0 ? ms : null;
};
export const isSeekablePlayer = (player: PlayerCard | null | undefined) =>
  Boolean(player?.seekable && player.track.durationMs && (player.state === "playing" || player.state === "paused"));
export const acceptsStageAction = (stage: VoiceStage, actionId: string) =>
  stageActionIds(stage).has(actionId) || (isSeekablePlayer(stage.player) && seekTargetOf(actionId) !== null);

export interface Sound {
  id: string;
  name: string;
  emoji: string;
  volume: number;
  durationMs: number;
  mime: string;
  size: number;
  uploadedBy: User;
  createdAt: string;
}

export const SOUND_MAX_BYTES = 8 * 1024 * 1024;

export const AUDIO_EXT_BY_MIME: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
};

export const AVATAR_MAX_BYTES = 4 * 1024 * 1024;
export const ENTRANCE_SOUND_EMOJI = "🚪";

export interface VoiceParticipant {
  userId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  camera: boolean;
  screen: boolean;
  handRaisedAt: number | null;
}

export const voiceOccupants = (participants: VoiceParticipant[], channelId: string) =>
  new Set(participants.filter((p) => p.channelId === channelId).map((p) => p.userId));

export const voiceRoomFullMessage = (channel: Pick<Channel, "name" | "userLimit">, occupied: number) =>
  `${channel.name} está cheia (${occupied}/${channel.userLimit}).`;

export interface StageEvent {
  channelId: string;
  stage: VoiceStage | null;
}

export type ServerEvent =
  | { type: "ready"; me: User; users: User[]; channels: Channel[]; online: string[]; voice: VoiceParticipant[]; stages: StageEvent[]; newsChannelId?: string | null; latest?: Message[]; extensions?: ExtensionId[]; newsTopics?: NewsTopic[]; wellnessSounds?: WellnessSounds; awayRoom?: AwayRoom }
  | { type: "message"; message: Message }
  | { type: "messageUpdated"; message: Message }
  | { type: "messageDeleted"; channelId: string; messageId: string }
  | { type: "cardAction"; messageId: string; channelId: string; actionId: string; user: User }
  | ({ type: "stage" } & StageEvent)
  | { type: "presence"; userId: string; online: boolean }
  | { type: "user"; user: User }
  | { type: "channel"; channel: Channel }
  | { type: "channelDeleted"; channelId: string }
  | { type: "voice"; participants: VoiceParticipant[] }
  | { type: "voiceMoved"; userId: string; channelId: string; fromChannelId: string; byUserId: string; reason?: VoiceMoveReason }
  | { type: "bubbleInvites"; invites: BubbleInvite[] }
  | { type: "bubbleDeclined"; bubbleId: string; userId: string }
  | { type: "bubbleKnock"; bubbleId: string; userId: string }
  | { type: "bubbleAdmitted"; bubbleId: string; byUserId: string }
  | { type: "poke"; channelId: string; byUserId: string }
  | { type: "dictation"; listening: boolean }
  | { type: "wellnessReminder"; kind: WellnessKind; channelId: string; byUserId: string; sound: string | null }
  | { type: "scheduledSound"; soundId: string }
  | { type: "wellness"; channelId: string; settings: WellnessRoom; change?: { kind: WellnessKind; byUserId: string } }
  | { type: "typing"; channelId: string; userId: string }
  | { type: "sound"; sound: Sound }
  | { type: "soundDeleted"; soundId: string }
  | ({ type: "musicNotice" } & MusicNotice)
  | { type: "storeGames" }
  | { type: "storeGame"; channelId: string; session: StoreGameSession | null }
  | { type: "soundPlayed"; soundId: string; userId: string; channelId: string; entrance?: boolean; emoji?: string }
  | { type: "newsEdition"; edition: NewsEdition }
  | { type: "newsSeen"; ids: string[] };

export type ClientEvent =
  | { type: "typing"; channelId: string }
  | { type: "voiceState"; channelId: string | null; muted: boolean; deafened?: boolean; camera: boolean; screen: boolean; handRaised?: boolean }
  | { type: "voiceDiag"; entries: VoiceDiagEntry[] };

export interface VoiceDiagEntry {
  at: number;
  event: string;
  channelId: string | null;
  detail?: string;
}

export const VOICE_DIAG_BATCH_MAX = 20;
export const VOICE_DIAG_DETAIL_MAX = 500;

export interface ScreenShareQuality {
  id: string;
  label: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrateKbps: number;
}

export const SCREEN_SHARE_QUALITIES: ScreenShareQuality[] = [
  { id: "720p30", label: "720p · 30 fps", width: 1280, height: 720, frameRate: 30, maxBitrateKbps: 2500 },
  { id: "1080p30", label: "1080p · 30 fps", width: 1920, height: 1080, frameRate: 30, maxBitrateKbps: 4000 },
  { id: "1080p60", label: "1080p · 60 fps", width: 1920, height: 1080, frameRate: 60, maxBitrateKbps: 6500 },
  { id: "1440p60", label: "1440p · 60 fps", width: 2560, height: 1440, frameRate: 60, maxBitrateKbps: 10000 },
];

export * from "./away.js";
export * from "./channel-link.js";
export * from "./store-games.js";
export * from "./extensions.js";
export * from "./music.js";
export * from "./hand.js";
export * from "./bubble.js";
export * from "./app-sounds.js";
export * from "./news-topics.js";
export * from "./wellness.js";
export * from "./installers.js";
