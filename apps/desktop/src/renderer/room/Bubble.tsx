import { memo, type CSSProperties } from "react";
import { Couch, LockSimple } from "@phosphor-icons/react";
import { isBubble, listNames } from "@parrot/shared";
import { BUBBLE_SEATS_MAX, seatsInBubble } from "./layout";
import type { SideRoom } from "./model";
import { Face } from "./Person";

export const Bubble = memo(({ side, x, y, size, disabled, loose = false, target = false, grown = false, onEnter }: { side: SideRoom; x: number; y: number; size: number; disabled: boolean; loose?: boolean; target?: boolean; grown?: boolean; onEnter: (side: SideRoom) => void }) => {
  const shown = side.seats.slice(0, side.seats.length > BUBBLE_SEATS_MAX ? BUBBLE_SEATS_MAX - 1 : BUBBLE_SEATS_MAX);
  const extra = side.seats.length - shown.length;
  const places = seatsInBubble(shown.length + (extra > 0 ? 1 : 0), size, 68);
  const names = listNames(side.seats.map((seat) => seat.name));
  const action = side.locked ? "Pedir para entrar" : "Entrar";
  return (
    <button
      type="button"
      className={["rv-bubble", side.away && "away", side.locked && "locked", loose && "loose", target && "target", grown && "from-glass"].filter(Boolean).join(" ")}
      style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)`, "--size": `${size}px` } as CSSProperties}
      disabled={disabled}
      onClick={() => onEnter(side)}
      aria-label={`${action} na ${side.away ? side.title : isBubble(side.channel) ? "bolha" : "sala"} com ${names}`}
      title={loose ? side.title : undefined}
      data-testid={`bubble-${side.channel.id}`}
    >
      {shown.map((seat, index) => (
        <span key={seat.userId} className="rv-bubble-seat" style={{ transform: `translate(${places.at[index]!.x}px, ${places.at[index]!.y}px) translate(-50%, -50%)` }}>
          <Face seat={seat} size={places.size} />
        </span>
      ))}
      {extra > 0 && <span className="rv-bubble-seat rv-extra" style={{ width: places.size, height: places.size, transform: `translate(${places.at[shown.length]!.x}px, ${places.at[shown.length]!.y}px) translate(-50%, -50%)` }}>+{extra}</span>}
      <span className="rv-name" aria-hidden="true">
        {side.away ? <Couch size={16} weight="bold" /> : side.locked ? <LockSimple size={16} weight="bold" /> : null}
        <span className="rv-name-text">{side.title}</span>
        <span className="rv-name-action">{action}</span>
      </span>
    </button>
  );
});
Bubble.displayName = "Bubble";
