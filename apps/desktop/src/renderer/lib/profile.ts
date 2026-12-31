import { useSyncExternalStore } from "react";
import type { PresenceStatus, StatusFor, User, UserProfile } from "@parrot/shared";
import { ApiError, http } from "./api";
import { getState } from "./store";

export const updateProfile = (patch: Partial<UserProfile>) => http<User>("/me", { method: "PATCH", body: { profile: patch } });
export const updateStatus = (patch: { status?: PresenceStatus; statusText?: string; statusEmoji?: string; statusFor?: StatusFor }) => http<User>("/me", { method: "PATCH", body: patch });

export const uploadBanner = async (file: File) => {
  const { serverUrl, token } = getState();
  const body = new FormData();
  body.append("file", file, file.name);
  const response = await fetch(`${serverUrl}/me/banner`, { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new ApiError(response.status, error.error ?? response.statusText);
  }
  return response.json() as Promise<User>;
};

export const removeBanner = () => http<User>("/me/banner", { method: "DELETE" });

export interface ProfileCardState {
  userId: string;
  anchor: DOMRect;
}

let card: ProfileCardState | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

export const getProfileCard = () => card;
export const openProfileCard = (userId: string, anchor: DOMRect) => {
  card = { userId, anchor };
  emit();
};
export const closeProfileCard = () => {
  if (!card) return;
  card = null;
  emit();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useProfileCard = () => useSyncExternalStore(subscribe, getProfileCard);
