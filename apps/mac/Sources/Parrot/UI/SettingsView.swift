import LiveKit
import ServiceManagement
import SwiftUI

enum SettingsTab: String, CaseIterable, Identifiable {
    case account, voice, shortcuts, soundboard, app

    var id: String { rawValue }

    var title: String {
        switch self {
        case .account: "Minha conta"
        case .voice: "Voz e vídeo"
        case .shortcuts: "Atalhos"
        case .soundboard: "Soundboard"
        case .app: "Aplicativo"
        }
    }

    var icon: Icon {
        switch self {
        case .account: .person
        case .voice: .microphone
        case .shortcuts: .keyboard
        case .soundboard: .music
        case .app: .settings
        }
    }
}

struct SettingsOverlay: View {
    var body: some View {
        ZStack {
            Color.black.opacity(0.45)
                .contentShape(Rectangle())
                .onTapGesture { Chrome.shared.settingsOpen = false }
            SettingsView()
                .frame(maxWidth: 1100)
                .padding(.horizontal, 24)
                .padding(.bottom, 24)
                .padding(.top, 36)
        }
        .transition(.opacity)
    }
}

struct SettingsView: View {
    @Environment(AppStore.self) private var store

    private static let experience: [SettingsTab] = [.voice, .shortcuts, .soundboard, .app]

    var body: some View {
        let tab = Chrome.shared.settingsTab
        HStack(spacing: 0) {
            sidebar(tab)
            Hairline(color: Theme.borderMuted, vertical: true)
            VStack(spacing: 0) {
                HStack {
                    Text(tab.title).typo(16, .medium).foregroundStyle(Theme.text)
                    Spacer()
                    Button { Chrome.shared.settingsOpen = false } label: { IconView(.close, size: 20) }
                        .buttonStyle(IconButtonStyle())
                        .keyboardShortcut(.cancelAction)
                        .help("Fechar")
                        .accessibilityLabel("Fechar configurações")
                }
                .padding(.leading, 16)
                .padding(.trailing, 8)
                .frame(height: 48)
                Hairline(color: Theme.borderMuted)
                ScrollView {
                    VStack(alignment: .leading, spacing: 28) {
                        switch tab {
                        case .account: AccountSettings()
                        case .voice: VoiceSettings()
                        case .shortcuts: ShortcutSettings()
                        case .soundboard: SoundboardSettings()
                        case .app: AppSettings()
                        }
                    }
                    .frame(maxWidth: 728, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.top, 40)
                    .padding(.bottom, 64)
                    .frame(maxWidth: .infinity)
                }
            }
            .background(Theme.bgLow)
        }
        .background(Theme.bgLower)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .hairline(radius: 12)
        .elevated()
        .floatingMenuHost()
    }

    private func sidebar(_ tab: SettingsTab) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { Chrome.shared.settingsTab = .account } label: {
                HStack(spacing: 12) {
                    AvatarView(user: store.me, size: 48)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(store.me?.name ?? "Revoada").typo(16, .semibold).foregroundStyle(Theme.textStrong).lineLimit(1)
                        Text("Minha conta").typo(12).foregroundStyle(Theme.muted)
                    }
                    Spacer(minLength: 0)
                }
                .padding(10)
            }
            .buttonStyle(RowButtonStyle(selected: tab == .account, hoverFill: Theme.modMuted, selectedFill: Theme.modNormal))

            VStack(alignment: .leading, spacing: 4) {
                item(.account, current: tab)
                Hairline().padding(.vertical, 6)
                Text("Experiência").typo(14, .medium).foregroundStyle(Theme.muted).padding(.horizontal, 8).padding(.top, 2).padding(.bottom, 4)
                ForEach(Self.experience) { item($0, current: tab) }
                Hairline().padding(.vertical, 6)
                Button { store.logout() } label: {
                    HStack(spacing: 10) {
                        IconView(.logout, size: 20)
                        Text("Sair da conta").typo(16, .medium)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(Theme.redText)
                    .padding(10)
                }
                .buttonStyle(RowButtonStyle(idle: Theme.redText, hoverFill: Theme.dangerHover))
            }
            Spacer(minLength: 0)
        }
        .padding(.leading, 16)
        .padding(.trailing, 16)
        .padding(.top, 16)
        .frame(width: 253)
    }

    private func item(_ tab: SettingsTab, current: SettingsTab) -> some View {
        Button { Chrome.shared.settingsTab = tab } label: {
            HStack(spacing: 10) {
                IconView(tab.icon, size: 20)
                Text(tab.title).typo(16, .medium)
                Spacer(minLength: 0)
            }
            .padding(10)
        }
        .buttonStyle(RowButtonStyle(selected: tab == current, idle: Theme.muted, hoverFill: Theme.modMuted, selectedFill: Theme.modNormal))
    }
}

private struct SettingsSection<Content: View>: View {
    let title: String
    var hint: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).typo(16, .medium).foregroundStyle(Theme.textStrong)
                if let hint { Text(hint).typo(13).foregroundStyle(Theme.muted).fixedSize(horizontal: false, vertical: true) }
            }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct AccountSettings: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        if let me = store.me {
            HStack(spacing: 16) {
                AvatarView(user: me, size: 80)
                VStack(alignment: .leading, spacing: 2) {
                    Text(me.name).typo(20, .semibold).foregroundStyle(Theme.textStrong)
                    Text(me.email).typo(13).foregroundStyle(Theme.muted).textSelection(.enabled)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .frame(maxWidth: 520)
            .background(Theme.bgLowest, in: RoundedRectangle(cornerRadius: 8))
            .hairline(radius: 8)

            SettingsSection(title: "Status") {
                SelectField(options: PresenceStatus.allCases.map { SelectOption(value: $0, title: $0.label) }, selection: me.status, onSelect: store.setStatus)
                    .frame(maxWidth: 420)
            }
        }
        SettingsSection(title: "Servidor") {
            Text(store.api.serverURL.absoluteString).typo(14).foregroundStyle(Theme.muted).textSelection(.enabled)
        }
        SettingsSection(title: "Sessão", hint: "Sair apaga o login deste Mac. As salas e as mensagens continuam no servidor.") {
            Button("Sair da conta") { store.logout() }.buttonStyle(SolidButtonStyle(kind: .danger))
        }
    }
}

private struct VoiceSettings: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        @Bindable var voice = store.voice
        SettingsSection(title: "Microfone") {
            SelectField(options: voice.inputDevices.map(option), selection: voice.inputDeviceId, onSelect: voice.selectInput, placeholder: "Padrão do sistema")
                .frame(maxWidth: 420)
        }
        SettingsSection(title: "Saída de áudio") {
            SelectField(options: voice.outputDevices.map(option), selection: voice.outputDeviceId, onSelect: voice.selectOutput, placeholder: "Padrão do sistema")
                .frame(maxWidth: 420)
        }
        SettingsSection(title: "Ditado") {
            Toggle(isOn: $voice.dictationEnabled) {
                SwitchLabel(title: "Silenciar o microfone enquanto o Wispr Flow dita", hint: "O microfone reabre sozinho quando o ditado acaba.")
            }
            .toggleStyle(SwitchToggleStyle())
        }
        .onAppear { voice.loadDevices() }
    }

    private func option(_ device: AudioDevice) -> SelectOption<String> {
        SelectOption(value: device.deviceId, title: device.isDefault ? "Padrão do sistema (\(device.name))" : device.name)
    }
}

private struct SoundboardSettings: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        @Bindable var board = store.soundboard
        SettingsSection(title: "Volume do soundboard", hint: "Só muda o que você ouve. Quem está na sala continua ouvindo no volume de cada um.") {
            HStack(spacing: 12) {
                LevelSlider(value: Binding(get: { Double(board.listenVolume) }, set: { board.listenVolume = Int($0) }), fill: Theme.green, label: "Volume do soundboard")
                    .frame(maxWidth: 320)
                    .opacity(board.listenMuted ? 0.4 : 1)
                Text("\(board.listenVolume)%").typo(14).monospacedDigit().foregroundStyle(Theme.muted)
            }
            Toggle(isOn: $board.listenMuted) {
                SwitchLabel(title: "Silenciar o soundboard só para mim")
            }
            .toggleStyle(SwitchToggleStyle())
        }
    }
}

private struct AppSettings: View {
    @State private var launchAtLogin = SMAppService.mainApp.status == .enabled
    @State private var uiSounds = UISounds.shared.isEnabled

    var body: some View {
        SettingsSection(title: "Inicialização") {
            Toggle(isOn: $launchAtLogin) {
                SwitchLabel(title: "Abrir a Revoada ao iniciar o Mac", hint: "A Revoada fica na barra de menus, pronta para os atalhos.")
            }
            .toggleStyle(SwitchToggleStyle())
            .onChange(of: launchAtLogin) { _, enabled in
                do {
                    if enabled { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
                } catch {
                    launchAtLogin = SMAppService.mainApp.status == .enabled
                }
            }
        }
        SettingsSection(title: "Sons") {
            Toggle(isOn: $uiSounds) {
                SwitchLabel(title: "Tocar sons de entrar, sair e silenciar")
            }
            .toggleStyle(SwitchToggleStyle())
            .onChange(of: uiSounds) { _, enabled in UISounds.shared.isEnabled = enabled }
        }
    }
}

private struct ShortcutSettings: View {
    @Environment(AppStore.self) private var store
    @State private var query = ""

    var body: some View {
        SettingsSection(title: "Atalhos globais", hint: "Valem em qualquer app, com a Revoada em segundo plano. Para gravar, clique e aperte a combinação; Esc cancela e Delete remove.") {
            VStack(spacing: 8) {
                ForEach(ShortcutAction.allCases) { action in
                    KeybindRow(target: .action(action)) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(action.label).typo(15).foregroundStyle(Theme.text)
                            if let hint = action.hint { Text(hint).typo(12).foregroundStyle(Theme.muted) }
                        }
                    }
                }
            }
            Button("Restaurar teclas de fábrica") { store.shortcuts.restoreFactory() }.buttonStyle(SolidButtonStyle())
        }
        SettingsSection(title: "Sons do soundboard", hint: "Cada som pode ganhar uma tecla. Em sala, o som toca para todo mundo.") {
            InputField(placeholder: "Buscar som", text: $query, icon: .search).frame(maxWidth: 520)
            if sounds.isEmpty {
                Text(store.soundboard.sounds.isEmpty ? "Os sons aparecem aqui depois que você entra." : "Nenhum som com esse nome.").typo(14).foregroundStyle(Theme.muted)
            }
            VStack(spacing: 8) {
                ForEach(sounds) { sound in
                    KeybindRow(target: .sound(sound.id)) {
                        HStack(spacing: 8) {
                            Text(sound.emoji).font(.system(size: 18))
                            Text(sound.name).typo(15).foregroundStyle(Theme.text).lineLimit(1)
                        }
                    }
                }
            }
        }
    }

    private var sounds: [Sound] {
        let board = store.soundboard
        let bound = Set(store.shortcuts.bindings.keys)
        let needle = query.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
        return board.ordered
            .filter { needle.isEmpty || $0.name.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).contains(needle) }
            .sorted { left, right in
                let leftBound = bound.contains(ShortcutTarget.sound(left.id).key)
                let rightBound = bound.contains(ShortcutTarget.sound(right.id).key)
                return leftBound && !rightBound
            }
    }
}

private struct KeybindRow<Label: View>: View {
    let target: ShortcutTarget
    @ViewBuilder let label: Label

    var body: some View {
        HStack(spacing: 12) {
            label
            Spacer(minLength: 12)
            ShortcutRecorder(target: target)
        }
        .frame(maxWidth: 640, minHeight: 38)
    }
}
