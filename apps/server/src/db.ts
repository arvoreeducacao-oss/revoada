import Database from "better-sqlite3";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { BUBBLE_POSITION, type BubbleInfo, DEFAULT_PROFILE, sanitizeProfile, type Attachment, type Channel, type Message, type Reaction, type ReplyPreview, type Sound, type User, type UserProfile, type PresenceStatus, sanitizePresence, sanitizeStatusText, isStatusExpired, type MessageCard, sanitizeCard, type NewsEdition, type NewsEntry, newsEntryId, ATTACHMENT_IMAGE_MIMES, ATTACHMENT_VIDEO_MIMES, CHANNEL_MEDIA_PAGE, type ChannelMediaItem, type ChannelMediaKind, type StoreGame, type StoreGameDetails, type StoreGameStatus } from "@parrot/shared";
import { config } from "./config.js";
import { toPublicUrl } from "./legacy-host.js";
import type { SoundSchedule } from "./sound-schedule.js";

const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    google_sub TEXT UNIQUE,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    avatar_url TEXT,
    is_bot INTEGER NOT NULL DEFAULT 0,
    profile TEXT,
    status TEXT NOT NULL DEFAULT 'online',
    status_text TEXT NOT NULL DEFAULT '',
    status_emoji TEXT NOT NULL DEFAULT '',
    status_expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS dictation_keys (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    key_hash TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('text','voice')),
    position INTEGER NOT NULL DEFAULT 0,
    user_limit INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    card TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX IF NOT EXISTS messages_channel_created ON messages(channel_id, created_at);
  CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    uploaded_by TEXT NOT NULL REFERENCES users(id),
    message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    ext TEXT NOT NULL,
    size INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX IF NOT EXISTS attachments_message ON attachments(message_id);
  CREATE TABLE IF NOT EXISTS reactions (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id),
    emoji TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (message_id, user_id, emoji)
  );
  CREATE TABLE IF NOT EXISTS sounds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🔊',
    volume INTEGER NOT NULL DEFAULT 100,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    mime TEXT NOT NULL,
    ext TEXT NOT NULL,
    size INTEGER NOT NULL,
    uploaded_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS store_games (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    min_players INTEGER NOT NULL,
    max_players INTEGER NOT NULL,
    cover TEXT,
    author_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'waiting',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS store_game_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX IF NOT EXISTS store_game_events_game ON store_game_events(game_id);
  DROP TABLE IF EXISTS bombs;
  CREATE TABLE IF NOT EXISTS wellness_settings (
    channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    minutes INTEGER NOT NULL,
    updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (channel_id, kind)
  );
  CREATE TABLE IF NOT EXISTS news_runs (
    day TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    message_id TEXT,
    error TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS news_sent (
    url_key TEXT PRIMARY KEY,
    headline TEXT NOT NULL,
    topic TEXT NOT NULL,
    day TEXT NOT NULL,
    message_id TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX IF NOT EXISTS news_sent_day ON news_sent(day);
  CREATE TABLE IF NOT EXISTS news_editions (
    day TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    date_label TEXT NOT NULL,
    intro TEXT NOT NULL,
    items TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE IF NOT EXISTS news_seen (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (user_id, item_id)
  );
  CREATE TABLE IF NOT EXISTS scheduled_sounds (
    id TEXT PRIMARY KEY,
    sound_id TEXT NOT NULL REFERENCES sounds(id) ON DELETE CASCADE,
    time TEXT NOT NULL,
    until TEXT,
    weekdays TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
`);

const userColumns = (db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name);
if (!userColumns.includes("is_bot")) db.exec("ALTER TABLE users ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0");
if (!userColumns.includes("entrance_sound_id")) db.exec("ALTER TABLE users ADD COLUMN entrance_sound_id TEXT");
if (!userColumns.includes("entrance_sound_volume")) db.exec("ALTER TABLE users ADD COLUMN entrance_sound_volume INTEGER");
if (!userColumns.includes("status")) db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'online'");
if (!userColumns.includes("status_text")) db.exec("ALTER TABLE users ADD COLUMN status_text TEXT NOT NULL DEFAULT ''");
if (!userColumns.includes("status_emoji")) db.exec("ALTER TABLE users ADD COLUMN status_emoji TEXT NOT NULL DEFAULT ''");
if (!userColumns.includes("status_expires_at")) db.exec("ALTER TABLE users ADD COLUMN status_expires_at TEXT");
if (!userColumns.includes("profile")) db.exec("ALTER TABLE users ADD COLUMN profile TEXT");
const soundColumns = (db.prepare("PRAGMA table_info(sounds)").all() as { name: string }[]).map((c) => c.name);
if (!soundColumns.includes("personal")) db.exec("ALTER TABLE sounds ADD COLUMN personal INTEGER NOT NULL DEFAULT 0");
const scheduledSoundColumns = (db.prepare("PRAGMA table_info(scheduled_sounds)").all() as { name: string }[]).map((c) => c.name);
if (!scheduledSoundColumns.includes("until")) db.exec("ALTER TABLE scheduled_sounds ADD COLUMN until TEXT");
const messageColumns = (db.prepare("PRAGMA table_info(messages)").all() as { name: string }[]).map((c) => c.name);
if (!messageColumns.includes("card")) db.exec("ALTER TABLE messages ADD COLUMN card TEXT");
if (!messageColumns.includes("reply_to")) db.exec("ALTER TABLE messages ADD COLUMN reply_to TEXT");
const attachmentColumns = (db.prepare("PRAGMA table_info(attachments)").all() as { name: string }[]).map((c) => c.name);
if (!attachmentColumns.includes("width")) db.exec("ALTER TABLE attachments ADD COLUMN width INTEGER");
if (!attachmentColumns.includes("height")) db.exec("ALTER TABLE attachments ADD COLUMN height INTEGER");
if (!messageColumns.includes("edited_at")) db.exec("ALTER TABLE messages ADD COLUMN edited_at TEXT");
const channelColumns = (db.prepare("PRAGMA table_info(channels)").all() as { name: string }[]).map((c) => c.name);
if (!channelColumns.includes("user_limit")) db.exec("ALTER TABLE channels ADD COLUMN user_limit INTEGER");
if (!channelColumns.includes("bubble")) db.exec("ALTER TABLE channels ADD COLUMN bubble TEXT");
const newsRunColumns = (db.prepare("PRAGMA table_info(news_runs)").all() as { name: string }[]).map((c) => c.name);
if (!newsRunColumns.includes("slack_ts")) db.exec("ALTER TABLE news_runs ADD COLUMN slack_ts TEXT");
if (!newsRunColumns.includes("slack_attempts")) db.exec("ALTER TABLE news_runs ADD COLUMN slack_attempts INTEGER NOT NULL DEFAULT 0");
if (!newsRunColumns.includes("slack_error")) db.exec("ALTER TABLE news_runs ADD COLUMN slack_error TEXT");
if (!newsRunColumns.includes("slack_updated_at")) db.exec("ALTER TABLE news_runs ADD COLUMN slack_updated_at TEXT");

const seedChannels = db.prepare("SELECT COUNT(*) AS n FROM channels").get() as { n: number };
if (seedChannels.n === 0) {
  const insert = db.prepare("INSERT INTO channels (id, name, kind, position) VALUES (?, ?, ?, ?)");
  insert.run(randomUUID(), "geral", "text", 0);
  insert.run(randomUUID(), "random", "text", 1);
  insert.run(randomUUID(), "Sala 1", "voice", 0);
  insert.run(randomUUID(), "Sala 2", "voice", 1);
}

type UserRow = { id: string; email: string; name: string; avatar_url: string | null; is_bot: number; profile: string | null; status: string | null; status_text: string | null; status_emoji: string | null; status_expires_at: string | null };

const readProfile = (raw: string | null): UserProfile => {
  if (!raw) return DEFAULT_PROFILE;
  try {
    const stored = JSON.parse(raw) as Partial<UserProfile>;
    const bannerUrl = typeof stored?.bannerUrl === "string" ? toPublicUrl(stored.bannerUrl, config) : null;
    return sanitizeProfile(stored, { ...DEFAULT_PROFILE, bannerUrl });
  } catch {
    return DEFAULT_PROFILE;
  }
};

const melodies = new Map<string, number>();

const melodyFor = (userId: string) => {
  if (!melodies.has(userId)) {
    const people = db.prepare("SELECT id FROM users WHERE is_bot = 0 ORDER BY rowid").all() as { id: string }[];
    people.forEach(({ id }, melody) => melodies.set(id, melody));
  }
  return melodies.get(userId);
};

const toUser = (row: UserRow): User => {
  const customStatus = row.is_bot !== 1 && !isStatusExpired(row.status_expires_at);
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: toPublicUrl(row.avatar_url, config),
    isBot: row.is_bot === 1,
    profile: row.is_bot === 1 ? DEFAULT_PROFILE : readProfile(row.profile),
    status: row.is_bot === 1 ? "online" : sanitizePresence(row.status),
    statusText: customStatus ? sanitizeStatusText(row.status_text) : "",
    statusEmoji: customStatus ? row.status_emoji ?? "" : "",
    statusExpiresAt: customStatus ? row.status_expires_at : null,
    isAdmin: row.is_bot !== 1 && config.admins.includes(row.email.toLowerCase()),
    ...(row.is_bot === 1 ? {} : { melody: melodyFor(row.id) }),
  };
};

const isUploadedAvatar = (url: string | null) => url?.includes("/avatars/") ?? false;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const users = {
  upsertFromGoogle(profile: { sub: string; email: string; name: string; picture?: string }): User {
    const existing = db.prepare("SELECT * FROM users WHERE google_sub = ? OR email = ?").get(profile.sub, profile.email) as UserRow | undefined;
    if (existing) {
      const avatarUrl = isUploadedAvatar(existing.avatar_url) ? existing.avatar_url : profile.picture ?? existing.avatar_url;
      db.prepare("UPDATE users SET google_sub = ?, avatar_url = ? WHERE id = ?").run(profile.sub, avatarUrl, existing.id);
      return toUser({ ...existing, avatar_url: avatarUrl });
    }
    const id = randomUUID();
    db.prepare("INSERT INTO users (id, google_sub, email, name, avatar_url) VALUES (?, ?, ?, ?, ?)").run(id, profile.sub, profile.email, profile.name, profile.picture ?? null);
    return users.byId(id)!;
  },
  upsertBot(name: string, handle = name): User {
    const email = `${handle}@bots.${config.loginDomains[0] ?? "localhost"}`;
    const existing = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
    if (existing) return toUser(existing);
    const id = randomUUID();
    db.prepare("INSERT INTO users (id, google_sub, email, name, avatar_url, is_bot) VALUES (?, NULL, ?, ?, NULL, 1)").run(id, email, name);
    return { id, email, name, avatarUrl: null, isBot: true, profile: DEFAULT_PROFILE, status: "online", statusText: "", statusEmoji: "", statusExpiresAt: null };
  },
  byId(id: string): User | undefined {
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
    return row ? toUser(row) : undefined;
  },
  updateProfile(id: string, patch: { name?: string; avatarUrl?: string | null; profile?: UserProfile; status?: PresenceStatus; statusText?: string; statusEmoji?: string; statusExpiresAt?: string | null }): User | undefined {
    const current = users.byId(id);
    if (!current) return undefined;
    db.prepare("UPDATE users SET name = ?, avatar_url = ?, profile = ?, status = ?, status_text = ?, status_emoji = ?, status_expires_at = ? WHERE id = ?").run(
      patch.name ?? current.name,
      patch.avatarUrl === undefined ? current.avatarUrl : patch.avatarUrl,
      JSON.stringify(patch.profile ?? current.profile),
      patch.status ?? current.status,
      patch.statusText ?? current.statusText,
      patch.statusEmoji ?? current.statusEmoji,
      patch.statusExpiresAt === undefined ? current.statusExpiresAt : patch.statusExpiresAt,
      id,
    );
    return users.byId(id);
  },
  clearExpiredStatuses(now: Date): User[] {
    const expired = db.prepare("SELECT id FROM users WHERE status_expires_at IS NOT NULL AND status_expires_at <= ?").all(now.toISOString()) as { id: string }[];
    if (expired.length === 0) return [];
    const clear = db.prepare("UPDATE users SET status_text = '', status_emoji = '', status_expires_at = NULL WHERE id = ?");
    db.transaction(() => expired.forEach(({ id }) => clear.run(id)))();
    return expired.map(({ id }) => users.byId(id)).filter((user): user is User => Boolean(user));
  },
  all(): User[] {
    return (db.prepare("SELECT * FROM users ORDER BY name").all() as UserRow[]).map(toUser);
  },
  entranceSoundId(id: string): string | null {
    const row = db.prepare("SELECT entrance_sound_id FROM users WHERE id = ?").get(id) as { entrance_sound_id: string | null } | undefined;
    return row?.entrance_sound_id ?? null;
  },
  entranceSoundVolume(id: string): number | null {
    const row = db.prepare("SELECT entrance_sound_volume FROM users WHERE id = ?").get(id) as { entrance_sound_volume: number | null } | undefined;
    return row?.entrance_sound_volume ?? null;
  },
  setEntranceSound(id: string, soundId: string | null, volume: number | null = null) {
    db.prepare("UPDATE users SET entrance_sound_id = ?, entrance_sound_volume = ? WHERE id = ?").run(soundId, volume, id);
  },
};

export const sessions = {
  create(userId: string, token: string) {
    db.prepare("INSERT INTO sessions (token_hash, user_id) VALUES (?, ?)").run(hashToken(token), userId);
  },
  resolve(token: string): User | undefined {
    const bot = config.botTokens.find((b) => b.token === token);
    if (bot) return users.upsertBot(bot.name);
    const row = db.prepare("SELECT user_id FROM sessions WHERE token_hash = ?").get(hashToken(token)) as { user_id: string } | undefined;
    if (!row) return undefined;
    db.prepare("UPDATE sessions SET last_seen_at = datetime('now') WHERE token_hash = ?").run(hashToken(token));
    return users.byId(row.user_id);
  },
  revoke(token: string) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  },
};

export const dictationKeys = {
  exists(userId: string) {
    return !!db.prepare("SELECT 1 FROM dictation_keys WHERE user_id = ?").get(userId);
  },
  replace(userId: string, key: string) {
    db.prepare("INSERT INTO dictation_keys (user_id, key_hash) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET key_hash = excluded.key_hash, created_at = datetime('now')").run(userId, hashToken(key));
  },
  revoke(userId: string) {
    db.prepare("DELETE FROM dictation_keys WHERE user_id = ?").run(userId);
  },
  userOf(key: string): string | undefined {
    const row = db.prepare("SELECT user_id FROM dictation_keys WHERE key_hash = ?").get(hashToken(key)) as { user_id: string } | undefined;
    return row?.user_id;
  },
};

type ChannelRow = { id: string; name: string; kind: "text" | "voice"; position: number; user_limit: number | null; bubble: string | null };
type StoredBubble = BubbleInfo & { admitted: string[] };
const readBubble = (raw: string | null): StoredBubble | null => (raw ? (JSON.parse(raw) as StoredBubble) : null);
const toChannel = (row: ChannelRow): Channel => {
  const stored = readBubble(row.bubble);
  const bubble = stored ? { hostChannelId: stored.hostChannelId, createdBy: stored.createdBy, locked: stored.locked } : null;
  return { id: row.id, name: row.name, kind: row.kind, position: row.position, userLimit: row.user_limit, ...(bubble ? { bubble } : {}) };
};
export const channels = {
  all(): Channel[] {
    return (db.prepare("SELECT id, name, kind, position, user_limit, bubble FROM channels ORDER BY kind, position, name").all() as ChannelRow[]).map(toChannel);
  },
  byId(id: string): Channel | undefined {
    const row = db.prepare("SELECT id, name, kind, position, user_limit, bubble FROM channels WHERE id = ?").get(id) as ChannelRow | undefined;
    return row ? toChannel(row) : undefined;
  },
  create(name: string, kind: "text" | "voice", userLimit: number | null): Channel {
    const max = db.prepare("SELECT COALESCE(MAX(position), -1) AS p FROM channels WHERE kind = ? AND bubble IS NULL").get(kind) as { p: number };
    const channel: Channel = { id: randomUUID(), name, kind, position: max.p + 1, userLimit: kind === "voice" ? userLimit : null };
    db.prepare("INSERT INTO channels (id, name, kind, position, user_limit) VALUES (?, ?, ?, ?, ?)").run(channel.id, channel.name, channel.kind, channel.position, channel.userLimit);
    return channel;
  },
  createBubble(name: string, info: BubbleInfo): Channel {
    const id = randomUUID();
    const stored: StoredBubble = { ...info, admitted: [info.createdBy] };
    db.prepare("INSERT INTO channels (id, name, kind, position, user_limit, bubble) VALUES (?, ?, 'voice', ?, NULL, ?)").run(id, name, BUBBLE_POSITION, JSON.stringify(stored));
    return { id, name, kind: "voice", position: BUBBLE_POSITION, userLimit: null, bubble: info };
  },
  bubbleAdmitted(id: string): Set<string> | null {
    const row = db.prepare("SELECT bubble FROM channels WHERE id = ?").get(id) as { bubble: string | null } | undefined;
    const stored = readBubble(row?.bubble ?? null);
    return stored ? new Set(stored.admitted) : null;
  },
  updateBubble(id: string, patch: { locked?: boolean; admitted?: Iterable<string> }) {
    const row = db.prepare("SELECT bubble FROM channels WHERE id = ?").get(id) as { bubble: string | null } | undefined;
    const stored = readBubble(row?.bubble ?? null);
    if (!stored) return;
    const next: StoredBubble = { ...stored, locked: patch.locked ?? stored.locked, admitted: patch.admitted ? [...new Set(patch.admitted)] : stored.admitted };
    db.prepare("UPDATE channels SET bubble = ? WHERE id = ?").run(JSON.stringify(next), id);
  },
  remove(id: string) {
    db.prepare("DELETE FROM channels WHERE id = ?").run(id);
  },
};

export type AttachmentRow = { id: string; uploaded_by: string; message_id: string | null; name: string; mime: string; ext: string; size: number; width: number | null; height: number | null; created_at: string };
const toAttachment = (row: AttachmentRow): Attachment => ({
  id: row.id,
  url: row.ext === "bin" ? `${config.publicUrl}/attachments/${row.id}/${encodeURIComponent(row.name)}` : `${config.publicUrl}/attachments/${row.id}.${row.ext}`,
  name: row.name,
  mime: row.mime,
  size: row.size,
  width: row.width,
  height: row.height,
});

const placeholders = (count: number) => Array.from({ length: count }, () => "?").join(", ");

export const attachments = {
  create(input: { id: string; uploadedBy: string; name: string; mime: string; ext: string; size: number; width: number | null; height: number | null }): Attachment & { ext: string } {
    const id = input.id;
    db.prepare("INSERT INTO attachments (id, uploaded_by, name, mime, ext, size, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, input.uploadedBy, input.name, input.mime, input.ext, input.size, input.width, input.height);
    const row = db.prepare("SELECT * FROM attachments WHERE id = ?").get(id) as AttachmentRow;
    return { ...toAttachment(row), ext: row.ext };
  },
  byId(id: string): AttachmentRow | undefined {
    return db.prepare("SELECT * FROM attachments WHERE id = ?").get(id) as AttachmentRow | undefined;
  },
  claimableCount(ids: string[], userId: string): number {
    if (ids.length === 0) return 0;
    const row = db.prepare(`SELECT COUNT(*) AS n FROM attachments WHERE message_id IS NULL AND uploaded_by = ? AND id IN (${placeholders(ids.length)})`).get(userId, ...ids) as { n: number };
    return row.n;
  },
  byMessages(messageIds: string[]): Map<string, Attachment[]> {
    const grouped = new Map<string, Attachment[]>();
    if (messageIds.length === 0) return grouped;
    const rows = db.prepare(`SELECT * FROM attachments WHERE message_id IN (${placeholders(messageIds.length)}) ORDER BY created_at`).all(...messageIds) as AttachmentRow[];
    for (const row of rows) {
      const list = grouped.get(row.message_id!) ?? [];
      list.push(toAttachment(row));
      grouped.set(row.message_id!, list);
    }
    return grouped;
  },
  filesOfMessage(messageId: string): { id: string; ext: string }[] {
    return db.prepare("SELECT id, ext FROM attachments WHERE message_id = ?").all(messageId) as { id: string; ext: string }[];
  },
  filesOfChannel(channelId: string): { id: string; ext: string }[] {
    return db.prepare("SELECT a.id, a.ext FROM attachments a JOIN messages m ON m.id = a.message_id WHERE m.channel_id = ?").all(channelId) as { id: string; ext: string }[];
  },
  orphans(): { id: string; ext: string }[] {
    return db.prepare("SELECT id, ext FROM attachments WHERE message_id IS NULL AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").all() as { id: string; ext: string }[];
  },
  remove(id: string) {
    db.prepare("DELETE FROM attachments WHERE id = ?").run(id);
  },
  ofChannel(channelId: string, kind: ChannelMediaKind, before: string | undefined, limit = CHANNEL_MEDIA_PAGE): ChannelMediaItem[] {
    const images = ATTACHMENT_IMAGE_MIMES.map((mime) => `'${mime}'`).join(", ");
    const videos = ATTACHMENT_VIDEO_MIMES.map((mime) => `'${mime}'`).join(", ");
    const media = `(a.mime IN (${videos}) OR a.mime LIKE 'audio/%')`;
    const filter = kind === "image" ? `AND a.mime IN (${images})` : kind === "media" ? `AND ${media}` : kind === "file" ? `AND a.mime NOT IN (${images}) AND NOT ${media}` : "";
    const cursor = before ? (db.prepare("SELECT m.created_at, a.id FROM attachments a JOIN messages m ON m.id = a.message_id WHERE a.id = ?").get(before) as { created_at: string; id: string } | undefined) : undefined;
    if (before && !cursor) return [];
    const rows = db
      .prepare(
        `SELECT a.*, m.channel_id, m.created_at AS message_created_at, m.author_id, u.email, u.name AS uname, u.avatar_url, u.is_bot, u.profile, u.status, u.status_text, u.status_emoji, u.status_expires_at
         FROM attachments a JOIN messages m ON m.id = a.message_id JOIN users u ON u.id = m.author_id
         WHERE m.channel_id = ? ${filter} ${cursor ? "AND (m.created_at < ? OR (m.created_at = ? AND a.id < ?))" : ""}
         ORDER BY m.created_at DESC, a.id DESC LIMIT ?`,
      )
      .all(channelId, ...(cursor ? [cursor.created_at, cursor.created_at, cursor.id] : []), Math.min(Math.max(limit, 1), CHANNEL_MEDIA_PAGE)) as (AttachmentRow & { channel_id: string; message_created_at: string; author_id: string; email: string; uname: string; avatar_url: string | null; is_bot: number; profile: string | null; status: string | null; status_text: string | null; status_emoji: string | null; status_expires_at: string | null })[];
    return rows.map((row) => ({
      attachment: toAttachment(row),
      messageId: row.message_id!,
      channelId: row.channel_id,
      createdAt: row.message_created_at,
      author: toUser({ id: row.author_id, email: row.email, name: row.uname, avatar_url: row.avatar_url, is_bot: row.is_bot, profile: row.profile, status: row.status, status_text: row.status_text, status_emoji: row.status_emoji, status_expires_at: row.status_expires_at }),
    }));
  },
};

type MessageRow = { id: string; channel_id: string; content: string; card: string | null; created_at: string; edited_at: string | null; reply_to: string | null; author_id: string; email: string; name: string; avatar_url: string | null; is_bot: number; profile: string | null; status: string | null; status_text: string | null; status_emoji: string | null; status_expires_at: string | null };
const readCard = (raw: string | null): MessageCard | null => {
  if (!raw) return null;
  try {
    return sanitizeCard(JSON.parse(raw));
  } catch {
    return null;
  }
};

const rowUser = (row: MessageRow): User => toUser({ id: row.author_id, email: row.email, name: row.name, avatar_url: row.avatar_url, is_bot: row.is_bot, profile: row.profile, status: row.status, status_text: row.status_text, status_emoji: row.status_emoji, status_expires_at: row.status_expires_at });

const replyPreview = (id: string | null): ReplyPreview | null => {
  if (!id) return null;
  const row = db.prepare(`${MESSAGE_SELECT} WHERE m.id = ?`).get(id) as MessageRow | undefined;
  return row ? { id: row.id, author: rowUser(row), content: row.content } : null;
};

const reactionsByMessages = (messageIds: string[]): Map<string, Reaction[]> => {
  const grouped = new Map<string, Reaction[]>();
  if (messageIds.length === 0) return grouped;
  const rows = db.prepare(`SELECT message_id, emoji, user_id FROM reactions WHERE message_id IN (${placeholders(messageIds.length)}) ORDER BY created_at`).all(...messageIds) as { message_id: string; emoji: string; user_id: string }[];
  for (const row of rows) {
    const list = grouped.get(row.message_id) ?? [];
    const existing = list.find((r) => r.emoji === row.emoji);
    if (existing) existing.userIds.push(row.user_id);
    else list.push({ emoji: row.emoji, userIds: [row.user_id] });
    grouped.set(row.message_id, list);
  }
  return grouped;
};

const toMessage = (row: MessageRow, attached: Attachment[] = [], reactions: Reaction[] = []): Message => ({
  id: row.id,
  channelId: row.channel_id,
  content: row.content,
  card: readCard(row.card),
  createdAt: row.created_at,
  editedAt: row.edited_at,
  replyTo: replyPreview(row.reply_to),
  reactions,
  attachments: attached,
  author: rowUser(row),
});

const MESSAGE_SELECT = "SELECT m.*, u.email, u.name, u.avatar_url, u.is_bot, u.profile, u.status, u.status_text, u.status_emoji, u.status_expires_at FROM messages m JOIN users u ON u.id = m.author_id";

export const messages = {
  list(channelId: string, before: string | undefined, limit = 50): Message[] {
    const rows = (before
      ? db.prepare(`${MESSAGE_SELECT}
                    WHERE m.channel_id = ? AND m.created_at < (SELECT created_at FROM messages WHERE id = ?)
                    ORDER BY m.created_at DESC LIMIT ?`).all(channelId, before, limit)
      : db.prepare(`${MESSAGE_SELECT}
                    WHERE m.channel_id = ? ORDER BY m.created_at DESC LIMIT ?`).all(channelId, limit)) as MessageRow[];
    const ids = rows.map((row) => row.id);
    const grouped = attachments.byMessages(ids);
    const reactions = reactionsByMessages(ids);
    return rows.map((row) => toMessage(row, grouped.get(row.id) ?? [], reactions.get(row.id) ?? [])).reverse();
  },
  byId(id: string): Message | undefined {
    const row = db.prepare(`${MESSAGE_SELECT} WHERE m.id = ?`).get(id) as MessageRow | undefined;
    return row ? toMessage(row, attachments.byMessages([id]).get(id) ?? [], reactionsByMessages([id]).get(id) ?? []) : undefined;
  },
  create(channelId: string, author: User, content: string, attachmentIds: string[] = [], card: MessageCard | null = null, replyTo: string | null = null): Message {
    const id = randomUUID();
    db.transaction(() => {
      db.prepare("INSERT INTO messages (id, channel_id, author_id, content, card, reply_to) VALUES (?, ?, ?, ?, ?, ?)").run(id, channelId, author.id, content, card ? JSON.stringify(card) : null, replyTo);
      const claim = db.prepare("UPDATE attachments SET message_id = ? WHERE id = ? AND uploaded_by = ? AND message_id IS NULL");
      for (const attachmentId of attachmentIds) claim.run(id, attachmentId, author.id);
    })();
    return messages.byId(id)!;
  },
  update(id: string, patch: { content?: string; card?: MessageCard | null }): Message | undefined {
    const current = messages.byId(id);
    if (!current) return undefined;
    const card = patch.card === undefined ? current.card : patch.card;
    const edited = patch.content !== undefined && patch.content !== current.content;
    db.prepare(`UPDATE messages SET content = ?, card = ?${edited ? ", edited_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')" : ""} WHERE id = ?`).run(patch.content ?? current.content, card ? JSON.stringify(card) : null, id);
    return messages.byId(id);
  },
  remove(id: string) {
    db.prepare("DELETE FROM messages WHERE id = ?").run(id);
  },
  react(id: string, userId: string, emoji: string): Message | undefined {
    db.prepare("INSERT OR IGNORE INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)").run(id, userId, emoji);
    return messages.byId(id);
  },
  unreact(id: string, userId: string, emoji: string): Message | undefined {
    db.prepare("DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?").run(id, userId, emoji);
    return messages.byId(id);
  },
};

type SoundRow = { id: string; name: string; emoji: string; volume: number; duration_ms: number; mime: string; ext: string; size: number; created_at: string; uploaded_by: string; personal: number; email: string; uname: string; avatar_url: string | null; is_bot: number; profile: string | null; status: string | null; status_text: string | null; status_emoji: string | null; status_expires_at: string | null };
const SOUND_SELECT = "SELECT s.*, u.email, u.name AS uname, u.avatar_url, u.is_bot, u.profile, u.status, u.status_text, u.status_emoji, u.status_expires_at FROM sounds s JOIN users u ON u.id = s.uploaded_by";
const toSound = (row: SoundRow): Sound & { ext: string; personal: boolean } => ({
  id: row.id,
  personal: row.personal === 1,
  name: row.name,
  emoji: row.emoji,
  volume: row.volume,
  durationMs: row.duration_ms,
  mime: row.mime,
  size: row.size,
  createdAt: row.created_at,
  ext: row.ext,
  uploadedBy: toUser({ id: row.uploaded_by, email: row.email, name: row.uname, avatar_url: row.avatar_url, is_bot: row.is_bot, profile: row.profile, status: row.status, status_text: row.status_text, status_emoji: row.status_emoji, status_expires_at: row.status_expires_at }),
});

export const sounds = {
  all() {
    return (db.prepare(`${SOUND_SELECT} WHERE s.personal = 0 ORDER BY s.name COLLATE NOCASE`).all() as SoundRow[]).map(toSound);
  },
  byId(id: string) {
    const row = db.prepare(`${SOUND_SELECT} WHERE s.id = ?`).get(id) as SoundRow | undefined;
    return row ? toSound(row) : undefined;
  },
  create(input: { name: string; emoji: string; volume: number; durationMs: number; mime: string; ext: string; size: number; uploadedBy: string; personal?: boolean }) {
    const id = randomUUID();
    db.prepare("INSERT INTO sounds (id, name, emoji, volume, duration_ms, mime, ext, size, uploaded_by, personal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, input.name, input.emoji, input.volume, input.durationMs, input.mime, input.ext, input.size, input.uploadedBy, input.personal ? 1 : 0);
    return sounds.byId(id)!;
  },
  update(id: string, patch: { name?: string; emoji?: string; volume?: number }) {
    const current = sounds.byId(id);
    if (!current) return undefined;
    db.prepare("UPDATE sounds SET name = ?, emoji = ?, volume = ? WHERE id = ?").run(patch.name ?? current.name, patch.emoji ?? current.emoji, patch.volume ?? current.volume, id);
    return sounds.byId(id);
  },
  remove(id: string) {
    db.prepare("DELETE FROM sounds WHERE id = ?").run(id);
  },
};

type StoreGameRow = { id: string; url: string; name: string; description: string; min_players: number; max_players: number; cover: string | null; author_id: string; author_name: string; status: StoreGameStatus; reviewer_name: string | null; reviewed_at: string | null; review_note: string | null };
const toStoreGame = (row: StoreGameRow): StoreGame => ({
  id: row.id,
  place: `${row.id}.${createHmac("sha256", config.sessionSecret).update(`${row.id} ${row.url}`).digest("base64url").slice(0, 22)}`,
  url: row.url,
  name: row.name,
  description: row.description,
  minPlayers: row.min_players,
  maxPlayers: row.max_players,
  cover: row.cover,
  author: { id: row.author_id, name: row.author_name },
  status: row.status,
  review: row.status !== "waiting" && row.reviewer_name && row.reviewed_at ? { by: row.reviewer_name, at: row.reviewed_at, note: row.review_note ?? "" } : null,
});

const STORE_GAME_SELECT = `
  SELECT g.*, author.name AS author_name, reviewer.name AS reviewer_name, last.created_at AS reviewed_at, last.note AS review_note
  FROM store_games g
  JOIN users author ON author.id = g.author_id
  LEFT JOIN store_game_events last ON last.id = (SELECT MAX(id) FROM store_game_events WHERE game_id = g.id AND action IN ('approved', 'refused'))
  LEFT JOIN users reviewer ON reviewer.id = last.user_id`;

type StoreGameInput = StoreGameDetails & Pick<StoreGame, "url" | "cover">;
type StoreGameAction = "sent" | "edited" | "approved" | "refused" | "removed";

const recordStoreGame = (id: string, userId: string, action: StoreGameAction, note = "") =>
  db.prepare("INSERT INTO store_game_events (game_id, user_id, action, name, url, note) SELECT id, ?, ?, name, url, ? FROM store_games WHERE id = ?").run(userId, action, note, id);

export const storeGames = {
  all() {
    return (db.prepare(`${STORE_GAME_SELECT} ORDER BY g.name COLLATE NOCASE`).all() as StoreGameRow[]).map(toStoreGame);
  },
  byId(id: string) {
    const row = db.prepare(`${STORE_GAME_SELECT} WHERE g.id = ?`).get(id) as StoreGameRow | undefined;
    return row ? toStoreGame(row) : undefined;
  },
  create: db.transaction((input: StoreGameInput, authorId: string): StoreGame => {
    const id = randomUUID();
    db.prepare("INSERT INTO store_games (id, url, name, description, min_players, max_players, cover, author_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, input.url, input.name, input.description, input.minPlayers, input.maxPlayers, input.cover, authorId);
    recordStoreGame(id, authorId, "sent");
    return storeGames.byId(id)!;
  }),
  update: db.transaction((id: string, input: StoreGameInput, userId: string, again: boolean): StoreGame => {
    db.prepare("UPDATE store_games SET url = ?, name = ?, description = ?, min_players = ?, max_players = ?, cover = ? WHERE id = ?").run(input.url, input.name, input.description, input.minPlayers, input.maxPlayers, input.cover, id);
    if (again) db.prepare("UPDATE store_games SET status = 'waiting' WHERE id = ?").run(id);
    recordStoreGame(id, userId, again ? "sent" : "edited");
    return storeGames.byId(id)!;
  }),
  review: db.transaction((id: string, status: "approved" | "refused", userId: string, note: string): StoreGame => {
    db.prepare("UPDATE store_games SET status = ? WHERE id = ?").run(status, id);
    recordStoreGame(id, userId, status, note);
    return storeGames.byId(id)!;
  }),
  remove: db.transaction((id: string, userId: string): void => {
    recordStoreGame(id, userId, "removed");
    db.prepare("DELETE FROM store_games WHERE id = ?").run(id);
  }),
};

export interface WellnessSettingRow {
  channelId: string;
  kind: string;
  enabled: boolean;
  minutes: number;
  updatedBy: string | null;
}

type WellnessSettingDbRow = { channel_id: string; kind: string; enabled: number; minutes: number; updated_by: string | null };
const toWellnessSetting = (row: WellnessSettingDbRow): WellnessSettingRow => ({ channelId: row.channel_id, kind: row.kind, enabled: row.enabled === 1, minutes: row.minutes, updatedBy: row.updated_by });

export const wellnessSettings = {
  ofChannel(channelId: string): WellnessSettingRow[] {
    return (db.prepare("SELECT channel_id, kind, enabled, minutes, updated_by FROM wellness_settings WHERE channel_id = ?").all(channelId) as WellnessSettingDbRow[]).map(toWellnessSetting);
  },
  save(input: { channelId: string; kind: string; enabled: boolean; minutes: number; updatedBy: string }) {
    db.prepare(
      `INSERT INTO wellness_settings (channel_id, kind, enabled, minutes, updated_by) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(channel_id, kind) DO UPDATE SET enabled = excluded.enabled, minutes = excluded.minutes, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    ).run(input.channelId, input.kind, input.enabled ? 1 : 0, input.minutes, input.updatedBy);
  },
};

export const scheduledSounds = {
  all(): SoundSchedule[] {
    return (db.prepare("SELECT id, sound_id, time, until, weekdays FROM scheduled_sounds").all() as { id: string; sound_id: string; time: string; until: string | null; weekdays: string }[]).map((row) => ({
      id: row.id,
      soundId: row.sound_id,
      time: row.time,
      until: row.until,
      weekdays: row.weekdays.split(",").map(Number),
    }));
  },
};

export type NewsRunStatus = "running" | "posted" | "empty" | "failed";
export interface NewsRun {
  day: string;
  status: NewsRunStatus;
  attempts: number;
  messageId: string | null;
  error: string | null;
  updatedAt: string;
  slack: { ts: string | null; attempts: number; error: string | null; updatedAt: string | null };
}
export interface NewsSent {
  key: string;
  headline: string;
  topic: string;
}

type NewsRunRow = { day: string; status: NewsRunStatus; attempts: number; message_id: string | null; error: string | null; updated_at: string; slack_ts: string | null; slack_attempts: number; slack_error: string | null; slack_updated_at: string | null };
const toNewsRun = (row: NewsRunRow): NewsRun => ({
  day: row.day,
  status: row.status,
  attempts: row.attempts,
  messageId: row.message_id,
  error: row.error,
  updatedAt: row.updated_at,
  slack: { ts: row.slack_ts, attempts: row.slack_attempts, error: row.slack_error, updatedAt: row.slack_updated_at },
});

export const newsLog = {
  run(day: string): NewsRun | undefined {
    const row = db.prepare("SELECT * FROM news_runs WHERE day = ?").get(day) as NewsRunRow | undefined;
    return row ? toNewsRun(row) : undefined;
  },
  begin(day: string): NewsRun {
    db.prepare(
      `INSERT INTO news_runs (day, status, attempts) VALUES (?, 'running', 1)
       ON CONFLICT(day) DO UPDATE SET status = 'running', attempts = attempts + 1, error = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    ).run(day);
    return newsLog.run(day)!;
  },
  finish(day: string, status: Exclude<NewsRunStatus, "running" | "posted">, error: string | null = null) {
    db.prepare("UPDATE news_runs SET status = ?, error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE day = ?").run(status, error?.slice(0, 500) ?? null, day);
  },
  sentKeys(keys: string[]): Set<string> {
    const found = new Set<string>();
    for (let start = 0; start < keys.length; start += 400) {
      const chunk = keys.slice(start, start + 400);
      const rows = db.prepare(`SELECT url_key FROM news_sent WHERE url_key IN (${placeholders(chunk.length)})`).all(...chunk) as { url_key: string }[];
      for (const row of rows) found.add(row.url_key);
    }
    return found;
  },
  recentHeadlines(sinceDay: string, limit = 300): { headline: string; topic: string; day: string }[] {
    return db.prepare("SELECT DISTINCT headline, topic, day FROM news_sent WHERE day >= ? ORDER BY day DESC LIMIT ?").all(sinceDay, limit) as { headline: string; topic: string; day: string }[];
  },
  post(input: { day: string; channelId: string; author: User; content: string; card: MessageCard; sent: NewsSent[]; edition: NewsEdition }): Message {
    return db.transaction(() => {
      const message = messages.create(input.channelId, input.author, input.content, [], input.card, null);
      newsLog.saveEdition(input.edition);
      const remember = db.prepare("INSERT OR IGNORE INTO news_sent (url_key, headline, topic, day, message_id) VALUES (?, ?, ?, ?, ?)");
      for (const item of input.sent) remember.run(item.key, item.headline, item.topic, input.day, message.id);
      db.prepare("UPDATE news_runs SET status = 'posted', message_id = ?, error = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE day = ?").run(message.id, input.day);
      return message;
    })();
  },
  saveEdition(edition: NewsEdition) {
    db.prepare(
      `INSERT INTO news_editions (day, title, date_label, intro, items) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(day) DO UPDATE SET title = excluded.title, date_label = excluded.date_label, intro = excluded.intro, items = excluded.items`,
    ).run(edition.day, edition.title, edition.date, edition.intro, JSON.stringify(edition.items));
  },
  edition(day: string): NewsEdition | undefined {
    const row = db.prepare("SELECT * FROM news_editions WHERE day = ?").get(day) as NewsEditionRow | undefined;
    return row ? toNewsEdition(row) : undefined;
  },
  slackAttempt(day: string) {
    db.prepare("UPDATE news_runs SET slack_attempts = slack_attempts + 1, slack_error = NULL, slack_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE day = ?").run(day);
  },
  slackDelivered(day: string, ts: string) {
    db.prepare("UPDATE news_runs SET slack_ts = ?, slack_error = NULL, slack_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE day = ?").run(ts, day);
  },
  slackFailed(day: string, error: string) {
    db.prepare("UPDATE news_runs SET slack_error = ?, slack_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE day = ?").run(error.slice(0, 500), day);
  },
  editions(beforeDay: string | null, limit: number): { editions: NewsEdition[]; hasMore: boolean } {
    const rows = (beforeDay
      ? db.prepare("SELECT * FROM news_editions WHERE day < ? ORDER BY day DESC LIMIT ?").all(beforeDay, limit + 1)
      : db.prepare("SELECT * FROM news_editions ORDER BY day DESC LIMIT ?").all(limit + 1)) as NewsEditionRow[];
    return { editions: rows.slice(0, limit).map(toNewsEdition), hasMore: rows.length > limit };
  },
  *allEditions(): Generator<NewsEdition> {
    for (const row of db.prepare("SELECT * FROM news_editions ORDER BY day DESC").iterate() as IterableIterator<NewsEditionRow>) yield toNewsEdition(row);
  },
  oldestEditionDay(): string | null {
    const row = db.prepare("SELECT MIN(day) AS day FROM news_editions").get() as { day: string | null };
    return row.day;
  },
  seenAmong(userId: string, itemIds: string[]): string[] {
    const found: string[] = [];
    for (let start = 0; start < itemIds.length; start += 400) {
      const chunk = itemIds.slice(start, start + 400);
      const rows = db.prepare(`SELECT item_id FROM news_seen WHERE user_id = ? AND item_id IN (${placeholders(chunk.length)})`).all(userId, ...chunk) as { item_id: string }[];
      for (const row of rows) found.push(row.item_id);
    }
    return found;
  },
  existingItemIds(itemIds: string[]): string[] {
    const days = [...new Set(itemIds.map((id) => id.slice(0, 10)))];
    const known = new Set<string>();
    for (const day of days) {
      const row = db.prepare("SELECT items FROM news_editions WHERE day = ?").get(day) as { items: string } | undefined;
      if (!row) continue;
      for (const item of toNewsEdition({ day, title: "", date_label: "", intro: "", items: row.items }).items) known.add(item.id);
    }
    return itemIds.filter((id) => known.has(id));
  },
  markSeen(userId: string, itemIds: string[]) {
    const insert = db.prepare("INSERT OR IGNORE INTO news_seen (user_id, item_id) VALUES (?, ?)");
    db.transaction(() => {
      for (const id of itemIds) insert.run(userId, id);
    })();
  },
  backfillEditions(): number {
    const rows = db.prepare("SELECT r.day, r.message_id FROM news_runs r LEFT JOIN news_editions e ON e.day = r.day WHERE r.status = 'posted' AND r.message_id IS NOT NULL AND e.day IS NULL").all() as { day: string; message_id: string }[];
    let restored = 0;
    for (const row of rows) {
      const card = messages.byId(row.message_id)?.card;
      if (!card || card.kind !== "news") continue;
      newsLog.saveEdition({ day: row.day, title: card.title, date: card.date, intro: card.intro, items: card.items.map((item, index) => ({ ...item, id: newsEntryId(row.day, index), highlight: true })) });
      restored++;
    }
    return restored;
  },
};

type NewsEditionRow = { day: string; title: string; date_label: string; intro: string; items: string };
const toNewsEdition = (row: NewsEditionRow): NewsEdition => {
  let items: NewsEntry[] = [];
  try {
    const parsed = JSON.parse(row.items) as unknown;
    if (Array.isArray(parsed)) items = parsed as NewsEntry[];
  } catch {}
  return { day: row.day, title: row.title, date: row.date_label, intro: row.intro, items };
};
