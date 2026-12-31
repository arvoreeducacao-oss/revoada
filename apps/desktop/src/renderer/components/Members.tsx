import { useRef } from "react";
import { customStatusOf, type User } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { getProfileCard, openProfileCard, useProfileCard } from "../lib/profile";
import { Avatar } from "./Avatar";
import { DisplayName } from "./DisplayName";
import { Emoji } from "../lib/twemoji";

const MemberRow = ({ user, isOnline }: { user: User; isOnline: boolean }) => {
  const openBeforePress = useRef<string | null>(null);
  const card = useProfileCard();
  const background = user.profile?.background ?? "none";
  const plated = isOnline && background !== "none";
  const status = customStatusOf(user);
  const open = (el: Element) => openProfileCard(user.id, el.getBoundingClientRect());
  return (
    <li
      className={`member-row ${isOnline ? "" : "dim"} ${card?.userId === user.id ? "selected" : ""} ${plated ? "nameplate" : ""}`}
      role="button"
      tabIndex={0}
      title={user.name}
      aria-haspopup="dialog"
      onPointerDown={() => (openBeforePress.current = getProfileCard()?.userId ?? null)}
      onClick={(e) => {
        if (openBeforePress.current === user.id) return;
        open(e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        open(e.currentTarget);
      }}
      data-testid={`member-${user.id}`}
    >
      {plated && <span className={`profile-bg bg-${background}`} aria-hidden="true" />}
      <Avatar user={user} size={32} online={isOnline} />
      <span className="member-text">
        <span className="member-name"><DisplayName user={user} /></span>
        {isOnline && status && <span className="member-status" title={[status.emoji, status.text].filter(Boolean).join(" ")} data-testid={`member-status-${user.id}`}><Emoji emoji={status.emoji} />{status.text}</span>}
      </span>
    </li>
  );
};

export const Members = () => {
  const { users, online } = useAppState();
  const all = Object.values(users).filter((user) => !user.isBot).sort((a, b) => a.name.localeCompare(b.name));
  const onlineUsers = all.filter((u) => online.includes(u.id));
  const offlineUsers = all.filter((u) => !online.includes(u.id));
  const Group = ({ title, list, isOnline }: { title: string; list: typeof all; isOnline: boolean }) =>
    list.length === 0 ? null : (
      <section>
        <h2>{title} — {list.length}</h2>
        <ul>
          {list.map((u) => <MemberRow key={u.id} user={u} isOnline={isOnline} />)}
        </ul>
      </section>
    );
  return (
    <aside className="members" aria-label="Membros">
      <Group title="Online" list={onlineUsers} isOnline />
      <Group title="Offline" list={offlineUsers} isOnline={false} />
    </aside>
  );
};
