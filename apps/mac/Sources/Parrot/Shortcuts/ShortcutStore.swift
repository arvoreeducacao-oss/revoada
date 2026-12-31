import Carbon.HIToolbox
import Foundation
import Observation

enum ShortcutAction: String, CaseIterable, Identifiable {
    case toggleMute, toggleDeafen, pushToTalk, pushToMute, leaveVoice, rejoinLastRoom, palette, toggleWindow, toggleCamera, stopSounds

    var id: String { rawValue }

    var label: String {
        switch self {
        case .toggleMute: "Silenciar ou ativar o microfone"
        case .toggleDeafen: "Ensurdecer ou voltar a ouvir"
        case .pushToTalk: "Segurar para falar"
        case .pushToMute: "Segurar para silenciar"
        case .leaveVoice: "Sair da sala de voz"
        case .rejoinLastRoom: "Voltar para a última sala"
        case .palette: "Abrir a paleta de comandos"
        case .toggleWindow: "Mostrar ou esconder a Revoada"
        case .toggleCamera: "Ligar ou desligar a câmera"
        case .stopSounds: "Parar todos os sons"
        }
    }

    var hint: String? {
        switch self {
        case .pushToTalk: "O microfone abre enquanto a tecla está apertada e fecha quando você solta."
        case .pushToMute: "O microfone fecha enquanto a tecla está apertada e reabre quando você solta."
        case .palette: "Busca salas, pessoas, sons e ações de qualquer app."
        default: nil
        }
    }

    var factoryShortcut: Shortcut? {
        switch self {
        case .toggleMute: Shortcut(kVK_ANSI_M, controlKey, optionKey)
        case .toggleDeafen: Shortcut(kVK_ANSI_D, controlKey, optionKey)
        case .pushToTalk: Shortcut(kVK_Space, controlKey, optionKey)
        case .leaveVoice: Shortcut(kVK_ANSI_L, controlKey, optionKey)
        case .rejoinLastRoom: Shortcut(kVK_ANSI_J, controlKey, optionKey)
        case .palette: Shortcut(kVK_ANSI_P, controlKey, optionKey)
        case .pushToMute, .toggleWindow, .toggleCamera, .stopSounds: nil
        }
    }
}

enum ShortcutTarget: Hashable {
    case action(ShortcutAction)
    case sound(String)

    private static let soundPrefix = "sound:"

    init?(key: String) {
        if key.hasPrefix(Self.soundPrefix) {
            self = .sound(String(key.dropFirst(Self.soundPrefix.count)))
        } else if let action = ShortcutAction(rawValue: key) {
            self = .action(action)
        } else {
            return nil
        }
    }

    var key: String {
        switch self {
        case let .action(action): action.rawValue
        case let .sound(id): Self.soundPrefix + id
        }
    }
}

@MainActor
@Observable
final class ShortcutStore {
    private(set) var bindings: [String: Shortcut] = [:]
    private(set) var failed: Set<String> = []

    @ObservationIgnored var onTrigger: ((ShortcutTarget, Bool) -> Void)?
    @ObservationIgnored private let defaults: UserDefaults
    private static let storageKey = "parrot.shortcuts"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        if let data = defaults.data(forKey: Self.storageKey), let saved = try? JSONDecoder().decode([String: Shortcut].self, from: data) {
            bindings = saved
        } else {
            bindings = Self.factoryBindings
            persist()
        }
    }

    static var factoryBindings: [String: Shortcut] {
        Dictionary(uniqueKeysWithValues: ShortcutAction.allCases.compactMap { action in action.factoryShortcut.map { (action.rawValue, $0) } })
    }

    func shortcut(for target: ShortcutTarget) -> Shortcut? { bindings[target.key] }

    func set(_ shortcut: Shortcut?, for target: ShortcutTarget) {
        if let shortcut {
            for (key, existing) in bindings where existing == shortcut && key != target.key {
                bindings[key] = nil
            }
        }
        bindings[target.key] = shortcut
        persist()
        apply()
    }

    func restoreFactory() {
        let sounds = bindings.filter { ShortcutTarget(key: $0.key).map { if case .sound = $0 { true } else { false } } ?? false }
        let taken = Set(Self.factoryBindings.values)
        bindings = Self.factoryBindings.merging(sounds.filter { !taken.contains($0.value) }) { factory, _ in factory }
        persist()
        apply()
    }

    func forgetSounds(except ids: Set<String>) {
        let stale = bindings.keys.filter { key in
            guard case let .sound(id)? = ShortcutTarget(key: key) else { return false }
            return !ids.contains(id)
        }
        guard !stale.isEmpty else { return }
        stale.forEach { bindings[$0] = nil }
        persist()
        apply()
    }

    func apply() {
        HotKeyCenter.shared.unregisterAll()
        var nextFailed: Set<String> = []
        for (key, shortcut) in bindings {
            guard let target = ShortcutTarget(key: key) else { continue }
            let registered = HotKeyCenter.shared.register(
                shortcut,
                onDown: { [weak self] in self?.onTrigger?(target, true) },
                onUp: { [weak self] in self?.onTrigger?(target, false) }
            )
            if !registered { nextFailed.insert(key) }
        }
        failed = nextFailed
    }

    private func persist() {
        guard let data = try? JSONEncoder().encode(bindings) else { return }
        defaults.set(data, forKey: Self.storageKey)
    }
}
