import { useState, type FormEvent } from "react";
import { ArrowSquareOut, Play } from "@phosphor-icons/react";
import { STORE_GAME_NOTE_MAX, playersLabel, type StoreGame } from "@parrot/shared";
import { api } from "../lib/api";
import { Icon } from "./Icon";
import { StoreGameArt } from "./StoreGameArt";

export const StoreGameReview = ({ game, onPlay, onClose }: { game: StoreGame; onPlay: () => void; onClose: () => void }) => {
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer = async (approve: boolean) => {
    setError(null);
    setBusy(true);
    try {
      await api.reviewStoreGame(game, approve, note);
      onClose();
    } catch (failure) {
      setBusy(false);
      setError(`Não deu para responder: ${(failure as Error).message}.`);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void answer(!refusing);
  };

  return (
    <form className="store-form" onSubmit={submit} data-testid="store-review">
      <header>
        <h2>Aprovar o jogo</h2>
        <button type="button" className="rv-icon" onClick={onClose} aria-label="Fechar"><Icon name="close" size={18} /></button>
      </header>
      <div className="store-fields">
        <div className="store-summary">
          <StoreGameArt game={game} />
          <span className="store-summary-text">
            <strong>{game.name}</strong>
            {game.description && <small>{game.description}</small>}
            <small className="game-credits">{`por ${game.author.name} · ${playersLabel(game)}`}</small>
          </span>
        </div>
        <div className="store-field">
          <span>Endereço do jogo</span>
          <a className="store-site" href={game.url} target="_blank" rel="noreferrer" title="Abrir o site" data-testid="store-site">{game.url}<ArrowSquareOut weight="bold" size={18} aria-hidden="true" /></a>
        </div>
        {refusing && (
          <label className="store-field">
            <span>O que falta para aprovar</span>
            <input value={note} maxLength={STORE_GAME_NOTE_MAX} placeholder="Quem fez o jogo lê esta frase" onChange={(event) => setNote(event.target.value)} disabled={busy} autoFocus data-testid="store-note" />
          </label>
        )}
        {error && <p className="store-error" role="alert">{error}</p>}
      </div>
      <footer>
        {refusing ? (
          <>
            <button type="button" className="rv-btn" onClick={() => setRefusing(false)} disabled={busy}>Voltar</button>
            <button type="submit" className="rv-btn danger last" disabled={busy || !note.trim()} data-testid="store-refuse-send">Não aprovar</button>
          </>
        ) : (
          <>
            <button type="button" className="rv-btn" onClick={onPlay} disabled={busy} data-testid="store-try"><Play weight="bold" aria-hidden="true" />Experimentar</button>
            <button type="button" className="rv-btn last" onClick={() => setRefusing(true)} disabled={busy} data-testid="store-refuse">Não aprovar</button>
            <button type="submit" className="rv-btn primary" disabled={busy} data-testid="store-approve">Aprovar</button>
          </>
        )}
      </footer>
    </form>
  );
};
