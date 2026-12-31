import AppKit
import Carbon.HIToolbox

@MainActor
final class HotKeyCenter {
    static let shared = HotKeyCenter()

    struct Handlers {
        let onDown: () -> Void
        let onUp: () -> Void
    }

    var isPaused = false

    private var references: [UInt32: EventHotKeyRef] = [:]
    private var handlers: [UInt32: Handlers] = [:]
    private var nextId: UInt32 = 1
    private var installed = false
    private static let signature: OSType = 0x5052_5254

    func register(_ shortcut: Shortcut, onDown: @escaping () -> Void, onUp: @escaping () -> Void = {}) -> Bool {
        installHandlerIfNeeded()
        let id = nextId
        nextId += 1
        var reference: EventHotKeyRef?
        let status = RegisterEventHotKey(shortcut.keyCode, shortcut.modifiers, EventHotKeyID(signature: Self.signature, id: id), GetApplicationEventTarget(), 0, &reference)
        guard status == noErr, let reference else { return false }
        references[id] = reference
        handlers[id] = Handlers(onDown: onDown, onUp: onUp)
        return true
    }

    func unregisterAll() {
        references.values.forEach { UnregisterEventHotKey($0) }
        references.removeAll()
        handlers.removeAll()
    }

    fileprivate func dispatch(id: UInt32, pressed: Bool) {
        guard !isPaused, let handler = handlers[id] else { return }
        pressed ? handler.onDown() : handler.onUp()
    }

    private func installHandlerIfNeeded() {
        guard !installed else { return }
        installed = true
        var types = [
            EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed)),
            EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyReleased)),
        ]
        InstallEventHandler(GetApplicationEventTarget(), hotKeyEventHandler, types.count, &types, nil, nil)
    }
}

private func hotKeyEventHandler(_: EventHandlerCallRef?, event: EventRef?, _: UnsafeMutableRawPointer?) -> OSStatus {
    guard let event else { return OSStatus(eventNotHandledErr) }
    var hotKey = EventHotKeyID()
    let status = GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &hotKey)
    guard status == noErr else { return status }
    let pressed = GetEventKind(event) == UInt32(kEventHotKeyPressed)
    let id = hotKey.id
    MainActor.assumeIsolated {
        HotKeyCenter.shared.dispatch(id: id, pressed: pressed)
    }
    return noErr
}
