import { useState, type FormEvent } from "react";
import { MUSIC_QUERY_MAX, type StageQueueItem } from "@parrot/shared";
import { api } from "../lib/api";
import { showNotice } from "../lib/rooms";
import { CardActions, Cover, TrackTitle, formatTime, joinMeta, requesterOf, type OnAction } from "./Card";
import { Icon } from "./Icon";

export const StageAsk = () => {
  const [asked, setAsked] = useState("");
  const [sending, setSending] = useState(false);
  const query = asked.trim();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!query || sending) return;
    setSending(true);
    try {
      await api.askMusic(query);
      setAsked("");
    } catch (error) {
      showNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setSending(false);
    }
  };
  return (
    <form className="stage-ask" onSubmit={submit} data-testid="stage-ask">
      <Icon name="music" size={16} animate={false} />
      <input
        className="stage-ask-input"
        value={asked}
        onChange={(event) => setAsked(event.target.value)}
        placeholder="Nome ou link da música"
        aria-label="Pedir uma música"
        maxLength={MUSIC_QUERY_MAX}
        disabled={sending}
        data-testid="stage-ask-input"
      />
      <button type="submit" className="card-btn round" title="Colocar na fila" aria-label="Colocar na fila" disabled={sending || !query} data-testid="stage-ask-send">
        <Icon name="plus" size={16} />
      </button>
    </form>
  );
};

export const QueueRow = ({ item, index, onAction }: { item: StageQueueItem; index: number; onAction: OnAction }) => (
  <li className="stage-queue-item" data-testid="stage-queue-item">
    <span className="card-queue-num">{index + 1}</span>
    <Cover key={item.track.thumbUrl ?? ""} track={item.track} iconSize={16} />
    <div className="stage-queue-text">
      <TrackTitle track={item.track} />
      <span className="card-sub">{joinMeta([requesterOf(item.track, false), item.track.durationMs ? formatTime(item.track.durationMs) : ""])}</span>
    </div>
    <CardActions actions={item.actions} onAction={onAction} round className="stage-queue-actions" testIdPrefix="stage-action" />
  </li>
);
