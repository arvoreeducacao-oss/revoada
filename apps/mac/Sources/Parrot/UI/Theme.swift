import AppKit
import CoreText
import SwiftUI

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: opacity)
    }
}

enum FontWeight: CGFloat {
    case regular = 450
    case medium = 500
    case semibold = 600
    case bold = 700

    var system: Font.Weight {
        switch self {
        case .regular: .regular
        case .medium: .medium
        case .semibold: .semibold
        case .bold: .bold
        }
    }
}

enum Theme {
    static let bgLowest = Color(hex: 0x2C2D32)
    static let bgLower = Color(hex: 0x323339)
    static let bgLow = Color(hex: 0x36373E)
    static let surfaceHigh = Color(hex: 0x393A41)
    static let surfaceHigher = Color(hex: 0x3C3D45)
    static let surfaceHighest = Color(hex: 0x3F4048)

    private static func overlay(_ opacity: Double) -> Color { Color(hex: 0x97979F, opacity: opacity) }
    static let borderMuted = overlay(0.04)
    static let borderSubtle = overlay(0.12)
    static let borderNormal = overlay(0.2)
    static let borderStrong = overlay(0.44)
    static let modMuted = overlay(0.08)
    static let modSubtle = overlay(0.12)
    static let modNormal = overlay(0.16)
    static let modStrong = overlay(0.2)
    static let hover = modSubtle
    static let active = modNormal
    static let selected = modStrong

    static let text = Color(hex: 0xF3F3F4)
    static let textStrong = Color.white
    static let muted = Color(hex: 0xABACB2)
    static let subtle = Color(hex: 0xC5C6CA)
    static let chatMuted = Color(hex: 0x9D9EA5)
    static let channels = Color(hex: 0x999AA1)
    static let placeholder = Color(hex: 0x6C6D76)
    static let icon = Color(hex: 0xC5C6CA)
    static let iconMuted = Color(hex: 0xABACB2)
    static let iconStrong = Color.white

    static let accent = Color(hex: 0x256DE9)
    static let accentHover = Color(hex: 0x1559D0)
    static let accentActive = Color(hex: 0x114AAB)
    static let brandDeep = Color(hex: 0x063DA4)
    static let link = Color(hex: 0x43AEFA)
    static let textBrand = Color(hex: 0x8BB8FF)
    static let controlBorder = overlay(0.04)
    static let controlBorderOn = Color.white.opacity(0.08)

    static let green = Color(hex: 0x3D9E60)
    static let greenHover = Color(hex: 0x35894F)
    static let greenText = Color(hex: 0x7ECB94)
    static let greenRing = Color(hex: 0x73C48B)
    static let greenOn = Color(hex: 0x62B77C)
    static let greenGlow = Color(hex: 0x008545, opacity: 0.12)
    static let greenGlowHover = Color(hex: 0x008545, opacity: 0.24)

    static let red = Color(hex: 0xDA3E44)
    static let redText = Color(hex: 0xFFA09B)
    static let redGlow = Color(hex: 0xD22D39, opacity: 0.12)
    static let redGlowHover = Color(hex: 0xD22D39, opacity: 0.16)
    static let redStrong = Color(hex: 0xD22D39)
    static let redStrongHover = Color(hex: 0xA9232E)
    static let redStrongActive = Color(hex: 0x971D28)
    static let dangerHover = Color(hex: 0xF23F43, opacity: 0.08)

    static let yellow = Color(hex: 0xFCB529)
    static let yellowGlow = Color(hex: 0xFCB529, opacity: 0.12)
    static let offline = Color(hex: 0x80848E)

    static let mentionBackground = Color(hex: 0x256DE9, opacity: 0.24)
    static let mentionText = Color(hex: 0xCFE1FF)
    static let mentionedRow = Color(hex: 0xF8A300, opacity: 0.08)
    static let codeBackground = Color(hex: 0x256DE9, opacity: 0.08)
    static let spine = Color(hex: 0x595A63)
    static let reactionMine = Color(hex: 0x256DE9, opacity: 0.24)
    static let reactionMineText = Color(hex: 0xDBE8FF)

    static let input = Color.black.opacity(0.08)
    static let composer = Color(hex: 0x393A41)
    static let menu = surfaceHigher
    static let tileIdle = Color(hex: 0x1E1F22)
    static let stage = Color.black
    static let switchOff = Color.black.opacity(0.12)
    static let sliderTrack = Color(hex: 0x595A63)
    static let sliderFill = Color(hex: 0x7FB2FF)

    static let sidebarWidth: CGFloat = 338
    static let membersWidth: CGFloat = 268
    static let voiceChatWidth: CGFloat = 380
    static let headerHeight: CGFloat = 49
    static let panelGap: CGFloat = 10
    static let rowInset: CGFloat = 10
    static let messageInset: CGFloat = 20
    static let trafficLightInset: CGFloat = 78
    static let ease = Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.12)

    private static let avatarPalette: [Color] = [0x4752C4, 0x1A7F44, 0x9A6700, 0xC62F33, 0xB8307A, 0x11806A, 0xB35A10].map { Color(hex: $0) }

    static func avatarColor(for id: String) -> Color {
        avatarPalette[id.utf16.reduce(0) { $0 + Int($1) } % avatarPalette.count]
    }

    private struct FontKey: Hashable {
        let size: CGFloat
        let weight: FontWeight
        let italic: Bool
    }

    private static let obliqueSkew: CGFloat = 0.2

    private static let fontName = "OpenSans-Regular"
    private static let weightAxis = NSNumber(value: 0x7767_6874)
    @MainActor private static var fonts: [FontKey: Font] = [:]

    static func registerFonts() {
        guard let url = Bundle.main.url(forResource: "OpenSans", withExtension: "ttf", subdirectory: "Fonts") else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }

    @MainActor
    static func font(_ size: CGFloat, _ weight: FontWeight = .regular, italic: Bool = false) -> Font {
        let key = FontKey(size: size, weight: weight, italic: italic)
        if let cached = fonts[key] { return cached }
        let font: Font
        if let base = NSFont(name: fontName, size: size) {
            let descriptor = base.fontDescriptor.addingAttributes([.variation: [weightAxis: NSNumber(value: Double(weight.rawValue))]])
            let oblique = AffineTransform(m11: 1, m12: 0, m21: obliqueSkew, m22: 1, tX: 0, tY: 0)
            let resolved = italic ? NSFont(descriptor: descriptor, textTransform: oblique) : NSFont(descriptor: descriptor, size: size)
            font = Font((resolved ?? base) as CTFont)
        } else {
            font = italic ? .system(size: size, weight: weight.system).italic() : .system(size: size, weight: weight.system)
        }
        fonts[key] = font
        return font
    }

    @MainActor static let logo: NSImage = Bundle.main.url(forResource: "logo", withExtension: "png").flatMap(NSImage.init(contentsOf:)) ?? NSApp.applicationIconImage
}

extension View {
    func typo(_ size: CGFloat, _ weight: FontWeight = .regular) -> some View {
        font(Theme.font(size, weight)).tracking(-0.01 * size)
    }

    func hairline(_ color: Color = Theme.borderSubtle, radius: CGFloat) -> some View {
        overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(color, lineWidth: 1))
    }

    func elevated() -> some View {
        shadow(color: .black.opacity(0.24), radius: 12, y: 12)
    }
}

struct Hairline: View {
    var color: Color = Theme.borderSubtle
    var vertical = false

    var body: some View {
        color.frame(width: vertical ? 1 : nil, height: vertical ? nil : 1)
    }
}
