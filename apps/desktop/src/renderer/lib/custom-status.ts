import { customStatusOf, type User } from "@parrot/shared";
import { getState } from "./store";
import { showNotice } from "./rooms";
import { updateStatus } from "./profile";

export const clearCustomStatus = () => updateStatus({ statusText: "", statusEmoji: "", statusFor: "never" });

const statusKey = (user: User) => `${user.id}|${user.statusEmoji}|${user.statusText}|${user.statusExpiresAt ?? ""}`;
let askedFor: string | null = null;

export const askIfBack = () => {
  const me = getState().me;
  const status = customStatusOf(me);
  if (!me || !status) return;
  const key = statusKey(me);
  if (askedFor === key) return;
  askedFor = key;
  const label = [status.emoji, status.text].filter(Boolean).join(" ");
  showNotice({
    tone: "info",
    text: `Voltou? Seu status ainda é ${label}.`,
    action: { label: "Tirar status", run: () => void clearCustomStatus().catch((error: Error) => showNotice({ tone: "error", text: error.message })) },
    secondary: { label: "Manter", run: () => undefined },
  });
};
