import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { isBubble } from "@parrot/shared";
import { backToRoom, callToBubble, openBubble } from "../lib/bubbles";
import { photosIn } from "../lib/photos";
import { useAppState } from "../lib/store";
import { Bubble } from "./Bubble";
import { EmptyRoom } from "./EmptyRoom";
import { arrange, bubbleSize, glassIn, remember, seatsInBubble, takeGlass, type Box, type Placed, type Point, type Shape } from "./layout";
import { useLeadSpeaker, useSize, type Scene, type Seat, type SideRoom } from "./model";
import { Ghost, Person } from "./Person";

const PERSON = 96;
const CAMERA = 112;
const LEAD = 132;
const LABEL = 36;
const AWAY_ANCHOR: Point = { x: 0.1, y: 0.86 };
const BUBBLE_ANCHORS: Point[] = [{ x: 0.8, y: 0.28 }, { x: 0.84, y: 0.76 }, { x: 0.16, y: 0.22 }, { x: 0.5, y: 0.08 }];
const INSIDE_MAX = 146;
const INSIDE_FILL = 0.66;
const INSIDE_AIR = 1.55;
const CIRCLE_MAX = 560;
const GUTTER_MIN = 72;
const LOOSE_PERSON = 46;
const LOOSE_BUBBLE = 84;
const LOOSE_STEP = 76;
const DRAG_AFTER_PX = 6;
const DROP_REACH_PX = 36;
const PHOTOS_WAIT_MS = 400;
const SETTLE_MS = 360;
const MINE = "mine";
const OUTSIDE = "outside";

interface Drag extends Point {
  id: string;
  over: string | null;
}

export interface StageProps {
  scene: Scene;
  slow: boolean;
  compact?: boolean;
  picked: ReadonlySet<string> | null;
  openId: string | null;
  onOpen: (seat: Seat, channelId: string, anchor: DOMRect) => void;
  onEnter: (side: SideRoom) => void;
}

const useDrag = (root: RefObject<HTMLElement | null>, enabled: boolean, reach: (id: string, at: Point) => string | null, drop: (id: string, over: string) => void) => {
  const [drag, setDrag] = useState<Drag | null>(null);
  const justDragged = useRef(false);
  const latest = useRef({ reach, drop });
  latest.current = { reach, drop };
  const grab = useCallback(
    (seat: Seat, event: ReactPointerEvent) => {
      if (!enabled || event.pointerType !== "mouse" || event.button !== 0 || !root.current) return;
      const rect = root.current.getBoundingClientRect();
      const start = { x: event.clientX, y: event.clientY };
      let current: Drag | null = null;
      const move = (next: PointerEvent) => {
        if (!current && Math.hypot(next.clientX - start.x, next.clientY - start.y) < DRAG_AFTER_PX) return;
        const at = { x: next.clientX - rect.left, y: next.clientY - rect.top };
        current = { id: seat.userId, ...at, over: latest.current.reach(seat.userId, at) };
        setDrag(current);
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("keydown", cancel);
        setDrag(null);
      };
      const cancel = (key: KeyboardEvent) => {
        if (key.key === "Escape") stop();
      };
      const end = () => {
        const last = current;
        stop();
        if (!last) return;
        justDragged.current = true;
        setTimeout(() => {
          justDragged.current = false;
        });
        if (last.over) latest.current.drop(last.id, last.over);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("keydown", cancel);
    },
    [enabled, root],
  );
  return { drag, grab, justDragged };
};

const useArranged = (shapes: Shape[], box: Box) => {
  const places = useRef(new Map<string, Point>());
  const key = `${box.width}x${box.height}|${shapes.map((shape) => `${shape.id}:${shape.size}`).join(",")}`;
  return useMemo(() => {
    const placed = arrange(shapes, box, places.current);
    if (placed.length > 0) places.current = remember(placed, shapes, box);
    return new Map(placed.map((spot) => [spot.id, spot]));
  }, [key]);
};

type Arrival = "still" | "landing" | "settling";

const useArrival = (vacant: boolean, photos: (string | null | undefined)[]) => {
  const [arrival, setArrival] = useState<Arrival>("still");
  const [before, setBefore] = useState(vacant);
  if (before !== vacant) {
    setBefore(vacant);
    setArrival(vacant ? "still" : "landing");
  }
  useEffect(() => {
    if (arrival === "still") return;
    let current = true;
    const next = (to: Arrival) => () => current && setArrival(to);
    if (arrival === "settling") setTimeout(next("still"), SETTLE_MS);
    else void photosIn(photos, PHOTOS_WAIT_MS).then(() => requestAnimationFrame(() => requestAnimationFrame(next("settling"))));
    return () => {
      current = false;
    };
  }, [arrival]);
  return arrival;
};

const closest = (spots: Placed[], at: Point) => {
  let best: string | null = null;
  let distance = Infinity;
  for (const spot of spots) {
    const gap = Math.hypot(spot.x - at.x, spot.y - at.y) - spot.size / 2;
    if (gap > DROP_REACH_PX || gap >= distance) continue;
    best = spot.id;
    distance = gap;
  }
  return best;
};

const OpenStage = ({ scene, slow, compact = false, picked, openId, onOpen, onEnter }: StageProps) => {
  const [ref, box] = useSize<HTMLDivElement>();
  const lead = useLeadSpeaker(scene.seats);
  const { room, seats, sides, here } = scene;
  const shapes = useMemo(() => {
    const middle = sides.length > 0 && !compact ? 0.43 : 0.5;
    let bubbles = 0;
    return [
      ...seats.map((seat): Shape => ({ id: seat.userId, size: seat.userId === lead ? LEAD : seat.tile?.cameraTrack ? CAMERA : PERSON, label: LABEL, anchor: { x: middle, y: 0.5 } })),
      ...sides.map((side): Shape => ({ id: side.channel.id, size: bubbleSize(side.seats.length), label: LABEL, anchor: side.away ? AWAY_ANCHOR : BUBBLE_ANCHORS[bubbles++ % BUBBLE_ANCHORS.length]! })),
    ];
  }, [seats, sides, lead, compact]);
  const spots = useArranged(shapes, box);
  const myId = seats.find((seat) => seat.isMe)?.userId ?? null;
  const vacant = seats.length === 0 && sides.length === 0;
  const arrival = useArrival(vacant, [...seats, ...sides.flatMap((side) => side.seats)].map((seat) => seat.user?.avatarUrl));
  const glass = useMemo(() => glassIn(box), [box]);
  const grown = useRef<ReadonlyMap<string, Placed>>(new Map());
  if (arrival === "landing") grown.current = takeGlass(glass, [...spots.values()], myId ?? sides[0]?.channel.id ?? null);
  const spotOf = (id: string) => (arrival === "landing" ? grown.current.get(id) : spots.get(id));
  const taken = arrival === "still" ? null : new Set([...grown.current.values()].map((disc) => disc.id));
  const sideOf = (id: string) => sides.find((side) => side.channel.id === id);
  const reach = (id: string, at: Point) => closest([...spots.values()].filter((spot) => spot.id !== id && (id === myId || !sideOf(spot.id))), at);
  const drop = (id: string, over: string) => {
    const side = sideOf(over);
    if (side) onEnter(side);
    else void openBubble([id, over].filter((userId) => userId !== myId));
  };
  const { drag, grab, justDragged } = useDrag(ref, here && picked === null, reach, drop);
  const channelId = room?.id ?? "";
  const open = useCallback(
    (seat: Seat, anchor: DOMRect) => {
      if (!justDragged.current) onOpen(seat, channelId, anchor);
    },
    [onOpen, channelId, justDragged],
  );
  return (
    <div ref={ref} className={["rv-stage", compact && "compact", arrival === "landing" && "landing"].filter(Boolean).join(" ")} data-testid="room-stage">
      {sides.map((side) => {
        const spot = spotOf(side.channel.id);
        return spot && <Bubble key={side.channel.id} side={side} x={spot.x} y={spot.y} size={spot.size} disabled={picked !== null} target={drag?.over === side.channel.id} grown={grown.current.has(side.channel.id)} onEnter={onEnter} />;
      })}
      {seats.map((seat) => {
        const spot = spotOf(seat.userId);
        const held = drag?.id === seat.userId ? drag : null;
        return (
          spot && (
            <Person
              key={seat.userId}
              seat={seat}
              channelId={channelId}
              x={held?.x ?? spot.x}
              y={held?.y ?? spot.y}
              size={spot.size}
              picking={picked !== null}
              picked={picked?.has(seat.userId) ?? false}
              menuOpen={openId === seat.userId}
              dragging={held !== null}
              target={drag?.over === seat.userId}
              grown={grown.current.has(seat.userId)}
              onOpen={open}
              onGrab={grab}
            />
          )
        );
      })}
      {(vacant || taken) && box.width > 0 && (room || !scene.ready ? <EmptyRoom glass={glass} ready={scene.ready} slow={slow} taken={taken} leaving={arrival === "settling"} /> : <p className="rv-empty">Esta Revoada ainda não tem sala</p>)}
    </div>
  );
};

type Loose = { id: string; seat: Seat; channelId: string; side: null } | { id: string; seat: null; channelId: string; side: SideRoom };

const looseSpots = (items: Loose[], box: Box, circle: Point & { diameter: number }, gutter: number): Map<string, Placed> => {
  const sizeOf = (item: Loose) => (item.side ? LOOSE_BUBBLE : LOOSE_PERSON);
  if (gutter >= GUTTER_MIN) {
    const columns = [items.filter((_, index) => index % 2 === 0), items.filter((_, index) => index % 2 === 1)];
    return new Map(
      columns.flatMap((column, side) => {
        const middle = Math.min(gutter / 2, 90);
        const nudge = Math.min(16, gutter * 0.12);
        const shrink = Math.min(1, box.height / (column.length * LOOSE_STEP));
        return column.map((item, index): [string, Placed] => {
          const x = middle + (index % 2 === 0 ? nudge : -nudge);
          return [item.id, { id: item.id, x: side === 0 ? x : box.width - x, y: box.height * ((index + 0.5) / column.length), size: sizeOf(item) * shrink }];
        });
      }),
    );
  }
  const perRow = Math.max(1, Math.floor(box.width / LOOSE_STEP));
  const top = circle.y + circle.diameter / 2 + LOOSE_STEP * 0.75;
  return new Map(
    items.map((item, index): [string, Placed] => {
      const row = Math.floor(index / perRow);
      const inRow = Math.min(perRow, items.length - row * perRow);
      return [item.id, { id: item.id, x: box.width / 2 + ((index % perRow) - (inRow - 1) / 2) * LOOSE_STEP, y: top + row * LOOSE_STEP, size: Math.min(sizeOf(item), LOOSE_STEP - 12) }];
    }),
  );
};

const BubbleStage = ({ scene, compact = false, openId, onOpen, onEnter }: StageProps) => {
  const [ref, box] = useSize<HTMLDivElement>();
  const { users, bubbleCalls } = useAppState();
  const { room, home, seats, sides } = scene;
  const roomId = room?.id ?? "";
  const calling = bubbleCalls.filter((call) => call.bubbleId === roomId && !seats.some((seat) => seat.userId === call.userId));
  const loose = useMemo(
    () =>
      sides.flatMap((side): Loose[] =>
        side.channel.id === home?.id ? side.seats.map((seat) => ({ id: seat.userId, seat, channelId: side.channel.id, side: null })) : [{ id: side.channel.id, seat: null, channelId: side.channel.id, side }],
      ),
    [sides, home?.id],
  );
  const roomy = Math.min(box.height * 0.92, box.width * 0.72, CIRCLE_MAX);
  const gutter = (box.width - roomy) / 2;
  const wide = gutter >= GUTTER_MIN;
  const rows = Math.ceil(loose.length / Math.max(1, Math.floor(box.width / LOOSE_STEP)));
  const diameter = wide ? roomy : Math.max(0, Math.min(box.width - 8, box.height - rows * LOOSE_STEP - 24, compact ? 320 : CIRCLE_MAX));
  const circle = { x: box.width / 2, y: wide ? box.height / 2 : diameter / 2 + 4, diameter };
  const inside = seatsInBubble(seats.length + calling.length, diameter, INSIDE_MAX, { fill: INSIDE_FILL, air: INSIDE_AIR });
  const around = looseSpots(loose, box, circle, gutter);
  const myId = seats.find((seat) => seat.isMe)?.userId ?? null;
  const reach = (id: string, at: Point) => {
    const within = Math.hypot(at.x - circle.x, at.y - circle.y) < diameter / 2;
    if (id === myId) return within ? null : OUTSIDE;
    return within && room && isBubble(room) && !seats.some((seat) => seat.userId === id) ? MINE : null;
  };
  const drop = (id: string, over: string) => {
    if (over === OUTSIDE) void backToRoom();
    else void callToBubble([id]);
  };
  const { drag, grab, justDragged } = useDrag(ref, true, reach, drop);
  const open = (channelId: string) => (seat: Seat, anchor: DOMRect) => {
    if (!justDragged.current) onOpen(seat, channelId, anchor);
  };
  const ready = box.width > 0 && diameter > 0;
  return (
    <div ref={ref} className={`rv-stage ${compact ? "compact" : ""}`} data-testid="bubble-stage">
      {ready && <span className={`rv-mine ${drag?.over === MINE ? "target" : ""}`} style={{ width: diameter, height: diameter, transform: `translate(${circle.x}px, ${circle.y}px) translate(-50%, -50%)` }} aria-hidden="true" />}
      {ready &&
        loose.map((item) => {
          const spot = around.get(item.id)!;
          if (item.side) return <Bubble key={item.id} side={item.side} x={spot.x} y={spot.y} size={spot.size} disabled={false} loose onEnter={onEnter} />;
          const held = drag?.id === item.id ? drag : null;
          return <Person key={item.id} seat={item.seat} channelId={item.channelId} x={held?.x ?? spot.x} y={held?.y ?? spot.y} size={spot.size} loose dragging={held !== null} menuOpen={openId === item.id} onOpen={open(item.channelId)} onGrab={grab} />;
        })}
      {ready &&
        seats.map((seat, index) => {
          const held = drag?.id === seat.userId ? drag : null;
          return <Person key={seat.userId} seat={seat} channelId={roomId} x={held?.x ?? circle.x + inside.at[index]!.x} y={held?.y ?? circle.y + inside.at[index]!.y - 8} size={inside.size} dragging={held !== null} menuOpen={openId === seat.userId} onOpen={open(roomId)} onGrab={grab} />;
        })}
      {ready && calling.map((call, index) => <Ghost key={call.userId} user={users[call.userId]} x={circle.x + inside.at[seats.length + index]!.x} y={circle.y + inside.at[seats.length + index]!.y - 8} size={inside.size} />)}
    </div>
  );
};

export const Stage = (props: StageProps) => (props.scene.inBubble ? <BubbleStage {...props} /> : <OpenStage {...props} />);

const STRIP_FACE = 52;
const STRIP_BUBBLE = 76;
const STRIP_STEP = 92;

export const Strip = ({ scene, openId, onOpen, onEnter }: StageProps) => {
  const { room, seats, sides, inBubble } = scene;
  const nearby = inBubble ? [] : sides;
  const channelId = room?.id ?? "";
  const open = (seat: Seat, anchor: DOMRect) => onOpen(seat, channelId, anchor);
  return (
    <div className="rv-strip" data-testid="room-strip">
      <div className="rv-strip-in" style={{ width: (seats.length + nearby.length) * STRIP_STEP }}>
        {seats.map((seat, index) => <Person key={seat.userId} seat={seat} channelId={channelId} x={(index + 0.5) * STRIP_STEP} y={40} size={STRIP_FACE} menuOpen={openId === seat.userId} onOpen={open} />)}
        {nearby.map((side, index) => <Bubble key={side.channel.id} side={side} x={(seats.length + index + 0.5) * STRIP_STEP} y={44} size={STRIP_BUBBLE} disabled={false} loose onEnter={onEnter} />)}
      </div>
    </div>
  );
};
