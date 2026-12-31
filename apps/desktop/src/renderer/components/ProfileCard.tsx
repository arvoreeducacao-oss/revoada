import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_PROFILE, customStatusOf, presenceLabel, shortEmail, statusClockTime, type User } from "@parrot/shared";
import { useDismiss } from "../lib/dismiss";
import { closeProfileCard, useProfileCard } from "../lib/profile";
import { topInside } from "../lib/screen-edges";
import { useAppState } from "../lib/store";
import { Avatar, colorFor } from "./Avatar";
import { DisplayName } from "./DisplayName";
import { Icon } from "./Icon";
import { Emoji } from "../lib/twemoji";

const CARD_WIDTH = 320;
const WINDOW_EDGE = 8;
const GAP = 8;

const ProfileStatus = ({ user }: { user: User }) => {
  const status = customStatusOf(user);
  if (!status) return <>{presenceLabel(user.status)}</>;
  return (
    <span>
      <Emoji emoji={status.emoji} />
      {status.text}
      {status.expiresAt && <span className="muted"> · até {statusClockTime(status.expiresAt)}</span>}
    </span>
  );
};

const CardView = ({ user, online, isMe, onEditProfile, voiceChannel }: { user: User; online?: boolean; isMe: boolean; onEditProfile?: () => void; voiceChannel?: string }) => {
  const { me } = useAppState();
  const profile = user.profile ?? DEFAULT_PROFILE;
  return (
    <>
      <div className={`profile-bg bg-${profile.background}`} aria-hidden="true" />
      <div className="profile-pop-shade" aria-hidden="true" />
      <div className="profile-pop-top" style={profile.bannerUrl || profile.background !== "none" ? undefined : { background: colorFor(user.id) }}>{profile.bannerUrl && <img src={profile.bannerUrl} alt="" referrerPolicy="no-referrer" />}</div>
      <div className="profile-pop-body">
        <Avatar user={user} size={80} online={online} />
        <DisplayName user={user} className="profile-pop-name" />
        <div className="profile-pop-meta">
          <span>{shortEmail(user.email, me?.email ?? "")}</span>
          {profile.pronouns && <span className="profile-pop-pronouns">{profile.pronouns}</span>}
          {user.isBot && <span className="badge bot">BOT</span>}
        </div>
        <span className="profile-pop-status" data-testid="profile-status">
          <i className={`presence-dot ${online ? user.status : "offline"}`} aria-hidden="true" />
          {online ? <ProfileStatus user={user} /> : "Offline"}
        </span>
        {profile.bio && (
          <section className="profile-pop-section">
            <h4>Sobre mim</h4>
            <p className="profile-pop-bio">{profile.bio}</p>
          </section>
        )}
        {voiceChannel && (
          <section className="profile-pop-section">
            <h4>Na voz</h4>
            <span className="profile-pop-voice"><Icon name="speakerWave" size={16} animate={false} /> {voiceChannel}</span>
          </section>
        )}
        {isMe && onEditProfile && (
          <button className="btn primary" onClick={onEditProfile} data-testid="profile-edit">Editar perfil</button>
        )}
      </div>
    </>
  );
};

export const ProfilePreview = ({ user }: { user: User }) => (
  <div className="profile-pop profile-preview" aria-label="Prévia do perfil">
    <CardView user={user} isMe={false} online />
  </div>
);

export const ProfileCard = ({ userId, anchor, onClose, onEditProfile }: { userId: string; anchor: DOMRect; onClose: () => void; onEditProfile: () => void }) => {
  const { users, me, online, voice, channels } = useAppState();
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: anchor.left, top: anchor.top });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useDismiss(true, onClose, () => ref.current);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { height } = el.getBoundingClientRect();
    const fitsLeft = anchor.left - CARD_WIDTH - GAP >= WINDOW_EDGE;
    setPosition({
      left: fitsLeft ? anchor.left - CARD_WIDTH - GAP : Math.min(anchor.right + GAP, window.innerWidth - CARD_WIDTH - WINDOW_EDGE),
      top: topInside(anchor.top, height),
    });
  }, [anchor, userId]);

  useEffect(() => {
    const close = () => closeRef.current();
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, []);

  const user = users[userId] ?? (me?.id === userId ? me : null);
  const voiceChannelId = voice.find((p) => p.userId === userId)?.channelId;
  const voiceChannelName = voiceChannelId ? channels.find((c) => c.id === voiceChannelId)?.name : undefined;
  if (!user) return null;
  return createPortal(
    <div ref={ref} className="profile-pop" style={position} role="dialog" aria-label={`Perfil de ${user.name}`} onClick={(e) => e.stopPropagation()} data-testid="profile-card">
      <CardView user={user} online={online.includes(user.id)} isMe={me?.id === user.id} onEditProfile={onEditProfile} voiceChannel={voiceChannelName} />
    </div>,
    document.body,
  );
};

export const ProfileCardHost = ({ onEditProfile }: { onEditProfile: () => void }) => {
  const open = useProfileCard();
  if (!open) return null;
  return (
    <ProfileCard
      userId={open.userId}
      anchor={open.anchor}
      onClose={closeProfileCard}
      onEditProfile={() => {
        closeProfileCard();
        onEditProfile();
      }}
    />
  );
};
