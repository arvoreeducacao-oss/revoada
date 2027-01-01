import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUUpLeft, ChatCircle, CirclesThreePlus, LockSimple, LockSimpleOpen } from "@phosphor-icons/react";
import { isBubble, listNames, type Message } from "@parrot/shared";
import { Avatar } from "../components/Avatar";
import { DisplayName } from "../components/DisplayName";
import { GameStore } from "../components/GameStore";
import { AnimatePresence } from "../components/Motion";
import type { SettingsTab } from "../components/Settings";
import { Soundboard } from "../components/Soundboard";
import { markChannelSeen, openChannel, storage } from "../lib/api";
import { appDrawsBar } from "../lib/app-bar";
import { backToRoom, enterBubble, enterRoom, firstName, openBubble, roomTitle, setBubbleLocked, watchesRoom } from "../lib/bubbles";
import { gameStore, useGameStore } from "../lib/game-store";
import { keyProps, useCommands } from "../lib/keys";
import { decodeMentions } from "../lib/markup";
import { NEWS_VIEW } from "../lib/news";
import { showNotice } from "../lib/rooms";
import { useSharedContent } from "../lib/shared-content";
import { setState, useAppState } from "../lib/store";
import { storeGames, useRoomGame, useStoreGames, waitsForMe } from "../lib/store-games/store";
import { useVoiceState, voice } from "../lib/voice";
import { Backdrop } from "./Backdrop";
import { CallBar, LeaveButton, PhoneCall, PhoneDock, type MoreControl } from "./Controls";
import { GameArea, MusicVideo, OtherScreens, WatchArea, useWatch, videoOf } from "./Focus";
import { useCallClock, useCallStart, useMusic, usePhone, useScene, type Scene, type Seat, type SideRoom } from "./model";
import { PersonMenu, type PersonMenuTarget } from "./PersonMenu";
import { BLANK_LINE, Rail, roomSummary } from "./Rail";
import { RoomPanel, TextPanel, type RoomSide, type TextSide } from "./Side";
import { SLOW_LINE } from "./EmptyRoom";
import { Stage, Strip, type StageProps } from "./Stage";
import { TextView } from "./TextView";
import { useHostRoom } from "./useHostRoom";

const TALK_KEY = "revoada.talk";
const SLOW_AFTER_MS = 4_000;
const ROOMY_QUERY = "(min-width: 1180px)";
const ICON = { size: 20, weight: "bold" } as const;

const wantsTalk = () => {
  if (!window.matchMedia(ROOMY_QUERY).matches) return false;
  try {
    return localStorage.getItem(TALK_KEY) !== "0";
  } catch {
    return true;
  }
};

const rememberTalk = (open: boolean) => {
  try {
    localStorage.setItem(TALK_KEY, open ? "1" : "0");
  } catch {}
};

export interface BoardControl {
  open: boolean;
  origin: "controls" | "panel";
  set: (next: boolean | ((open: boolean) => boolean)) => void;
}

const Head = ({ title, hint, live, children }: { title: string; hint: string; live: boolean; children: ReactNode }) => (
  <header className="rv-head">
    <div className="rv-head-text">
      <h1>{title}</h1>
      <p key={hint === BLANK_LINE ? "wait" : "hint"} role={live ? "status" : undefined}>{hint}</p>
    </div>
    <div className="rv-head-tools">{children}</div>
  </header>
);

const useRoomHint = (scene: Scene, start: number | null) => {
  const { status } = useVoiceState();
  const clock = useCallClock(start);
  if (!scene.here) return { hint: roomSummary(scene), live: false, clock };
  if (status !== "connected") return { hint: status === "reconnecting" ? "Reconectando…" : "Conectando…", live: true, clock };
  const people = scene.total === 1 ? "Só você" : `${scene.total} pessoas`;
  const hint = scene.inBubble ? `${listNames(scene.seats.map((seat) => (seat.isMe ? "Você" : seat.name)).sort((a, b) => Number(b === "Você") - Number(a === "Você")))} · ${clock}` : `${people} · você está há ${clock}`;
  return { hint, live: false, clock };
};

const useWaiting = (waiting: boolean) => {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!waiting) return setSaid("");
    setSaid("Entrando");
    const timer = setTimeout(() => setSaid(SLOW_LINE), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return { said, slow: said === SLOW_LINE };
};

const isFromToday = (message: Message) => new Date(message.createdAt).toDateString() === new Date().toDateString();

const LastMessage = ({ channelId, onOpen }: { channelId: string | null; onOpen: () => void }) => {
  const { messages, latest } = useAppState();
  const [waited] = useState(channelId === null);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (asked && channelId) onOpen();
  }, [asked, channelId]);
  const last = channelId ? messages[channelId]?.at(-1) ?? latest[channelId] : undefined;
  const message = last && isFromToday(last) ? last : undefined;
  const text = message ? decodeMentions(message.content).trim() || "mandou um arquivo" : "Conversar na sala";
  return (
    <button type="button" className={`rv-last rv-glass ${waited && message ? "arrived" : ""}`} disabled={asked} aria-busy={asked} onClick={() => (channelId ? onOpen() : setAsked(true))} data-testid="last-message">
      {message ? <Avatar user={message.author} size={32} /> : <ChatCircle {...ICON} aria-hidden="true" />}
      {message && <strong><DisplayName user={{ ...message.author, name: firstName(message.author.name) }} /></strong>}
      <span>{text}</span>
    </button>
  );
};

export const RoomShell = ({ platform, board, settingsOpen, onCloseSettings, onOpenSettings, onOpenSwitcher, onRequestShare }: { platform: string; board: BoardControl; settingsOpen: boolean; onCloseSettings: () => void; onOpenSettings: (tab?: SettingsTab) => void; onOpenSwitcher: () => void; onRequestShare: () => void }) => {
  const app = useAppState();
  const state = useVoiceState();
  const scene = useScene();
  const music = useMusic(scene);
  const phone = usePhone();
  const { room, here, inBubble } = scene;
  const roomId = room?.id ?? null;
  const inRoomView = scene.ready ? watchesRoom(app) : storage.load().talk === null;
  const { said, slow } = useWaiting(!scene.ready);
  const game = useRoomGame(here ? roomId : null);
  const watching = useWatch(scene);
  const callStart = useCallStart(state.channelId, state.status === "connected");
  const { hint, live, clock } = useRoomHint(scene, callStart);
  const headHint = phone && here && inBubble && !live ? clock : hint;
  const [aside, setAside] = useState<Exclude<RoomSide, "talk"> | null>(null);
  const [textSide, setTextSide] = useState<TextSide | null>(() => (window.matchMedia(ROOMY_QUERY).matches ? "room" : null));
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [target, setTarget] = useState<PersonMenuTarget | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const storeOpen = useGameStore();
  const [listOpen, setListOpen] = useState(false);
  const talkBehind = useRef(false);
  const centreRef = useRef<HTMLDivElement>(null);
  const pickByKeys = useRef(false);

  const sharedTo = useSharedContent().channelId;
  useEffect(() => {
    if (!sharedTo) return;
    onCloseSettings();
    gameStore.close();
    setAside(null);
    setListOpen(false);
  }, [sharedTo]);

  const roomSide: RoomSide | null = aside ?? (app.voiceChatOpen ? "talk" : null);
  const showSide = (tab: RoomSide | null) => {
    if (tab === "music" && roomSide === "talk") talkBehind.current = true;
    if (tab === "talk" || roomSide === "talk") talkBehind.current = tab === "music";
    setAside(tab === "talk" ? null : tab);
    setState({ voiceChatOpen: tab === "talk" });
    if (tab === "talk" && roomId) markChannelSeen(roomId);
    if (!phone && tab !== "music") rememberTalk(tab !== null);
  };
  const closeSide = () => {
    if (aside === "music" && talkBehind.current && !phone) {
      talkBehind.current = false;
      showSide("talk");
    } else showSide(null);
  };
  const toggleMusic = () => (roomSide === "music" ? closeSide() : showSide("music"));

  useEffect(() => {
    setState({ voiceChatOpen: wantsTalk() });
  }, []);

  useEffect(() => {
    if (!inRoomView || !roomId || app.activeChannelId === roomId) return;
    void openChannel(roomId).catch((error: Error) => showNotice({ tone: "error", text: error.message }));
  }, [inRoomView, roomId, app.activeChannelId]);

  useEffect(() => {
    setQuery("");
    setTextSide((side) => (side === "search" || side === "files" ? (window.matchMedia(ROOMY_QUERY).matches ? "room" : null) : side));
    setListOpen(false);
  }, [app.activeChannelId]);

  useEffect(() => {
    setPicked(pickByKeys.current && inRoomView ? new Set() : null);
    setTarget(null);
  }, [roomId, inRoomView]);

  useEffect(() => {
    if (picked === null || !pickByKeys.current) return;
    pickByKeys.current = false;
    centreRef.current?.querySelector<HTMLElement>("[data-testid^='person-']")?.focus();
  }, [picked === null]);

  useEffect(() => {
    if (picked === null) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setPicked(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked === null]);

  const goToRoom = useCallback(() => {
    setListOpen(false);
    if (roomId) void openChannel(roomId).catch((error: Error) => showNotice({ tone: "error", text: error.message }));
  }, [roomId]);

  const picking = picked !== null;
  const onOpen = useCallback(
    (seat: Seat, channelId: string, anchor: DOMRect) => {
      if (!picking) {
        setTarget((open) => (open?.seat.userId === seat.userId ? null : { seat, channelId, anchor }));
        return;
      }
      setPicked((prev) => {
        const next = new Set(prev);
        if (!next.delete(seat.userId)) next.add(seat.userId);
        return next;
      });
    },
    [picking],
  );
  const onEnter = useCallback((side: SideRoom) => void enterBubble(side.channel), []);

  const more: MoreControl = {
    open: moreOpen,
    onToggle: () => setMoreOpen((open) => !open),
    onClose: useCallback(() => setMoreOpen(false), []),
    gameLive: game.live,
    gameShown: game.shown,
    gamesWaiting: useStoreGames().games?.filter(waitsForMe).length ?? 0,
    onSounds: () => board.set(true),
    onGames: () => {
      if (game.shown) storeGames.hide();
      else if (game.live) {
        goToRoom();
        storeGames.show();
      } else gameStore.open();
    },
    onRequestShare,
    onShortcuts: () => onOpenSettings("shortcuts"),
  };
  const pickGame = (gameId: string) => {
    const start = () => {
      gameStore.close();
      goToRoom();
      void storeGames.open(gameId);
    };
    if (here) return start();
    const enter = async () => {
      if (scene.home && (await enterRoom(scene.home.id))) start();
    };
    showNotice({ tone: "info", text: "Entre na sala para jogar.", action: { label: "Entrar e jogar", run: () => void enter() } });
  };

  const watchingVideo = music?.audible === true && state.watchingMusic && videoOf(music) !== null;
  const centre = game.shown || watchingVideo || watching.seat !== null;
  const stage: StageProps = { scene, slow, picked, openId: target?.seat.userId ?? null, onOpen, onEnter };
  const cover = music?.stage.player?.track.thumbUrl ?? null;
  const seatNow = target ? [...scene.seats, ...scene.sides.flatMap((side) => side.seats)].find((seat) => seat.userId === target.seat.userId) ?? target.seat : null;
  const title = !here ? "Sala" : room && isBubble(room) ? "Bolha" : inBubble && room ? roomTitle(room, app.awayRoom) : "Sala";
  useHostRoom(scene, title, callStart);
  const channel = app.channels.find((other) => other.id === app.activeChannelId && other.kind === "text") ?? null;
  const roomUnread = roomId ? app.unread[roomId] ?? 0 : 0;
  const talksUnread = app.channels.filter((other) => other.kind === "text" && other.id !== app.newsChannelId && other.id !== app.activeChannelId).reduce((sum, other) => sum + (app.unread[other.id] ?? 0), 0);
  const side = inRoomView ? roomSide : textSide;

  const canPick = here && !inBubble && scene.seats.length > 1;
  const openPicked = () => {
    if (!picked || picked.size === 0) return;
    setPicked(null);
    void openBubble([...picked]);
  };
  useCommands({
    bubble: () => {
      if (picked) openPicked();
      else if (canPick) {
        pickByKeys.current = true;
        if (inRoomView) setPicked(new Set());
        else goToRoom();
      } else showNotice({ tone: "info", text: inBubble ? "Você já está numa bolha." : here ? "Só você está na sala agora." : "Entre na sala para abrir uma bolha." });
    },
    room: () => here && inBubble && void backToRoom(),
  });

  const tools = picked ? (
    <>
      <button type="button" className="rv-btn" onClick={() => setPicked(null)} data-testid="bubble-cancel">Cancelar</button>
      <button type="button" className="rv-btn primary" disabled={picked.size === 0} title="Abrir bolha" onClick={openPicked} data-testid="bubble-open" {...keyProps("bubble")}>Abrir bolha</button>
    </>
  ) : (
    <>
      {here && inBubble && room && isBubble(room) && (
        <button type="button" className="rv-btn" title={room.bubble.locked ? "Destrancar a bolha" : "Trancar a bolha"} aria-label={room.bubble.locked ? "Destrancar a bolha" : "Trancar a bolha"} onClick={() => void setBubbleLocked(room.id, !room.bubble.locked)} data-testid="bubble-lock">
          {room.bubble.locked ? <LockSimple {...ICON} /> : <LockSimpleOpen {...ICON} />}
          <span className="rv-btn-text">{room.bubble.locked ? "Destrancar" : "Trancar"}</span>
        </button>
      )}
      {here && inBubble && <button type="button" className="rv-btn primary" title="Voltar para a sala" onClick={() => void backToRoom()} data-testid="bubble-leave" {...keyProps("room")}><ArrowUUpLeft {...ICON} />Voltar para a sala</button>}
      {canPick && <button type="button" className="rv-btn" title="Nova bolha" aria-label="Nova bolha" onClick={() => setPicked(new Set())} data-testid="bubble-new" {...keyProps("bubble")}><CirclesThreePlus {...ICON} /><span className="rv-btn-text">Nova bolha</span></button>}
      {!phone && roomSide === null && room && (
        <button type="button" className="rv-btn icon" title="Abrir a conversa" aria-label={roomUnread > 0 ? `Abrir a conversa, ${roomUnread} mensagens novas` : "Abrir a conversa"} onClick={() => showSide("talk")} data-testid="side-open">
          <ChatCircle {...ICON} />
          {roomUnread > 0 && <span className="rv-badge">{roomUnread > 99 ? "99+" : roomUnread}</span>}
        </button>
      )}
      {phone && here && <LeaveButton />}
    </>
  );

  const roomView = (
    <main className="rv-room" data-testid="room-view" data-status={state.status}>
      <Head title={picked ? "Quem vai para a bolha?" : title} hint={picked ? (picked.size === 0 ? "Toque nas pessoas" : listNames(scene.seats.filter((seat) => picked.has(seat.userId)).map((seat) => seat.name))) : headHint} live={live}>{tools}</Head>
      <div ref={centreRef} className={`rv-centre ${centre ? "focused" : ""}`}>
        {game.mounted && <GameArea shown={game.shown} />}
        {!game.shown && watchingVideo && music && <MusicVideo music={music} expanded={expanded} onToggleExpanded={() => setExpanded((value) => !value)} />}
        {!game.shown && !watchingVideo && watching.seat && watching.watch && <WatchArea key={`${watching.watch.userId}:${watching.watch.kind}`} seat={watching.seat} kind={watching.watch.kind} expanded={expanded} onToggleExpanded={() => setExpanded((value) => !value)} onClose={watching.close} />}
        {centre && !(expanded && !game.shown) && (
          <div className="rv-below">
            <OtherScreens screens={watching.screens} watching={game.shown || watchingVideo ? null : watching.watch?.kind === "screen" ? watching.watch.userId : null} onOpen={(next) => { storeGames.hide(); voice.setWatchingMusic(false); watching.open(next); }} />
            <Strip {...stage} />
          </div>
        )}
        {!centre && <Stage key={inBubble ? roomId : "home"} {...stage} />}
      </div>
    </main>
  );

  const showDock = phone && !picked && (listOpen || inRoomView);
  const roomCovered = !inRoomView || roomSide !== null || listOpen || storeOpen || settingsOpen;
  const showRoom = () => {
    onCloseSettings();
    gameStore.close();
    showSide(null);
    goToRoom();
  };
  return (
    <div className={["rv", `platform-${platform}`, phone && "phone", side && "with-side", inRoomView && "in-room", showDock && "with-dock", phone && appDrawsBar() && "app-bar", here && listOpen && "talks-in-call"].filter(Boolean).join(" ")}>
      <span className="sr-only" role="status">{said}</span>
      <Backdrop url={cover} seats={scene.seats} />
      {(!phone || listOpen) && <Rail scene={scene} onRoom={goToRoom} onPick={() => setListOpen(false)} onSearch={onOpenSwitcher} onOpenSettings={() => onOpenSettings()} />}
      {(!phone || !listOpen) &&
        (inRoomView ? roomView : <TextView key={channel?.id ?? NEWS_VIEW} ready={scene.ready} slow={slow} channel={channel} side={textSide} phone={phone} onSide={setTextSide} onSearch={(next) => { setQuery(next); setTextSide("search"); }} onBack={() => setListOpen(true)} />)}
      {inRoomView && roomSide && !listOpen && <RoomPanel scene={scene} music={music} tab={roomSide} phone={phone} onTab={showSide} onClose={closeSide} />}
      {!inRoomView && textSide && !listOpen && !(phone && textSide === "room") && <TextPanel channel={channel} side={textSide} query={query} phone={phone} stage={stage} onSide={setTextSide} onRoom={goToRoom} />}
      {!phone && <CallBar scene={scene} music={music} musicOpen={inRoomView && roomSide === "music"} onMusic={() => { if (inRoomView) toggleMusic(); else { goToRoom(); showSide("music"); } }} more={more} />}
      {phone && inRoomView && !listOpen && !roomSide && !picked && !centre && (roomId || !scene.ready) && <LastMessage channelId={roomId} onOpen={() => showSide("talk")} />}
      {phone && here && roomCovered && <PhoneCall scene={scene} title={title} hint={hint} live={live} clock={clock} onOpen={showRoom} />}
      {showDock && <PhoneDock scene={scene} music={music} covered={!listOpen && roomSide !== null && room !== null} onMusic={() => showSide("music")} onSearch={onOpenSwitcher} more={more} tab={listOpen ? "talks" : "room"} unread={talksUnread} onTab={(tab) => (tab === "talks" ? setListOpen(true) : goToRoom())} />}
      {state.status === "reconnecting" && <div className="reconnect-bar" role="status" aria-label="Reconectando" data-testid="reconnect-bar" />}
      {storeOpen && <GameStore live={game.live} onPick={pickGame} onClose={gameStore.close} />}
      {board.open && here && <Soundboard channelId={roomId} origin={board.origin} onClose={() => board.set(false)} />}
      <AnimatePresence>
        {target && seatNow && <PersonMenu key={target.seat.userId} target={{ ...target, seat: seatNow }} sameRoom={target.channelId === state.channelId} onWatch={(kind) => { storeGames.hide(); voice.setWatchingMusic(false); watching.open({ userId: target.seat.userId, kind }); goToRoom(); }} onClose={() => setTarget(null)} />}
      </AnimatePresence>
      {state.error && (
        <div className="toast" role="alert">
          <span>{state.error}</span>
          <button type="button" onClick={() => voice.clearError()}>Fechar</button>
        </div>
      )}
    </div>
  );
};
