import AppKit
import SwiftUI

struct PaletteItem: Identifiable {
    enum Glyph {
        case icon(Icon)
        case emoji(String)
    }

    let id: String
    let section: String
    let icon: Glyph
    let title: String
    let subtitle: String?
    let shortcut: Shortcut?
    let perform: @MainActor () -> Void
}

private final class PalettePanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

@MainActor
final class PaletteController: NSObject, NSWindowDelegate {
    static let shared = PaletteController()

    private var panel: PalettePanel?
    private static let size = NSSize(width: 592, height: 460)
    private static let topOffsetRatio: CGFloat = 0.2

    var isVisible: Bool { panel?.isVisible == true }

    func toggle() {
        isVisible ? hide() : show()
    }

    func show() {
        guard AppStore.shared.phase == .ready else {
            WindowRouter.shared.showMain()
            return
        }
        let panel = panel ?? makePanel()
        self.panel = panel
        panel.contentViewController = NSHostingController(rootView: PaletteView(close: { [weak self] in self?.hide() }).environment(AppStore.shared))
        panel.setContentSize(Self.size)
        let screen = NSScreen.screens.first { $0.frame.contains(NSEvent.mouseLocation) } ?? NSScreen.main
        if let frame = screen?.visibleFrame {
            panel.setFrameOrigin(NSPoint(x: frame.midX - Self.size.width / 2, y: frame.maxY - frame.height * Self.topOffsetRatio - Self.size.height))
        }
        panel.makeKeyAndOrderFront(nil)
    }

    func hide() {
        panel?.orderOut(nil)
    }

    func windowDidResignKey(_: Notification) {
        hide()
    }

    private func makePanel() -> PalettePanel {
        let panel = PalettePanel(contentRect: NSRect(origin: .zero, size: Self.size), styleMask: [.borderless, .nonactivatingPanel, .fullSizeContentView], backing: .buffered, defer: false)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
        panel.backgroundColor = .clear
        panel.appearance = NSAppearance(named: .darkAqua)
        panel.isOpaque = false
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.isMovableByWindowBackground = true
        panel.delegate = self
        return panel
    }
}

struct PaletteView: View {
    @Environment(AppStore.self) private var store
    let close: () -> Void
    @State private var query = ""
    @State private var selection = 0
    @FocusState private var focused: Bool

    private static let emptyQueryLimit = 6
    private static let resultLimit = 40

    var body: some View {
        let items = results
        VStack(spacing: 12) {
            TextField("", text: $query, prompt: Text("Buscar sala, pessoa, som ou ação").foregroundStyle(Theme.muted))
                .textFieldStyle(.plain)
                .typo(20, .medium)
                .foregroundStyle(Theme.text)
                .focused($focused)
                .onSubmit { run(items) }
                .onKeyPress(.downArrow) { move(1, count: items.count) }
                .onKeyPress(.upArrow) { move(-1, count: items.count) }
                .onKeyPress(.escape) {
                    close()
                    return .handled
                }
                .padding(.horizontal, 16)
                .frame(height: 56)
                .background(Theme.bgLowest, in: RoundedRectangle(cornerRadius: 8))
                .hairline(Theme.borderNormal, radius: 8)
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        if items.isEmpty {
                            Text("Nada encontrado para “\(query)”.").typo(16).foregroundStyle(Theme.muted).padding(.horizontal, 10).frame(height: 40)
                        }
                        ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                            if index == 0 || items[index - 1].section != item.section {
                                Text(item.section)
                                    .typo(12, .semibold)
                                    .foregroundStyle(Theme.muted)
                                    .padding(.horizontal, 10)
                                    .padding(.top, index == 0 ? 0 : 10)
                                    .padding(.bottom, 4)
                            }
                            PaletteRow(item: item, selected: index == selection)
                                .id(item.id)
                                .onTapGesture {
                                    selection = index
                                    run(items)
                                }
                        }
                    }
                }
                .scrollIndicators(.never)
                .onChange(of: selection) { _, next in
                    guard items.indices.contains(next) else { return }
                    proxy.scrollTo(items[next].id)
                }
            }
            VStack(spacing: 8) {
                Hairline()
                HStack(spacing: 12) {
                    hint("↑↓", "navegar")
                    hint("↩", "executar")
                    hint("esc", "fechar")
                    Spacer()
                    if let room = store.currentVoiceChannel {
                        HStack(spacing: 6) {
                            IconView(store.voice.micMuted ? .microphoneMute : .microphone, size: 14)
                            Text(room.name).typo(12, .semibold)
                        }
                        .foregroundStyle(store.voice.micMuted ? Theme.redText : Theme.greenText)
                    }
                }
            }
        }
        .padding(16)
        .background(Theme.bgLower, in: RoundedRectangle(cornerRadius: 12))
        .hairline(radius: 12)
        .preferredColorScheme(.dark)
        .onAppear { focused = true }
        .onChange(of: query) { _, _ in selection = 0 }
    }

    private func hint(_ key: String, _ label: String) -> some View {
        HStack(spacing: 4) {
            Text(key).typo(12, .medium).foregroundStyle(Theme.subtle).padding(.horizontal, 4).background(Theme.modSubtle, in: RoundedRectangle(cornerRadius: 3)).hairline(radius: 3)
            Text(label).typo(12).foregroundStyle(Theme.muted)
        }
    }

    private func move(_ delta: Int, count: Int) -> KeyPress.Result {
        guard count > 0 else { return .handled }
        selection = (selection + delta + count) % count
        return .handled
    }

    private func run(_ items: [PaletteItem]) {
        guard items.indices.contains(selection) else { return }
        let item = items[selection]
        close()
        item.perform()
    }

    private var results: [PaletteItem] {
        let needle = Self.normalize(query)
        guard !needle.isEmpty else { return Array(actions.prefix(Self.emptyQueryLimit)) + rooms + Array(recentSounds.prefix(Self.emptyQueryLimit)) }
        let all = actions + rooms + people + sounds + textChannels
        let matched = all.compactMap { item -> (PaletteItem, Int)? in
            let title = Self.normalize(item.title)
            if title.hasPrefix(needle) { return (item, 0) }
            if title.split(separator: " ").contains(where: { $0.hasPrefix(needle) }) { return (item, 1) }
            if title.contains(needle) { return (item, 2) }
            if let subtitle = item.subtitle, Self.normalize(subtitle).contains(needle) { return (item, 3) }
            return nil
        }
        let sectionOrder = Dictionary(uniqueKeysWithValues: ["Ações", "Salas de voz", "Pessoas", "Sons", "Canais de texto"].enumerated().map { ($1, $0) })
        return matched
            .sorted { left, right in
                let leftSection = sectionOrder[left.0.section] ?? 9
                let rightSection = sectionOrder[right.0.section] ?? 9
                return leftSection != rightSection ? leftSection < rightSection : left.1 < right.1
            }
            .prefix(Self.resultLimit)
            .map(\.0)
    }

    private static func normalize(_ text: String) -> String {
        text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).trimmingCharacters(in: .whitespaces)
    }

    private func action(_ action: ShortcutAction, title: String, icon: Icon, subtitle: String? = nil) -> PaletteItem {
        PaletteItem(id: "action:\(action.rawValue)", section: "Ações", icon: .icon(icon), title: title, subtitle: subtitle, shortcut: store.shortcuts.shortcut(for: .action(action))) {
            AppStore.shared.perform(action)
        }
    }

    private var actions: [PaletteItem] {
        let voice = store.voice
        var items: [PaletteItem] = []
        if voice.isConnected {
            items.append(action(.toggleMute, title: voice.micMuted ? "Ativar o microfone" : "Silenciar o microfone", icon: voice.micMuted ? .microphone : .microphoneMute))
            items.append(action(.toggleDeafen, title: voice.deafened ? "Voltar a ouvir" : "Ensurdecer", icon: voice.deafened ? .headset : .headsetDeafen))
            items.append(action(.leaveVoice, title: "Sair da sala de voz", icon: .disconnect, subtitle: store.currentVoiceChannel?.name))
            items.append(action(.toggleCamera, title: voice.cameraEnabled ? "Desligar a câmera" : "Ligar a câmera", icon: .camera))
            items.append(action(.stopSounds, title: "Parar todos os sons", icon: .stop))
        } else if let last = voice.lastRoomId.flatMap(store.channel(id:)) {
            items.append(action(.rejoinLastRoom, title: "Voltar para \(last.name)", icon: .arrowUUpLeft, subtitle: "Última sala em que você esteve"))
        }
        items.append(action(.toggleWindow, title: "Abrir a janela da Revoada", icon: .appWindow))
        items.append(PaletteItem(id: "action:settings", section: "Ações", icon: .icon(.settings), title: "Abrir os ajustes", subtitle: nil, shortcut: nil) { WindowRouter.shared.showSettings() })
        items.append(PaletteItem(id: "action:shortcuts", section: "Ações", icon: .icon(.keyboard), title: "Configurar atalhos", subtitle: nil, shortcut: nil) { WindowRouter.shared.showSettings(tab: .shortcuts) })
        return items
    }

    private var rooms: [PaletteItem] {
        store.voiceChannels.filter { $0.id != store.voice.channelId }.map { channel in
            let occupants = store.occupants(of: channel.id)
            let names = occupants.isEmpty ? "Vazia" : occupants.map(\.user.name).formatted(.list(type: .and))
            return PaletteItem(id: "room:\(channel.id)", section: "Salas de voz", icon: .icon(.speakerHigh), title: "Entrar em \(channel.name)", subtitle: names, shortcut: nil) {
                AppStore.shared.joinVoice(channel.id)
            }
        }
    }

    private var people: [PaletteItem] {
        store.voiceParticipants.compactMap { participant -> PaletteItem? in
            guard participant.userId != store.me?.id, let user = store.user(id: participant.userId), let channel = store.channel(id: participant.channelId) else { return nil }
            if participant.channelId == store.voice.channelId {
                return PaletteItem(id: "person:\(user.id)", section: "Pessoas", icon: .icon(.handPointing), title: "Cutucar \(user.name)", subtitle: "Está com você em \(channel.name)", shortcut: nil) {
                    AppStore.shared.poke(user)
                }
            }
            return PaletteItem(id: "person:\(user.id)", section: "Pessoas", icon: .icon(.person), title: "Ir até \(user.name)", subtitle: "Está em \(channel.name)", shortcut: nil) {
                AppStore.shared.joinVoice(channel.id)
            }
        }
    }

    private func soundItem(_ sound: Sound) -> PaletteItem {
        PaletteItem(id: "sound:\(sound.id)", section: "Sons", icon: .emoji(sound.emoji), title: sound.name, subtitle: store.voice.isConnected ? "Tocar na sala" : "Ouvir só você", shortcut: store.shortcuts.shortcut(for: .sound(sound.id))) {
            AppStore.shared.soundboard.play(id: sound.id)
        }
    }

    private var sounds: [PaletteItem] { store.soundboard.ordered.map(soundItem) }

    private var recentSounds: [PaletteItem] {
        let board = store.soundboard
        let recent = board.recents.compactMap(board.sound(id:))
        let favorites = board.ordered.filter { board.favorites.contains($0.id) && !board.recents.contains($0.id) }
        return (recent + favorites).map(soundItem)
    }

    private var textChannels: [PaletteItem] {
        store.textChannels.map { channel in
            PaletteItem(id: "channel:\(channel.id)", section: "Canais de texto", icon: .icon(.hash), title: channel.name, subtitle: "Abrir a conversa", shortcut: nil) {
                AppStore.shared.selectedChannelId = channel.id
                WindowRouter.shared.showMain()
            }
        }
    }
}

private struct PaletteRow: View {
    let item: PaletteItem
    let selected: Bool
    @State private var hovering = false

    var body: some View {
        HStack(spacing: 10) {
            Group {
                switch item.icon {
                case let .icon(icon): IconView(icon, size: 20).foregroundStyle(selected ? Theme.iconStrong : Theme.channels)
                case let .emoji(emoji): Text(emoji).font(.system(size: 18))
                }
            }
            .frame(width: 22)
            Text(item.title).typo(16, .medium).lineLimit(1)
            Spacer(minLength: 8)
            if let subtitle = item.subtitle {
                Text(subtitle).typo(12).foregroundStyle(Theme.muted).lineLimit(1)
            }
            if let shortcut = item.shortcut { KeyCaps(shortcut: shortcut, size: 11) }
        }
        .padding(.horizontal, 10)
        .frame(height: 40)
        .foregroundStyle(selected ? Theme.textStrong : Theme.text)
        .background(selected ? Theme.modNormal : hovering ? Theme.modMuted : .clear, in: RoundedRectangle(cornerRadius: 8))
        .contentShape(RoundedRectangle(cornerRadius: 8))
        .onHover { hovering = $0 }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
