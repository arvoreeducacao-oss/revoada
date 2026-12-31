import { useState } from "react";
import { colorFor } from "./Avatar";

export const GameCover = ({ src, name, seed, short = false }: { src: string | null; name: string; seed: string; short?: boolean }) => {
  const [broken, setBroken] = useState<string | null>(null);
  if (src && src !== broken) return <img className="game-cover" src={src} alt={`Capa de ${name}`} draggable={false} onError={() => setBroken(src)} />;
  return <span className="game-cover poster" style={{ backgroundColor: colorFor(seed) }} aria-hidden="true"><b>{short ? name.slice(0, 1).toUpperCase() : name}</b></span>;
};
