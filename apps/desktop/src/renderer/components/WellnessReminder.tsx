import { useEffect, useState } from "react";
import { WELLNESS_KINDS, type WellnessKind } from "@parrot/shared";
import { WELLNESS_COPY, intervalLabel, useWellness, wellness } from "../lib/wellness";
import type { WellnessReminderState } from "../lib/store";
import { AnimatePresence } from "./Motion";
import { BarMenu } from "./BarMenu";
import { Icon, type IconName } from "./Icon";

const TICK_MS = 15_000;

const ICONS: Record<WellnessKind, IconName> = { water: "drop", stretch: "stretch", gratitude: "gratitude" };

const minutesLeft = (nextAt: number) => Math.max(1, Math.ceil((nextAt - Date.now()) / 60_000));

const statusOf = (reminder: WellnessReminderState, saving: boolean) =>
  saving ? "Salvando na sala…" : !reminder.enabled ? "Desligado pra sala." : reminder.nextAt === null ? "Vale quando alguém estiver na sala." : `Próximo em ${minutesLeft(reminder.nextAt)} min.`;

const WellnessSection = ({ kind, reminder, saving }: { kind: WellnessKind; reminder: WellnessReminderState; saving: boolean }) => {
  const { options } = reminder;
  const { title } = WELLNESS_COPY[kind];
  return (
    <div className="device-section wellness-section" data-testid={`wellness-${kind}`}>
      <label className={reminder.enabled ? "active" : ""}>
        <input type="checkbox" checked={reminder.enabled} disabled={saving} onChange={() => void wellness.toggle(kind)} data-testid="wellness-toggle" />
        <Icon name={ICONS[kind]} size={18} />
        {title}
      </label>
      <div className={`segmented wellness-intervals ${reminder.enabled ? "" : "idle"}`} role="radiogroup" aria-label={`Intervalo do lembrete de ${title.toLowerCase()}`} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map((minutes) => (
          <button
            key={minutes}
            type="button"
            role="radio"
            aria-checked={reminder.minutes === minutes}
            className={reminder.minutes === minutes ? "active" : ""}
            title={intervalLabel(minutes)}
            disabled={saving}
            onClick={() => void wellness.setMinutes(kind, minutes)}
            data-testid="wellness-interval"
            data-minutes={minutes}
          >
            {minutes} min
          </button>
        ))}
      </div>
      <div className="wellness-foot">
        <p className="muted small" aria-live="polite">{statusOf(reminder, saving)}</p>
        <button className="small-btn" onClick={() => void wellness.hear(kind)} data-testid="wellness-hear">
          Ouvir
        </button>
      </div>
    </div>
  );
};

export const WellnessPanel = () => {
  const { room, isSaving } = useWellness();
  const [, tick] = useState(0);
  const anyScheduled = room !== null && WELLNESS_KINDS.some((kind) => room[kind].nextAt !== null);

  useEffect(() => {
    if (!anyScheduled) return;
    const timer = setInterval(() => tick((count) => count + 1), TICK_MS);
    return () => clearInterval(timer);
  }, [anyScheduled]);

  return (
    <>
      <h3>Bem-estar da chamada</h3>
      {room ? (
        WELLNESS_KINDS.map((kind) => <WellnessSection key={kind} kind={kind} reminder={room[kind]} saving={isSaving(kind)} />)
      ) : (
        <p className="muted small" data-testid="wellness-loading">Buscando a config da sala no servidor…</p>
      )}
      <p className="muted small">A config é da sala: quem muda aqui muda pra todo mundo que está nela. Com o som desligado (ensurdecido) o lembrete só aparece escrito.</p>
    </>
  );
};
