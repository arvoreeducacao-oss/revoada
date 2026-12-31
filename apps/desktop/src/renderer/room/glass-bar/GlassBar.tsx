import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Icon } from "@phosphor-icons/react";
import { createGlassLens, type GlassLens } from "./glass-lens";
import "./glass-bar.css";

export interface GlassPlace {
  id: string;
  label: string;
  badge?: number;
  glyph: Icon;
  opened?: boolean;
}

const Face = ({ place: { label, badge = 0, glyph: Glyph, opened }, on }: { place: GlassPlace; on: boolean }) => (
  <>
    <span className="glass-bar-icon">
      <Glyph size={24} weight={on && opened === undefined ? "fill" : "bold"} />
      {badge > 0 && <span className="rv-badge">{badge > 99 ? "99+" : badge}</span>}
    </span>
    {label}
  </>
);

export const GlassBar = ({ label, places, active, onPick }: { label: string; places: GlassPlace[]; active: string; onPick: (id: string) => void }) => {
  const nav = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const faces = useRef<HTMLDivElement>(null);
  const glass = useRef<GlassLens | null>(null);
  const latest = useRef({ places, onPick });
  latest.current = { places, onPick };
  const count = places.length;
  const opened = places.findIndex((place) => place.opened);
  const index = opened >= 0 ? opened : Math.max(0, places.findIndex((place) => place.id === active));

  useLayoutEffect(() => {
    if (!nav.current || !row.current || !lens.current || !faces.current) return;
    const made = createGlassLens({
      nav: nav.current,
      row: row.current,
      lens: lens.current,
      faces: faces.current,
      count,
      onPick: (at) => {
        const place = latest.current.places[at];
        if (place) latest.current.onPick(place.id);
      },
    });
    glass.current = made;
    return () => {
      glass.current = null;
      made.stop();
    };
  }, [count]);
  useLayoutEffect(() => glass.current?.select(index), [index, count]);

  return (
    <nav ref={nav} className="glass-bar glass-box" aria-label={label}>
      <div ref={row} className="glass-bar-row">
        {places.map((place) => (
          <button
            key={place.id}
            type="button"
            className="glass-bar-place"
            aria-current={place.id === active ? "page" : undefined}
            aria-haspopup={place.opened === undefined ? undefined : "dialog"}
            aria-expanded={place.opened}
            onClick={() => onPick(place.id)}
            data-testid={`tab-${place.id}`}
          >
            <Face place={place} on={place.id === active} />
          </button>
        ))}
      </div>
      <div ref={lens} className="glass-bar-lens" aria-hidden="true">
        <div ref={faces} className="glass-bar-faces">
          {places.map((place) => <span key={place.id} className="glass-bar-place"><Face place={place} on /></span>)}
        </div>
      </div>
    </nav>
  );
};

export const GlassRound = ({ label, icon, onClick, testId }: { label: string; icon: ReactNode; onClick: () => void; testId: string }) => (
  <button type="button" className="glass-round glass-box" title={label} aria-label={label} onClick={onClick} data-testid={testId}>
    {icon}
  </button>
);
