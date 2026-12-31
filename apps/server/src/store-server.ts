import { WebSocket } from "ws";
import { STORE_GAME_STATE_MAX_BYTES, parseStoreMessage, type StoreFromPlayer, type StoreToServer } from "@parrot/shared";
import { openSiteSocket } from "./store-site.js";

const RETRY_MS = 1_000;
const ALIVE_MS = 20_000;
const MAX_WAITING = 200;
const MAX_UNSENT_BYTES = 4 * 1024 * 1024;
const MAX_BYTES_PER_SECOND = 8 * 1024 * 1024;

export const perSecond = (limit: number) => {
  let left = limit;
  let since = Date.now();
  return (cost = 1) => {
    if (Date.now() - since > 1000) {
      left = limit;
      since = Date.now();
    }
    left -= cost;
    return left >= 0;
  };
};

export interface GameServer {
  send: (message: StoreToServer) => void;
  close: () => void;
}

interface GameServerLink {
  address: string;
  greeting: () => StoreToServer;
  onMessage: (message: StoreFromPlayer) => void;
  onLost: () => void;
  patienceMs?: number;
}

export const linkGameServer = ({ address, greeting, onMessage, onLost, patienceMs = 30_000 }: GameServerLink): GameServer => {
  const waiting: string[] = [];
  let socket: WebSocket | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let lostAt: number | null = Date.now();
  let closed = false;
  const allowed = perSecond(MAX_BYTES_PER_SECOND);

  const close = () => {
    closed = true;
    if (retry) clearTimeout(retry);
    socket?.close();
  };

  const connect = () => {
    const opened = openSiteSocket(address);
    let alive = true;
    const checkup = setInterval(() => {
      if (!alive) return opened.terminate();
      alive = false;
      if (opened.readyState === WebSocket.OPEN) opened.ping();
    }, ALIVE_MS);
    socket = opened;
    opened.on("open", () => {
      lostAt = null;
      opened.send(JSON.stringify(greeting()));
      for (const text of waiting.splice(0)) opened.send(text);
    });
    opened.on("pong", () => {
      alive = true;
    });
    opened.on("message", (raw) => {
      alive = true;
      const text = raw.toString();
      const message = !closed && allowed(Buffer.byteLength(text)) ? parseStoreMessage(text, STORE_GAME_STATE_MAX_BYTES) : null;
      if (message) onMessage(message);
    });
    opened.on("error", () => opened.terminate());
    opened.on("close", () => {
      clearInterval(checkup);
      if (closed) return;
      lostAt ??= Date.now();
      if (Date.now() - lostAt < patienceMs) {
        retry = setTimeout(connect, RETRY_MS);
        return;
      }
      closed = true;
      onLost();
    });
  };

  connect();
  return {
    send: (message) => {
      const text = JSON.stringify(message);
      if (socket?.readyState !== WebSocket.OPEN) {
        if (message.t === "message" && waiting.length < MAX_WAITING) waiting.push(text);
      } else if (socket.bufferedAmount < MAX_UNSENT_BYTES) socket.send(text);
    },
    close,
  };
};
