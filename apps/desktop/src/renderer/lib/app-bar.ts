import { useLayoutEffect, useRef } from "react";
import { BAR_ICONS } from "./bar-icons";

interface AppBarAction {
  id: string;
  label: string;
  icon: string;
}

interface AppBarItem extends AppBarAction {
  iconOn?: string;
  badge?: number;
}

export interface AppBar {
  items: AppBarItem[];
  active: string;
  action: AppBarAction;
}

declare global {
  interface Window {
    toolsAppBar?: {
      version: number;
      show: (bar: AppBar) => void;
      hide: () => void;
    };
  }
}

const CHOSEN = "toolsappbar";
const FIRST_SYSTEM_BAR = 2;
const COVERS = "[role=dialog], [role=menu]";

export const appDrawsBar = () => (window.toolsAppBar?.version ?? 0) >= FIRST_SYSTEM_BAR;

export const phoneBar = ({ tab, here, unread, micOn }: { tab: "room" | "talks"; here: boolean; unread: number; micOn: boolean }): AppBar => ({
  items: [
    { id: "room", label: "Sala", icon: BAR_ICONS.room, iconOn: BAR_ICONS.roomOn },
    { id: "talks", label: "Conversas", icon: BAR_ICONS.talks, iconOn: BAR_ICONS.talksOn, ...(unread > 0 && { badge: unread }) },
    ...(here ? [{ id: "more", label: "Mais", icon: BAR_ICONS.more }] : []),
  ],
  active: tab,
  action: !here
    ? { id: "search", label: "Buscar", icon: BAR_ICONS.search }
    : micOn
      ? { id: "mute", label: "Desligar o microfone", icon: BAR_ICONS.mic }
      : { id: "unmute", label: "Ligar o microfone", icon: BAR_ICONS.micOff },
});

const followAppBar = (onChoose: (id: string) => void) => {
  let bar: AppBar | null = null;
  let drawn: string | null = null;
  const settle = () => {
    const next = bar && !document.querySelector(COVERS) ? bar : null;
    const asked = next && JSON.stringify(next);
    if (asked === drawn) return;
    drawn = asked;
    if (next) window.toolsAppBar?.show(next);
    else window.toolsAppBar?.hide();
  };
  const hear = (event: Event) => {
    const id = (event as CustomEvent<unknown>).detail;
    if (!bar || typeof id !== "string") return;
    if (bar.items.some((item) => item.id === id)) drawn = JSON.stringify({ ...bar, active: id });
    onChoose(id);
  };
  const covers = new MutationObserver(settle);
  covers.observe(document.body, { childList: true, subtree: true });
  window.addEventListener(CHOSEN, hear);
  return {
    draw: (next: AppBar | null) => {
      bar = next;
      settle();
    },
    stop: () => {
      covers.disconnect();
      window.removeEventListener(CHOSEN, hear);
      if (drawn !== null) window.toolsAppBar?.hide();
    },
  };
};

export const useAppBar = (bar: AppBar | null, onChoose: (id: string) => void) => {
  const latest = useRef(onChoose);
  latest.current = onChoose;
  const following = useRef<ReturnType<typeof followAppBar> | null>(null);
  useLayoutEffect(() => {
    const made = followAppBar((id) => latest.current(id));
    following.current = made;
    return made.stop;
  }, []);
  useLayoutEffect(() => following.current?.draw(bar), [JSON.stringify(bar)]);
};
