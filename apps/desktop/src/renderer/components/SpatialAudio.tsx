import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useAppState } from "../lib/store";
import { useVoiceState, voice } from "../lib/voice";
import { ARC_RADIUS, SPATIAL_ARRANGEMENTS, SPATIAL_BLEND, SPATIAL_ROOM, clampToRoom, describePosition, layoutSpatial, nudgePoint, type SpatialArrangement, type SpatialPoint } from "../lib/spatial";
import { Avatar } from "./Avatar";
import { BarMenu } from "./BarMenu";
import { Icon } from "./Icon";
import { AnimatePresence } from "./Motion";

const MAP_INSET_PX = 28;
const DRAG_THRESHOLD_PX = 3;

interface Grab {
  identity: string;
  pointerId: number;
  startX: number;
  startY: number;
  offset: SpatialPoint;
  last: SpatialPoint | null;
}

const placeStyle = (point: SpatialPoint) => ({ "--px": (point.x + 1) / 2, "--py": (point.y + 1) / 2 }) as CSSProperties;

const SpatialRoomMap = () => {
  const voiceState = useVoiceState();
  const { users, me } = useAppState();
  const mapRef = useRef<HTMLDivElement>(null);
  const grab = useRef<Grab | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const others = voiceState.tiles.filter((tile) => !tile.isLocal);
  const layout = layoutSpatial(others.map((tile) => tile.identity), voiceState.spatialPositions, voiceState.spatialArrangement);

  const pointerPoint = (event: ReactPointerEvent): SpatialPoint => {
    const rect = mapRef.current!.getBoundingClientRect();
    const inner = (size: number) => Math.max(1, size - 2 * MAP_INSET_PX);
    return { x: ((event.clientX - rect.left - MAP_INSET_PX) / inner(rect.width)) * 2 - 1, y: ((event.clientY - rect.top - MAP_INSET_PX) / inner(rect.height)) * 2 - 1 };
  };

  const pointUnder = (event: ReactPointerEvent, current: Grab) => {
    const pointer = pointerPoint(event);
    return clampToRoom({ x: pointer.x - current.offset.x, y: pointer.y - current.offset.y });
  };

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>, identity: string) => {
    if (event.button !== 0) return;
    const pointer = pointerPoint(event);
    const point = layout[identity]!;
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { identity, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, offset: { x: pointer.x - point.x, y: pointer.y - point.y }, last: null };
    setDragging(identity);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = grab.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.last && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < DRAG_THRESHOLD_PX) return;
    current.last = pointUnder(event, current);
    voice.setSpatialPosition(current.identity, current.last, { persist: false });
  };

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>, dropped: boolean) => {
    const current = grab.current;
    if (!current || current.pointerId !== event.pointerId) return;
    grab.current = null;
    setDragging(null);
    if (!current.last) return;
    voice.setSpatialPosition(current.identity, dropped ? pointUnder(event, current) : current.last);
  };

  return (
    <div className="spatial-map" ref={mapRef} style={{ "--inset": `${MAP_INSET_PX}px`, "--arc": ARC_RADIUS } as CSSProperties} data-testid="spatial-map">
      <span className="spatial-front" aria-hidden="true">Frente</span>
      <span className="spatial-arc" aria-hidden="true" />
      <span className="spatial-me" style={placeStyle({ x: 0, y: 0 })} aria-hidden="true">
        <Avatar user={me} size={32} />
        <span className="spatial-name">Você</span>
      </span>
      {others.map((tile) => {
        const point = layout[tile.identity]!;
        const name = users[tile.identity]?.name ?? tile.name;
        const firstName = name.split(" ")[0] ?? name;
        return (
          <button
            key={tile.identity}
            type="button"
            className={["spatial-person", tile.speaking && "speaking", dragging === tile.identity && "dragging"].filter(Boolean).join(" ")}
            style={placeStyle(point)}
            aria-label={`${name}: ${describePosition(point)}. Use as setas pra mover.`}
            onPointerDown={(event) => startDrag(event, tile.identity)}
            onPointerMove={moveDrag}
            onPointerUp={(event) => endDrag(event, true)}
            onPointerCancel={(event) => endDrag(event, false)}
            onDragStart={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              const next = nudgePoint(point, event.key);
              if (!next) return;
              event.preventDefault();
              voice.setSpatialPosition(tile.identity, next);
            }}
            data-testid={`spatial-person-${tile.identity}`}
            data-x={point.x}
            data-y={point.y}
          >
            <Avatar user={users[tile.identity]} size={36} />
            <span className="spatial-name">{firstName}</span>
          </button>
        );
      })}
      {others.length === 0 && <p className="spatial-empty muted small">Quando alguém entrar na sala, a pessoa aparece aqui.</p>}
    </div>
  );
};

const ARRANGEMENT_LABELS: Record<SpatialArrangement, string> = { arc: "Arco", line: "Linha", grid: "Grade" };
const ARRANGEMENT_DOTS: Record<SpatialArrangement, [number, number][]> = {
  arc: [[4, 9], [10, 4], [16, 9]],
  line: [[4, 6], [10, 6], [16, 6]],
  grid: [[6, 3], [14, 3], [6, 10], [14, 10]],
};

const ArrangementGlyph = ({ arrangement }: { arrangement: SpatialArrangement }) => (
  <svg width="20" height="13" viewBox="0 0 20 13" aria-hidden="true">
    {ARRANGEMENT_DOTS[arrangement].map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.25" fill="currentColor" />)}
  </svg>
);

const SpatialArrangementPicker = () => {
  const voiceState = useVoiceState();
  const free = Object.keys(voiceState.spatialPositions).length > 0;
  const current = voiceState.spatialArrangement;
  return (
    <div className="spatial-arrange" role="group" aria-labelledby="spatial-arrange-title">
      <span className="spatial-slider-label"><strong id="spatial-arrange-title">Organizar</strong><span className="muted small" data-testid="spatial-arrange-state">{free ? "Livre" : ARRANGEMENT_LABELS[current]}</span></span>
      <div className="spatial-arrange-options">
        {SPATIAL_ARRANGEMENTS.map((arrangement) => {
          const active = !free && current === arrangement;
          return (
            <button key={arrangement} type="button" className={`spatial-arrange-option ${active ? "active" : ""}`} aria-pressed={active} onClick={() => voice.setSpatialArrangement(arrangement)} data-testid={`spatial-arrange-${arrangement}`}>
              <ArrangementGlyph arrangement={arrangement} />
              {ARRANGEMENT_LABELS[arrangement]}
            </button>
          );
        })}
      </div>
      <small className="muted">{free ? "Do jeito que você arrastou. Fica assim nas próximas chamadas." : "Quem entrar já ganha um lugar. Fica assim nas próximas chamadas."}</small>
    </div>
  );
};

const SpatialMixControls = () => {
  const voiceState = useVoiceState();
  const blend = voiceState.spatialBlend;
  const room = voiceState.spatialRoomSize;
  return (
    <div className="spatial-mix">
      <label className="spatial-slider">
        <span className="spatial-slider-label"><strong>Mistura</strong><span className="muted small">{blend}% espacial</span></span>
        <input type="range" min={SPATIAL_BLEND.min} max={SPATIAL_BLEND.max} step={SPATIAL_BLEND.step} value={blend} onChange={(e) => voice.setSpatialMix({ blend: Number(e.target.value) })} aria-valuetext={`${blend}% espacial`} data-testid="spatial-blend" />
        <span className="spatial-slider-ends muted small" aria-hidden="true"><span>Voz normal</span><span>Espacial</span></span>
      </label>
      <label className="spatial-slider">
        <span className="spatial-slider-label"><strong>Tamanho da sala</strong><span className="muted small">{room} m²</span></span>
        <input type="range" min={SPATIAL_ROOM.min} max={SPATIAL_ROOM.max} step={SPATIAL_ROOM.step} value={room} onChange={(e) => voice.setSpatialMix({ roomSize: Number(e.target.value) })} aria-valuetext={`${room} metros quadrados`} data-testid="spatial-room" />
        <small className="muted">Numa sala maior, quem você afasta fica mais baixo.</small>
      </label>
    </div>
  );
};

export const SpatialPanel = () => (
  <>
    <h3>Áudio espacial</h3>
    <p className="muted small">Arraste cada pessoa pra onde você quer ouvir a voz dela. Mais longe soa mais baixo. Só você ouve assim.</p>
    <SpatialRoomMap />
    <SpatialArrangementPicker />
    <SpatialMixControls />
  </>
);
