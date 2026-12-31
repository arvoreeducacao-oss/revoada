import { useEffect } from "react";
import { DEFAULT_PROFILE, PROFILE_BACKGROUNDS, PROFILE_FONTS, PROFILE_FRAMES, PROFILE_NAME_STYLES, type User, type UserProfile } from "@parrot/shared";
import { setState } from "../lib/store";
import { Avatar } from "./Avatar";
import { DisplayName } from "./DisplayName";
import { Members } from "./Members";
import { ProfileCardHost, ProfilePreview } from "./ProfileCard";
import { ProfileEditor } from "./ProfileEditor";

const sample: User = {
  id: "gallery",
  email: "ana.souza@example.com",
  name: "Ana Souza",
  avatarUrl: null,
  isBot: false,
  status: "dnd",
  statusText: "Em reunião até as 15h",
  statusEmoji: "📅",
  statusExpiresAt: null,
  profile: { ...DEFAULT_PROFILE, font: "bangers", nameStyle: "aurora", background: "aurora", frame: "holo", pronouns: "ela/dela", bio: "Leio mais do que devia e escrevo menos do que queria.\nTime de produto." },
};

const withProfile = (patch: Partial<UserProfile>, extra: Partial<User> = {}): User => ({ ...sample, ...extra, profile: { ...sample.profile, ...patch } });

const crowd: User[] = PROFILE_BACKGROUNDS.map((b, i) =>
  withProfile({ background: b.id, frame: PROFILE_FRAMES[i]!.id, font: PROFILE_FONTS[i]!.id, nameStyle: PROFILE_NAME_STYLES[i]!.id }, { id: `crowd-${b.id}`, name: `${sample.name.split(" ")[0]} ${b.label}`, email: `ana.${b.id}@example.com` }),
);

export const ProfileGallery = () => {
  useEffect(() => {
    setState({ phase: "ready", me: sample, users: Object.fromEntries([sample, ...crowd].map((u) => [u.id, u])), online: [sample.id, ...crowd.slice(0, 8).map((u) => u.id)] });
  }, []);
  return (
    <div className="profile-gallery">
      <h1>Galeria do perfil</h1>
      <p className="muted">Abra com <code>#profile-gallery</code> pra conferir fontes, cores, fundos e molduras lado a lado.</p>
      <section>
        <h2>Fontes</h2>
        <div className="gallery-row">
          {PROFILE_FONTS.map((f) => (
            <div key={f.id} className="gallery-cell">
              <DisplayName user={withProfile({ font: f.id, nameStyle: "plain" })} className="gallery-name" />
              <small>{f.label}</small>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>Cores do nome</h2>
        <div className="gallery-row">
          {PROFILE_NAME_STYLES.map((s) => (
            <div key={s.id} className="gallery-cell">
              <DisplayName user={withProfile({ font: "default", nameStyle: s.id })} className="gallery-name" />
              <small>{s.label}</small>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>Fundos</h2>
        <div className="gallery-row">
          {PROFILE_BACKGROUNDS.map((b) => (
            <div key={b.id} className="gallery-cell">
              <span className="gallery-bg"><span className={`profile-bg bg-${b.id}`} /></span>
              <small>{b.label}</small>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>Molduras</h2>
        <div className="gallery-row">
          {PROFILE_FRAMES.map((f) => (
            <div key={f.id} className="gallery-cell">
              <Avatar user={withProfile({ frame: f.id })} size={64} online />
              <small>{f.label}</small>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>Lista de membros</h2>
        <div className="gallery-row">
          <div className="gallery-members"><Members /></div>
          <ProfileCardHost onEditProfile={() => undefined} />
        </div>
      </section>
      <section>
        <h2>Cartão completo</h2>
        <div className="gallery-row">
          <ProfilePreview user={sample} />
          <ProfilePreview user={withProfile({ font: "orbitron", nameStyle: "rainbow", background: "grid", frame: "neon", bannerUrl: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='480'><rect width='1200' height='480' fill='%23ec4899'/><circle cx='900' cy='240' r='160' fill='%23fde68a'/></svg>" })} />
          <ProfilePreview user={withProfile({ font: "default", nameStyle: "plain", background: "none", frame: "none", pronouns: "", bio: "" })} />
        </div>
      </section>
      <section>
        <h2>Editor</h2>
        <div className="settings-body gallery-editor">
          <ProfileEditor me={sample} />
        </div>
      </section>
    </div>
  );
};
