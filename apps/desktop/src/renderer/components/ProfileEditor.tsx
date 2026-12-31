import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { DEFAULT_PROFILE, PROFILE_BACKGROUNDS, PROFILE_BIO_MAX, PROFILE_FONTS, PROFILE_FRAMES, PROFILE_NAME_STYLES, PROFILE_PRONOUNS_MAX, BANNER_MAX_BYTES, type ProfileOption, type User, type UserProfile } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { removeBanner, updateProfile, uploadBanner } from "../lib/profile";
import { Avatar } from "./Avatar";
import { DisplayName } from "./DisplayName";
import { ProfilePreview } from "./ProfileCard";

const EDITABLE: (keyof UserProfile)[] = ["font", "nameStyle", "background", "frame", "pronouns", "bio"];
const sameProfile = (a: UserProfile, b: UserProfile) => EDITABLE.every((key) => a[key] === b[key]);

const TileGroup = <T extends string>({ label, options, value, onChange, testPrefix, className = "", renderTile }: { label: string; options: readonly (ProfileOption & { id: T })[]; value: T; onChange: (id: T) => void; testPrefix: string; className?: string; renderTile: (option: ProfileOption & { id: T }) => ReactNode }) => {
  const groupRef = useRef<HTMLDivElement>(null);
  const move = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = options[(index + delta + options.length) % options.length]!;
    onChange(next.id);
    groupRef.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[options.indexOf(next)]?.focus();
  };
  return (
    <div className="settings-section">
      <h3 id={`${testPrefix}-label`}>{label}</h3>
      <div ref={groupRef} className={`tile-grid ${className}`.trim()} role="radiogroup" aria-labelledby={`${testPrefix}-label`}>
        {options.map((option, index) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={option.id === value}
            tabIndex={option.id === value ? 0 : -1}
            className={`tile-option ${option.id === value ? "selected" : ""}`.trim()}
            onClick={() => onChange(option.id)}
            onKeyDown={(e) => move(e, index)}
            data-testid={`${testPrefix}-${option.id}`}
          >
            {renderTile(option)}
          </button>
        ))}
      </div>
    </div>
  );
};

const BannerSection = ({ bannerUrl }: { bannerUrl: string | null }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (file: File | null) => {
    if (!file) return;
    if (file.size > BANNER_MAX_BYTES) {
      setStatus(`Imagem grande demais. O máximo é ${Math.round(BANNER_MAX_BYTES / 1024 / 1024)} MB.`);
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      await uploadBanner(file);
      setStatus("Banner salvo.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const remove = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await removeBanner();
      setStatus("Banner removido.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="settings-section profile-banner">
      <h3>Banner</h3>
      <p className="muted small">Aparece no topo do seu cartão, por cima do fundo. Até {Math.round(BANNER_MAX_BYTES / 1024 / 1024)} MB; a gente ajusta pra 1200×480.</p>
      {bannerUrl && <img className="profile-banner-preview" src={bannerUrl} alt="Seu banner" referrerPolicy="no-referrer" />}
      <div className="row">
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="profile-banner-pick">{bannerUrl ? "Trocar imagem" : "Escolher imagem"}</button>
        {bannerUrl && <button className="btn danger" onClick={remove} disabled={busy} data-testid="profile-banner-remove">Remover</button>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => upload(e.target.files?.[0] ?? null)} data-testid="profile-banner-file" />
      </div>
      {status && <p className="muted small" data-testid="profile-banner-status">{status}</p>}
    </div>
  );
};

export const ProfileEditor = ({ me }: { me: User }) => {
  const saved = me.profile ?? DEFAULT_PROFILE;
  const [draft, setDraft] = useState<UserProfile>(saved);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft((d) => ({ ...d, bannerUrl: saved.bannerUrl })), [saved.bannerUrl]);

  const patch = (change: Partial<UserProfile>) => {
    setStatus(null);
    setDraft((d) => ({ ...d, ...change }));
  };
  const dirty = !sameProfile(draft, saved);
  const previewUser: User = { ...me, profile: draft };

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const user = await updateProfile({ font: draft.font, nameStyle: draft.nameStyle, background: draft.background, frame: draft.frame, pronouns: draft.pronouns, bio: draft.bio });
      setDraft(user.profile ?? draft);
      setStatus("Perfil salvo.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(saved);
    setStatus(null);
  };

  return (
    <>
      <h2>Perfil</h2>
      <p className="muted small">É o que aparece quando alguém clica no seu nome. Tudo aqui é só enfeite; o nome muda em Minha conta.</p>
      <div className="profile-editor">
        <div className="profile-editor-options">
          <TileGroup label="Fonte do nome" options={PROFILE_FONTS} value={draft.font} onChange={(font) => patch({ font })} testPrefix="profile-font" className="tile-grid-text" renderTile={(o) => <><span className={`tile-sample name-font-${o.id}`}>{me.name}</span><small>{o.label}</small></>} />
          <TileGroup label="Cor do nome" options={PROFILE_NAME_STYLES} value={draft.nameStyle} onChange={(nameStyle) => patch({ nameStyle })} testPrefix="profile-style" className="tile-grid-text" renderTile={(o) => <><DisplayName user={{ name: me.name, profile: { ...draft, nameStyle: o.id } }} className="tile-sample" /><small>{o.label}</small></>} />
          <TileGroup label="Fundo" options={PROFILE_BACKGROUNDS} value={draft.background} onChange={(background) => patch({ background })} testPrefix="profile-bg" className="tile-grid-bg" renderTile={(o) => <><span className="tile-bg"><span className={`profile-bg bg-${o.id}`} aria-hidden="true" /></span><small>{o.label}</small></>} />
          <TileGroup label="Moldura" options={PROFILE_FRAMES} value={draft.frame} onChange={(frame) => patch({ frame })} testPrefix="profile-frame" className="tile-grid-frame" renderTile={(o) => <><Avatar user={{ ...me, profile: { ...draft, frame: o.id } }} size={48} /><small>{o.label}</small></>} />
          <BannerSection bannerUrl={saved.bannerUrl} />
          <div className="settings-section">
            <h3>Pronomes</h3>
            <input value={draft.pronouns} maxLength={PROFILE_PRONOUNS_MAX} placeholder="ela/dela, ele/dele…" aria-label="Pronomes" onChange={(e) => patch({ pronouns: e.target.value })} data-testid="profile-pronouns" />
          </div>
          <div className="settings-section">
            <h3>Bio</h3>
            <textarea value={draft.bio} maxLength={PROFILE_BIO_MAX} rows={4} placeholder="Conta um pouco de você." aria-label="Bio" onChange={(e) => patch({ bio: e.target.value })} data-testid="profile-bio" />
            <span className="muted small profile-counter" aria-live="polite">{draft.bio.length}/{PROFILE_BIO_MAX}</span>
          </div>
          <div className="settings-section">
            <div className="row">
              <button className="btn primary" onClick={save} disabled={!dirty || saving} data-testid="profile-save">{saving ? "Salvando…" : "Salvar"}</button>
              <button className="btn" onClick={discard} disabled={!dirty || saving} data-testid="profile-discard">Descartar</button>
            </div>
            {status && <p className="muted small" data-testid="profile-editor-status">{status}</p>}
          </div>
        </div>
        <div className="profile-editor-preview">
          <h3>Prévia</h3>
          <ProfilePreview user={previewUser} />
        </div>
      </div>
    </>
  );
};
