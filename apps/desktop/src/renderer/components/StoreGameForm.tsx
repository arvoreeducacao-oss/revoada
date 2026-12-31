import { useState, type FormEvent } from "react";
import { Copy, Trash } from "@phosphor-icons/react";
import { STORE_GAME_DESCRIPTION_MAX, STORE_GAME_GUIDE_PATH, STORE_GAME_NAME_MAX, STORE_GAME_PLAYERS_MAX, type StoreGame } from "@parrot/shared";
import { api, type StoreGameFields } from "../lib/api";
import { showNotice } from "../lib/rooms";
import { getState } from "../lib/store";
import { Icon } from "./Icon";

const copyGuide = async () => {
  try {
    await navigator.clipboard.writeText(await api.storeGameGuide());
    showNotice({ tone: "info", text: "Guia copiado. Cole na conversa com a IA e peça o jogo." });
  } catch {
    window.open(`${getState().serverUrl}${STORE_GAME_GUIDE_PATH}`, "_blank", "noreferrer");
  }
};

const fieldsOf = (game: StoreGame | null): StoreGameFields => ({
  url: game?.url ?? "",
  name: game?.name ?? "",
  description: game?.description ?? "",
  minPlayers: game ? String(game.minPlayers) : "",
  maxPlayers: game ? String(game.maxPlayers) : "",
});

const reviewLine = ({ status, review }: StoreGame) => {
  if (!review) return null;
  const day = new Date(review.at).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
  return `${status === "approved" ? "Aprovado" : "Não aprovado"} por ${review.by.split(" ")[0]} em ${day}${review.note ? `: ${review.note}` : ""}`;
};

export const StoreGameForm = ({ game, onClose }: { game: StoreGame | null; onClose: () => void }) => {
  const [fields, setFields] = useState(() => fieldsOf(game));
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (key: keyof StoreGameFields) => (event: { target: { value: string } }) => setFields((current) => ({ ...current, [key]: event.target.value }));
  const moved = game !== null && fields.url.trim() !== game.url;
  const asks = !game || moved || game.status === "refused";
  const review = game && reviewLine(game);

  const attempt = async (what: string, work: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await work();
      onClose();
    } catch (failure) {
      setBusy(false);
      setRemoving(false);
      setError(`Não deu para ${what} o jogo: ${(failure as Error).message}.`);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt(asks ? "mandar" : "salvar", async () => {
      const saved = await api.saveStoreGame(game?.id ?? null, fields);
      if (asks) showNotice({ tone: "info", text: `${saved.game.name} foi para aprovação. Até lá, só você e quem aprova veem o jogo.` });
    });
  };

  return (
    <form className="store-form" onSubmit={submit} data-testid="store-form">
      <header>
        <h2>{game ? "Mudar o jogo" : "Colocar um jogo"}</h2>
        <button type="button" className="rv-icon" onClick={onClose} aria-label="Fechar"><Icon name="close" size={18} /></button>
      </header>
      <div className="store-fields">
        <label className="store-field">
          <span>Endereço do jogo</span>
          <input value={fields.url} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://meu-jogo.com" onChange={change("url")} disabled={busy} autoFocus data-testid="store-url" />
          {moved && game?.status === "approved" && <small className="store-hint">Com outro endereço, o jogo sai da lista até alguém aprovar.</small>}
        </label>
        <label className="store-field">
          <span>Nome</span>
          <input value={fields.name} maxLength={STORE_GAME_NAME_MAX} placeholder="Em branco, vale o título do site" onChange={change("name")} disabled={busy} data-testid="store-name" />
        </label>
        <label className="store-field">
          <span>O que se faz no jogo</span>
          <input value={fields.description} maxLength={STORE_GAME_DESCRIPTION_MAX} placeholder="Uma frase curta" onChange={change("description")} disabled={busy} data-testid="store-description" />
        </label>
        <fieldset className="store-people" disabled={busy}>
          <legend>Quantas pessoas jogam</legend>
          <label>De <input type="number" inputMode="numeric" min={1} max={STORE_GAME_PLAYERS_MAX} value={fields.minPlayers} placeholder="1" onChange={change("minPlayers")} aria-label="Mínimo de pessoas" data-testid="store-min" /></label>
          <label>a <input type="number" inputMode="numeric" min={Number(fields.minPlayers) || 1} max={STORE_GAME_PLAYERS_MAX} value={fields.maxPlayers} placeholder="8" onChange={change("maxPlayers")} aria-label="Máximo de pessoas" data-testid="store-max" /></label>
        </fieldset>
        {!game && (
          <p className="store-guide">
            <span>Ainda não tem o jogo? Uma IA faz com o nosso guia.</span>
            <button type="button" className="rv-btn" onClick={() => void copyGuide()} data-testid="store-guide"><Copy weight="bold" aria-hidden="true" />Copiar guia</button>
          </p>
        )}
        {review && <p className="store-hint">{review}</p>}
        {error && <p className="store-error" role="alert">{error}</p>}
      </div>
      <footer>
        {game && <button type="button" className={`rv-btn ${removing ? "danger" : ""}`} onClick={() => (removing ? void attempt("tirar", () => api.deleteStoreGame(game.id)) : setRemoving(true))} onBlur={() => setRemoving(false)} disabled={busy} data-testid="store-delete"><Trash weight="bold" aria-hidden="true" />{removing ? "Tirar mesmo?" : "Tirar da lista"}</button>}
        <button type="submit" className="rv-btn primary last" disabled={busy || !fields.url.trim()} data-testid="store-submit">{busy ? "Abrindo o site…" : asks ? "Mandar para aprovação" : "Salvar"}</button>
      </footer>
    </form>
  );
};
