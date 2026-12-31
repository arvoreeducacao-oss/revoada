import LiveKit
import SwiftUI

struct SidebarView: View {
    @Environment(AppStore.self) private var store
    @AppStorage("parrot.sidebar.textCollapsed") private var textCollapsed = false
    @AppStorage("parrot.sidebar.voiceCollapsed") private var voiceCollapsed = false
    @State private var showGuildMenu = false

    private static let panelClearance: CGFloat = 200

    var body: some View {
        VStack(spacing: 0) {
            header
            Hairline()
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    CategoryHeader(title: "Canais de texto", collapsed: $textCollapsed).padding(.top, 8)
                    if !textCollapsed {
                        ForEach(store.textChannels) { TextChannelRow(channel: $0) }
                    }
                    CategoryHeader(title: "Canais de voz", collapsed: $voiceCollapsed).padding(.top, 16)
                    if !voiceCollapsed {
                        ForEach(store.voiceChannels) { VoiceChannelRow(channel: $0) }
                    }
                }
                .padding(.bottom, Self.panelClearance)
            }
            .scrollIndicators(.never)
        }
        .background(Theme.bgLowest)
        .overlay(alignment: .bottom) { SidebarPanels().padding(Theme.panelGap) }
    }

    private var header: some View {
        HStack(spacing: 8) {
            Button { showGuildMenu.toggle() } label: {
                HStack(spacing: 8) {
                    Image(nsImage: Theme.logo).resizable().interpolation(.high).frame(width: 20, height: 20).clipShape(RoundedRectangle(cornerRadius: 6))
                    Text("Revoada").typo(16, .semibold).foregroundStyle(Theme.textStrong)
                    IconView(showGuildMenu ? .close : .chevronDown, size: 16).foregroundStyle(Theme.icon).padding(.leading, -4)
                }
                .padding(.horizontal, 10)
                .frame(height: 32)
            }
            .buttonStyle(RowButtonStyle(selected: showGuildMenu, idle: Theme.textStrong, selectedFill: Theme.modSubtle))
            .accessibilityLabel("Menu da Revoada")
            .floatingMenu(isPresented: $showGuildMenu, placement: .below(.leading)) {
                VStack(spacing: 2) {
                    guildRow("Paleta de comandos", icon: .search, shortcut: store.shortcuts.shortcut(for: .action(.palette))) { PaletteController.shared.show() }
                    guildRow("Configurações", icon: .settings) { WindowRouter.shared.showSettings() }
                    guildRow("Atalhos", icon: .keyboard) { WindowRouter.shared.showSettings(tab: .shortcuts) }
                }
                .menuSurface(width: 260)
            }
            Spacer(minLength: 0)
            if !store.isSocketOpen {
                Text("Reconectando…").typo(12, .semibold).foregroundStyle(Theme.yellow)
            }
        }
        .padding(.leading, Chrome.shared.isFullScreen ? 10 : Theme.trafficLightInset)
        .padding(.trailing, 10)
        .frame(height: Theme.headerHeight)
    }

    private func guildRow(_ title: String, icon: Icon, shortcut: Shortcut? = nil, action: @escaping () -> Void) -> some View {
        Button {
            showGuildMenu = false
            action()
        } label: {
            HStack(spacing: 8) {
                IconView(icon, size: 18)
                Text(title)
                Spacer(minLength: 8)
                if let shortcut { KeyCaps(shortcut: shortcut, size: 11) }
            }
        }
        .buttonStyle(MenuRowStyle())
    }
}

private struct CategoryHeader: View {
    let title: String
    @Binding var collapsed: Bool
    @State private var hovering = false

    var body: some View {
        Button { withAnimation(.easeOut(duration: 0.15)) { collapsed.toggle() } } label: {
            HStack(spacing: 4) {
                Text(title).typo(14, .medium)
                IconView(.chevronDown, size: 12).rotationEffect(.degrees(collapsed ? -90 : 0))
                Spacer(minLength: 0)
            }
            .foregroundStyle(hovering ? Theme.textStrong : Theme.channels)
            .padding(.leading, 20)
            .padding(.trailing, Theme.rowInset)
            .frame(height: 24)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .accessibilityLabel("\(title), \(collapsed ? "recolhido" : "expandido")")
    }
}

private struct ChannelRowLabel<Trailing: View>: View {
    let icon: Icon
    let name: String
    let highlighted: Bool
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(spacing: Theme.rowInset) {
            IconView(icon, size: 20).foregroundStyle(highlighted ? Theme.iconStrong : Theme.channels)
            Text(name).typo(16, .medium).lineLimit(1)
            Spacer(minLength: 4)
            trailing
        }
        .padding(.horizontal, Theme.rowInset)
        .frame(minHeight: 36)
    }
}

private struct TextChannelRow: View {
    @Environment(AppStore.self) private var store
    let channel: Channel

    var body: some View {
        let unread = store.unread[channel.id] ?? 0
        let selected = store.selectedChannelId == channel.id
        Button { store.selectedChannelId = channel.id } label: {
            ChannelRowLabel(icon: .hash, name: channel.name, highlighted: selected) {
                if store.mentioned.contains(channel.id) {
                    Text("\(unread)")
                        .typo(12, .bold)
                        .monospacedDigit()
                        .foregroundStyle(.white)
                        .padding(.horizontal, 4)
                        .frame(minWidth: 16, minHeight: 16)
                        .background(Theme.red, in: Capsule())
                        .accessibilityLabel("\(unread) menções")
                }
            }
        }
        .buttonStyle(RowButtonStyle(selected: selected, idle: unread > 0 ? Theme.textStrong : Theme.channels))
        .padding(.horizontal, Theme.rowInset)
        .padding(.vertical, 1)
        .overlay(alignment: .leading) {
            if unread > 0, !selected {
                UnevenRoundedRectangle(bottomTrailingRadius: 4, topTrailingRadius: 4).fill(Theme.textStrong).frame(width: 4, height: 8)
            }
        }
    }
}

private struct VoiceChannelRow: View {
    @Environment(AppStore.self) private var store
    let channel: Channel

    var body: some View {
        let occupants = store.occupants(of: channel.id)
        let isHere = store.voice.channelId == channel.id
        let selected = store.selectedChannelId == channel.id
        VStack(alignment: .leading, spacing: 0) {
            Button {
                store.selectedChannelId = channel.id
                if !isHere { store.joinVoice(channel.id) }
            } label: {
                ChannelRowLabel(icon: .speakerHigh, name: channel.name, highlighted: selected) {
                    if let limit = channel.userLimit { UserLimitPill(count: occupants.count, limit: limit) }
                }
            }
            .buttonStyle(RowButtonStyle(selected: selected))
            .padding(.vertical, 1)
            .help(isHere ? "Você está nessa sala" : "Entrar em \(channel.name)")

            ForEach(occupants) { occupant in
                OccupantRow(occupant: occupant, speaking: isHere && store.voice.speaking.contains(occupant.id))
                    .padding(.leading, 28)
            }
        }
        .padding(.horizontal, Theme.rowInset)
    }
}

struct UserLimitPill: View {
    let count: Int
    let limit: Int

    var body: some View {
        HStack(spacing: 0) {
            Text(String(format: "%02d", count)).frame(width: 28)
            Text(String(format: "%02d", limit))
                .padding(.leading, 2)
                .padding(.trailing, 4)
                .frame(width: 22, height: 20)
                .background(Theme.modStrong, in: Slant())
        }
        .typo(12, .medium)
        .monospacedDigit()
        .foregroundStyle(count >= limit ? Theme.redText : Theme.subtle)
        .frame(height: 20)
        .background(Theme.bgLow)
        .clipShape(Capsule())
        .overlay(Capsule().strokeBorder(Theme.borderNormal, lineWidth: 1))
        .accessibilityElement()
        .accessibilityLabel("\(count) de \(limit) pessoas")
    }

    private struct Slant: Shape {
        func path(in rect: CGRect) -> Path {
            var path = Path()
            path.move(to: CGPoint(x: rect.minX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
            path.addLine(to: CGPoint(x: rect.minX - 6, y: rect.maxY))
            path.closeSubpath()
            return path
        }
    }
}

struct OccupantRow: View {
    @Environment(AppStore.self) private var store
    let occupant: VoiceOccupant
    let speaking: Bool
    var avatarSize: CGFloat = 24
    @State private var showMenu = false

    var body: some View {
        Button { if occupant.id != store.me?.id { showMenu.toggle() } } label: {
            HStack(spacing: 8) {
                AvatarView(user: occupant.user, size: avatarSize, speaking: speaking)
                Text(occupant.user.name).typo(14, .medium).lineLimit(1)
                Spacer(minLength: 2)
                HStack(spacing: 4) {
                    if occupant.state.screen { IconView(.screenshare, size: 16).help("Compartilhando a tela") }
                    if occupant.state.camera { IconView(.camera, size: 16).help("Câmera ligada") }
                    if occupant.state.deafened {
                        IconView(.headsetDeafen, size: 16).foregroundStyle(Theme.redText).help("Ensurdecido")
                    } else if occupant.state.muted {
                        IconView(.microphoneMute, size: 16).foregroundStyle(Theme.redText).help("Microfone desligado")
                    }
                }
            }
            .padding(.horizontal, Theme.rowInset)
            .padding(.vertical, 4)
        }
        .buttonStyle(RowButtonStyle(selected: showMenu, idle: speaking ? Theme.textStrong : Theme.channels, selectedFill: Theme.hover))
        .floatingMenu(isPresented: $showMenu, placement: .below(.leading)) {
            ParticipantMenu(user: occupant.user, close: { showMenu = false })
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(occupant.user.name)\(speaking ? ", falando" : "")")
    }
}

struct ParticipantMenu: View {
    @Environment(AppStore.self) private var store
    let user: User
    let close: () -> Void

    var body: some View {
        let muted = store.voice.locallyMuted.contains(user.id)
        VStack(alignment: .leading, spacing: 2) {
            MenuTitle("Volume de \(user.name)")
            HStack(spacing: 10) {
                LevelSlider(value: Binding(get: { Double(store.voice.volume(for: user.id)) }, set: { store.voice.setVolume(Int($0), for: user.id) }), range: 0 ... 200, fill: Theme.green, label: "Volume de \(user.name)")
                Text("\(store.voice.volume(for: user.id))%").typo(12).monospacedDigit().foregroundStyle(Theme.muted).frame(width: 40, alignment: .trailing)
            }
            .padding(.horizontal, 8)
            .padding(.bottom, 4)
            Button { store.voice.setLocallyMuted(!muted, identity: user.id) } label: {
                HStack {
                    Text("Silenciar só para mim")
                    Spacer()
                    if muted { IconView(.check, size: 16).foregroundStyle(Theme.textBrand) }
                }
            }
            .buttonStyle(MenuRowStyle())
            if store.voice.channelId != nil, store.voiceChannelId(of: user.id) == store.voice.channelId {
                Button {
                    close()
                    store.poke(user)
                } label: {
                    Text("Cutucar \(user.name)")
                }
                .buttonStyle(MenuRowStyle())
            }
        }
        .menuSurface(width: 260)
    }
}

private struct SidebarPanels: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        VStack(spacing: 0) {
            if store.voice.isConnected || store.voice.connectingChannelId != nil {
                VoiceStatusPanel()
                Hairline(color: Theme.borderMuted)
            }
            UserPanel()
        }
        .background(Theme.bgLow, in: RoundedRectangle(cornerRadius: 8))
        .hairline(Theme.borderMuted, radius: 8)
        .shadow(color: .black.opacity(0.14), radius: 2, y: 1)
    }
}

private struct VoiceStatusPanel: View {
    @Environment(AppStore.self) private var store
    @State private var showScreens = false

    var body: some View {
        let pending = store.voice.connectingChannelId != nil || store.voice.isReconnecting
        VStack(spacing: 12) {
            HStack(spacing: 8) {
                IconView(.ping, size: 20)
                    .foregroundStyle(pending ? Theme.yellow : Theme.greenText)
                    .frame(width: 32, height: 32)
                    .background(pending ? Theme.yellowGlow : Theme.greenGlow, in: RoundedRectangle(cornerRadius: 8))
                    .hairline(Theme.borderMuted, radius: 8)
                Button { store.selectedChannelId = store.voice.connectingChannelId ?? store.voice.channelId } label: {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(title).typo(14, .semibold).foregroundStyle(pending ? Theme.yellow : Theme.greenText).lineLimit(1)
                        Text("\(roomName) / Revoada").typo(12).foregroundStyle(Theme.muted).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .help("Ir para a sala")
                Button { store.leaveVoice() } label: { IconView(.disconnect, size: 20) }
                    .buttonStyle(IconButtonStyle())
                    .help("Desconectar da sala")
                    .accessibilityLabel("Desconectar da sala")
            }
            .frame(height: 32)
            if store.voice.isConnected {
                HStack(spacing: 8) {
                    action(.camera, label: store.voice.cameraEnabled ? "Desligar câmera" : "Ligar câmera", on: store.voice.cameraEnabled) { Task { await store.voice.toggleCamera() } }
                    action(.screenshare, label: store.voice.screenEnabled ? "Parar de compartilhar" : "Compartilhar tela", on: store.voice.screenEnabled) {
                        if store.voice.screenEnabled { Task { await store.voice.stopScreenShare() } } else { showScreens.toggle() }
                    }
                    .floatingMenu(isPresented: $showScreens, placement: .above(.leading)) {
                        ScreenPicker(close: { showScreens = false })
                    }
                    action(.music, label: "Soundboard", on: Chrome.shared.soundboardOpen) { Chrome.shared.soundboardOpen.toggle() }
                }
            }
        }
        .padding(14)
    }

    private var title: String {
        if store.voice.connectingChannelId != nil { return "Conectando…" }
        return store.voice.isReconnecting ? "Reconectando…" : "Voz conectada"
    }

    private var roomName: String {
        (store.voice.connectingChannelId ?? store.voice.channelId).flatMap(store.channel(id:))?.name ?? ""
    }

    private func action(_ icon: Icon, label: String, on: Bool, perform: @escaping () -> Void) -> some View {
        Button(action: perform) { IconView(icon, size: 20) }
            .buttonStyle(VoiceActionStyle(on: on))
            .help(label)
            .accessibilityLabel(label)
    }
}

private struct VoiceActionStyle: ButtonStyle {
    let on: Bool

    func makeBody(configuration: Configuration) -> some View {
        Surface(on: on, configuration: configuration)
    }

    private struct Surface: View {
        let on: Bool
        let configuration: Configuration
        @State private var hovering = false

        var body: some View {
            configuration.label
                .foregroundStyle(on ? Theme.greenOn : Theme.textStrong)
                .frame(maxWidth: .infinity, minHeight: 32)
                .background(on ? (hovering ? Theme.greenGlowHover : Theme.greenGlow) : (hovering ? Theme.modNormal : Theme.modSubtle), in: RoundedRectangle(cornerRadius: 8))
                .contentShape(RoundedRectangle(cornerRadius: 8))
                .onHover { hovering = $0 }
        }
    }
}

private struct UserPanel: View {
    @Environment(AppStore.self) private var store
    @State private var showMenu = false
    @State private var showInputs = false
    @State private var showOutputs = false

    var body: some View {
        HStack(spacing: 8) {
            Button { showMenu.toggle() } label: {
                HStack(spacing: 8) {
                    PresenceAvatar(user: store.me, size: 32, ring: Theme.bgLow, speaking: store.voice.isSpeaking)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(store.me?.name ?? "").typo(14, .medium).foregroundStyle(Theme.textStrong).lineLimit(1)
                        HStack(spacing: 4) {
                            if store.voice.isConnected { IconView(.speakerHigh, size: 14).foregroundStyle(Theme.greenText) }
                            Text(statusLine).typo(12, .medium).foregroundStyle(Theme.subtle).lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 6)
                .padding(.vertical, 5)
            }
            .buttonStyle(RowButtonStyle(selected: showMenu, idle: Theme.textStrong, radius: 4, hoverFill: Theme.modNormal, selectedFill: Theme.modNormal))
            .padding(.leading, -6)
            .help("Status e perfil")
            .accessibilityLabel("Status e perfil")
            .floatingMenu(isPresented: $showMenu, placement: .above(.leading)) {
                UserMenu(close: { showMenu = false })
            }

            DevicePair(icon: store.voice.micMuted ? .microphoneMute : .microphone, off: store.voice.micMuted, label: store.voice.micMuted ? "Ativar microfone" : "Silenciar", caretLabel: "Escolher microfone", open: $showInputs) {
                store.voice.toggleMute()
            }
            .floatingMenu(isPresented: $showInputs, placement: .above(.center)) {
                DeviceMenu(kind: .input, close: { showInputs = false })
            }
            DevicePair(icon: store.voice.deafened ? .headsetDeafen : .headset, off: store.voice.deafened, label: store.voice.deafened ? "Voltar a ouvir" : "Ensurdecer", caretLabel: "Escolher saída de áudio", open: $showOutputs) {
                store.voice.toggleDeafen()
            }
            .floatingMenu(isPresented: $showOutputs, placement: .above(.center)) {
                DeviceMenu(kind: .output, close: { showOutputs = false })
            }
            Button { WindowRouter.shared.showSettings() } label: { IconView(.settings, size: 20) }
                .buttonStyle(IconButtonStyle())
                .help("Configurações")
                .accessibilityLabel("Configurações")
        }
        .padding(.horizontal, 14)
        .frame(height: 56)
    }

    private var statusLine: String {
        if store.voice.isConnected { return "Em voz" }
        guard let me = store.me else { return "" }
        return me.statusText.isEmpty ? me.status.label : me.statusText
    }
}

private struct DevicePair: View {
    let icon: Icon
    let off: Bool
    let label: String
    let caretLabel: String
    @Binding var open: Bool
    let action: () -> Void
    @State private var hovering = false
    @State private var caretHovering = false

    var body: some View {
        HStack(spacing: 0) {
            Button(action: action) {
                IconView(icon, size: 20).frame(width: 32, height: 32).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .help(label)
            .accessibilityLabel(label)
            Button { open.toggle() } label: {
                IconView(.chevronDown, size: 12)
                    .frame(width: 16, height: 32)
                    .background(caretHovering || open ? Theme.modNormal : .clear)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .onHover { caretHovering = $0 }
            .help(caretLabel)
            .accessibilityLabel(caretLabel)
        }
        .foregroundStyle(off ? Theme.red : hovering ? Theme.iconStrong : Theme.icon)
        .background(off ? (hovering ? Theme.redGlowHover : Theme.redGlow) : (hovering ? Theme.modSubtle : .clear))
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .onHover { hovering = $0 }
    }
}

struct DeviceMenu: View {
    enum Kind { case input, output }

    @Environment(AppStore.self) private var store
    let kind: Kind
    let close: () -> Void

    var body: some View {
        let devices = kind == .input ? store.voice.inputDevices : store.voice.outputDevices
        let current = kind == .input ? store.voice.inputDeviceId : store.voice.outputDeviceId
        VStack(alignment: .leading, spacing: 2) {
            MenuTitle(kind == .input ? "Microfone" : "Saída de áudio")
            if devices.isEmpty {
                Text("Nenhum dispositivo encontrado.").typo(13).foregroundStyle(Theme.muted).padding(8)
            }
            ForEach(devices) { device in
                let chosen = device.deviceId == current || (current.isEmpty && device.isDefault)
                Button {
                    close()
                    if kind == .input { store.voice.selectInput(device.deviceId) } else { store.voice.selectOutput(device.deviceId) }
                } label: {
                    HStack(spacing: 8) {
                        Circle()
                            .strokeBorder(chosen ? Theme.accent : Theme.borderStrong, lineWidth: chosen ? 5 : 1.5)
                            .frame(width: 16, height: 16)
                        Text(device.isDefault ? "Padrão do sistema (\(device.name))" : device.name).lineLimit(1)
                        Spacer(minLength: 0)
                    }
                }
                .buttonStyle(MenuRowStyle())
            }
        }
        .menuSurface(width: 300)
        .onAppear { store.voice.loadDevices() }
    }
}

private struct UserMenu: View {
    @Environment(AppStore.self) private var store
    let close: () -> Void
    @State private var statusText = ""

    private static let statusTextLimit = 60
    private static let hints: [PresenceStatus: String] = [
        .idle: "Você está por aí, mas não na frente da tela.",
        .dnd: "Sem menções e lembretes. Cutucadas e os sons da chamada continuam.",
        .invisible: "Você aparece offline, mas usa a Revoada normal.",
    ]

    var body: some View {
        let saved = store.me?.statusText ?? ""
        let draft = statusText.trimmingCharacters(in: .whitespaces)
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) {
                PresenceAvatar(user: store.me, size: 44, ring: Theme.surfaceHigher)
                VStack(alignment: .leading, spacing: 1) {
                    Text(store.me?.name ?? "").typo(15, .semibold).foregroundStyle(Theme.textStrong).lineLimit(1)
                    Text(store.me?.email ?? "").typo(12).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(8)

            section {
                Text("STATUS PERSONALIZADO").typo(11, .bold).foregroundStyle(Theme.muted).padding(.horizontal, 4)
                HStack(spacing: 6) {
                    InputField(placeholder: "O que você está fazendo?", text: $statusText, fontSize: 14, height: 34) { save(draft) }
                    if draft != saved {
                        Button("Salvar") { save(draft) }.buttonStyle(SolidButtonStyle(kind: .primary, height: 34, fontSize: 13))
                    } else if !saved.isEmpty {
                        Button("Limpar") {
                            statusText = ""
                            save("")
                        }
                        .buttonStyle(SolidButtonStyle(height: 34, fontSize: 13))
                    }
                }
            }

            section {
                ForEach(PresenceStatus.allCases, id: \.self) { status in
                    Button { store.setStatus(status) } label: {
                        HStack(spacing: 10) {
                            PresenceBadge(status: status, online: true, ring: Theme.surfaceHigher)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(status.label).typo(14, .medium)
                                if let hint = Self.hints[status] { Text(hint).typo(12).foregroundStyle(Theme.muted) }
                            }
                            Spacer(minLength: 8)
                            if store.me?.status == status { Circle().fill(Theme.accent).frame(width: 8, height: 8) }
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 7)
                    }
                    .buttonStyle(RowButtonStyle(idle: store.me?.status == status ? Theme.textStrong : Theme.text, radius: 4, hoverFill: Theme.modNormal))
                }
            }
        }
        .menuSurface(width: 340)
        .onAppear { statusText = store.me?.statusText ?? "" }
        .onChange(of: statusText) { _, next in
            if next.count > Self.statusTextLimit { statusText = String(next.prefix(Self.statusTextLimit)) }
        }
    }

    private func section(@ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Hairline(color: Theme.modNormal)
            content().padding(.top, 2)
        }
        .padding(.horizontal, 4)
        .padding(.bottom, 4)
    }

    private func save(_ text: String) {
        guard text != store.me?.statusText else { return }
        store.setStatusText(text)
    }
}
