import { useEffect, useMemo } from "react";
import { shortEmail } from "@parrot/shared";
import { useAppState } from "../lib/store";
import { Avatar } from "./Avatar";
import { Rise } from "./Motion";

export type MentionQuery = { kind: "user" | "channel"; start: number; text: string };

export const findMentionQuery = (value: string, caret: number): MentionQuery | null => {
  const before = value.slice(0, caret);
  const match = /(?:^|\s)([@#])([\p{L}\p{N}_. -]{0,40})$/u.exec(before);
  if (!match) return null;
  const text = match[2] ?? "";
  if (text.endsWith("  ")) return null;
  return { kind: match[1] === "@" ? "user" : "channel", start: caret - text.length - 1, text };
};

const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const MentionPicker = ({ query, index, onIndex, onPick }: { query: MentionQuery; index: number; onIndex: (i: number) => void; onPick: (insert: string) => void }) => {
  const { me, users, channels, online } = useAppState();
  const needle = normalize(query.text.trim());
  const items = useMemo(() => {
    if (query.kind === "user") {
      return Object.values(users)
        .filter((u) => !needle || normalize(u.name).includes(needle) || normalize(u.email).includes(needle))
        .sort((a, b) => Number(online.includes(b.id)) - Number(online.includes(a.id)) || a.name.localeCompare(b.name))
        .slice(0, 8)
        .map((u) => ({ id: u.id, label: u.name, sub: shortEmail(u.email, me?.email ?? ""), insert: `@${u.name} `, user: u }));
    }
    return channels
      .filter((c) => c.kind === "text" && (!needle || normalize(c.name).includes(needle)))
      .slice(0, 8)
      .map((c) => ({ id: c.id, label: c.name, sub: "", insert: `#${c.name} `, user: null }));
  }, [me?.email, users, channels, online, needle, query.kind]);
  useEffect(() => {
    if (index >= items.length) onIndex(Math.max(0, items.length - 1));
  }, [items.length, index, onIndex]);
  if (items.length === 0) return null;
  return (
    <Rise className="mention-picker" role="listbox" aria-label={query.kind === "user" ? "Membros" : "Canais"} data-testid="mention-picker">
      <div className="mention-picker-title">{query.kind === "user" ? "Membros" : "Canais de texto"}</div>
      {items.map((item, i) => (
        <button key={item.id} type="button" role="option" aria-selected={i === index} className={`mention-option ${i === index ? "selected" : ""}`} onMouseEnter={() => onIndex(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(item.insert)} data-testid={`mention-option-${item.id}`}>
          {item.user ? <Avatar user={item.user} size={20} /> : <span className="channel-icon text" aria-hidden="true" />}
          <span className="mention-option-label">{item.label}</span>
          {item.sub && <span className="mention-option-sub">{item.sub}</span>}
        </button>
      ))}
    </Rise>
  );
};

export const pickCount = (query: MentionQuery, users: number, channels: number) => (query.kind === "user" ? Math.min(8, users) : Math.min(8, channels));
