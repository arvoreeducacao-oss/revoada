import { emojify } from "./twemoji";
import type { ReactNode } from "react";
import type { Channel, User } from "@parrot/shared";
import { getState } from "./store";
import { openChannel } from "./api";

export const MENTION = /<@([0-9a-f-]{36})>/g;
export const CHANNEL_MENTION = /<#([0-9a-f-]{36})>/g;

export const mentionsUser = (content: string, userId: string) => content.includes(`<@${userId}>`) || /(^|\s)@(everyone|here|todos|aqui)\b/.test(content);

export const encodeMentions = (text: string, users: Record<string, User>, channels: Channel[]) => {
  let out = text;
  for (const user of Object.values(users).sort((a, b) => b.name.length - a.name.length)) {
    const name = user.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|[^\\w<])@${name}(?![\\w])`, "g"), `$1<@${user.id}>`);
  }
  for (const channel of channels.filter((c) => c.kind === "text").sort((a, b) => b.name.length - a.name.length)) {
    const name = channel.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|[^\\w<])#${name}(?![\\w-])`, "g"), `$1<#${channel.id}>`);
  }
  return out;
};

export const decodeMentions = (text: string) => {
  const { users, channels } = getState();
  return text.replace(MENTION, (m, id) => (users[id] ? `@${users[id].name}` : m)).replace(CHANNEL_MENTION, (m, id) => {
    const channel = channels.find((c) => c.id === id);
    return channel ? `#${channel.name}` : m;
  });
};

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}\p{Emoji_Modifier}?(?:‍\p{Extended_Pictographic}\p{Emoji_Modifier}?)*️?|[\u{1F1E6}-\u{1F1FF}]{2}|\s)+$/u;

export const isEmojiOnly = (text: string) => {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const count = [...trimmed.replace(/\s/g, "")].length;
  return count <= 30 && EMOJI_ONLY.test(trimmed);
};

const openExternal = (url: string) => window.parrot.openExternal(url);

const INLINE = /(\*\*(?=\S)[\s\S]+?(?<=\S)\*\*)|(__(?=\S)[\s\S]+?(?<=\S)__)|(~~(?=\S)[\s\S]+?(?<=\S)~~)|(\|\|[\s\S]+?\|\|)|(`[^`\n]+`)|(\*(?=\S)[^*\n]+?(?<=\S)\*)|(_(?=\S)[^_\n]+?(?<=\S)_)|(https?:\/\/[^\s<]+[^\s<.,;:!?)"'])|(<@[0-9a-f-]{36}>)|(<#[0-9a-f-]{36}>)|((?:^|(?<=\s))@(?:everyone|here|todos|aqui)\b)/g;

const renderInline = (text: string, keyPrefix: string): ReactNode[] => {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) out.push(...emojify(text.slice(last, start), `${keyPrefix}-t${i++}`));
    const [raw, bold, underline, strike, spoiler, code, italic, italic2, url, userMention, channelMention, everyone] = match;
    const key = `${keyPrefix}-${i++}`;
    if (bold) out.push(<strong key={key}>{renderInline(raw.slice(2, -2), key)}</strong>);
    else if (underline) out.push(<u key={key}>{renderInline(raw.slice(2, -2), key)}</u>);
    else if (strike) out.push(<s key={key}>{renderInline(raw.slice(2, -2), key)}</s>);
    else if (spoiler) out.push(<Spoiler key={key}>{renderInline(raw.slice(2, -2), key)}</Spoiler>);
    else if (code) out.push(<code key={key} className="inline-code">{raw.slice(1, -1)}</code>);
    else if (italic || italic2) out.push(<em key={key}>{renderInline(raw.slice(1, -1), key)}</em>);
    else if (url) out.push(<a key={key} href={raw} onClick={(e) => { e.preventDefault(); openExternal(raw); }}>{raw}</a>);
    else if (userMention) {
      const user = getState().users[raw.slice(2, -1)];
      out.push(<span key={key} className={`mention ${user?.id === getState().me?.id ? "me" : ""}`}>@{user?.name ?? "alguém"}</span>);
    } else if (channelMention) {
      const channel = getState().channels.find((c) => c.id === raw.slice(2, -1));
      out.push(channel ? <span key={key} className="mention channel" role="link" tabIndex={0} onClick={() => void openChannel(channel.id)} onKeyDown={(e) => e.key === "Enter" && void openChannel(channel.id)}>#{channel.name}</span> : raw);
    } else if (everyone) out.push(<span key={key} className="mention me">{raw}</span>);
    last = start + raw.length;
  }
  if (last < text.length) out.push(...emojify(text.slice(last), `${keyPrefix}-t${i++}`));
  return out;
};

const Spoiler = ({ children }: { children: ReactNode }) => (
  <span className="spoiler" role="button" tabIndex={0} onClick={(e) => e.currentTarget.classList.add("revealed")} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.classList.add("revealed")}>
    <span>{children}</span>
  </span>
);

export const renderMarkup = (text: string): ReactNode[] => {
  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trimStart().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const body: string[] = [];
      let j = i + 1;
      while (j < lines.length && !lines[j]!.trimStart().startsWith("```")) body.push(lines[j++]!);
      if (j < lines.length) {
        blocks.push(<pre key={key++} className="code-block" data-lang={lang || undefined}><code>{body.join("\n")}</code></pre>);
        i = j + 1;
        continue;
      }
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) quote.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push(<blockquote key={key++}>{renderMarkup(quote.join("\n"))}</blockquote>);
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      const Tag = (`h${level + 3}`) as "h4" | "h5" | "h6";
      blocks.push(<Tag key={key++} className={`md-h${level}`}>{renderInline(heading[2]!, `h${key}`)}</Tag>);
      i++;
      continue;
    }
    const list = /^\s*[-*]\s+(.+)$/.exec(line);
    if (list) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]!)) items.push(lines[i++]!.replace(/^\s*[-*]\s+/, ""));
      blocks.push(<ul key={key++} className="md-list">{items.map((item, n) => <li key={n}>{renderInline(item, `li${key}-${n}`)}</li>)}</ul>);
      continue;
    }
    blocks.push(<span key={key++}>{renderInline(line, `p${key}`)}{i < lines.length - 1 ? "\n" : null}</span>);
    i++;
  }
  return blocks;
};
