import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { ArrowBendUpLeft, ArrowClockwise, ArrowCounterClockwise, ArrowLeft, ArrowRight, ArrowsInSimple, ArrowsOutSimple, ArrowUp, Bell, CaretDown, CellSignalFull, ChatCircle, Clock, Copy, CornersIn, CornersOut, Crown, DotsThree, DownloadSimple, Drop, Ear, EarSlash, Eject, File, GameController, GearSix, HandHeart, HandPalm, Hash, Headphones, Image, Infinity as InfinityIcon, Info, Keyboard, Leaf, List, ListBullets, MagnifyingGlass, Microphone, MicrophoneSlash, MonitorArrowUp, MonitorPlay, MusicNotes, Palette, Pause, PencilSimple, PersonSimpleTaiChi, PhoneDisconnect, Play, Plus, Question, Queue, Radio, SignIn, SignOut, SkipForward, Smiley, SmileyWink, SpeakerHigh, SpeakerSlash, Star, Stop, ThumbsDown, Trash, Trophy, type Icon as PhosphorIcon, User, Users, VideoCamera, Waveform, X } from "@phosphor-icons/react";

const shake: Variants = { idle: { rotate: 0 }, hover: { rotate: [0, -12, 12, -8, 8, -4, 4, 0], transition: { duration: 0.6 } } };
const pop: Variants = { idle: { scale: 1 }, hover: { scale: [1, 1.25, 0.95, 1.05, 1], transition: { duration: 0.45 } } };
const spin: Variants = { idle: { rotate: 0 }, hover: { rotate: 180, transition: { type: "spring", stiffness: 120, damping: 12 } } };
const bounce: Variants = { idle: { y: 0 }, hover: { y: [0, -3, 0, -1.5, 0], transition: { duration: 0.5 } } };
const wiggle: Variants = { idle: { x: 0 }, hover: { x: [0, -2, 2, -2, 2, 0], transition: { duration: 0.4 } } };
const rotate90: Variants = { idle: { rotate: 0 }, hover: { rotate: 90, transition: { type: "spring", stiffness: 200, damping: 15 } } };
const nudgeRight: Variants = { idle: { x: 0 }, hover: { x: 3, transition: { type: "spring", stiffness: 300, damping: 15 } } };
const nudgeLeft: Variants = { idle: { x: 0 }, hover: { x: -3, transition: { type: "spring", stiffness: 300, damping: 15 } } };
const wave: Variants = { idle: { rotate: 0 }, hover: { rotate: [0, 16, -10, 14, -6, 0], transition: { duration: 0.7 } } };
const still: Variants = { idle: {}, hover: {} };

type Def = { icon: PhosphorIcon; anim: Variants; origin?: { x: number; y: number } };

const DEFS = {
  mic: { icon: Microphone, anim: bounce },
  micOff: { icon: MicrophoneSlash, anim: bounce },
  headphones: { icon: Headphones, anim: pop },
  headphonesOff: { icon: EarSlash, anim: pop },
  spatial: { icon: Ear, anim: wiggle },
  camera: { icon: VideoCamera, anim: pop },
  screen: { icon: MonitorArrowUp, anim: pop },
  screenOff: { icon: MonitorArrowUp, anim: pop },
  leave: { icon: PhoneDisconnect, anim: shake, origin: { x: 0.5, y: 0.5 } },
  speaker: { icon: SpeakerHigh, anim: pop },
  speakerOff: { icon: SpeakerSlash, anim: pop },
  keyboard: { icon: Keyboard, anim: pop },
  user: { icon: User, anim: pop },
  close: { icon: X, anim: rotate90 },
  volume: { icon: SpeakerHigh, anim: pop },
  logout: { icon: SignOut, anim: nudgeRight },
  chevron: { icon: CaretDown, anim: still },
  chevronDown: { icon: CaretDown, anim: still },
  plus: { icon: Plus, anim: rotate90 },
  plusCircle: { icon: Plus, anim: rotate90 },
  eject: { icon: Eject, anim: bounce },
  drop: { icon: Drop, anim: bounce },
  wellness: { icon: Leaf, anim: wiggle },
  stretch: { icon: PersonSimpleTaiChi, anim: bounce },
  gratitude: { icon: HandHeart, anim: pop },
  music: { icon: MusicNotes, anim: bounce },
  more: { icon: DotsThree, anim: pop },
  search: { icon: MagnifyingGlass, anim: wiggle },
  download: { icon: DownloadSimple, anim: bounce },
  gear: { icon: GearSix, anim: spin },
  members: { icon: Users, anim: pop },
  smile: { icon: Smiley, anim: pop },
  addReaction: { icon: SmileyWink, anim: pop },
  signal: { icon: CellSignalFull, anim: still },
  hash: { icon: Hash, anim: still },
  speakerWave: { icon: SpeakerHigh, anim: still },
  edit: { icon: PencilSimple, anim: wiggle },
  reply: { icon: ArrowBendUpLeft, anim: nudgeLeft },
  copy: { icon: Copy, anim: pop },
  trash: { icon: Trash, anim: shake, origin: { x: 0.5, y: 0.1 } },
  arrowLeft: { icon: ArrowLeft, anim: nudgeLeft },
  arrowRight: { icon: ArrowRight, anim: nudgeRight },
  palette: { icon: Palette, anim: pop },
  info: { icon: Info, anim: pop },
  bell: { icon: Bell, anim: shake, origin: { x: 0.5, y: 0.15 } },
  file: { icon: File, anim: pop },
  waveform: { icon: Waveform, anim: pop },
  waveformOff: { icon: Waveform, anim: pop },
  chat: { icon: ChatCircle, anim: pop },
  image: { icon: Image, anim: pop },
  play: { icon: Play, anim: pop },
  pause: { icon: Pause, anim: pop },
  skipNext: { icon: SkipForward, anim: nudgeRight },
  stop: { icon: Stop, anim: pop },
  radio: { icon: InfinityIcon, anim: wiggle },
  queueMusic: { icon: Queue, anim: pop },
  thumbDown: { icon: ThumbsDown, anim: bounce },
  replay: { icon: ArrowCounterClockwise, anim: spin },
  back10: { icon: ArrowCounterClockwise, anim: nudgeLeft },
  forward10: { icon: ArrowClockwise, anim: nudgeRight },
  delete: { icon: Trash, anim: shake, origin: { x: 0.5, y: 0.1 } },
  arrowUp: { icon: ArrowUp, anim: bounce },
  login: { icon: SignIn, anim: nudgeRight },
  help: { icon: Question, anim: pop },
  menu: { icon: List, anim: pop },
  video: { icon: MonitorPlay, anim: pop },
  fullscreen: { icon: CornersOut, anim: pop },
  fullscreenExit: { icon: CornersIn, anim: pop },
  expand: { icon: ArrowsOutSimple, anim: pop },
  collapse: { icon: ArrowsInSimple, anim: pop },
  star: { icon: Star, anim: pop },
  clock: { icon: Clock, anim: pop },
  list: { icon: ListBullets, anim: pop },
  gamepad: { icon: GameController, anim: wiggle },
  trophy: { icon: Trophy, anim: bounce },
  crown: { icon: Crown, anim: bounce },
  hand: { icon: HandPalm, anim: wave, origin: { x: 0.5, y: 0.9 } },
} satisfies Record<string, Def>;

export type IconName = keyof typeof DEFS;

const HOVER_HOSTS = "button, [role=button], [role=menuitem], [role=option], a, label, .member-row";

const useHostHover = (ref: React.RefObject<HTMLElement | null>) => {
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    const host = ref.current?.closest<HTMLElement>(HOVER_HOSTS);
    if (!host) return;
    const on = () => setHovered(true);
    const off = () => setHovered(false);
    host.addEventListener("pointerenter", on);
    host.addEventListener("pointerleave", off);
    host.addEventListener("pointerdown", off);
    return () => {
      host.removeEventListener("pointerenter", on);
      host.removeEventListener("pointerleave", off);
      host.removeEventListener("pointerdown", off);
    };
  }, [ref]);
  return hovered;
};

export const Icon = ({ name, size = 20, filled = false, animate = true, style }: { name: IconName; size?: number; filled?: boolean; animate?: boolean; style?: CSSProperties }) => {
  const def = DEFS[name] as Def;
  const Glyph = def.icon;
  const ref = useRef<HTMLSpanElement>(null);
  const hovered = useHostHover(ref);
  const reduce = useReducedMotion();
  const origin = def.origin ?? { x: 0.5, y: 0.5 };
  return (
    <motion.span
      ref={ref}
      className="icon"
      aria-hidden="true"
      variants={animate && !reduce ? def.anim : still}
      initial="idle"
      animate={hovered ? "hover" : "idle"}
      style={{ display: "inline-flex", width: size, height: size, originX: origin.x, originY: origin.y, position: "relative", flex: "none", ...style }}
    >
      <Glyph size={size} weight={filled ? "fill" : "bold"} color="currentColor" />
    </motion.span>
  );
};
