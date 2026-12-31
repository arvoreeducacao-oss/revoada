import AppKit
import Carbon.HIToolbox

struct Shortcut: Codable, Hashable {
    let keyCode: UInt32
    let modifiers: UInt32

    static let noModifierKeyCodes: Set<Int> = [
        kVK_F1, kVK_F2, kVK_F3, kVK_F4, kVK_F5, kVK_F6, kVK_F7, kVK_F8, kVK_F9, kVK_F10,
        kVK_F11, kVK_F12, kVK_F13, kVK_F14, kVK_F15, kVK_F16, kVK_F17, kVK_F18, kVK_F19, kVK_F20,
    ]

    private static let namedKeys: [Int: String] = [
        kVK_Space: "Espaço", kVK_Return: "↩", kVK_Tab: "⇥", kVK_Delete: "⌫", kVK_ForwardDelete: "⌦", kVK_Escape: "⎋",
        kVK_LeftArrow: "←", kVK_RightArrow: "→", kVK_DownArrow: "↓", kVK_UpArrow: "↑",
        kVK_Home: "↖", kVK_End: "↘", kVK_PageUp: "⇞", kVK_PageDown: "⇟",
        kVK_F1: "F1", kVK_F2: "F2", kVK_F3: "F3", kVK_F4: "F4", kVK_F5: "F5", kVK_F6: "F6", kVK_F7: "F7", kVK_F8: "F8",
        kVK_F9: "F9", kVK_F10: "F10", kVK_F11: "F11", kVK_F12: "F12", kVK_F13: "F13", kVK_F14: "F14", kVK_F15: "F15",
        kVK_F16: "F16", kVK_F17: "F17", kVK_F18: "F18", kVK_F19: "F19", kVK_F20: "F20",
    ]

    init(keyCode: UInt32, modifiers: UInt32) {
        self.keyCode = keyCode
        self.modifiers = modifiers
    }

    init(_ keyCode: Int, _ modifiers: Int...) {
        self.keyCode = UInt32(keyCode)
        self.modifiers = UInt32(modifiers.reduce(0, |))
    }

    init?(event: NSEvent) {
        let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        var carbon = 0
        if flags.contains(.control) { carbon |= controlKey }
        if flags.contains(.option) { carbon |= optionKey }
        if flags.contains(.shift) { carbon |= shiftKey }
        if flags.contains(.command) { carbon |= cmdKey }
        let code = Int(event.keyCode)
        let hasRealModifier = carbon & (controlKey | optionKey | cmdKey) != 0
        guard hasRealModifier || Self.noModifierKeyCodes.contains(code) else { return nil }
        keyCode = UInt32(code)
        modifiers = UInt32(carbon)
    }

    var keyLabel: String {
        if let named = Self.namedKeys[Int(keyCode)] { return named }
        return Self.layoutCharacter(for: keyCode)?.uppercased() ?? "?"
    }

    var modifierSymbols: [String] {
        var symbols: [String] = []
        if Int(modifiers) & controlKey != 0 { symbols.append("⌃") }
        if Int(modifiers) & optionKey != 0 { symbols.append("⌥") }
        if Int(modifiers) & shiftKey != 0 { symbols.append("⇧") }
        if Int(modifiers) & cmdKey != 0 { symbols.append("⌘") }
        return symbols
    }

    var keys: [String] { modifierSymbols + [keyLabel] }
    var display: String { keys.joined() }

    private static func layoutCharacter(for keyCode: UInt32) -> String? {
        guard let source = TISCopyCurrentASCIICapableKeyboardLayoutInputSource()?.takeRetainedValue(),
              let raw = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else { return nil }
        let layoutData = unsafeBitCast(raw, to: CFData.self) as Data
        var deadKeys: UInt32 = 0
        var length = 0
        var characters = [UniChar](repeating: 0, count: 4)
        let status = layoutData.withUnsafeBytes { bytes -> OSStatus in
            guard let layout = bytes.bindMemory(to: UCKeyboardLayout.self).baseAddress else { return errSecParam }
            return UCKeyTranslate(layout, UInt16(keyCode), UInt16(kUCKeyActionDisplay), 0, UInt32(LMGetKbdType()), OptionBits(kUCKeyTranslateNoDeadKeysBit), &deadKeys, characters.count, &length, &characters)
        }
        guard status == noErr, length > 0 else { return nil }
        return String(utf16CodeUnits: characters, count: length)
    }
}
