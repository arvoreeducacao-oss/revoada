import LiveKit
import SwiftUI

struct VoiceRoomView: View {
    @Environment(AppStore.self) private var store
    let channel: Channel
    @State private var showChat = false
    @State private var focusedScreen: String?
    @State private var showScreens = false
    @State private var showDevices = false

    private static let tileGap: CGFloat = 8

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: 0) {
                header
                Hairline()
                if isHere {
                    stage
                    controls
                } else {
                    lobby
                }
            }
            .background(Theme.stage)
            if showChat {
                Hairline(vertical: true)
                VStack(spacing: 0) {
                    HStack(spacing: 8) {
                        Text("Chat de \(channel.name)").typo(15, .semibold).foregroundStyle(Theme.textStrong).lineLimit(1)
                        Spacer(minLength: 0)
                        Button { showChat = false } label: { IconView(.close, size: 20) }
                            .buttonStyle(IconButtonStyle())
                            .help("Fechar")
                            .accessibilityLabel("Fechar o chat")
                    }
                    .padding(.leading, 16)
                    .padding(.trailing, 8)
                    .frame(height: Theme.headerHeight)
                    Hairline()
                    ChatView(channel: channel, embedded: true)
                }
                .frame(width: Theme.voiceChatWidth)
                .background(Theme.bgLower)
            }
        }
    }

    private var isHere: Bool { store.voice.channelId == channel.id }
    private var isJoining: Bool { store.voice.connectingChannelId == channel.id }
    private var occupants: [VoiceOccupant] { store.occupants(of: channel.id) }

    private var header: some View {
        HStack(spacing: 0) {
            IconView(.speakerHigh, size: 20).foregroundStyle(Theme.channels).padding(.trailing, 11)
            Text(channel.name).typo(16, .medium).foregroundStyle(Theme.textStrong).lineLimit(1)
            if isHere || isJoining {
                let pending = isJoining || store.voice.isReconnecting
                Text(isJoining ? "Conectando…" : store.voice.isReconnecting ? "Reconectando…" : "Voz conectada")
                    .typo(12, .semibold)
                    .foregroundStyle(pending ? Theme.yellow : Theme.greenText)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(pending ? Theme.yellowGlow : Theme.greenGlow, in: Capsule())
                    .padding(.leading, 8)
            }
            Spacer(minLength: 8)
            Button { showChat.toggle() } label: { IconView(.messagesTab, size: 20) }
                .buttonStyle(IconButtonStyle(tone: showChat ? .strong : .muted))
                .help(showChat ? "Fechar chat" : "Abrir chat")
                .accessibilityLabel(showChat ? "Fechar chat" : "Abrir chat")
        }
        .padding(.leading, Theme.messageInset)
        .padding(.trailing, 8)
        .frame(height: Theme.headerHeight)
        .background(Theme.bgLower)
    }

    private var lobby: some View {
        let isFull = channel.userLimit.map { occupants.count >= $0 } ?? false
        return VStack(spacing: 8) {
            if occupants.isEmpty {
                IconView(.speakerHigh, size: 40)
                    .foregroundStyle(.white)
                    .frame(width: 80, height: 80)
                    .background(Theme.surfaceHigher, in: Circle())
                    .padding(.bottom, 8)
            } else {
                HStack(spacing: -12) {
                    ForEach(occupants.prefix(6)) { occupant in
                        AvatarView(user: occupant.user, size: 56).padding(4).background(Theme.stage, in: Circle())
                    }
                }
                .padding(.bottom, 8)
            }
            Text(channel.name).typo(24, .semibold).foregroundStyle(.white)
            Text(lobbySummary(isFull: isFull))
                .typo(16)
                .foregroundStyle(isFull ? Theme.redText : Theme.subtle)
                .multilineTextAlignment(.center)
                .padding(.bottom, 8)
            Button(isFull ? "Sala cheia" : isJoining ? "Entrando…" : "Entrar na chamada") { store.joinVoice(channel.id) }
                .buttonStyle(SolidButtonStyle(kind: .positive, height: 40))
                .disabled(isFull || isJoining)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func lobbySummary(isFull: Bool) -> String {
        let limit = channel.userLimit.map { " \(occupants.count) de \($0) pessoas." } ?? ""
        if isFull { return "Sala cheia:\(limit) O botão libera quando alguém sair." }
        if occupants.isEmpty { return "Ninguém está aqui no momento.\(limit)" }
        return (occupants.count == 1 ? "1 pessoa está na chamada." : "\(occupants.count) pessoas estão na chamada.") + limit
    }

    private var stage: some View {
        let entries = stageEntries
        let screens = entries.filter { $0.tile?.screen != nil }
        let focused = screens.first { $0.id == focusedScreen } ?? screens.first
        return VStack(spacing: Self.tileGap) {
            if let focused, let track = focused.tile?.screen {
                SwiftUIVideoView(track, layoutMode: .fit)
                    .background(.black)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(alignment: .bottomLeading) {
                        TileLabel(text: "Tela de \(focused.occupant.user.name)", state: nil, small: false).padding(12)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                ScrollView(.horizontal) {
                    HStack(spacing: Self.tileGap) {
                        ForEach(entries) { entry in
                            TileView(entry: entry, onSelect: entry.tile?.screen == nil ? nil : { focusedScreen = entry.id })
                                .frame(width: 196, height: 110)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .frame(height: 110)
            } else {
                GeometryReader { geometry in
                    let grid = GridPlan(count: entries.count, size: geometry.size, gap: Self.tileGap)
                    let rows = stride(from: 0, to: entries.count, by: grid.columns).map { Array(entries[$0 ..< min($0 + grid.columns, entries.count)]) }
                    let content = VStack(spacing: Self.tileGap) {
                        ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                            HStack(spacing: Self.tileGap) {
                                ForEach(row) { TileView(entry: $0).frame(width: grid.tile.width, height: grid.tile.height) }
                            }
                        }
                    }
                    if grid.scrolls {
                        ScrollView { content.frame(maxWidth: .infinity) }
                    } else {
                        content.frame(width: geometry.size.width, height: geometry.size.height)
                    }
                }
            }
        }
        .padding([.horizontal, .top], Self.tileGap)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .overlay(alignment: .bottom) {
            if let error = store.voice.lastError {
                ToastBar(text: error) { store.voice.lastError = nil }.padding(.bottom, 12)
            }
        }
    }

    private var controls: some View {
        HStack(spacing: 12) {
            ControlGroup {
                HStack(spacing: 1) {
                    ControlButton(icon: store.voice.micMuted ? .microphoneMute : .microphone, label: store.voice.micMuted ? "Ativar microfone" : "Silenciar", tone: store.voice.micMuted ? .off : .normal, corners: .leading) { store.voice.toggleMute() }
                    ControlButton(icon: .chevronDown, label: "Escolher microfone e saída de áudio", tone: .normal, corners: .trailing, compact: true) { showDevices.toggle() }
                        .floatingMenu(isPresented: $showDevices, placement: .above(.center)) {
                            VStack(spacing: 6) {
                                DeviceMenu(kind: .input, close: { showDevices = false })
                                DeviceMenu(kind: .output, close: { showDevices = false })
                            }
                        }
                }
                ControlButton(icon: store.voice.deafened ? .headsetDeafen : .headset, label: store.voice.deafened ? "Voltar a ouvir" : "Ensurdecer", tone: store.voice.deafened ? .off : .normal) { store.voice.toggleDeafen() }
                ControlButton(icon: .camera, label: store.voice.cameraEnabled ? "Desligar câmera" : "Ligar câmera", tone: store.voice.cameraEnabled ? .on : .normal) {
                    Task { await store.voice.toggleCamera() }
                }
            }
            ControlGroup {
                ControlButton(icon: store.voice.screenEnabled ? .screenshareStop : .screenshare, label: store.voice.screenEnabled ? "Trocar ou parar o compartilhamento" : "Compartilhar tela", tone: store.voice.screenEnabled ? .on : .normal) { showScreens.toggle() }
                    .floatingMenu(isPresented: $showScreens, placement: .above(.center)) {
                        ScreenPicker(close: { showScreens = false })
                    }
                ControlButton(icon: .music, label: Chrome.shared.soundboardOpen ? "Fechar soundboard" : "Abrir soundboard", tone: Chrome.shared.soundboardOpen ? .on : .normal) { Chrome.shared.soundboardOpen.toggle() }
            }
            Button { store.leaveVoice() } label: { IconView(.disconnect, size: 24) }
                .buttonStyle(LeaveButtonStyle())
                .help("Desconectar da sala")
                .accessibilityLabel("Desconectar da sala")
        }
        .padding(16)
        .frame(maxWidth: .infinity)
    }

    private var stageEntries: [StageEntry] {
        occupants.map { occupant in StageEntry(occupant: occupant, tile: store.voice.tiles.first { $0.id == occupant.id }) }
    }
}

struct GridPlan {
    let columns: Int
    let rows: Int
    let tile: CGSize
    let scrolls: Bool

    private static let tileAspect: CGFloat = 16 / 9

    init(count: Int, size: CGSize, gap: CGFloat) {
        let aspect = size.height > 0 ? size.width / size.height : 1
        let shape: (Int, Int) = switch count {
        case ...1: (1, 1)
        case 2: aspect >= 1.6 ? (2, 1) : (1, 2)
        case 3: aspect >= 2.4 ? (3, 1) : aspect >= 1.07 ? (2, 2) : (1, 3)
        case 4: aspect >= 3.2 ? (4, 1) : (2, 2)
        case 5, 6: aspect >= 1.6 ? (3, 2) : (2, 3)
        case 7, 8: aspect >= 2.14 ? (4, 2) : aspect >= 1.2 ? (3, 3) : (2, 4)
        case 9: aspect >= 2.67 ? (5, 2) : aspect >= 0.96 ? (3, 3) : (2, 5)
        default: (aspect >= 1.6 ? 4 : 3, 4)
        }
        columns = shape.0
        rows = shape.1
        scrolls = count > 9
        let widthLimit = (size.width - CGFloat(columns - 1) * gap - (scrolls ? 16 : 0)) / CGFloat(columns)
        let heightLimit = (size.height - CGFloat(rows - 1) * gap) / CGFloat(rows) * Self.tileAspect
        let width = max(40, min(widthLimit, heightLimit).rounded(.down))
        tile = CGSize(width: width, height: (width / Self.tileAspect).rounded(.down))
    }
}

private struct StageEntry: Identifiable {
    let occupant: VoiceOccupant
    let tile: VoiceTile?

    var id: String { occupant.id }
}

struct ControlGroup<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        HStack(spacing: 8) { content }
            .padding(4)
            .background(Theme.surfaceHigh, in: RoundedRectangle(cornerRadius: 12))
            .hairline(Theme.controlBorder, radius: 12)
    }
}

struct ControlButton: View {
    enum Tone { case normal, off, on }
    enum Corners { case all, leading, trailing }

    let icon: Icon
    let label: String
    let tone: Tone
    var corners: Corners = .all
    var compact = false
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            IconView(icon, size: compact ? 14 : 20)
                .foregroundStyle(foreground)
                .frame(width: compact ? 24 : 36, height: 36)
                .background(background, in: shape)
                .contentShape(shape)
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .help(label)
        .accessibilityLabel(label)
    }

    private var shape: UnevenRoundedRectangle {
        let leading: CGFloat = corners == .trailing ? 0 : 8
        let trailing: CGFloat = corners == .leading ? 0 : 8
        return UnevenRoundedRectangle(topLeadingRadius: leading, bottomLeadingRadius: leading, bottomTrailingRadius: trailing, topTrailingRadius: trailing)
    }

    private var foreground: Color {
        switch tone {
        case .normal: .white
        case .off: Theme.red
        case .on: Theme.greenRing
        }
    }

    private var background: Color {
        switch tone {
        case .normal: hovering ? Color.white.opacity(compact ? 0.06 : 0.1) : .clear
        case .off: hovering ? Theme.redGlowHover : Theme.redGlow
        case .on: hovering ? Theme.greenGlowHover : Theme.greenGlow
        }
    }
}

struct LeaveButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Surface(configuration: configuration)
    }

    private struct Surface: View {
        let configuration: Configuration
        @State private var hovering = false

        var body: some View {
            configuration.label
                .foregroundStyle(.white)
                .frame(width: 60, height: 46)
                .background(configuration.isPressed ? Theme.redStrongActive : hovering ? Theme.redStrongHover : Theme.redStrong, in: RoundedRectangle(cornerRadius: 12))
                .contentShape(RoundedRectangle(cornerRadius: 12))
                .onHover { hovering = $0 }
        }
    }
}

struct ScreenPicker: View {
    @Environment(AppStore.self) private var store
    let close: () -> Void
    @State private var sources: [ScreenSource]?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if store.voice.screenEnabled {
                Button {
                    close()
                    Task { await store.voice.stopScreenShare() }
                } label: {
                    HStack(spacing: 8) {
                        IconView(.screenshareStop, size: 18)
                        Text("Parar de compartilhar")
                    }
                }
                .buttonStyle(MenuRowStyle(destructive: true))
                Hairline().padding(.vertical, 4)
            }
            MenuTitle("Compartilhar")
            if let sources {
                if sources.isEmpty {
                    Text("Nenhuma tela ou janela disponível. Confira a permissão de Gravação de Tela nos Ajustes do Sistema.")
                        .typo(13)
                        .foregroundStyle(Theme.muted)
                        .padding(8)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ScrollView {
                    VStack(spacing: 2) {
                        ForEach(sources) { source in
                            Button {
                                close()
                                Task { await store.voice.startScreenShare(source) }
                            } label: {
                                HStack(spacing: 8) {
                                    IconView(source.isDisplay ? .monitor : .appWindow, size: 18)
                                    Text(source.title).lineLimit(1)
                                    Spacer(minLength: 0)
                                }
                            }
                            .buttonStyle(MenuRowStyle())
                        }
                    }
                }
                .frame(maxHeight: 320)
            } else {
                Text("Procurando telas e janelas…").typo(13).foregroundStyle(Theme.muted).padding(8)
            }
        }
        .menuSurface(width: 320)
        .task { sources = await store.voice.screenSources() }
    }
}

private struct TileLabel: View {
    let text: String
    let state: VoiceParticipant?
    let small: Bool

    var body: some View {
        HStack(spacing: 6) {
            if let state {
                if state.deafened {
                    IconView(.headsetDeafen, size: small ? 14 : 16).foregroundStyle(Theme.redText)
                } else if state.muted {
                    IconView(.microphoneMute, size: small ? 14 : 16).foregroundStyle(Theme.redText)
                }
            }
            Text(text).typo(small ? 12 : 14, .semibold).lineLimit(1)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, small ? 8 : 12)
        .padding(.vertical, small ? 3 : 6)
        .background(Color.black.opacity(0.52), in: RoundedRectangle(cornerRadius: 8))
    }
}

private struct TileView: View {
    @Environment(AppStore.self) private var store
    let entry: StageEntry
    var onSelect: (() -> Void)?
    @State private var showMenu = false

    private static let smallHeight: CGFloat = 180

    var body: some View {
        let user = entry.occupant.user
        let isLocal = user.id == store.me?.id
        let speaking = entry.tile?.speaking ?? false
        GeometryReader { geometry in
            let small = geometry.size.height <= Self.smallHeight
            ZStack {
                if let camera = entry.tile?.camera {
                    Color.black
                    SwiftUIVideoView(camera, layoutMode: .fill, mirrorMode: isLocal ? .mirror : .off)
                } else {
                    (user.avatarUrl == nil ? Theme.avatarColor(for: user.id) : Theme.tileIdle)
                    AvatarView(user: user, size: min(85, geometry.size.height * 0.46))
                }
            }
            .frame(width: geometry.size.width, height: geometry.size.height)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(alignment: .bottomLeading) {
                HStack(spacing: 4) {
                    TileLabel(text: isLocal ? "\(user.name) (você)" : user.name, state: entry.occupant.state, small: small)
                    if store.voice.locallyMuted.contains(user.id) {
                        IconView(.speaker, size: 14).foregroundStyle(Theme.redText).padding(4).background(Color.black.opacity(0.52), in: RoundedRectangle(cornerRadius: 6)).help("Silenciado só para você")
                    }
                }
                .padding(small ? 4 : 12)
            }
            .overlay {
                RoundedRectangle(cornerRadius: 8).strokeBorder(Theme.green, lineWidth: speaking ? 2 : 0)
            }
            .animation(Theme.ease, value: speaking)
        }
        .contentShape(RoundedRectangle(cornerRadius: 8))
        .onTapGesture {
            if let onSelect { onSelect() } else if !isLocal { showMenu.toggle() }
        }
        .floatingMenu(isPresented: $showMenu, placement: .below(.center)) {
            ParticipantMenu(user: user, close: { showMenu = false })
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(user.name)\(speaking ? ", falando" : "")")
    }
}
