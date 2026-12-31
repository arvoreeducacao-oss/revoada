import { useEffect, useState, type RefObject } from "react";
import { listNames } from "@parrot/shared";
import { showNotice } from "../lib/rooms";
import { useAppState } from "../lib/store";
import { Avatar } from "./Avatar";

const FACES = 5;

export const GamePlayers = ({ ids }: { ids: string[] }) => {
  const { me, users } = useAppState();
  if (ids.length === 0) return <span className="game-players-text">Ninguém da sala está jogando ainda</span>;
  const names = ids.map((id) => (id === me?.id ? "Você" : users[id]?.name.split(" ")[0] ?? "Alguém"));
  return (
    <span className="game-players" data-testid="game-players">
      <span className="game-players-faces" aria-hidden="true">
        {ids.slice(0, FACES).map((id) => <Avatar key={id} user={users[id]} size={22} />)}
      </span>
      <span className="game-players-text">{`${listNames(names)} ${names.length === 1 ? "está" : "estão"} jogando`}</span>
    </span>
  );
};

export const useFullscreen = (stage: RefObject<HTMLElement | null>, afterChange?: () => void) => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement !== null && document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, [stage]);
  return {
    on,
    available: document.fullscreenEnabled,
    toggle: () => {
      const change = document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen();
      change?.then(afterChange, () => showNotice({ tone: "error", text: "Não deu para abrir o jogo em tela cheia." }));
    },
    exit: () => {
      if (document.fullscreenElement) void document.exitFullscreen();
    },
  };
};
