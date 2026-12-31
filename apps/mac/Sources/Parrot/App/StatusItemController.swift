import AppKit
import Observation
import SwiftUI

@MainActor
final class StatusItemController: NSObject {
    private let store: AppStore
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let popover = NSPopover()

    init(store: AppStore) {
        self.store = store
        super.init()
        popover.behavior = .transient
        popover.animates = true
        popover.appearance = NSAppearance(named: .darkAqua)
        popover.contentViewController = NSHostingController(rootView: MenuBarPanel(dismiss: { [weak self] in self?.popover.performClose(nil) }).environment(store))
        item.button?.target = self
        item.button?.action = #selector(toggle)
        track()
    }

    @objc private func toggle() {
        guard let button = item.button else { return }
        if popover.isShown {
            popover.performClose(nil)
            return
        }
        NSApp.activate(ignoringOtherApps: true)
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        popover.contentViewController?.view.window?.makeKey()
    }

    private func track() {
        withObservationTracking {
            render()
        } onChange: { [weak self] in
            Task { @MainActor in self?.track() }
        }
    }

    private func render() {
        guard let button = item.button else { return }
        let state = MenuBarState(store: store)
        let image = NSImage(systemSymbolName: state.symbol, accessibilityDescription: state.description)?
            .withSymbolConfiguration(NSImage.SymbolConfiguration(pointSize: 14, weight: .medium))
        image?.isTemplate = true
        button.image = image
        button.toolTip = state.description
        button.title = state.badge.map { " \($0)" } ?? ""
        button.imagePosition = state.badge == nil ? .imageOnly : .imageLeading
    }
}

@MainActor
struct MenuBarState {
    let symbol: String
    let description: String
    let badge: String?

    init(store: AppStore) {
        let voice = store.voice
        let unread = store.mentioned.isEmpty ? nil : "\(store.mentioned.count)"
        guard voice.isConnected, let room = store.currentVoiceChannel else {
            symbol = voice.connectingChannelId == nil ? "headphones" : "ellipsis"
            description = voice.connectingChannelId == nil ? "Revoada" : "Revoada · entrando na sala"
            badge = unread
            return
        }
        badge = unread
        if voice.deafened {
            symbol = "speaker.slash.fill"
            description = "Revoada · \(room.name) · ensurdecido"
        } else if voice.micMuted {
            symbol = "mic.slash.fill"
            description = "Revoada · \(room.name) · microfone fechado"
        } else if voice.isSpeaking {
            symbol = "waveform"
            description = "Revoada · \(room.name) · falando"
        } else {
            symbol = "headphones.circle.fill"
            description = "Revoada · \(room.name)"
        }
    }
}
