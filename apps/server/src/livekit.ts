import { AccessToken } from "livekit-server-sdk";
import { MUSIC_ID, type User } from "@parrot/shared";
import { config } from "./config.js";

const GRANT = { roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true };

const tokenFor = (identity: { identity: string; name: string; metadata?: string }, room: string) => {
  const token = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { ...identity, ttl: "6h" });
  token.addGrant({ ...GRANT, room });
  return token.toJwt();
};

export const createRoomToken = (user: User, room: string) => tokenFor({ identity: user.id, name: user.name, metadata: JSON.stringify({ avatarUrl: user.avatarUrl, email: user.email }) }, room);

export const createMusicToken = (room: string) => tokenFor({ identity: MUSIC_ID, name: "Música" }, room);
