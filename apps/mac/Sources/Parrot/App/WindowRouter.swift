import AppKit
import SwiftUI

@MainActor
final class WindowRouter: NSObject, NSWindowDelegate {
    static let shared = WindowRouter()

    private var mainWindow: NSWindow?

    private static let contentSize = NSSize(width: 1280, height: 800)
    private static let minimumSize = NSSize(width: 940, height: 600)
    private static let trafficLightOrigin = NSPoint(x: 12, y: 18)
    private static let background = NSColor(srgbRed: 0x2C / 255, green: 0x2D / 255, blue: 0x32 / 255, alpha: 1)

    var isMainVisible: Bool { mainWindow?.isVisible == true && mainWindow?.isMiniaturized == false }
    var anchor: NSWindow? { mainWindow }

    func showMain() {
        let window = mainWindow ?? makeMainWindow()
        mainWindow = window
        NSApp.activate(ignoringOtherApps: true)
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        layoutTrafficLights()
        AppStore.shared.markSelectedAsRead()
    }

    func toggleMain() {
        if isMainVisible, NSApp.isActive, mainWindow?.isKeyWindow == true {
            mainWindow?.orderOut(nil)
        } else {
            showMain()
        }
    }

    func showSettings(tab: SettingsTab? = nil) {
        if let tab { Chrome.shared.settingsTab = tab }
        Chrome.shared.settingsOpen = true
        showMain()
    }

    func windowDidResize(_: Notification) { layoutTrafficLights() }
    func windowDidBecomeKey(_: Notification) { layoutTrafficLights() }
    func windowDidResignKey(_: Notification) { layoutTrafficLights() }
    func windowDidEnterFullScreen(_: Notification) { Chrome.shared.isFullScreen = true }

    func windowDidExitFullScreen(_: Notification) {
        Chrome.shared.isFullScreen = false
        layoutTrafficLights()
    }

    private func makeMainWindow() -> NSWindow {
        let window = NSWindow(contentRect: NSRect(origin: .zero, size: Self.contentSize), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "Revoada"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = Self.background
        window.minSize = Self.minimumSize
        window.contentViewController = NSHostingController(rootView: RootView().environment(AppStore.shared))
        window.setContentSize(Self.contentSize)
        window.center()
        window.setFrameAutosaveName("ParrotMainWindow.v2")
        window.delegate = self
        return window
    }

    private func layoutTrafficLights() {
        guard let window = mainWindow, !window.styleMask.contains(.fullScreen),
              let close = window.standardWindowButton(.closeButton),
              let miniaturize = window.standardWindowButton(.miniaturizeButton),
              let zoom = window.standardWindowButton(.zoomButton),
              let container = close.superview?.superview else { return }
        let height = close.frame.height + Self.trafficLightOrigin.y * 2
        var frame = container.frame
        frame.size.height = height
        frame.origin.y = window.frame.height - height
        container.frame = frame
        let spacing = miniaturize.frame.minX - close.frame.minX
        for (index, button) in [close, miniaturize, zoom].enumerated() {
            button.setFrameOrigin(NSPoint(x: Self.trafficLightOrigin.x + CGFloat(index) * spacing, y: (height - button.frame.height) / 2))
        }
    }
}
