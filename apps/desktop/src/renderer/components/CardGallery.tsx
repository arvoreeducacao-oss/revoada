import { DEFAULT_PROFILE, newsCardText, type CardAction, type CardTrack, type Message, type MessageCard, type NewsTopic, type User } from "@parrot/shared";
import { setState } from "../lib/store";
import { MessageRow } from "./Chat";

const THUMB = "https://i.ytimg.com/vi/vc6vs-l5dkc/hqdefault.jpg";

const bot: User = { id: "music", email: "music@example.com", name: "Música", avatarUrl: null, isBot: true, profile: DEFAULT_PROFILE, status: "online", statusText: "", statusEmoji: "", statusExpiresAt: null };
const newsBot: User = { id: "news", email: "news@example.com", name: "Notícias", avatarUrl: null, isBot: true, profile: DEFAULT_PROFILE, status: "online", statusText: "", statusEmoji: "", statusExpiresAt: null };
const person: User = { id: "leo", email: "leo@example.com", name: "Leo", avatarUrl: null, isBot: false, profile: DEFAULT_PROFILE, status: "online", statusText: "", statusEmoji: "", statusExpiresAt: null };

const track: CardTrack = { title: "Tim Maia - Gostava Tanto de Você (Ao Vivo)", url: "https://www.youtube.com/watch?v=vc6vs-l5dkc", thumbUrl: THUMB, durationMs: 186_000, by: "Leo", radio: false, source: "YouTube" };
const longTrack: CardTrack = { ...track, title: "Marisa Monte, Arnaldo Antunes e Carlinhos Brown - Tribalistas ao vivo no Circo Voador (show completo remasterizado)", durationMs: 4_512_000, by: "Ana Souza" };
const radioTrack: CardTrack = { ...track, title: "Djavan - Oceano", by: "", radio: true, durationMs: 262_000 };
const bareTrack: CardTrack = { ...track, title: "Gravação da reunião de sexta", thumbUrl: null, source: "Arquivo", by: "Ana", durationMs: 1_540_000 };
const liveTrack: CardTrack = { ...track, title: "Rádio Jovem Pan FM ao vivo", durationMs: null, by: "Rafa" };

const controls = (radioOn = false): CardAction[] => [
  { id: "pause", label: "Pausar", icon: "pause", style: "primary" },
  { id: "back10", label: "Voltar 10s", icon: "back10" },
  { id: "forward10", label: "Avançar 10s", icon: "forward10" },
  { id: "skip", label: "Pular", icon: "skip" },
  { id: "stop", label: "Parar", icon: "stop", style: "danger" },
  { id: "radio", label: radioOn ? "Desligar rádio" : "Ligar rádio", icon: "radio", active: radioOn },
  { id: "queue", label: "Ver fila", icon: "queue" },
  { id: "dislike", label: "Não curti", icon: "thumbsDown" },
];
const pausedControls: CardAction[] = [{ id: "play", label: "Continuar", icon: "play", style: "primary" }, ...controls().slice(1)];
const replay: CardAction[] = [{ id: "replay", label: "Tocar de novo", icon: "replay" }];
const now = new Date().toISOString();

const player = (patch: Partial<Extract<MessageCard, { kind: "player" }>>): MessageCard => ({ kind: "player", track, state: "playing", positionMs: 47_000, at: now, radio: false, queueLength: 0, seekable: true, actions: controls(), ...patch });

const newsTopics: NewsTopic[] = [
  { id: "ai", label: "IA", title: "IA", icon: "spark", launches: false },
  { id: "tech", label: "Tech", title: "Tech", icon: "chip", launches: false },
  { id: "security", label: "Segurança", title: "Segurança", icon: "shield", launches: false },
  { id: "launch", label: "Product Hunt", title: "Product Hunt de ontem", icon: "launch", launches: true },
];

setState({ newsTopics });

const newsCard: MessageCard = {
  kind: "news",
  title: "Edição das 6h",
  date: "quinta, 26 de novembro",
  intro: "Dia agitado: modelo novo no topo do ranking, mais um pacote do npm envenenado e o Brasil na mira de ransomware.",
  items: [
    { topic: "security", headline: "Pacote popular do npm publicado com versão maliciosa", summary: "A versão roubava tokens do GitHub e da AWS no postinstall. O mantenedor já retirou e publicou uma versão limpa.", take: "", url: "https://example.com/npm", source: "BleepingComputer", imageUrl: THUMB },
    { topic: "ai", headline: "Modelo novo assume o primeiro lugar no ranking de código", summary: "O laboratório publicou os números do SWE-bench e do Terminal-Bench, com 6 pontos a mais nas tarefas longas.", take: "", url: "https://example.com/modelo-novo", source: "Filipe Deschamps", imageUrl: THUMB },
    { topic: "ai", headline: "Assistente de código ganha modo que roda os testes sozinho", summary: "O agente roda a suíte inteira antes de abrir o PR, com limite de tempo por tarefa.", take: "", url: "https://example.com/assistente", source: "The Verge", imageUrl: null },
    { topic: "tech", headline: "Navegador muda de novo a regra de cookies de terceiros", summary: "A mudança entra na próxima versão estável e afeta login embutido em iframe.", take: "", url: "https://example.com/cookies", source: "Ars Technica", imageUrl: null },
    { topic: "launch", headline: "Superframes", summary: "Editor de vídeo em que você descreve o corte e um diretor de IA monta.", take: "", url: "https://example.com/superframes", source: "Product Hunt", imageUrl: null },
    { topic: "launch", headline: "Linear Agents", summary: "Agentes que pegam issues pequenas e abrem o PR sozinhos.", take: "", url: "https://example.com/linear", source: "Product Hunt", imageUrl: null },
    { topic: "launch", headline: "Figma Sites 2", summary: "Publica o protótipo como site responsivo com um clique.", take: "", url: "https://example.com/figma", source: "Product Hunt", imageUrl: null },
  ],
  actions: [],
};

const fixtures: { id: string; title: string; card: MessageCard; content?: string; author?: User }[] = [
  { id: "playing", title: "Tocando agora", card: player({ queueLength: 3 }) },
  { id: "paused", title: "Pausada", card: player({ state: "paused", positionMs: 61_000, actions: pausedControls, queueLength: 1 }) },
  { id: "radio", title: "Rádio ligado, sugestão do rádio", card: player({ track: radioTrack, radio: true, positionMs: 12_000, actions: controls(true) }) },
  { id: "no-thumb", title: "Sem capa", card: player({ track: bareTrack, positionMs: 400_000 }) },
  { id: "no-duration", title: "Sem duração (ao vivo)", card: player({ track: liveTrack, positionMs: 0, actions: controls().filter((a) => a.id !== "skip") }) },
  { id: "long-title", title: "Título longo", card: player({ track: longTrack, positionMs: 1_812_000, queueLength: 12 }) },
  { id: "ended", title: "Tocou até o fim", card: player({ state: "ended", positionMs: 186_000, actions: replay }) },
  { id: "skipped", title: "Pulada", card: player({ state: "skipped", positionMs: 74_000, actions: replay }) },
  { id: "ended-radio", title: "Tocou · sugestão do rádio, com fila", card: player({ track: radioTrack, radio: true, state: "ended", positionMs: 152_000, queueLength: 1, actions: [...replay, { id: "radio", label: "Rádio", icon: "radio", active: false }] }) },
  { id: "stopped", title: "Parada", card: player({ track: bareTrack, state: "stopped", positionMs: 300_000, actions: [] }) },
  { id: "queued", title: "Entrou na fila", card: { kind: "queued", track: longTrack, position: 2, actions: [{ id: "play-now", label: "Tocar agora", icon: "up" }, { id: "remove", label: "Tirar da fila", icon: "trash", style: "danger" }] } },
  { id: "queue", title: "Fila cheia", card: { kind: "queue", current: track, items: [longTrack, bareTrack, radioTrack, { ...track, title: "Gal Costa - Baby", by: "Rafa", durationMs: 214_000 }], radio: true, actions: [{ id: "shuffle", label: "Embaralhar", icon: "queue" }, { id: "clear", label: "Limpar fila", icon: "trash", style: "danger" }] } },
  { id: "queue-empty", title: "Fila vazia", card: { kind: "queue", current: track, items: [], radio: false, actions: [{ id: "radio", label: "Ligar rádio", icon: "radio" }] } },
  { id: "note-info", title: "Nota · info", card: { kind: "note", tone: "info", emoji: "🎧", title: "A música entrou na Sala 1", text: "Manda um link do YouTube ou o nome da música pra começar.", actions: [] } },
  { id: "note-success", title: "Nota · success", card: { kind: "note", tone: "success", emoji: "✅", title: "Fila limpa", text: "3 músicas saíram da fila.", actions: [] } },
  { id: "note-warn", title: "Nota · warn", card: { kind: "note", tone: "warn", emoji: "⏳", title: "Esse vídeo é longo demais", text: "Só toco até 2 horas. Tenta um trecho ou outra versão.", actions: [{ id: "play-anyway", label: "Tocar mesmo assim", icon: "play" }] } },
  { id: "note-error", title: "Nota · error", card: { kind: "note", tone: "error", emoji: "😵", title: "Não consegui tocar", text: "O YouTube bloqueou esse vídeo na região. Tenta outro link.", actions: [{ id: "retry", label: "Tentar de novo", icon: "replay" }] } },
  { id: "note-muted", title: "Nota · muted", card: { kind: "note", tone: "muted", emoji: "👋", title: "A música saiu da sala", text: "Ficou sozinho e foi embora. Chama de volta quando quiser.", actions: [{ id: "summon", label: "Chamar de volta", icon: "enter", style: "primary" }] } },
  { id: "news", title: "Notícias do dia", card: newsCard, author: newsBot, content: newsCard.kind === "news" ? newsCardText(newsCard, newsTopics) : "" },
  { id: "help", title: "Ajuda", card: { kind: "help", title: "Como usar a música", sections: [{ title: "Tocar", lines: ["`!play <link ou nome>` — toca ou põe na fila", "`!pause` e `!resume` — pausa e continua", "`!skip` — pula pra próxima"] }, { title: "Fila e rádio", lines: ["`!queue` — mostra a fila", "`!radio` — liga sugestões automáticas quando a fila acaba", "`!clear` — limpa a fila"] }], actions: [{ id: "summon", label: "Chamar pra sala", icon: "enter", style: "primary" }, { id: "leave", label: "Mandar embora", icon: "leave", style: "danger" }] } },
];

const byId = (id: string) => fixtures.find((f) => f.id === id)!;
const message = (fixture: { id: string; card: MessageCard; content?: string; author?: User }, minutesAgo: number): Message => ({ id: `galeria-${fixture.id}`, channelId: "galeria", author: fixture.author ?? bot, content: fixture.content ?? "", attachments: [], card: fixture.card, editedAt: null, replyTo: null, reactions: [], createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString() });
const humanMessage = (id: string, content: string, minutesAgo: number): Message => ({ id: `galeria-${id}`, channelId: "galeria", author: person, content, attachments: [], card: null, editedAt: null, replyTo: null, reactions: [], createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString() });

const noop = () => undefined;
const fakeAction = () => new Promise<void>((done) => setTimeout(done, 800));
const Row = ({ msg }: { msg: Message }) => <MessageRow message={msg} continuation={false} newDay={false} firstUnread={false} arriving={false} onOpenImage={noop} onImageLoad={noop} onCardAction={fakeAction} />;

export const CardGallery = () => (
  <div className="card-gallery">
    <div className="card-gallery-head">
      <h1>Galeria dos cards dos bots</h1>
      <p className="muted">Abra com <code>#card-gallery</code>. Cada card está numa linha real de mensagem; a coluna da direita é o painel de chat da sala de voz (380px e 320px). Clicar numa ação simula uma chamada de 800ms.</p>
    </div>
    <div className="card-gallery-main">
      {fixtures.map((fixture, index) => (
        <section key={fixture.id} data-testid={`gallery-${fixture.id}`}>
          <h2>{fixture.title}</h2>
          <div className="gallery-chat">
            {fixture.id === "playing" && <Row msg={humanMessage("pedido", "!play tim maia gostava tanto de você", 30 - index)} />}
            <Row msg={message(fixture, 29 - index)} />
          </div>
        </section>
      ))}
    </div>
    <div className="card-gallery-side">
      <section data-testid="gallery-narrow-380">
        <h2>Painel da sala · 380px</h2>
        <div className="gallery-chat narrow">
          {["playing", "paused", "ended", "queued", "queue", "note-muted", "help", "news"].map((id, index) => <Row key={id} msg={message(byId(id), 20 - index)} />)}
        </div>
      </section>
      <section data-testid="gallery-narrow-320">
        <h2>Painel da sala · 320px</h2>
        <div className="gallery-chat narrow narrow-320">
          {["playing", "long-title", "ended", "queued", "note-error", "news"].map((id, index) => <Row key={id} msg={message(byId(id), 10 - index)} />)}
        </div>
      </section>
    </div>
  </div>
);
