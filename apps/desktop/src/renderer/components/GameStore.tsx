import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { ArrowLeft, PencilSimple, Play, Plus } from "@phosphor-icons/react";
import { playersLabel, type StoreGame } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { storeGames, useStoreGames, waitsForMe } from "../lib/store-games/store";
import { GameCover } from "./GameCover";
import { storeGameCover } from "./StoreGameArt";
import { StoreGameForm } from "./StoreGameForm";
import { StoreGameReview } from "./StoreGameReview";

interface ShelfGame {
  sent: StoreGame;
  blurb: string;
  author: string;
  players: string;
  cover: string | null;
  live: boolean;
}

type Dialog = { kind: "form"; game: StoreGame | null } | { kind: "review"; game: StoreGame };

const STATES = { waiting: "Esperando aprovação", refused: "Não aprovado" } as const;

const newestFirst = (a: StoreGame, b: StoreGame) => (b.review?.at ?? "").localeCompare(a.review?.at ?? "");

const useShelf = (live: boolean) => {
  const { serverUrl } = useAppState();
  const { games, session } = useStoreGames();
  const fromTeam = (sent: StoreGame): ShelfGame => ({
    sent,
    blurb: sent.status === "refused" && sent.review?.note ? sent.review.note : sent.description,
    author: sent.author.name.split(" ")[0]!,
    players: playersLabel(sent),
    cover: storeGameCover(serverUrl, sent),
    live: live && session?.gameId === sent.id,
  });
  const sent = games ?? [];
  const pending = sent.filter((game) => game.status !== "approved").map(fromTeam);
  const ready = sent.filter((game) => game.status === "approved").sort(newestFirst).map(fromTeam);
  const highlight = [...ready, ...pending].find((game) => game.live) ?? ready.find((game) => game.cover) ?? ready[0] ?? null;
  return { highlight, shelf: [...pending, ...ready].filter((game) => game !== highlight) };
};

const coverStyle = (cover: string | null): CSSProperties & { "--cover"?: string } => (cover ? { "--cover": `url("${cover}")` } : {});

const Credits = ({ game }: { game: ShelfGame }) => <small className="game-credits">{`por ${game.author} · ${game.players}`}</small>;

const Highlight = ({ game, onOpen }: { game: ShelfGame; onOpen: () => void }) => (
  <section className="game-highlight" style={coverStyle(game.cover)} aria-labelledby="game-highlight-name" data-testid="game-highlight">
    <div className="game-highlight-text">
      {game.live && <span className="game-chip live">Em andamento</span>}
      <h3 id="game-highlight-name">{game.sent.name}</h3>
      {game.blurb && <p>{game.blurb}</p>}
      <Credits game={game} />
      <button type="button" className="rv-btn primary large" onClick={onOpen} data-testid="play-highlight"><Play weight="bold" aria-hidden="true" />{game.live ? "Entrar no jogo" : "Jogar"}</button>
    </div>
    <div className="game-highlight-art"><GameCover src={game.cover} name={game.sent.name} seed={game.sent.id} /></div>
  </section>
);

const Tile = ({ game, onOpen, onEdit }: { game: ShelfGame; onOpen: () => void; onEdit: (() => void) | null }) => {
  const status = game.sent.status !== "approved" ? game.sent.status : null;
  return (
    <li className="game-tile" data-testid="team-game" data-status={game.sent.status}>
      <button type="button" className="game-tile-open" onClick={onOpen}>
        <span className="game-tile-art">
          <GameCover src={game.cover} name={game.sent.name} seed={game.sent.id} />
          {status ? <span className={`game-chip ${status}`}>{STATES[status]}</span> : game.live && <span className="game-chip live">Em andamento</span>}
        </span>
        <span className="game-tile-text">
          <strong>{game.sent.name}</strong>
          {game.blurb && <span>{game.blurb}</span>}
          <Credits game={game} />
        </span>
      </button>
      {onEdit && <button type="button" className="rv-icon game-tile-edit" onClick={onEdit} aria-label={`Mudar ${game.sent.name}`} title="Mudar o jogo"><PencilSimple weight="bold" size={16} aria-hidden="true" /></button>}
    </li>
  );
};

export const GameStore = ({ live, onPick, onClose }: { live: boolean; onPick: (gameId: string) => void; onClose: () => void }) => {
  const { me } = useAppState();
  const { games } = useStoreGames();
  const { highlight, shelf } = useShelf(live);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [failed, setFailed] = useState(false);
  const loading = games === null && !failed;
  const closeDialog = useCallback(() => setDialog(null), []);

  const load = useCallback(() => {
    setFailed(false);
    storeGames.load().catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const inside = dialog !== null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (inside) closeDialog();
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inside, closeDialog, onClose]);

  const open = ({ sent }: ShelfGame) => () => {
    if (waitsForMe(sent)) setDialog({ kind: "review", game: sent });
    else if (sent.status === "refused") setDialog({ kind: "form", game: sent });
    else onPick(sent.id);
  };
  const edit = ({ sent }: ShelfGame) => (sent.author.id === me?.id || me?.isAdmin ? () => setDialog({ kind: "form", game: sent }) : null);

  return (
    <div className="game-store" role="dialog" aria-modal="true" aria-labelledby="game-store-title" data-testid="game-store">
      {highlight?.cover && !loading && <div className="game-store-glow" style={coverStyle(highlight.cover)} aria-hidden="true" />}
      <header className="game-store-head">
        <button type="button" className="rv-icon" onClick={onClose} aria-label="Voltar para a sala" title="Voltar para a sala" autoFocus data-testid="game-store-close"><ArrowLeft weight="bold" size={20} aria-hidden="true" /></button>
        <h2 id="game-store-title">Jogos</h2>
        <button type="button" className="rv-btn" onClick={() => setDialog({ kind: "form", game: null })} data-testid="store-add"><Plus weight="bold" aria-hidden="true" />Colocar um jogo</button>
      </header>
      <div className="game-store-scroll" aria-busy={loading}>
        {failed && <p className="game-store-failed" role="alert">Não consegui abrir os jogos.<button type="button" className="rv-btn" onClick={load}>Tentar de novo</button></p>}
        {loading ? (
          <>
            <div className="game-highlight skeleton" aria-hidden="true" />
            <div className="game-shelf" aria-hidden="true">{[0, 1, 2].map((slot) => <span key={slot} className="game-tile-art skeleton" />)}</div>
          </>
        ) : (
          <>
            {highlight && <Highlight game={highlight} onOpen={open(highlight)} />}
            {shelf.length > 0 && <ul className="game-shelf" aria-label="Todos os jogos">{shelf.map((game) => <Tile key={game.sent.id} game={game} onOpen={open(game)} onEdit={edit(game)} />)}</ul>}
            {!highlight && shelf.length === 0 && !failed && <p className="game-store-empty">Nenhum jogo ainda. Coloque o primeiro.</p>}
          </>
        )}
      </div>
      {dialog && (
        <div className="modal-backdrop">
          <div className="modal game-dialog" role="dialog" aria-modal="true" aria-label={dialog.kind === "form" ? "Endereço e dados do jogo" : "Aprovar o jogo"}>
            {dialog.kind === "form" ? <StoreGameForm game={dialog.game} onClose={closeDialog} /> : <StoreGameReview game={dialog.game} onPlay={() => onPick(dialog.game.id)} onClose={closeDialog} />}
          </div>
        </div>
      )}
    </div>
  );
};
