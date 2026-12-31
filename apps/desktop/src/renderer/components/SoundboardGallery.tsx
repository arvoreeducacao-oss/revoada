import { useEffect, useState } from "react";
import { DEFAULT_PROFILE, type Sound, type User } from "@parrot/shared";
import { setState } from "../lib/store";
import { toggleFavorite, useSoundboard } from "../lib/soundboard";
import { Soundboard } from "./Soundboard";

const person = (id: string, name: string): User => ({ id, email: `${id}@example.com`, name, avatarUrl: null, isBot: false, profile: DEFAULT_PROFILE, status: "online", statusText: "", statusEmoji: "", statusExpiresAt: null });
const leo = person("leo", "Leo");
const ana = person("ana", "Ana Souza");
const names: [string, string, User][] = [
  ["4 giga de ram", "🤬", leo], ["Aai", "😈", ana], ["Agora deu", "🔊", leo], ["Amor", "😍", ana], ["Aoooo", "🤠", leo], ["Apague", "🥱", ana], ["Atenda", "👹", leo], ["Aura farming", "🔥", ana], ["auuuuu", "🐺", leo], ["bob", "🥚", ana],
  ["Bola", "⚽", leo], ["Boom", "💀", ana], ["Cagadifome", "💀", leo], ["Calma aí", "🦜", ana], ["Capitão Pátria", "😃", leo], ["Caraca mané", "🔊", ana], ["Chipla", "🪃", leo], ["Comer", "🥓", ana], ["Eu gostaria de saber", "🔊", leo], ["Força total", "🤡", ana],
  ["Frisquila", "🫕", leo], ["Gorfe", "⚾", ana], ["Me ajuda", "🏳️", leo], ["naaaao", "🫠", ana], ["No", "🚫", leo], ["chavinho", "🔑", ana], ["sad horn", "🎺", leo],
];
const sounds: Sound[] = names.map(([name, emoji, by], i) => ({ id: `s${i}`, name, emoji, volume: 100, durationMs: 1200 + i * 90, mime: "audio/mpeg", size: 20000, uploadedBy: by, createdAt: new Date().toISOString() }));

export const SoundboardGallery = () => {
  const [open, setOpen] = useState(true);
  const board = useSoundboard();
  useEffect(() => {
    setState({ sounds, soundsLoaded: true, users: { leo, ana }, entranceSound: { ...sounds[25]!, volume: 80 } });
    for (const id of ["s25", "s26", "s13"]) if (!board.favorites.includes(id)) toggleFavorite(id);
  }, []);
  return (
    <div className="stage-gallery">
      <div className="stage-gallery-head">
        <h1>Galeria do soundboard</h1>
        <p className="muted">Abra com <code>#soundboard-gallery</code>. Sons falsos, sem servidor: tocar não funciona, o resto sim.</p>
      </div>
      <div className="stage-gallery-room" style={{ width: 1120, height: 640 }}>
        <div className="voice-room" style={{ width: "100%" }}>
          {open && <Soundboard channelId="galeria" onClose={() => setOpen(false)} />}
          {!open && <button className="btn" onClick={() => setOpen(true)} style={{ margin: 24 }}>Reabrir</button>}
        </div>
      </div>
    </div>
  );
};
