import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ATTACHMENTS_PER_MESSAGE, attachmentMaxBytes, cardHidesContent, isAttachmentBlocked, isAttachmentImageMime, isAttachmentVideoMime, isBubble, type Attachment, type Channel, type Message, type MessageCard as MessageCardData } from "@parrot/shared";
import { useAppState, setState } from "../lib/store";
import { UploadAborted, api, sendEvent } from "../lib/api";
import { showNotice } from "../lib/rooms";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { TileMenu } from "./TileMenu";
import { AnimatePresence, ModalBox, PageBackdrop, Popout, Rise } from "./Motion";
import { DisplayName } from "./DisplayName";
import { openProfileCard } from "../lib/profile";
import { MessageCard } from "./Card";
import { MessagesSkeleton } from "./MessagesSkeleton";
import { Lightbox } from "./Lightbox";
import { useDismiss } from "../lib/dismiss";
import { emojify } from "../lib/twemoji";
import { Picker } from "./EmojiPicker";
import { decodeMentions, encodeMentions, isEmojiOnly, mentionsUser, renderMarkup } from "../lib/markup";
import { MentionPicker, findMentionQuery, type MentionQuery } from "./MentionPicker";
import { AttachmentList, PendingAttachments, type PendingAttachment } from "./Attachments";
import { askIfBack } from "../lib/custom-status";
import { sharedContent, useSharedContent } from "../lib/shared-content";

const timeFormat = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
const fullDateFormat = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const time = (iso: string) => timeFormat.format(new Date(iso));
const day = (iso: string) => dayFormat.format(new Date(iso));
const fullDate = (iso: string) => fullDateFormat.format(new Date(iso));
const GROUP_WINDOW_MS = 5 * 60 * 1000;
const megabytes = (bytes: number) => Math.round(bytes / (1024 * 1024));
let pendingSeq = 0;
const DEFAULT_QUICK = ["👍", "❤️", "😂"];
const RECENT_KEY = "parrot.recentReactions";
const loadRecent = (): string[] => {
  try {
    const stored = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
    return [...stored, ...DEFAULT_QUICK].filter((e, i, arr) => arr.indexOf(e) === i).slice(0, 3);
  } catch {
    return DEFAULT_QUICK;
  }
};
const rememberReaction = (emoji: string) => {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([emoji, ...loadRecent().filter((e) => e !== emoji)].slice(0, 3)));
  } catch {}
};

const typingLabel = (names: string[]): ReactNode => {
  if (names.length === 0) return "";
  if (names.length === 1) return <><strong>{names[0]}</strong> está digitando…</>;
  if (names.length > 3) return "Várias pessoas estão digitando…";
  return <>{names.slice(0, -1).map((n, i) => <span key={n}>{i > 0 && ", "}<strong>{n}</strong></span>)} e <strong>{names[names.length - 1]}</strong> estão digitando…</>;
};

type Popover = { kind: "react" | "menu"; messageId: string; x: number; y: number };

const introOf = (channel: Channel) => {
  if (isBubble(channel)) return { title: "Conversa da bolha", text: "Some quando a bolha acaba." };
  if (channel.kind === "voice") return { title: `Bem-vindo(a) ao chat de ${channel.name}!`, text: "O que for escrito aqui fica pra quem entrar depois." };
  return { title: `Bem-vindo(a) a #${channel.name}!`, text: `Este é o começo do canal #${channel.name}.` };
};

export const Chat = memo(function Chat({ channel, placeholder }: { channel: Channel; placeholder?: string }) {
  const { messages, typing, users, me, unreadSince, channels, online } = useAppState();
  const loaded = messages[channel.id] !== undefined;
  const list = messages[channel.id] ?? [];
  const firstUnreadId = unreadSince[channel.id];
  const [draft, setDraft] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [popover, setPopover] = useState<Popover | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Message | null>(null);
  const [lightbox, setLightbox] = useState<Attachment | null>(null);
  const [mention, setMention] = useState<MentionQuery | null>(null);
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingAttachment[]>([]);
  const uploads = useRef(new Map<string, AbortController>());
  const applyPending = useCallback((next: (list: PendingAttachment[]) => PendingAttachment[]) => {
    pendingRef.current = next(pendingRef.current);
    setPending(pendingRef.current);
  }, []);
  const removePending = useCallback((id: string) => {
    uploads.current.get(id)?.abort();
    uploads.current.delete(id);
    applyPending((items) => {
      const found = items.find((item) => item.id === id);
      if (found?.previewUrl) URL.revokeObjectURL(found.previewUrl);
      return items.filter((item) => item.id !== id);
    });
  }, [applyPending]);
  const clearPending = useCallback(() => {
    for (const controller of uploads.current.values()) controller.abort();
    uploads.current.clear();
    for (const item of pendingRef.current) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    applyPending(() => []);
  }, [applyPending]);
  useEffect(() => () => clearPending(), [channel.id, clearPending]);
  const upload = (id: string, file: File) => {
    const controller = new AbortController();
    uploads.current.set(id, controller);
    api
      .uploadAttachment(file, (ratio) => applyPending((items) => items.map((item) => (item.id === id ? { ...item, progress: ratio } : item))), controller.signal)
      .then((attachment) => applyPending((items) => items.map((item) => (item.id === id ? { ...item, attachment, progress: 1 } : item))))
      .catch((error: unknown) => {
        if (error instanceof UploadAborted) return;
        removePending(id);
        showNotice({ tone: "error", text: (error as Error).message });
      })
      .finally(() => uploads.current.delete(id));
  };
  const addFiles = (files: FileList | File[]) => {
    const accepted: File[] = [];
    let refusedByLimit = false;
    for (const file of [...files]) {
      if (file.size === 0) continue;
      if (isAttachmentBlocked(file.name)) {
        showNotice({ tone: "error", text: `${file.name}: esse tipo de arquivo não pode ser enviado.` });
        continue;
      }
      if (file.size > attachmentMaxBytes(file.type)) {
        showNotice({ tone: "error", text: `${file.name}: acima de ${megabytes(attachmentMaxBytes(file.type))} MB, não vai.` });
        continue;
      }
      if (pendingRef.current.length + accepted.length >= ATTACHMENTS_PER_MESSAGE) {
        refusedByLimit = true;
        continue;
      }
      accepted.push(file);
    }
    if (refusedByLimit) showNotice({ tone: "error", text: `No máximo ${ATTACHMENTS_PER_MESSAGE} anexos por mensagem.` });
    if (accepted.length === 0) return;
    const fresh = accepted.map((file) => {
      const video = isAttachmentVideoMime(file.type);
      const preview = video || isAttachmentImageMime(file.type) ? URL.createObjectURL(file) : null;
      return { id: `pendente-${++pendingSeq}`, name: file.name, previewUrl: preview, video, progress: 0, attachment: null as Attachment | null };
    });
    applyPending((items) => [...items, ...fresh]);
    fresh.forEach((item, index) => upload(item.id, accepted[index]!));
    textareaRef.current?.focus();
  };
  const share = useSharedContent();
  const shared = share.channelId === channel.id && share.content !== "arriving" ? share.content : null;
  useEffect(() => {
    if (!shared) return;
    sharedContent.clear();
    if (shared.text) setDraft((current) => [current, shared.text].filter(Boolean).join("\n"));
    addFiles(shared.files);
  }, [shared]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const mentionCandidates = mention ? (mention.kind === "user" ? Object.keys(users).length : channels.filter((c) => c.kind === "text").length) : 0;
  const pickMention = (insert: string) => {
    if (!mention) return;
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? draft.length;
    const next = `${draft.slice(0, mention.start)}${insert}${draft.slice(caret)}`;
    setDraft(next);
    setMention(null);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = mention.start + insert.length;
      el.setSelectionRange(pos, pos);
    });
  };
  const refreshMention = (value: string) => {
    const el = textareaRef.current;
    setMention(findMentionQuery(value, el?.selectionStart ?? value.length));
  };
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  useDismiss(emojiOpen, () => setEmojiOpen(false), () => emojiRef.current);
  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    setDraft(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastTypingSent = useRef(0);
  const stickToBottom = useRef(true);

  const lastChannel = useRef<string | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickToBottom.current) return;
    const sameChannel = lastChannel.current === channel.id;
    lastChannel.current = channel.id;
    el.scrollTo({ top: el.scrollHeight, behavior: sameChannel ? "smooth" : "auto" });
  }, [list.length, channel.id]);

  useEffect(() => {
    setReplyTo(null);
    setEditing(null);
    setPopover(null);
  }, [channel.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    const inner = el.querySelector(".messages-inner");
    if (inner) observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const onScroll = async () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (el.scrollTop < 80 && !loadingOlder && list.length >= 50) {
      setLoadingOlder(true);
      const older = await api.messages(channel.id, list[0]!.id);
      const before = el.scrollHeight;
      setState((prev) => ({ messages: { ...prev.messages, [channel.id]: [...older, ...(prev.messages[channel.id] ?? [])] } }));
      requestAnimationFrame(() => (el.scrollTop = el.scrollHeight - before));
      setLoadingOlder(false);
    }
  };

  const uploading = pending.some((item) => !item.attachment);
  const keepAtBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, []);

  const send = async () => {
    if (uploading) return;
    const content = draft.trim();
    const attachmentIds = pending.map((item) => item.attachment?.id).filter((id): id is string => Boolean(id));
    if (!content && attachmentIds.length === 0) return;
    setDraft("");
    clearPending();
    const target = replyTo;
    setReplyTo(null);
    stickToBottom.current = true;
    setMention(null);
    try {
      await api.sendMessage(channel.id, encodeMentions(content, users, channels), target?.id ?? null, attachmentIds);
      askIfBack();
    } catch (error) {
      setDraft(content);
      setReplyTo(target);
      showNotice({ text: (error as Error).message, tone: "error" });
    }
  };

  const onDraftChange = (value: string) => {
    setDraft(value);
    requestAnimationFrame(() => refreshMention(value));
    if (Date.now() - lastTypingSent.current > 3000) {
      lastTypingSent.current = Date.now();
      sendEvent({ type: "typing", channelId: channel.id });
    }
  };

  const onComposerKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention && mentionCandidates > 0) {
      const count = Math.min(8, mentionCandidates);
      if (e.key === "ArrowDown") { e.preventDefault(); setMentionIndex((i) => (i + 1) % count); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setMentionIndex((i) => (i - 1 + count) % count); return; }
      if (e.key === "Escape") { e.preventDefault(); setMention(null); return; }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>(".mention-option.selected")?.click();
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
      return;
    }
    if (e.key === "Escape" && replyTo) {
      setReplyTo(null);
      return;
    }
    if (e.key === "ArrowUp" && draft === "") {
      const mine = [...list].reverse().find((m) => m.author.id === me?.id);
      if (mine) {
        e.preventDefault();
        setEditing(mine.id);
      }
    }
  };

  const [quick, setQuick] = useState(loadRecent);
  const toggleReaction = async (message: Message, emoji: string) => {
    const mine = message.reactions.find((r) => r.emoji === emoji)?.userIds.includes(me?.id ?? "");
    try {
      if (mine) await api.unreact(channel.id, message.id, emoji);
      else {
        await api.react(channel.id, message.id, emoji);
        rememberReaction(emoji);
        setQuick(loadRecent());
      }
    } catch (error) {
      showNotice({ text: (error as Error).message, tone: "error" });
    }
  };

  const startReply = (message: Message) => {
    setReplyTo(message);
    setEditing(null);
    textareaRef.current?.focus();
  };

  const remove = async (message: Message) => {
    setConfirmDelete(null);
    try {
      await api.deleteMessage(channel.id, message.id);
    } catch (error) {
      showNotice({ text: (error as Error).message, tone: "error" });
    }
  };

  const now = Date.now();
  const typingNames = Object.entries(typing[channel.id] ?? {})
    .filter(([userId, at]) => userId !== me?.id && now - at < 5000)
    .map(([userId]) => users[userId]?.name ?? "alguém");

  const grouped = list.map((message, index) => {
    const previous = list[index - 1];
    const sameAuthor = previous && previous.author.id === message.author.id && new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() < GROUP_WINDOW_MS;
    const newDay = !previous || day(previous.createdAt) !== day(message.createdAt);
    return { message, continuation: Boolean(sameAuthor && !newDay && !message.replyTo), newDay };
  });

  const popoverMessage = popover ? list.find((m) => m.id === popover.messageId) ?? null : null;
  const isVoice = channel.kind === "voice";
  const label = isVoice ? channel.name : `#${channel.name}`;

  return (
    <div
      className={`chat ${dragging ? "dragging" : ""}`}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card"><Icon name="download" size={40} /><strong>Enviar para {label}</strong><span>Solte o arquivo aqui. Até {megabytes(attachmentMaxBytes(""))} MB cada, vídeo até {megabytes(attachmentMaxBytes("video/mp4"))} MB.</span></div>
        </div>
      )}
      <div className="messages" ref={scrollRef} onScroll={onScroll} aria-busy={!loaded}>
        <div className="messages-inner">
        {!loaded && <MessagesSkeleton />}
        {loaded && list.length === 0 && (
          <div className="chat-intro">
            <div className="chat-intro-icon" aria-hidden="true"><span className={`channel-icon ${channel.kind}`} /></div>
            <h2>{introOf(channel).title}</h2>
            <p>{introOf(channel).text}</p>
          </div>
        )}
        {grouped.map(({ message, continuation, newDay }, index) => (
          <MessageRow
            key={message.id}
            message={message}
            mine={message.author.id === me?.id}
            canDelete={message.author.id === me?.id || me?.isAdmin === true}
            myId={me?.id ?? ""}
            botIsOff={!online.includes(message.author.id)}
            continuation={continuation && message.id !== firstUnreadId}
            newDay={newDay}
            firstUnread={message.id === firstUnreadId}
            arriving={index === list.length - 1 && lastChannel.current === channel.id}
            editing={editing === message.id}
            replying={replyTo?.id === message.id}
            mentioned={me ? mentionsUser(message.content, me.id) : false}
            menuOpen={popover?.messageId === message.id}
            quick={quick}
            onReact={(emoji) => toggleReaction(message, emoji)}
            onOpenReact={(x, y) => setPopover({ kind: "react", messageId: message.id, x, y })}
            onReply={() => startReply(message)}
            onEdit={() => { setEditing(message.id); setReplyTo(null); }}
            onCancelEdit={() => setEditing(null)}
            onSaveEdit={async (content) => {
              setEditing(null);
              const encoded = encodeMentions(content, users, channels);
              if (encoded === message.content) return;
              try {
                await api.editMessage(channel.id, message.id, encoded);
              } catch (error) {
                showNotice({ text: (error as Error).message, tone: "error" });
              }
            }}
            onDelete={(instant) => (instant ? void remove(message) : setConfirmDelete(message))}
            onMenu={(x, y) => setPopover({ kind: "menu", messageId: message.id, x, y })}
            onOpenImage={setLightbox}
            onImageLoad={keepAtBottom}
          />
        ))}
        </div>
      </div>
      <div className="composer">
        <div className="typing" aria-live="polite">
          {!uploading && typingNames.length > 0 && <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>}
          {uploading ? "Enviando arquivos…" : typingLabel(typingNames)}
        </div>
        {replyTo && (
          <div className="reply-bar" data-testid="reply-bar">
            <span className="reply-bar-text">Respondendo a <strong>{replyTo.author.name}</strong></span>
            <button className="reply-bar-close" title="Cancelar resposta" aria-label="Cancelar resposta" onClick={() => setReplyTo(null)} data-testid="reply-cancel"><Icon name="close" size={16} /></button>
          </div>
        )}
        <div className={`composer-box ${replyTo ? "with-bar" : ""} ${pending.length > 0 ? "with-files" : ""}`}>
          {pending.length > 0 && <PendingAttachments files={pending} onRemove={removePending} />}
          <input ref={fileInputRef} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} data-testid="file-input" />
          <button className="composer-attach" title="Anexar arquivo" aria-label="Anexar arquivo" onClick={() => fileInputRef.current?.click()} data-testid="composer-attach"><Icon name="plusCircle" size={24} /></button>
          <textarea
            ref={textareaRef}
            value={draft}
            rows={1}
            placeholder={placeholder ?? `Conversar em ${label}`}
            onChange={(e) => onDraftChange(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files];
              if (files.length === 0) return;
              e.preventDefault();
              addFiles(files);
            }}
            onKeyDown={onComposerKey}
            onKeyUp={(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) refreshMention(draft); }}
            onClick={() => refreshMention(draft)}
            onBlur={() => setTimeout(() => setMention(null), 120)}
            data-testid="composer"
          />
          <div className="composer-buttons">
            <button className="composer-btn emoji" title="Emoji" aria-label="Escolher emoji" aria-haspopup="dialog" aria-expanded={emojiOpen} onPointerDown={(e) => e.stopPropagation()} onClick={() => setEmojiOpen((v) => !v)} data-testid="composer-emoji"><Icon name="smile" size={24} /></button>
          </div>
        </div>
        <AnimatePresence>
          {mention && <MentionPicker key="mention" query={mention} index={mentionIndex} onIndex={setMentionIndex} onPick={pickMention} />}
          {emojiOpen && (
            <Popout key="emoji" ref={emojiRef} className="emoji-pop" origin="bottom right" role="dialog" aria-label="Emojis">
              <Picker onPick={insertEmoji} />
            </Popout>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
      {popover && popoverMessage && (
        <TileMenu key={`${popover.kind}-${popover.messageId}`} x={popover.x} y={popover.y} onClose={() => setPopover(null)}>
          {popover.kind === "react" ? (
            <div className="emoji-menu"><Picker onPick={(emoji) => { setPopover(null); void toggleReaction(popoverMessage, emoji); }} /></div>
          ) : (
            <div className="move-menu message-menu" role="menu" aria-label="Ações da mensagem" data-testid="message-menu">
              {popoverMessage.author.id === me?.id && <button role="menuitem" onClick={() => { setPopover(null); setEditing(popoverMessage.id); setReplyTo(null); }}><span className="channel-name">Editar mensagem</span><Icon name="edit" size={18} /></button>}
              <button role="menuitem" onClick={() => { setPopover(null); startReply(popoverMessage); }}><span className="channel-name">Responder</span><Icon name="reply" size={18} /></button>
              <button role="menuitem" onClick={() => { setPopover(null); void navigator.clipboard.writeText(popoverMessage.content); }}><span className="channel-name">Copiar texto</span><Icon name="copy" size={18} /></button>
              {(popoverMessage.author.id === me?.id || me?.isAdmin === true) && <button role="menuitem" className="danger" onClick={() => { setPopover(null); setConfirmDelete(popoverMessage); }}><span className="channel-name">Apagar mensagem</span><Icon name="trash" size={18} /></button>}
            </div>
          )}
        </TileMenu>
      )}
      {confirmDelete && (
        <PageBackdrop key="delete" onClick={() => setConfirmDelete(null)}>
          <ModalBox className="modal modal-narrow" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Apagar mensagem" data-testid="delete-dialog">
            <header><h2>Apagar mensagem</h2></header>
            <div className="form">
              <p className="muted" style={{ margin: 0 }}>{confirmDelete.author.id === me?.id ? "Tem certeza de que quer apagar esta mensagem?" : `Você vai apagar a mensagem de ${confirmDelete.author.name} como admin. Ela some pra todo mundo.`}</p>
              <div className="message preview" data-testid="delete-preview">
                <Avatar user={confirmDelete.author} size={40} />
                <div className="message-body">
                  <div className="message-meta"><strong><DisplayName user={confirmDelete.author} /></strong><span className="time">{time(confirmDelete.createdAt)}</span></div>
                  <p>{decodeMentions(confirmDelete.content) || (confirmDelete.attachments.length > 0 ? `${confirmDelete.attachments.length} anexo(s)` : "")}</p>
                </div>
              </div>
              <p className="muted small" style={{ margin: 0 }}>Dica: segure Shift ao clicar em apagar para pular esta confirmação.</p>
            </div>
            <footer>
              <button className="btn" onClick={() => setConfirmDelete(null)}>Cancelar</button>
              <button className="btn danger" onClick={() => void remove(confirmDelete)} data-testid="delete-confirm">Apagar</button>
            </footer>
          </ModalBox>
        </PageBackdrop>
      )}
      </AnimatePresence>
      {lightbox && <Lightbox attachment={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
});

const noop = () => undefined;

type RowProps = {
  message: Message;
  continuation: boolean;
  newDay: boolean;
  firstUnread: boolean;
  arriving: boolean;
  mine?: boolean;
  canDelete?: boolean;
  myId?: string;
  editing?: boolean;
  replying?: boolean;
  mentioned?: boolean;
  menuOpen?: boolean;
  quick?: string[];
  onReact?: (emoji: string) => void;
  onOpenReact?: (x: number, y: number) => void;
  onReply?: () => void;
  onEdit?: () => void;
  onCancelEdit?: () => void;
  onSaveEdit?: (content: string) => void;
  onDelete?: (instant: boolean) => void;
  onMenu?: (x: number, y: number) => void;
  onOpenImage?: (attachment: Attachment) => void;
  onImageLoad?: () => void;
  onCardAction?: (actionId: string) => Promise<unknown>;
  botIsOff?: boolean;
};

const withoutActions = (card: MessageCardData): MessageCardData => (card.kind === "player" ? { ...card, seekable: false, actions: [] } : { ...card, actions: [] });

export const MessageRow = ({ message, mine = false, canDelete = mine, myId = "", continuation, newDay, firstUnread, arriving, editing = false, replying = false, mentioned = false, menuOpen = false, quick = [], onReact = noop, onOpenReact = noop, onReply = noop, onEdit = noop, onCancelEdit = noop, onSaveEdit = noop, onDelete = noop, onMenu = noop, onOpenImage = noop, onImageLoad = noop, onCardAction = (actionId) => api.sendCardAction(message.channelId, message.id, actionId), botIsOff = false }: RowProps) => {
  const openUser = (e: { currentTarget: Element }) => openProfileCard(message.author.id, e.currentTarget.getBoundingClientRect());
  const [editDraft, setEditDraft] = useState(() => decodeMentions(message.content));
  const editRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) return;
    setEditDraft(decodeMentions(message.content));
    requestAnimationFrame(() => {
      const el = editRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.closest(".message")?.scrollIntoView({ block: "nearest" });
    });
  }, [editing, message.content]);
  const { users } = useAppState();
  const names = (ids: string[]) => ids.map((id) => (id === myId ? "você" : users[id]?.name ?? "alguém"));
  return (
    <>
      {newDay && <div className="day-divider"><span>{day(message.createdAt)}</span></div>}
      {firstUnread && <div className="unread-divider" role="separator" aria-label="Mensagens novas" data-testid="unread-divider"><span>NOVO</span></div>}
      <div
        className={`message ${continuation ? "continuation" : ""} ${arriving ? "arriving" : ""} ${editing ? "editing" : ""} ${replying || menuOpen ? "selected" : ""} ${message.replyTo ? "has-reply" : ""} ${mentioned ? "mentioned" : ""}`}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu(e.clientX, e.clientY);
        }}
        data-testid={`message-${message.id}`}
      >
        {message.replyTo && (
          <div className="reply-preview" data-testid="reply-preview">
            <span className="reply-spine" aria-hidden="true" />
            <Avatar user={message.replyTo.author} size={16} />
            <span className="reply-author"><DisplayName user={message.replyTo.author} /></span>
            <span className="reply-content">{decodeMentions(message.replyTo.content)}</span>
          </div>
        )}
        {continuation ? <span className="message-time-gutter" title={fullDate(message.createdAt)}>{time(message.createdAt)}</span> : <button className="avatar-btn" onClick={openUser} aria-haspopup="dialog" aria-label={`Perfil de ${message.author.name}`}><Avatar user={message.author} size={40} /></button>}
        <div className="message-body">
          {!continuation && (
            <div className="message-meta">
              <strong role="button" tabIndex={0} aria-haspopup="dialog" onClick={openUser} onKeyDown={(e) => e.key === "Enter" && openUser(e)}><DisplayName user={message.author} /></strong>
              {message.author.isBot && <span className="badge bot">BOT</span>}
              <span className="time" title={fullDate(message.createdAt)}>{time(message.createdAt)}</span>
            </div>
          )}
          {editing ? (
            <div className="edit-box" data-testid="edit-box">
              <div className="composer-box">
                <textarea
                  ref={editRef}
                  value={editDraft}
                  rows={1}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") onCancelEdit();
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      const content = editDraft.trim();
                      if (content) onSaveEdit(content);
                    }
                  }}
                  data-testid="edit-input"
                />
              </div>
              <p className="edit-hint">Esc para <button className="link-btn" onClick={onCancelEdit}>cancelar</button> · Enter para <button className="link-btn" onClick={() => editDraft.trim() && onSaveEdit(editDraft.trim())}>salvar</button></p>
            </div>
          ) : (
            <>
              {message.content && !cardHidesContent(message.card) && (
                <p className={isEmojiOnly(message.content) ? "jumbo" : ""}>
                  {renderMarkup(message.content)}
                  {message.editedAt && <span className="edited" title={`Editada ${fullDate(message.editedAt)}`}> (editado)</span>}
                </p>
              )}
              {message.attachments.length > 0 && <AttachmentList attachments={message.attachments} onOpen={onOpenImage} onLoad={onImageLoad} />}
              {message.card && <MessageCard card={botIsOff ? withoutActions(message.card) : message.card} message={message} onAction={onCardAction} />}
            </>
          )}
          {message.reactions.length > 0 && (
            <div className="reactions" data-testid="reactions">
              {message.reactions.map((reaction) => {
                const me = reaction.userIds.includes(myId);
                return (
                  <button key={reaction.emoji} className={`reaction ${me ? "me" : ""}`} title={`${names(reaction.userIds).join(", ")} reagiu com ${reaction.emoji}`} aria-pressed={me} onClick={() => onReact(reaction.emoji)} data-testid={`reaction-${reaction.emoji}`}>
                    <span className="reaction-emoji">{emojify(reaction.emoji)}</span>
                    <span className="reaction-count">{reaction.userIds.length}</span>
                  </button>
                );
              })}
              <button className="reaction add" title="Adicionar reação" aria-label="Adicionar reação" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onOpenReact(r.left, r.bottom + 4); }}><Icon name="addReaction" size={16} /></button>
            </div>
          )}
        </div>
        {!editing && (
          <div className="message-actions" role="toolbar" aria-label="Ações da mensagem">
            {quick.map((emoji) => <button key={emoji} className="quick" title={`Reagir com ${emoji}`} aria-label={`Reagir com ${emoji}`} onClick={() => onReact(emoji)}>{emojify(emoji)}</button>)}
            <button title="Reagir" aria-label="Adicionar reação" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onOpenReact(r.right - 352, r.bottom + 8); }} data-testid="action-react"><Icon name="addReaction" size={20} /></button>
            {mine ? (
              <button title="Editar" aria-label="Editar mensagem" onClick={onEdit} data-testid="action-edit"><Icon name="edit" size={20} /></button>
            ) : (
              <button title="Responder" aria-label="Responder" onClick={onReply} data-testid="action-reply"><Icon name="reply" size={20} /></button>
            )}
            <button title="Mais" aria-label="Mais ações" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.right - 220, r.bottom + 8); }} data-testid="action-more"><Icon name="more" size={20} /></button>
            {canDelete && <button className="sr-only" onClick={(e) => onDelete(e.shiftKey)} aria-label="Apagar mensagem" data-testid="action-delete">Apagar</button>}
          </div>
        )}
      </div>
    </>
  );
};
