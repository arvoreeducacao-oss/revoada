import { useRef, useState } from "react";
import { PRESENCE_STATUSES, STATUS_DURATIONS, STATUS_PRESETS, STATUS_TEXT_MAX, customStatusOf, presenceLabel, shortEmail, statusClockTime, type PresenceStatus, type StatusFor, type User } from "@parrot/shared";
import { useDismiss } from "../lib/dismiss";
import { updateStatus } from "../lib/profile";
import { Emoji } from "../lib/twemoji";
import { Avatar } from "./Avatar";
import { DisplayName } from "./DisplayName";
import { Icon } from "./Icon";
import { Picker } from "./EmojiPicker";

const NEW_STATUS_DURATION = "today";
const durationValue = (id: string): StatusFor => STATUS_DURATIONS.find((d) => d.id === id)?.value ?? "never";

type StatusPatch = { status?: PresenceStatus; statusText?: string; statusEmoji?: string; statusFor?: StatusFor };

export const UserPanelMenu = ({ me, onClose, onOpenProfile }: { me: User; onClose: () => void; onOpenProfile: (anchor: DOMRect) => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const current = customStatusOf(me);
  const [emoji, setEmoji] = useState(current ? me.statusEmoji : "");
  const [text, setText] = useState(current ? me.statusText : "");
  const [duration, setDuration] = useState<string | null>(current ? null : NEW_STATUS_DURATION);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useDismiss(true, onClose, () => ref.current?.parentElement);

  const savedEmoji = current ? me.statusEmoji : "";
  const savedText = current ? me.statusText : "";
  const draftText = text.trim();
  const hasDraft = Boolean(emoji || draftText);
  const changed = emoji !== savedEmoji || draftText !== savedText || (current !== null && duration !== null);
  const shownDuration = duration ?? (current && !current.expiresAt ? "never" : null);

  const apply = async (patch: StatusPatch) => {
    setBusy(true);
    setError(null);
    try {
      await updateStatus(patch);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!hasDraft || !changed) return;
    const patch: StatusPatch = { statusEmoji: emoji, statusText: draftText };
    const chosen = duration ?? (current ? null : NEW_STATUS_DURATION);
    if (chosen) patch.statusFor = durationValue(chosen);
    if (await apply(patch)) setDuration(null);
  };

  const clear = async () => {
    if (await apply({ statusEmoji: "", statusText: "", statusFor: "never" })) {
      setEmoji("");
      setText("");
      setDuration(NEW_STATUS_DURATION);
    }
  };

  const applyPreset = async (preset: (typeof STATUS_PRESETS)[number]) => {
    setPicking(false);
    if (await apply({ statusEmoji: preset.emoji, statusText: preset.text, statusFor: preset.minutes })) {
      setEmoji(preset.emoji);
      setText(preset.text);
      setDuration(null);
    }
  };

  const hint = current ? (current.expiresAt ? `Some sozinho às ${statusClockTime(current.expiresAt)}.` : "Fica até você tirar.") : null;

  return (
    <div ref={ref} className="user-panel-menu" role="dialog" aria-label="Status e perfil" data-testid="user-panel-menu">
      <button
        className="user-panel-menu-head"
        onClick={(e) => {
          onClose();
          onOpenProfile(e.currentTarget.getBoundingClientRect());
        }}
        title="Ver meu perfil"
        data-testid="user-panel-profile"
      >
        <Avatar user={me} size={44} online />
        <span className="user-panel-menu-id">
          <strong><DisplayName user={me} /></strong>
          <span className="muted small">{shortEmail(me.email, me.email)} · ver perfil</span>
        </span>
      </button>
      <div className="user-panel-menu-section">
        <label className="user-panel-menu-label" htmlFor="status-text">Status personalizado</label>
        <div className="user-panel-menu-row">
          <button
            type="button"
            className="status-emoji-btn"
            title={emoji ? "Trocar emoji" : "Escolher emoji"}
            aria-label={emoji ? `Emoji do status: ${emoji}. Trocar` : "Escolher emoji do status"}
            aria-expanded={picking}
            onClick={() => setPicking((open) => !open)}
            data-testid="status-emoji"
          >
            {emoji ? <Emoji emoji={emoji} /> : <Icon name="smile" size={20} animate={false} />}
          </button>
          <input
            ref={inputRef}
            id="status-text"
            value={text}
            maxLength={STATUS_TEXT_MAX}
            placeholder="O que você está fazendo?"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
            }}
            data-testid="status-text"
          />
        </div>
        {picking && (
          <div className="status-picker" data-testid="status-emoji-picker">
            <Picker
              width="100%"
              height={300}
              onPick={(picked) => {
                setEmoji(picked);
                setPicking(false);
                inputRef.current?.focus();
              }}
            />
          </div>
        )}
        <span className="user-panel-menu-label status-subhead">Some depois de</span>
        <div className="status-durations" role="radiogroup" aria-label="Some depois de">
          {STATUS_DURATIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={shownDuration === option.id}
              className={`chip ${shownDuration === option.id ? "on" : ""}`}
              onClick={() => setDuration(option.id)}
              data-testid={`status-duration-${option.id}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        {hint && <span className="status-hint" data-testid="status-hint">{hint}</span>}
        <span className="user-panel-menu-label status-subhead">Atalhos</span>
        <div className="status-presets">
          {STATUS_PRESETS.map((preset, index) => (
            <button key={preset.text} type="button" className="status-preset" onClick={() => void applyPreset(preset)} disabled={busy} data-testid={`status-preset-${index}`}>
              <Emoji emoji={preset.emoji} />
              {preset.text}
              <small>{preset.label}</small>
            </button>
          ))}
        </div>
        <div className="status-actions">
          {current && (!changed || !hasDraft) && <button className="btn small-btn" onClick={() => void clear()} disabled={busy} data-testid="status-text-clear">Limpar</button>}
          {hasDraft && changed && <button className="btn primary small-btn" onClick={() => void save()} disabled={busy} data-testid="status-text-save">Salvar</button>}
        </div>
      </div>
      <div className="user-panel-menu-section" role="radiogroup" aria-label="Status">
        {PRESENCE_STATUSES.map((option) => (
          <button
            key={option.id}
            role="radio"
            aria-checked={me.status === option.id}
            className={`status-option ${me.status === option.id ? "active" : ""}`}
            onClick={() => void apply({ status: option.id })}
            disabled={busy}
            data-testid={`status-${option.id}`}
          >
            <i className={`presence-dot ${option.id}`} aria-hidden="true" />
            <span>
              <strong>{option.label}</strong>
              {option.hint && <small>{option.hint}</small>}
            </span>
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      <span className="sr-only">{presenceLabel(me.status)}</span>
    </div>
  );
};
