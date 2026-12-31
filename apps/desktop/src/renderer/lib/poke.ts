import { useEffect, useState } from "react";
import { api } from "./api";
import { getState, setState, useAppState } from "./store";
import { showNotice } from "./rooms";
import { playSound } from "./sounds";

const NUDGE_CLASS = "nudged";
const NUDGE_MS = 900;
const SENT_SHAKE_MS = 700;
let nudgeTimer: ReturnType<typeof setTimeout> | null = null;

export const pokeMember = async (userId: string, channelId: string) => {
  const { users } = getState();
  const name = users[userId]?.name ?? "a pessoa";
  try {
    await api.pokeVoice(channelId, userId);
    setState({ pokeSent: { userId, at: Date.now() } });
    showNotice({ tone: "info", text: `Você cutucou ${name}.` });
  } catch (error) {
    showNotice({ tone: "error", text: (error as Error).message });
  }
};

export const useShakenByMe = (userId: string) => {
  const { pokeSent } = useAppState();
  const [shaking, setShaking] = useState(false);
  useEffect(() => {
    if (!pokeSent || pokeSent.userId !== userId) return;
    const left = SENT_SHAKE_MS - (Date.now() - pokeSent.at);
    if (left <= 0) return;
    setShaking(false);
    const frame = requestAnimationFrame(() => setShaking(true));
    const timer = setTimeout(() => setShaking(false), left);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [pokeSent, userId]);
  return shaking;
};

export const feelPoke = (poke: { byUserId: string }) => {
  const { users } = getState();
  playSound("poke");
  if (nudgeTimer) clearTimeout(nudgeTimer);
  document.body.classList.remove(NUDGE_CLASS);
  void document.body.offsetWidth;
  document.body.classList.add(NUDGE_CLASS);
  nudgeTimer = setTimeout(() => document.body.classList.remove(NUDGE_CLASS), NUDGE_MS);
  showNotice({ tone: "info", text: `${users[poke.byUserId]?.name ?? "Alguém"} te cutucou.` });
};
