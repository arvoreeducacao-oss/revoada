import AppKit
import SwiftUI

struct ChatView: View {
    @Environment(AppStore.self) private var store
    let channel: Channel
    var embedded = false
    @AppStorage("parrot.members.visible") private var showMembers = true
    @State private var draft = ""
    @State private var replyingTo: Message?
    @State private var editing: Message?
    @State private var pending: [Attachment] = []
    @State private var uploading = 0
    @FocusState private var composerFocused: Bool

    private static let bottomAnchor = "chat-bottom"
    private static let groupingWindow: TimeInterval = 5 * 60
    private static let dayFormat = Date.FormatStyle(date: .long, time: .omitted)

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: 0) {
                if !embedded {
                    header
                    Hairline()
                }
                messageList
                composer
            }
            .background(Theme.bgLower)
            if !embedded, showMembers {
                Hairline(vertical: true)
                MembersView().frame(width: Theme.membersWidth)
            }
        }
        .task {
            store.loadHistory(channel.id)
            composerFocused = true
        }
    }

    private var messages: [Message] { store.messages[channel.id] ?? [] }

    private var header: some View {
        HStack(spacing: 0) {
            IconView(.hash, size: 20).foregroundStyle(Theme.channels).padding(.trailing, 11)
            Text(channel.name).typo(16, .medium).foregroundStyle(Theme.textStrong).lineLimit(1)
            Spacer(minLength: 8)
            HStack(spacing: Theme.rowInset) {
                Button { showMembers.toggle() } label: { IconView(.memberList, size: 20) }
                    .buttonStyle(IconButtonStyle(tone: showMembers ? .strong : .muted))
                    .help(showMembers ? "Ocultar lista de membros" : "Mostrar lista de membros")
                    .accessibilityLabel(showMembers ? "Ocultar lista de membros" : "Mostrar lista de membros")
                PaletteSearchButton()
            }
        }
        .padding(.leading, Theme.messageInset)
        .padding(.trailing, 8)
        .frame(height: Theme.headerHeight)
    }

    private var messageList: some View {
        GeometryReader { geometry in
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if store.messages[channel.id] == nil {
                            ProgressView().controlSize(.small).frame(maxWidth: .infinity).padding(24)
                        } else if messages.isEmpty {
                            intro
                        } else if !store.historyExhausted.contains(channel.id) {
                            Button { store.loadOlder(channel.id) } label: {
                                Text("Carregar mensagens anteriores").typo(14).foregroundStyle(Theme.link)
                            }
                            .buttonStyle(.plain)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                        }
                        ForEach(Array(messages.enumerated()), id: \.element.id) { index, message in
                            if isNewDay(index) { DayDivider(text: message.createdAt.formatted(Self.dayFormat)) }
                            MessageRow(
                                message: message,
                                compact: isCompact(index),
                                selected: replyingTo?.id == message.id || editing?.id == message.id,
                                onReply: {
                                    replyingTo = message
                                    editing = nil
                                    composerFocused = true
                                },
                                onEdit: {
                                    editing = message
                                    replyingTo = nil
                                    draft = store.displayText(message.content)
                                    composerFocused = true
                                }
                            )
                        }
                        Color.clear.frame(height: 1).id(Self.bottomAnchor)
                    }
                    .padding(.top, 16)
                    .padding(.bottom, 27)
                    .frame(minHeight: geometry.size.height, alignment: .bottom)
                    .background(OverlayScrollers())
                }
                .defaultScrollAnchor(.bottom)
                .onChange(of: messages.last?.id) { _, _ in
                    withAnimation(.easeOut(duration: 0.15)) { proxy.scrollTo(Self.bottomAnchor, anchor: .bottom) }
                }
            }
        }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 0) {
            IconView(channel.kind == .text ? .hash : .speakerHigh, size: 42)
                .foregroundStyle(Theme.textStrong)
                .frame(width: 68, height: 68)
                .background(Theme.surfaceHighest, in: Circle())
                .padding(.bottom, 12)
            Text(channel.kind == .text ? "Bem-vindo(a) a #\(channel.name)!" : "Bem-vindo(a) ao chat de \(channel.name)!")
                .typo(embedded ? 22 : 32, .bold)
                .foregroundStyle(Theme.textStrong)
                .padding(.bottom, 4)
            Text(channel.kind == .text ? "Este é o começo do canal #\(channel.name)." : "O que for escrito aqui fica pra quem entrar depois.")
                .typo(16)
                .foregroundStyle(Theme.muted)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var composer: some View {
        VStack(spacing: 0) {
            if let target = editing ?? replyingTo {
                HStack(spacing: 4) {
                    if editing == nil {
                        Text("Respondendo a").foregroundStyle(Theme.muted)
                        Text(target.author.name).typo(14, .semibold).foregroundStyle(Theme.textStrong)
                    } else {
                        Text("Editando a mensagem").foregroundStyle(Theme.muted)
                    }
                    Spacer()
                    Button(action: cancelContext) { IconView(.close, size: 18) }
                        .buttonStyle(IconButtonStyle(tone: .muted))
                        .accessibilityLabel("Cancelar")
                }
                .typo(14)
                .padding(.leading, 16)
                .padding(.trailing, 4)
                .frame(height: 36)
                .background(Theme.bgLowest, in: UnevenRoundedRectangle(topLeadingRadius: 8, topTrailingRadius: 8))
                .overlay(UnevenRoundedRectangle(topLeadingRadius: 8, topTrailingRadius: 8).strokeBorder(Theme.borderSubtle, lineWidth: 1))
            }
            let attached = editing != nil || replyingTo != nil
            let shape = UnevenRoundedRectangle(topLeadingRadius: attached ? 0 : 8, bottomLeadingRadius: 8, bottomTrailingRadius: 8, topTrailingRadius: attached ? 0 : 8)
            VStack(spacing: 0) {
                if !pending.isEmpty || uploading > 0 {
                    ScrollView(.horizontal) {
                        HStack(spacing: 12) {
                            ForEach(pending) { attachment in
                                PendingAttachment(attachment: attachment) { pending.removeAll { $0.id == attachment.id } }
                            }
                            if uploading > 0 { ProgressView().controlSize(.small).frame(width: 96, height: 96) }
                        }
                        .padding(.horizontal, 10)
                        .padding(.top, 16)
                        .padding(.bottom, 10)
                    }
                    Hairline()
                }
                HStack(alignment: .top, spacing: 0) {
                    Button(action: pickFiles) { IconView(.attachment, size: 24) }
                        .buttonStyle(IconButtonStyle())
                        .padding(.top, 12)
                        .padding(.trailing, 10)
                        .help("Anexar arquivo")
                        .accessibilityLabel("Anexar arquivo")
                        .disabled(editing != nil)
                    TextField("", text: $draft, prompt: Text(placeholder).foregroundStyle(Theme.placeholder), axis: .vertical)
                        .textFieldStyle(.plain)
                        .typo(16)
                        .foregroundStyle(Theme.text)
                        .lineLimit(1 ... 10)
                        .focused($composerFocused)
                        .onSubmit(submit)
                        .onExitCommand(perform: cancelContext)
                        .padding(.vertical, 17)
                    Button {
                        composerFocused = true
                        NSApp.orderFrontCharacterPalette(nil)
                    } label: { IconView(.emojiSmile, size: 24) }
                        .buttonStyle(IconButtonStyle())
                        .padding(.top, 12)
                        .padding(.horizontal, 12)
                        .help("Escolher emoji")
                        .accessibilityLabel("Escolher emoji")
                }
                .padding(.leading, 14)
                .frame(minHeight: 56)
            }
            .background(Theme.composer, in: shape)
            .overlay(shape.strokeBorder(Theme.borderSubtle, lineWidth: 1))
        }
        .padding(.horizontal, Theme.rowInset)
        .padding(.bottom, Theme.rowInset)
    }

    private var placeholder: String {
        channel.kind == .text ? "Conversar em #\(channel.name)" : "Conversar em \(channel.name)"
    }

    private func isNewDay(_ index: Int) -> Bool {
        index == 0 || !Calendar.current.isDate(messages[index - 1].createdAt, inSameDayAs: messages[index].createdAt)
    }

    private func isCompact(_ index: Int) -> Bool {
        guard index > 0, !isNewDay(index) else { return false }
        let previous = messages[index - 1]
        let current = messages[index]
        return previous.author.id == current.author.id && current.replyTo == nil && current.createdAt.timeIntervalSince(previous.createdAt) < Self.groupingWindow
    }

    private func submit() {
        let text = draft
        draft = ""
        if let editing {
            store.edit(editing, content: text)
        } else {
            store.send(text, to: channel.id, replyTo: replyingTo?.id, attachments: pending)
            pending = []
        }
        editing = nil
        replyingTo = nil
    }

    private func cancelContext() {
        if editing != nil { draft = "" }
        editing = nil
        replyingTo = nil
    }

    private func pickFiles() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK else { return }
        for url in panel.urls {
            uploading += 1
            Task {
                if let attachment = await store.upload(url) { pending.append(attachment) }
                uploading -= 1
            }
        }
    }
}

struct PaletteSearchButton: View {
    @Environment(AppStore.self) private var store
    @State private var hovering = false

    var body: some View {
        Button { PaletteController.shared.show() } label: {
            HStack(spacing: 6) {
                Text("Buscar").typo(14, .medium).foregroundStyle(Theme.muted)
                Spacer(minLength: 4)
                IconView(.search, size: 18).foregroundStyle(hovering ? Theme.iconStrong : Theme.iconMuted)
            }
            .padding(.leading, 10)
            .padding(.trailing, 8)
            .frame(width: 244, height: 32)
            .background(Theme.input, in: RoundedRectangle(cornerRadius: 8))
            .hairline(Theme.borderNormal, radius: 8)
            .contentShape(RoundedRectangle(cornerRadius: 8))
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .help("Buscar sala, pessoa, som ou ação\(store.shortcuts.shortcut(for: .action(.palette)).map { " (\($0.display))" } ?? "")")
        .accessibilityLabel("Abrir a paleta de comandos")
    }
}

private struct DayDivider: View {
    let text: String

    var body: some View {
        ZStack {
            Hairline()
            Text(text)
                .typo(12, .semibold)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)
                .padding(.vertical, 2)
                .background(Theme.bgLower)
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, -1)
    }
}

private struct PendingAttachment: View {
    @Environment(AppStore.self) private var store
    let attachment: Attachment
    let remove: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Group {
                if attachment.isImage, let url = store.api.absoluteURL(attachment.url) {
                    AsyncImage(url: url) { $0.resizable().scaledToFit() } placeholder: { ProgressView().controlSize(.small) }
                } else {
                    IconView(.file, size: 40).foregroundStyle(Theme.muted)
                }
            }
            .frame(width: 120, height: 84)
            Text(attachment.name).typo(13).foregroundStyle(Theme.text).lineLimit(1).frame(width: 120)
        }
        .padding(8)
        .background(Theme.bgLowest, in: RoundedRectangle(cornerRadius: 8))
        .hairline(radius: 8)
        .overlay(alignment: .topTrailing) {
            Button(action: remove) { IconView(.trash, size: 18) }
                .buttonStyle(IconButtonStyle(size: 28, radius: 6, tone: .off))
                .background(Theme.surfaceHighest, in: RoundedRectangle(cornerRadius: 6))
                .offset(x: 8, y: -8)
                .help("Remover anexo")
                .accessibilityLabel("Remover \(attachment.name)")
        }
    }
}

private struct MessageRow: View {
    @Environment(AppStore.self) private var store
    let message: Message
    let compact: Bool
    let selected: Bool
    let onReply: () -> Void
    let onEdit: () -> Void
    @State private var hovering = false
    @State private var hoveringActions = false
    @State private var showMenu = false
    @State private var showEmoji = false

    private static let quickReactions = ["👍", "❤️", "😂"]
    private static let timeFormat = Date.FormatStyle(date: .omitted, time: .shortened)
    private static let dayFormat = Date.FormatStyle(date: .numeric, time: .shortened)
    private static let gutter = Theme.messageInset * 2 + 40

    var body: some View {
        let mentioned = store.me.map { message.content.contains("<@\($0.id)>") } ?? false
        let active = hovering || hoveringActions || showMenu || showEmoji
        VStack(alignment: .leading, spacing: 0) {
            if let reply = message.replyTo { replyPreview(reply) }
            if !compact { meta }
            if !message.content.isEmpty { content }
            if let card = message.card { cardSummary(card) }
            if !message.attachments.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(message.attachments) { AttachmentView(attachment: $0) }
                }
                .padding(.top, 4)
            }
            if !message.reactions.isEmpty { reactions }
        }
        .padding(.leading, Self.gutter)
        .padding(.trailing, 30)
        .padding(.vertical, 2)
        .frame(maxWidth: .infinity, minHeight: compact ? 22 : 44, alignment: .topLeading)
        .overlay(alignment: .topLeading) { leading }
        .background(background(mentioned: mentioned, active: active || selected))
        .overlay(alignment: .leading) { if mentioned { Theme.yellow.frame(width: 2) } }
        .overlay(alignment: .topTrailing) {
            if active {
                actions
                    .onHover { hoveringActions = $0 }
                    .offset(y: -16)
                    .padding(.trailing, 14)
            }
        }
        .contentShape(Rectangle())
        .onHover { hovering = $0 }
        .padding(.top, compact ? 0 : 17)
        .zIndex(active ? 1 : 0)
        .contextMenu { contextItems }
    }

    private func background(mentioned: Bool, active: Bool) -> Color {
        if mentioned { return active ? Theme.mentionedRow.opacity(0.5) : Theme.mentionedRow }
        return active ? Theme.modSubtle : .clear
    }

    @ViewBuilder private var leading: some View {
        if compact {
            Text(message.createdAt.formatted(Self.timeFormat))
                .typo(11, .medium)
                .monospacedDigit()
                .foregroundStyle(Theme.chatMuted)
                .opacity(hovering ? 1 : 0)
                .frame(width: Theme.messageInset + 40, height: 22)
                .padding(.top, 2)
        } else {
            AvatarView(user: message.author, size: 40)
                .padding(.leading, Theme.messageInset)
                .padding(.top, message.replyTo == nil ? 2 : 24)
        }
    }

    private var meta: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(message.author.name).typo(16, .medium).foregroundStyle(Theme.textStrong)
            if message.author.isBot {
                Text("BOT").typo(10, .bold).foregroundStyle(.white).padding(.horizontal, 4).padding(.vertical, 1).background(Theme.accent, in: RoundedRectangle(cornerRadius: 3))
            }
            Text(timestamp).typo(12, .medium).foregroundStyle(Theme.chatMuted)
        }
        .frame(minHeight: 22)
    }

    private var content: some View {
        let text = store.displayText(message.content)
        let jumbo = MessageText.isJumbo(text)
        return (Text(MessageText.render(message.content, users: store.users, size: jumbo ? 48 : 16))
            + Text(message.editedAt == nil ? "" : "  (editado)").font(Theme.font(10)).foregroundStyle(Theme.chatMuted))
            .foregroundStyle(Theme.text)
            .lineSpacing(1)
            .textSelection(.enabled)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func replyPreview(_ reply: ReplyPreview) -> some View {
        HStack(spacing: 4) {
            AvatarView(user: reply.author, size: 16)
            Text(reply.author.name).typo(14, .medium).foregroundStyle(Theme.text).lineLimit(1).layoutPriority(1)
            Text(store.displayText(reply.content)).typo(14).foregroundStyle(Theme.muted).lineLimit(1)
        }
        .frame(height: 18)
        .padding(.bottom, 4)
        .overlay(alignment: .topLeading) {
            ReplySpine()
                .stroke(Theme.borderStrong, lineWidth: 2)
                .frame(width: Theme.messageInset + 16, height: 12)
                .offset(x: -(Theme.messageInset + 20), y: 9)
        }
    }

    private func cardSummary(_ card: CardSummary) -> some View {
        HStack(spacing: 10) {
            IconView(card.kind == "note" || card.kind == "help" ? .info : .music, size: 20).foregroundStyle(Theme.textBrand)
            Text(card.title ?? "Card de bot").typo(15, .medium).foregroundStyle(Theme.textStrong).lineLimit(2)
        }
        .padding(12)
        .frame(maxWidth: 432, alignment: .leading)
        .background(Theme.bgLowest, in: RoundedRectangle(cornerRadius: 8))
        .hairline(radius: 8)
        .padding(.top, 4)
    }

    private var reactions: some View {
        HStack(spacing: 4) {
            ForEach(message.reactions, id: \.emoji) { reaction in
                let mine = store.me.map { reaction.userIds.contains($0.id) } ?? false
                Button { store.toggleReaction(reaction.emoji, on: message) } label: {
                    HStack(spacing: 6) {
                        Text(reaction.emoji).font(.system(size: 18))
                        Text("\(reaction.userIds.count)").typo(14, .semibold).monospacedDigit()
                    }
                    .foregroundStyle(mine ? Theme.reactionMineText : Theme.subtle)
                    .padding(.horizontal, 6)
                    .frame(height: 30)
                    .background(mine ? Theme.reactionMine : Theme.modSubtle, in: RoundedRectangle(cornerRadius: 8))
                    .hairline(mine ? Theme.accent : Theme.borderSubtle, radius: 8)
                    .contentShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
                .help(reaction.userIds.compactMap { store.user(id: $0)?.name }.joined(separator: ", "))
                .accessibilityLabel("\(reaction.emoji), \(reaction.userIds.count)")
            }
        }
        .padding(.top, 5)
        .padding(.bottom, 2)
    }

    private var actions: some View {
        HStack(spacing: 0) {
            ForEach(Self.quickReactions, id: \.self) { emoji in
                Button { store.toggleReaction(emoji, on: message) } label: { Text(emoji).font(.system(size: 17)) }
                    .buttonStyle(IconButtonStyle(size: 28, radius: 6))
                    .help("Reagir com \(emoji)")
                    .accessibilityLabel("Reagir com \(emoji)")
            }
            Button { showEmoji.toggle() } label: { IconView(.addReaction, size: 20) }
                .buttonStyle(IconButtonStyle(size: 28, radius: 6, tone: showEmoji ? .active : .normal))
                .help("Adicionar reação")
                .accessibilityLabel("Adicionar reação")
                .floatingMenu(isPresented: $showEmoji, placement: .below(.trailing)) {
                    EmojiMenu { emoji in
                        showEmoji = false
                        store.toggleReaction(emoji, on: message)
                    }
                }
            Button(action: onReply) { IconView(.reply, size: 20) }
                .buttonStyle(IconButtonStyle(size: 28, radius: 6))
                .help("Responder")
                .accessibilityLabel("Responder")
            Button { showMenu.toggle() } label: { IconView(.overflowMenu, size: 20) }
                .buttonStyle(IconButtonStyle(size: 28, radius: 6, tone: showMenu ? .active : .normal))
                .help("Mais ações")
                .accessibilityLabel("Mais ações")
                .floatingMenu(isPresented: $showMenu, placement: .below(.trailing)) {
                    VStack(spacing: 2) {
                        if isMine, message.card == nil { menuRow("Editar mensagem", icon: .edit, action: onEdit) }
                        menuRow("Responder", icon: .reply, action: onReply)
                        if !message.content.isEmpty { menuRow("Copiar texto", icon: .copy, action: copyText) }
                        if isMine { menuRow("Apagar mensagem", icon: .trash, destructive: true) { store.delete(message) } }
                    }
                    .menuSurface(width: 220)
                }
        }
        .padding(2)
        .background(Theme.surfaceHigh, in: RoundedRectangle(cornerRadius: 8))
        .hairline(Theme.borderMuted, radius: 8)
        .shadow(color: .black.opacity(0.16), radius: 4, y: 4)
    }

    private func menuRow(_ title: String, icon: Icon, destructive: Bool = false, action: @escaping () -> Void) -> some View {
        Button {
            showMenu = false
            action()
        } label: {
            HStack {
                Text(title)
                Spacer(minLength: 8)
                IconView(icon, size: 18)
            }
        }
        .buttonStyle(MenuRowStyle(destructive: destructive))
    }

    @ViewBuilder private var contextItems: some View {
        Button("Responder", action: onReply)
        if !message.content.isEmpty { Button("Copiar texto", action: copyText) }
        if isMine {
            Divider()
            if message.card == nil { Button("Editar", action: onEdit) }
            Button("Apagar", role: .destructive) { store.delete(message) }
        }
    }

    private var isMine: Bool { message.author.id == store.me?.id }

    private func copyText() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(store.displayText(message.content), forType: .string)
    }

    private var timestamp: String {
        Calendar.current.isDateInToday(message.createdAt) ? message.createdAt.formatted(Self.timeFormat) : message.createdAt.formatted(Self.dayFormat)
    }
}

private struct ReplySpine: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.minY + 6))
        path.addQuadCurve(to: CGPoint(x: rect.minX + 6, y: rect.minY), control: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        return path
    }
}

struct EmojiMenu: View {
    let pick: (String) -> Void

    private static let emojis = ["👍", "👎", "❤️", "😂", "😮", "😢", "🎉", "🔥", "👀", "✅", "🙏", "👏", "🚀", "💯", "🤔", "😅", "😍", "🙌", "💪", "🫡", "😎", "🤝", "☕", "🦜"]
    private static let columns = Array(repeating: GridItem(.fixed(34), spacing: 2), count: 8)

    var body: some View {
        LazyVGrid(columns: Self.columns, spacing: 2) {
            ForEach(Self.emojis, id: \.self) { emoji in
                Button { pick(emoji) } label: { Text(emoji).font(.system(size: 20)) }
                    .buttonStyle(IconButtonStyle(size: 34, radius: 6))
                    .accessibilityLabel("Reagir com \(emoji)")
            }
        }
        .menuSurface(width: nil)
    }
}

@MainActor
enum MessageText {
    private static let mentionOpen: Character = "\u{E000}"
    private static let mentionClose: Character = "\u{E001}"
    private static let jumboLimit = 6
    private static let bodyKernLimit: CGFloat = 24

    static func isJumbo(_ text: String) -> Bool {
        let trimmed = text.filter { !$0.isWhitespace }
        return !trimmed.isEmpty && trimmed.count <= jumboLimit && trimmed.allSatisfy(\.isEmojiGlyph)
    }

    private static func showingLinkDestinations(_ text: AttributedString) -> AttributedString {
        var result = AttributedString()
        for (link, range) in text.runs[\.link] {
            var piece = AttributedString(text[range])
            if let link {
                let destination = link.absoluteString
                let shown = String(piece.characters)
                if !link.isWebLink {
                    piece.link = nil
                } else if shown != destination, shown != destination.removingPercentEncoding {
                    piece = AttributedString(destination)
                    piece.link = link
                }
            }
            result.append(piece)
        }
        return result
    }

    static func render(_ content: String, users: [String: User], size: CGFloat) -> AttributedString {
        var marked = content
        if marked.contains("<@") {
            for user in users.values where marked.contains("<@\(user.id)>") {
                marked = marked.replacingOccurrences(of: "<@\(user.id)>", with: "\(mentionOpen)@\(user.name)\(mentionClose)")
            }
        }
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        var parsed = showingLinkDestinations((try? AttributedString(markdown: marked, options: options)) ?? AttributedString(marked))
        if size > bodyKernLimit {
            parsed.font = .system(size: size)
            return parsed
        }
        parsed.font = Theme.font(size)
        parsed.kern = -0.01 * size

        let styled = parsed.runs.map { ($0.range, $0.inlinePresentationIntent ?? [], $0.link != nil) }
        for (range, intent, isLink) in styled {
            if intent.contains(.code) {
                parsed[range].font = .system(size: size * 0.85, design: .monospaced)
                parsed[range].backgroundColor = Theme.codeBackground
                parsed[range].foregroundColor = Theme.textStrong
            } else if intent.contains(.stronglyEmphasized) {
                parsed[range].font = Theme.font(size, .bold, italic: intent.contains(.emphasized))
            } else if intent.contains(.emphasized) {
                parsed[range].font = Theme.font(size, italic: true)
            }
            if isLink { parsed[range].foregroundColor = Theme.link }
        }
        guard marked.contains(mentionOpen) else { return parsed }

        var result = AttributedString()
        var cursor = parsed.startIndex
        while let open = parsed.characters[cursor...].firstIndex(of: mentionOpen), let close = parsed.characters[open...].firstIndex(of: mentionClose) {
            result.append(parsed[cursor ..< open])
            var mention = AttributedString(parsed[parsed.characters.index(after: open) ..< close])
            mention.backgroundColor = Theme.mentionBackground
            mention.foregroundColor = Theme.mentionText
            mention.font = Theme.font(size, .medium)
            result.append(mention)
            cursor = parsed.characters.index(after: close)
        }
        result.append(parsed[cursor...])
        return result
    }
}

private extension Character {
    var isEmojiGlyph: Bool {
        guard let first = unicodeScalars.first else { return false }
        return first.properties.isEmojiPresentation || (first.properties.isEmoji && unicodeScalars.count > 1)
    }
}

private struct AttachmentView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.openURL) private var openURL
    let attachment: Attachment

    private static let maxImageSize = CGSize(width: 550, height: 350)
    private static let sizeFormat = ByteCountFormatStyle(style: .file)

    var body: some View {
        if let url = store.api.absoluteURL(attachment.url) {
            if attachment.isImage {
                Button { openURL(url) } label: {
                    AsyncImage(url: url) { image in
                        image.resizable().scaledToFit()
                    } placeholder: {
                        Theme.bgLowest.overlay(ProgressView().controlSize(.small))
                    }
                    .frame(width: displaySize.width, height: displaySize.height)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
                .help("Abrir \(attachment.name)")
                .accessibilityLabel("Imagem \(attachment.name)")
            } else {
                HStack(spacing: 12) {
                    IconView(attachment.mime.hasPrefix("video/") ? .play : .file, size: 32).foregroundStyle(Theme.muted)
                    VStack(alignment: .leading, spacing: 0) {
                        Link(destination: url) { Text(attachment.name).typo(16, .medium).foregroundStyle(Theme.link).lineLimit(1) }
                        Text(Int64(attachment.size).formatted(Self.sizeFormat)).typo(12).foregroundStyle(Theme.muted)
                    }
                    Spacer(minLength: 0)
                    Button { openURL(url) } label: { IconView(.download, size: 20) }
                        .buttonStyle(IconButtonStyle())
                        .help("Baixar \(attachment.name)")
                        .accessibilityLabel("Baixar \(attachment.name)")
                }
                .padding(16)
                .frame(maxWidth: 432, alignment: .leading)
                .background(Theme.bgLowest, in: RoundedRectangle(cornerRadius: 8))
                .hairline(radius: 8)
            }
        }
    }

    private var displaySize: CGSize {
        guard let width = attachment.width, let height = attachment.height, width > 0, height > 0 else { return CGSize(width: 320, height: 200) }
        let scale = min(1, Self.maxImageSize.width / CGFloat(width), Self.maxImageSize.height / CGFloat(height))
        return CGSize(width: CGFloat(width) * scale, height: CGFloat(height) * scale)
    }
}

struct MembersView: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let everyone = store.users.values.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        let online = everyone.filter { store.online.contains($0.id) }
        let offline = everyone.filter { !store.online.contains($0.id) }
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                group("Online", users: online, isOnline: true)
                group("Offline", users: offline, isOnline: false)
            }
            .padding(.bottom, 10)
        }
        .scrollIndicators(.never)
        .background(Theme.bgLower)
        .accessibilityLabel("Membros")
    }

    @ViewBuilder
    private func group(_ title: String, users: [User], isOnline: Bool) -> some View {
        if !users.isEmpty {
            Text("\(title) — \(users.count)")
                .typo(14, .medium)
                .foregroundStyle(Theme.channels)
                .padding(.leading, 20)
                .padding(.top, 24)
                .padding(.bottom, 4)
            ForEach(users) { MemberRow(user: $0, isOnline: isOnline) }
        }
    }
}

private struct MemberRow: View {
    let user: User
    let isOnline: Bool
    @State private var hovering = false

    var body: some View {
        HStack(spacing: 12) {
            PresenceAvatar(user: user, size: 32, online: isOnline, ring: Theme.bgLower)
            VStack(alignment: .leading, spacing: 0) {
                Text(user.name).typo(16, .medium).lineLimit(1)
                if isOnline, !user.statusText.isEmpty {
                    Text(user.statusText).typo(12).foregroundStyle(Theme.muted).lineLimit(1)
                }
            }
            if user.isBot {
                Text("BOT").typo(10, .bold).foregroundStyle(Theme.text).padding(.horizontal, 4).padding(.vertical, 1).background(Theme.modStrong, in: RoundedRectangle(cornerRadius: 3))
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(hovering ? Theme.textStrong : Theme.channels)
        .padding(.horizontal, 10)
        .frame(height: 42)
        .background(hovering ? Theme.hover : .clear, in: RoundedRectangle(cornerRadius: 8))
        .padding(.horizontal, 8)
        .opacity(isOnline || hovering ? 1 : 0.3)
        .onHover { hovering = $0 }
        .help(user.name)
        .accessibilityElement(children: .combine)
    }
}
