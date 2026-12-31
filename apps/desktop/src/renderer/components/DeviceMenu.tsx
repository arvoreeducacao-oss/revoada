import { isSystemDefault, physicalDevices, systemDefaultLabel, useDevices, type DeviceKind } from "../lib/devices";

const EMPTY_LABELS: Record<DeviceKind, string> = {
  audioinput: "Nenhum microfone encontrado. Conecte um e ele aparece aqui.",
  audiooutput: "Nenhuma saída de áudio encontrada.",
  videoinput: "Nenhuma câmera encontrada. Conecte uma e ela aparece aqui.",
};

export const DeviceSection = ({ title, kind, value, onPick }: { title: string; kind: DeviceKind; value: string | null; onPick: (deviceId: string | null) => void }) => {
  const devices = useDevices(kind, true);
  const physical = physicalDevices(devices);
  const defaultName = kind === "videoinput" ? physical[0]?.label : systemDefaultLabel(devices);
  const options = [{ deviceId: null, label: "Padrão do sistema", hint: defaultName ?? null }, ...physical.map((d) => ({ deviceId: d.deviceId, label: d.label, hint: null }))];
  return (
    <div className="device-section" role="radiogroup" aria-label={title} data-testid={`device-section-${kind}`}>
      <h3>{title}</h3>
      {physical.length === 0 ? (
        <p className="menu-empty" data-testid={`device-empty-${kind}`}>{EMPTY_LABELS[kind]}</p>
      ) : (
        options.map((option) => {
          const checked = option.deviceId === null ? isSystemDefault(value) : option.deviceId === value;
          return (
            <label key={option.deviceId ?? "system-default"} className={checked ? "active" : ""} title={option.hint ? `${option.label} · ${option.hint}` : option.label}>
              <input type="radio" name={`device-${kind}`} checked={checked} onChange={() => onPick(option.deviceId)} data-testid={`device-option-${kind}`} data-device-id={option.deviceId ?? ""} />
              <span className="device-option">
                <span>{option.label}</span>
                {option.hint && <small>{option.hint}</small>}
              </span>
            </label>
          );
        })
      )}
    </div>
  );
};
