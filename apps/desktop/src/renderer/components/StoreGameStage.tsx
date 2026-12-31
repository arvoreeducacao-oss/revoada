import { useEffect, useRef, useState } from "react";
import { CornersIn, CornersOut, EyeSlash, Microphone, Play, SignOut, UsersThree, X } from "@phosphor-icons/react";
import { playersLabel, storeGameUrl, type StoreGameSession } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { linkGameFrame } from "../lib/store-games/bridge";
import { gameMic, useGameMic } from "../lib/store-games/mic";
import { savedItems, storeGames, useStoreGames } from "../lib/store-games/store";
import { GamePlayers, useFullscreen } from "./GameChrome";
import { StoreGameArt } from "./StoreGameArt";

const GameFrame = ({ session, name }: { session: StoreGameSession; name: string }) => {
  const { serverUrl } = useAppState();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [boot] = useState(() => JSON.stringify({ saved: savedItems(session.gameId) }));
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    return linkGameFrame({
      frame,
      openSocket: storeGames.openSocket,
      onConnected: storeGames.connected,
      onSave: (items) => storeGames.save(session.gameId, items),
      onEnd: storeGames.ended,
      record: (ms, onSample) => gameMic.record(session.place, ms, onSample),
      stopRecording: gameMic.stop,
    });
  }, [session.gameId, session.place]);
  return (
    <iframe
      ref={frameRef}
      name={boot}
      className="store-frame"
      src={storeGameUrl(serverUrl, session.place)}
      title={name}
      sandbox="allow-scripts allow-forms allow-pointer-lock"
      allow="autoplay *; fullscreen *; gamepad *"
      referrerPolicy="no-referrer"
      onLoad={(event) => event.currentTarget.focus()}
      data-testid="store-frame"
    />
  );
};

export const StoreGameStage = () => {
  const { games, session, playing, hidden, frameKey } = useStoreGames();
  const { me } = useAppState();
  const mic = useGameMic();
  const [closing, setClosing] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const focusGame = () => stageRef.current?.querySelector("iframe")?.focus();
  const fullscreen = useFullscreen(stageRef, focusGame);
  useEffect(() => {
    if (!hidden) focusGame();
  }, [hidden]);
  if (!session) return null;
  const game = games?.find((other) => other.id === session.gameId);
  const name = game?.name ?? "Jogo da sala";
  const canClose = session.hostId === me?.id || session.players.length === 0;
  const othersPlaying = session.players.some((id) => id !== me?.id);
  const answerMic = (allowed: boolean) => {
    gameMic.answer(allowed);
    focusGame();
  };
  const hide = () => {
    fullscreen.exit();
    storeGames.hide();
  };
  return (
    <div className="store-stage" ref={stageRef} data-testid="store-stage">
      <header className="store-bar">
        <strong className="store-name">{name}</strong>
        <GamePlayers ids={session.players} />
        {mic === "recording" && <span className="store-recording" role="status" data-testid="store-recording"><Microphone weight="bold" aria-hidden="true" /><span>Gravando</span></span>}
        <span className="store-bar-actions">
          {playing && <button type="button" className="rv-btn" onClick={() => storeGames.leave()} title="Sair do jogo" data-testid="store-leave"><SignOut weight="bold" aria-hidden="true" /><span>Sair</span></button>}
          {canClose && <button type="button" className={`rv-btn ${closing ? "danger" : ""}`} onClick={() => (closing ? void storeGames.close() : setClosing(true))} onBlur={() => setClosing(false)} title="Fechar o jogo para todos" data-testid="store-close"><X weight="bold" aria-hidden="true" /><span>{closing ? "Fechar para todos?" : "Fechar"}</span></button>}
          {playing && fullscreen.available && <button type="button" className="rv-btn" onClick={fullscreen.toggle} aria-pressed={fullscreen.on} title={fullscreen.on ? "Sair da tela cheia" : "Tela cheia"} data-testid="store-fullscreen">{fullscreen.on ? <CornersIn weight="bold" aria-hidden="true" /> : <CornersOut weight="bold" aria-hidden="true" />}<span>{fullscreen.on ? "Sair da tela cheia" : "Tela cheia"}</span></button>}
          {!fullscreen.on && <button type="button" className="rv-btn" onClick={hide} title="Ver a sala sem sair do jogo" data-testid="store-hide"><EyeSlash weight="bold" aria-hidden="true" /><span>Esconder</span></button>}
        </span>
      </header>
      {mic === "asking" && (
        <div className="store-ask" role="alertdialog" aria-labelledby="store-ask-text" data-testid="store-ask">
          <Microphone weight="bold" size={20} aria-hidden="true" />
          <p id="store-ask-text"><strong>{name} quer gravar a sua voz.</strong> Enquanto grava, a sala não ouve você.</p>
          <button type="button" className="rv-btn" onClick={() => answerMic(false)} data-testid="store-ask-no">Agora não</button>
          <button type="button" className="rv-btn primary" onClick={() => answerMic(true)} autoFocus data-testid="store-ask-yes">Deixar gravar</button>
        </div>
      )}
      {playing ? (
        <GameFrame key={frameKey} session={session} name={name} />
      ) : (
        <div className="store-lobby">
          {game && <StoreGameArt game={game} size="large" />}
          <h3>{name}</h3>
          {game?.description && <p>{game.description}</p>}
          <button type="button" className="rv-btn primary" onClick={() => storeGames.join()} data-testid="store-play" autoFocus>{othersPlaying ? <UsersThree weight="bold" aria-hidden="true" /> : <Play weight="bold" aria-hidden="true" />}{othersPlaying ? "Entrar no jogo" : "Jogar"}</button>
          {game && <small>{playersLabel(game)}</small>}
        </div>
      )}
    </div>
  );
};
