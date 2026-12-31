import AppKit
import Carbon.HIToolbox
import SwiftUI

struct ShortcutRecorder: View {
    @Environment(AppStore.self) private var store
    let target: ShortcutTarget
    @State private var recording = false
    @State private var monitor: Any?

    var body: some View {
        HStack(spacing: 6) {
            if failed {
                IconView(.warning, size: 18)
                    .foregroundStyle(Theme.yellow)
                    .help("Outro programa já usa esse atalho.")
                    .accessibilityLabel("Outro programa já usa esse atalho")
            }
            Button(action: toggle) {
                Group {
                    if recording {
                        Text("Aperte as teclas…").typo(13, .medium).foregroundStyle(Theme.textBrand)
                    } else if let shortcut {
                        KeyCaps(shortcut: shortcut)
                    } else {
                        Text("Gravar atalho").typo(13).foregroundStyle(Theme.muted)
                    }
                }
                .frame(minWidth: 156, minHeight: 36)
                .padding(.horizontal, 12)
                .background(Theme.bgLowest, in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(recording ? Theme.accent : failed ? Theme.red : Theme.borderNormal, lineWidth: recording || failed ? 2 : 1))
                .contentShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(recording ? "Gravando atalho" : shortcut.map { "Atalho \($0.display)" } ?? "Gravar atalho")

            Button(action: clear) { IconView(.close, size: 16) }
                .buttonStyle(IconButtonStyle(size: 28, radius: 6, tone: .muted))
                .opacity(shortcut == nil || recording ? 0 : 1)
                .disabled(shortcut == nil || recording)
                .help("Remover atalho")
                .accessibilityLabel("Remover atalho")
        }
        .onDisappear(perform: stop)
    }

    private var shortcut: Shortcut? { store.shortcuts.shortcut(for: target) }
    private var failed: Bool { store.shortcuts.failed.contains(target.key) }

    private func toggle() {
        recording ? stop() : start()
    }

    private func start() {
        recording = true
        HotKeyCenter.shared.unregisterAll()
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            let plain = event.modifierFlags.intersection([.command, .option, .control, .shift]).isEmpty
            if plain, Int(event.keyCode) == kVK_Escape {
                stop()
            } else if plain, Int(event.keyCode) == kVK_Delete {
                stop()
                clear()
            } else if let recorded = Shortcut(event: event) {
                stopMonitoring()
                store.shortcuts.set(recorded, for: target)
            } else {
                NSSound.beep()
            }
            return nil
        }
    }

    private func stop() {
        guard recording else { return }
        stopMonitoring()
        store.shortcuts.apply()
    }

    private func stopMonitoring() {
        recording = false
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
    }

    private func clear() {
        store.shortcuts.set(nil, for: target)
    }
}
