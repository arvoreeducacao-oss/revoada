import AppKit
import SwiftUI

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: StatusItemController?

    func applicationDidFinishLaunching(_: Notification) {
        NSApp.setActivationPolicy(.regular)
        Theme.registerFonts()
        NSApp.mainMenu = MainMenu.build()
        statusItem = StatusItemController(store: AppStore.shared)
        AppStore.shared.start()
        WindowRouter.shared.showMain()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { false }

    func applicationShouldHandleReopen(_: NSApplication, hasVisibleWindows _: Bool) -> Bool {
        WindowRouter.shared.showMain()
        return false
    }

    func applicationDidBecomeActive(_: Notification) {
        if WindowRouter.shared.isMainVisible { AppStore.shared.markSelectedAsRead() }
    }

    func application(_: NSApplication, open urls: [URL]) {
        guard let url = urls.first(where: { $0.scheme == "parrot" }) else { return }
        AppStore.shared.login(pasted: url.absoluteString)
        WindowRouter.shared.showMain()
    }

    @objc func showMainWindow(_: Any?) { WindowRouter.shared.showMain() }
    @objc func showSettings(_: Any?) { WindowRouter.shared.showSettings() }
    @objc func showPalette(_: Any?) { PaletteController.shared.toggle() }
    @objc func toggleMute(_: Any?) { AppStore.shared.perform(.toggleMute) }
    @objc func toggleDeafen(_: Any?) { AppStore.shared.perform(.toggleDeafen) }
    @objc func leaveVoice(_: Any?) { AppStore.shared.perform(.leaveVoice) }
}

@MainActor
enum MainMenu {
    static func build() -> NSMenu {
        let main = NSMenu()
        main.addItem(submenu("Revoada", items: [
            item("Sobre a Revoada", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item("Ajustes…", #selector(AppDelegate.showSettings(_:)), ","),
            .separator(),
            item("Ocultar a Revoada", #selector(NSApplication.hide(_:)), "h"),
            item("Ocultar Outros", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Mostrar Tudo", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item("Encerrar a Revoada", #selector(NSApplication.terminate(_:)), "q"),
        ]))
        main.addItem(submenu("Editar", items: [
            item("Desfazer", Selector(("undo:")), "z"),
            item("Refazer", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Recortar", #selector(NSText.cut(_:)), "x"),
            item("Copiar", #selector(NSText.copy(_:)), "c"),
            item("Colar", #selector(NSText.paste(_:)), "v"),
            item("Selecionar Tudo", #selector(NSText.selectAll(_:)), "a"),
        ]))
        main.addItem(submenu("Voz", items: [
            item("Silenciar ou ativar o microfone", #selector(AppDelegate.toggleMute(_:)), "m", [.command, .shift]),
            item("Ensurdecer ou voltar a ouvir", #selector(AppDelegate.toggleDeafen(_:)), "d", [.command, .shift]),
            item("Sair da sala de voz", #selector(AppDelegate.leaveVoice(_:)), "e", [.command, .shift]),
        ]))
        let window = submenu("Janela", items: [
            item("Minimizar", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Fechar", #selector(NSWindow.performClose(_:)), "w"),
            .separator(),
            item("Revoada", #selector(AppDelegate.showMainWindow(_:)), "0"),
            item("Paleta de comandos", #selector(AppDelegate.showPalette(_:)), "k"),
        ])
        main.addItem(window)
        NSApp.windowsMenu = window.submenu
        return main
    }

    private static func submenu(_ title: String, items: [NSMenuItem]) -> NSMenuItem {
        let menu = NSMenu(title: title)
        items.forEach(menu.addItem)
        let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        holder.submenu = menu
        return holder
    }

    private static func item(_ title: String, _ action: Selector, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.keyEquivalentModifierMask = modifiers
        return item
    }
}
