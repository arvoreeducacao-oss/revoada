import { useEffect, useState, type CSSProperties } from "react";
import { listNames, type User } from "@parrot/shared";
import { Avatar, type AvatarUser } from "../components/Avatar";
import { storage } from "../lib/api";
import { firstName } from "../lib/bubbles";
import { photosIn } from "../lib/photos";
import { openProfileCard } from "../lib/profile";
import { useAppState } from "../lib/store";
import type { Glass, Placed } from "./layout";

const NAMES = 2;
const PHOTO_WAIT_MS = 2000;
export const SLOW_LINE = "A conexão está lenta";

const useAround = () => {
  const { users, online, me } = useAppState();
  const [known] = useState(() => storage.load().me);
  const people = online.flatMap((id) => {
    const person = users[id];
    return person && !person.isBot && id !== me?.id ? [person] : [];
  });
  return { me: me ?? known, people: people.sort((a, b) => Number(b.status === "online") - Number(a.status === "online")) };
};

const whoIsOnline = (people: User[]) => {
  const names = people.slice(0, NAMES).map((person) => firstName(person.name));
  const others = people.length - names.length;
  return `${listNames(others > 0 ? [...names, `mais ${others}`] : names)} ${people.length === 1 ? "está" : "estão"} online`;
};

const Portrait = ({ user, size, shown }: { user: AvatarUser | null | undefined; size: number; shown: boolean }) => {
  const [loaded, setLoaded] = useState(user?.id ?? null);
  const id = user?.id ?? null;
  const url = user?.avatarUrl ?? null;
  useEffect(() => {
    let current = true;
    void photosIn([url], PHOTO_WAIT_MS).then(() => current && setLoaded(id));
    return () => {
      current = false;
    };
  }, [id, url]);
  return <span className={`rv-portrait ${shown && id !== null && loaded === id ? "shown" : ""}`}>{user && <Avatar user={user} size={size} />}</span>;
};

export const EmptyRoom = ({ glass, ready, slow, taken, leaving }: { glass: Glass; ready: boolean; slow: boolean; taken: ReadonlySet<string> | null; leaving: boolean }) => {
  const { me, people } = useAround();
  const [fresh] = useState(ready);
  const around = (disc: Placed, index: number) => {
    const person = people[index];
    return (
      <span key={disc.id} className={`rv-vacant-disc ${taken?.has(disc.id) ? "taken" : ""}`} style={{ left: disc.x, top: disc.y, "--disc": `${disc.size}px`, "--drift": `${9 + index}s` } as CSSProperties}>
        <Portrait user={person} size={disc.size * 0.8} shown={taken === null} />
        {person && taken === null && <button type="button" title={firstName(person.name)} aria-label={`Ver o perfil de ${person.name}`} onClick={(event) => openProfileCard(person.id, event.currentTarget.getBoundingClientRect())} />}
      </span>
    );
  };
  const { centre } = glass;
  return (
    <div className={["rv-vacant", fresh && "fresh", leaving && "leaving"].filter(Boolean).join(" ")} data-testid="empty-room">
      {centre && (
        <span className={`rv-vacant-disc centre ${taken?.has(centre.id) ? "taken" : ""}`} style={{ left: centre.x, top: centre.y, "--disc": `${centre.size}px` } as CSSProperties}>
          <Portrait user={me} size={centre.size * 0.5} shown={taken === null} />
        </span>
      )}
      {glass.around.map(around)}
      {taken === null && (ready || slow) && (
        <p key={ready ? "invite" : "slow"} className="rv-vacant-text" style={{ top: glass.textTop }}>
          {ready ? <strong>Que tal abrir a sala?</strong> : <span>{SLOW_LINE}</span>}
          {ready && people.length > 0 && <span>{whoIsOnline(people)}</span>}
        </p>
      )}
    </div>
  );
};
