import SwiftUI

struct MenuBarPanel: View {
    @Environment(AppStore.self) private var store
    let dismiss: () -> Void
    @State private var showSounds = false

    private static let roomRowHeight: CGFloat = 38
    private static let roomListMaxHeight: CGFloat = 266

    var body: some View {
        VStack(spacing: 0) {
            if store.phase == .ready {
                if store.voice.isConnected, let room = store.currentVoiceChannel {
                    currentRoom(room)
                    Hairline()
                }
                rooms
            } else {
                signedOut
            }
            Hairline()
            footer
        }
        .frame(width: 340)
        .background(Theme.bgLowest.scaleEffect(1.5))
        .floatingMenuHost()
        .preferredColorScheme(.dark)
    }

    private func currentRoom(_ room: Channel) -> some View {
        let occupants = store.occupants(of: room.id)
        let pending = store.voice.isReconnecting
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                IconView(.ping, size: 20)
                    .foregroundStyle(pending ? Theme.yellow : Theme.greenText)
                    .frame(width: 32, height: 32)
                    .background(pending ? Theme.yellowGlow : Theme.greenGlow, in: RoundedRectangle(cornerRadius: 8))
                    .hairline(Theme.borderMuted, radius: 8)
                VStack(alignment: .leading, spacing: 0) {
                    Text(pending ? "Reconectando…" : "Voz conectada").typo(14, .semibold).foregroundStyle(pending ? Theme.yellow : Theme.greenText)
                    Text("\(room.name) / Revoada").typo(12).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
                Text(occupants.count == 1 ? "1 pessoa" : "\(occupants.count) pessoas").typo(12).foregroundStyle(Theme.channels)
            }
            VStack(spacing: 0) {
                ForEach(occupants) { occupant in
                    OccupantRow(occupant: occupant, speaking: store.voice.speaking.contains(occupant.id))
                }
            }
            .padding(.horizontal, -Theme.rowInset)
            HStack(spacing: 10) {
                ControlGroup {
                    ControlButton(icon: store.voice.micMuted ? .microphoneMute : .microphone, label: store.voice.micMuted ? "Ativar microfone" : "Silenciar", tone: store.voice.micMuted ? .off : .normal) { store.voice.toggleMute() }
                    ControlButton(icon: store.voice.deafened ? .headsetDeafen : .headset, label: store.voice.deafened ? "Voltar a ouvir" : "Ensurdecer", tone: store.voice.deafened ? .off : .normal) { store.voice.toggleDeafen() }
                    ControlButton(icon: .music, label: showSounds ? "Fechar soundboard" : "Abrir soundboard", tone: showSounds ? .on : .normal) { showSounds.toggle() }
                }
                Spacer(minLength: 0)
                Button { store.leaveVoice() } label: { IconView(.disconnect, size: 24) }
                    .buttonStyle(LeaveButtonStyle())
                    .help("Desconectar da sala")
                    .accessibilityLabel("Desconectar da sala")
            }
            if showSounds {
                SoundboardView(compact: true).frame(maxHeight: 260).fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
    }

    private var rooms: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Canais de voz").typo(14, .medium).foregroundStyle(Theme.channels).padding(.leading, 20).frame(height: 24)
            ScrollView {
                VStack(spacing: 2) {
                    ForEach(store.voiceChannels) { PanelRoomRow(channel: $0) }
                }
                .padding(.horizontal, Theme.rowInset)
            }
            .frame(height: min(CGFloat(store.voiceChannels.count) * Self.roomRowHeight, Self.roomListMaxHeight))
        }
        .padding(.vertical, 10)
    }

    private var signedOut: some View {
        VStack(spacing: 12) {
            Image(nsImage: Theme.logo).resizable().interpolation(.high).frame(width: 48, height: 48)
            Text(store.phase == .connecting ? "Conectando…" : "Entre para ver as salas").typo(14).foregroundStyle(Theme.muted)
            Button("Abrir a Revoada", action: openMain).buttonStyle(SolidButtonStyle(kind: .primary))
        }
        .padding(24)
        .frame(maxWidth: .infinity)
    }

    private var footer: some View {
        HStack(spacing: 4) {
            Button(action: openMain) {
                HStack(spacing: 8) {
                    IconView(.appWindow, size: 18)
                    Text("Abrir a Revoada").typo(14, .medium)
                }
                .padding(.horizontal, 10)
                .frame(height: 32)
            }
            .buttonStyle(RowButtonStyle(idle: Theme.text))
            Spacer(minLength: 0)
            Button {
                dismiss()
                PaletteController.shared.show()
            } label: { IconView(.search, size: 18) }
                .buttonStyle(IconButtonStyle())
                .help("Paleta de comandos\(store.shortcuts.shortcut(for: .action(.palette)).map { " (\($0.display))" } ?? "")")
                .accessibilityLabel("Abrir a paleta de comandos")
            Button {
                dismiss()
                WindowRouter.shared.showSettings()
            } label: { IconView(.settings, size: 18) }
                .buttonStyle(IconButtonStyle())
                .help("Configurações")
                .accessibilityLabel("Configurações")
            Button { NSApp.terminate(nil) } label: { IconView(.power, size: 18) }
                .buttonStyle(IconButtonStyle())
                .help("Encerrar a Revoada")
                .accessibilityLabel("Encerrar a Revoada")
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
    }

    private func openMain() {
        dismiss()
        WindowRouter.shared.showMain()
    }
}

private struct PanelRoomRow: View {
    @Environment(AppStore.self) private var store
    let channel: Channel
    @State private var hovering = false

    var body: some View {
        let occupants = store.occupants(of: channel.id)
        let isHere = store.voice.channelId == channel.id
        let isFull = channel.userLimit.map { occupants.count >= $0 } ?? false
        Button {
            if !isHere { store.joinVoice(channel.id) }
        } label: {
            HStack(spacing: Theme.rowInset) {
                IconView(.speakerHigh, size: 20).foregroundStyle(isHere ? Theme.greenText : Theme.channels)
                Text(channel.name).typo(16, .medium).lineLimit(1)
                Spacer(minLength: 4)
                HStack(spacing: -6) {
                    ForEach(occupants.prefix(5)) { occupant in
                        AvatarView(user: occupant.user, size: 20).padding(1.5).background(Theme.bgLowest, in: Circle())
                    }
                }
                if occupants.count > 5 { Text("+\(occupants.count - 5)").typo(12).foregroundStyle(Theme.muted) }
                if store.voice.connectingChannelId == channel.id {
                    ProgressView().controlSize(.mini)
                } else if isHere {
                    Text("aqui").typo(12, .semibold).foregroundStyle(Theme.greenText)
                } else if isFull {
                    Text("cheia").typo(12, .semibold).foregroundStyle(Theme.redText)
                } else if hovering {
                    Text("Entrar").typo(12, .semibold).foregroundStyle(Theme.textBrand)
                }
            }
            .padding(.horizontal, Theme.rowInset)
            .frame(height: 36)
        }
        .buttonStyle(RowButtonStyle(selected: isHere))
        .onHover { hovering = $0 }
        .accessibilityLabel("\(channel.name), \(occupants.count) pessoas\(isHere ? ", você está aqui" : "")")
    }
}
