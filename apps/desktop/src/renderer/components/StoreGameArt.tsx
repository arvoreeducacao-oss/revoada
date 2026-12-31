import { storeGameUrl, type StoreGame } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { GameCover } from "./GameCover";

export const storeGameCover = (serverUrl: string, game: StoreGame) => (game.cover ? storeGameUrl(serverUrl, game.place, game.cover) : null);

export const StoreGameArt = ({ game, size = "small" }: { game: StoreGame; size?: "small" | "large" }) => {
  const { serverUrl } = useAppState();
  return <span className={`game-art ${size}`}><GameCover src={storeGameCover(serverUrl, game)} name={game.name} seed={game.id} short /></span>;
};
