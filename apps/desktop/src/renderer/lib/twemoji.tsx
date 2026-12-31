import type { ReactNode } from "react";

const TWEMOJI_BASE = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@16.0.1/assets/svg/";
const EMOJI = new RegExp("\\p{RGI_Emoji}", "gv");

const toCodePoint = (emoji: string) => {
  const raw = emoji.includes("‍") ? emoji : emoji.replace(/️/g, "");
  return [...raw].map((ch) => ch.codePointAt(0)!.toString(16)).join("-");
};

export const twemojiUrl = (emoji: string) => `${TWEMOJI_BASE}${toCodePoint(emoji)}.svg`;

export const Emoji = ({ emoji, className = "emoji" }: { emoji: string; className?: string }) => (
  <img className={className} draggable={false} src={twemojiUrl(emoji)} alt={emoji} loading="lazy" />
);

export const emojify = (text: string, keyPrefix = "e"): ReactNode[] => {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const match of text.matchAll(EMOJI)) {
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    out.push(<Emoji key={`${keyPrefix}-${i++}`} emoji={match[0]} />);
    last = start + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};
