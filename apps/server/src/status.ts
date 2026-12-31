import type { FastifyBaseLogger } from "fastify";
import { users } from "./db.js";
import { broadcast } from "./realtime.js";

const SWEEP_INTERVAL_MS = 15_000;

export const sweepExpiredStatuses = (log: FastifyBaseLogger, now = new Date()) => {
  const cleared = users.clearExpiredStatuses(now);
  for (const user of cleared) broadcast({ type: "user", user });
  if (cleared.length > 0) log.info({ statusExpired: cleared.map((user) => user.id) }, "status personalizado venceu e saiu");
  return cleared.length;
};

export const startStatusSweeper = (log: FastifyBaseLogger) => {
  sweepExpiredStatuses(log);
  const timer = setInterval(() => sweepExpiredStatuses(log), SWEEP_INTERVAL_MS);
  timer.unref();
};
