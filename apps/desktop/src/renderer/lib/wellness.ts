import { useSyncExternalStore } from "react";
import { anyWellnessSound, isDoNotDisturb, type WellnessKind } from "@parrot/shared";
import { api } from "./api";
import { getState, setState, useAppState, wellnessRoomFromServer, type WellnessReminderState } from "./store";
import { showNotice } from "./rooms";
import { pauseMusic } from "./soundboard";
import { playWellnessReminderToEnd } from "./sounds";
import { getVoiceState, subscribeVoice } from "./voice";

export const WELLNESS_COPY: Record<WellnessKind, { title: string; call: string }> = {
  water: { title: "Beber água", call: "bora beber água, rapeize." },
  stretch: { title: "Levantar e alongar", call: "bora levantar e alongar, rapeize." },
  gratitude: { title: "Gratidão", call: "pensa em uma coisa boa de hoje pra agradecer." },
};

const roomOf = (channelId: string | null) => (channelId ? getState().wellnessRooms[channelId] : undefined) ?? null;

const savingKey = (channelId: string, kind: WellnessKind) => `${channelId}:${kind}`;

export const useWellness = () => {
  const { wellnessRooms, wellnessSaving } = useAppState();
  const channelId = useSyncExternalStore(subscribeVoice, () => getVoiceState().channelId);
  const room = (channelId ? wellnessRooms[channelId] : undefined) ?? null;
  const isSaving = (kind: WellnessKind) => channelId !== null && wellnessSaving === savingKey(channelId, kind);
  return { room, isSaving };
};

const nameOf = (userId: string) => {
  const { users, me } = getState();
  return userId === me?.id ? "você" : users[userId]?.name ?? "alguém";
};

const change = async (kind: WellnessKind, next: { enabled?: boolean; minutes?: number }) => {
  const channelId = getVoiceState().channelId;
  if (!channelId) {
    showNotice({ tone: "error", text: "Entre numa sala de voz pra mudar os lembretes dela." });
    return false;
  }
  if (getState().wellnessSaving) return false;
  setState({ wellnessSaving: savingKey(channelId, kind) });
  try {
    const settings = await api.setWellness(channelId, kind, next);
    setState((prev) => ({ wellnessRooms: { ...prev.wellnessRooms, [channelId]: wellnessRoomFromServer(settings, Date.now()) } }));
    return true;
  } catch (error) {
    showNotice({ tone: "error", text: (error as Error).message });
    return false;
  } finally {
    setState({ wellnessSaving: null });
  }
};

let sounding = false;

const sound = async (kind: WellnessKind, picked: string | null) => {
  if (sounding || getVoiceState().deafened) return;
  sounding = true;
  const resumeMusic = pauseMusic();
  try {
    await playWellnessReminderToEnd(kind, picked);
  } finally {
    sounding = false;
    resumeMusic();
  }
};

export const intervalLabel = (minutes: number) => `de ${minutes} em ${minutes} minutos`;

export const wellness = {
  setMinutes(kind: WellnessKind, minutes: number) {
    return change(kind, { minutes });
  },
  toggle(kind: WellnessKind) {
    const room = roomOf(getVoiceState().channelId);
    return room ? change(kind, { enabled: !room[kind].enabled }) : Promise.resolve(false);
  },
  hear(kind: WellnessKind) {
    return sound(kind, anyWellnessSound(getState().wellnessSounds, kind));
  },
};

const describeWellnessChange = (kind: WellnessKind, reminder: WellnessReminderState, byUserId: string) => {
  const title = `Lembrete de ${WELLNESS_COPY[kind].title.toLowerCase()} da sala`;
  return reminder.enabled ? `${title} ligado por ${nameOf(byUserId)}: toca ${intervalLabel(reminder.minutes)}.` : `${title} desligado por ${nameOf(byUserId)}.`;
};

export const feelWellnessChange = (event: { kind: WellnessKind; channelId: string; byUserId: string }) => {
  const room = roomOf(event.channelId);
  if (getVoiceState().channelId !== event.channelId || !room) return;
  showNotice({ tone: "info", text: describeWellnessChange(event.kind, room[event.kind], event.byUserId) });
};

export const feelWellnessReminder = async (reminder: { kind: WellnessKind; channelId: string; byUserId: string; sound: string | null }) => {
  if (getVoiceState().channelId !== reminder.channelId || isDoNotDisturb(getState().me)) return;
  showNotice({ tone: "info", text: `Lembrete da sala: ${WELLNESS_COPY[reminder.kind].call}` });
  await sound(reminder.kind, reminder.sound);
};
