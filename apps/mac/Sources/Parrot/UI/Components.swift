import AppKit
import SwiftUI

struct AvatarView: View {
    @Environment(AppStore.self) private var store
    let user: User?
    var size: CGFloat = 32
    var speaking = false

    var body: some View {
        ZStack {
            Circle().fill(Theme.avatarColor(for: user?.id ?? "x"))
            Text(initials)
                .typo(size * 0.4, .semibold)
                .foregroundStyle(.white)
            if let url = store.api.absoluteURL(user?.avatarUrl) {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    Color.clear
                }
                .clipShape(Circle())
            }
        }
        .frame(width: size, height: size)
        .overlay {
            Circle()
                .strokeBorder(Theme.green, lineWidth: speaking ? 2 : 0)
                .padding(-2)
        }
        .animation(Theme.ease, value: speaking)
        .accessibilityHidden(true)
    }

    private var initials: String {
        let parts = (user?.name ?? "?").split(separator: " ").prefix(2)
        return parts.compactMap { $0.first.map(String.init) }.joined().uppercased()
    }
}

struct PresenceBadge: View {
    let status: PresenceStatus
    let online: Bool
    var ring: Color = Theme.bgLower
    var size: CGFloat = 10

    var body: some View {
        ZStack {
            Circle().fill(color)
            switch shape {
            case .hollow: Circle().fill(ring).padding(size * 0.25)
            case .crescent: Circle().fill(ring).frame(width: size * 0.55, height: size * 0.55).offset(x: -size * 0.275, y: -size * 0.275)
            case .bar: RoundedRectangle(cornerRadius: 1).fill(ring).frame(width: size * 0.6, height: 2)
            case .solid: EmptyView()
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityLabel(online ? status.label : "Offline")
    }

    private enum Mark { case solid, hollow, crescent, bar }

    private var shape: Mark {
        guard online else { return .hollow }
        return switch status {
        case .online: .solid
        case .idle: .crescent
        case .dnd: .bar
        case .invisible: .hollow
        }
    }

    private var color: Color {
        guard online else { return Theme.offline }
        return switch status {
        case .online: Theme.green
        case .idle: Theme.yellow
        case .dnd: Theme.red
        case .invisible: Theme.offline
        }
    }
}

struct PresenceAvatar: View {
    let user: User?
    var size: CGFloat = 32
    var online = true
    var ring: Color = Theme.bgLower
    var speaking = false

    var body: some View {
        AvatarView(user: user, size: size, speaking: speaking)
            .overlay(alignment: .bottomTrailing) {
                PresenceBadge(status: user?.status ?? .online, online: online, ring: ring)
                    .padding(2)
                    .background(ring, in: Circle())
                    .offset(x: 4, y: 4)
            }
    }
}

struct KeyCaps: View {
    let shortcut: Shortcut
    var size: CGFloat = 12

    var body: some View {
        HStack(spacing: 3) {
            ForEach(Array(shortcut.keys.enumerated()), id: \.offset) { _, key in
                Text(key)
                    .typo(size, .medium)
                    .padding(.horizontal, 5)
                    .frame(minWidth: size + 8, minHeight: size + 8)
                    .background(Theme.modSubtle, in: RoundedRectangle(cornerRadius: 4))
                    .hairline(radius: 4)
            }
        }
        .foregroundStyle(Theme.subtle)
        .accessibilityLabel(shortcut.display)
    }
}

struct SolidButtonStyle: ButtonStyle {
    enum Kind { case secondary, primary, positive, danger }

    var kind: Kind = .secondary
    var height: CGFloat = 36
    var fontSize: CGFloat = 14
    var fill = false

    func makeBody(configuration: Configuration) -> some View {
        Surface(style: self, configuration: configuration)
    }

    private struct Surface: View {
        let style: SolidButtonStyle
        let configuration: Configuration
        @State private var hovering = false
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .typo(style.fontSize, .medium)
                .lineLimit(1)
                .foregroundStyle(Color.white)
                .padding(.horizontal, style.height >= 36 ? 16 : 12)
                .frame(maxWidth: style.fill ? .infinity : nil, minHeight: style.height)
                .background(background, in: RoundedRectangle(cornerRadius: 8))
                .hairline(style.kind == .secondary ? Theme.controlBorder : Theme.controlBorderOn, radius: 8)
                .contentShape(RoundedRectangle(cornerRadius: 8))
                .opacity(isEnabled ? 1 : 0.5)
                .offset(y: configuration.isPressed ? 1 : 0)
                .onHover { hovering = $0 }
                .animation(Theme.ease, value: hovering)
        }

        private var background: Color {
            let pressed = configuration.isPressed
            return switch style.kind {
            case .secondary: pressed ? Theme.modStrong : hovering ? Theme.modNormal : Theme.modSubtle
            case .primary: pressed ? Theme.accentActive : hovering ? Theme.accentHover : Theme.accent
            case .positive: hovering ? Theme.greenHover : Theme.green
            case .danger: pressed ? Theme.redStrongActive : hovering ? Theme.redStrongHover : Theme.redStrong
            }
        }
    }
}

struct IconButtonStyle: ButtonStyle {
    enum Tone { case normal, muted, strong, off, active, positive }

    var size: CGFloat = 32
    var width: CGFloat?
    var radius: CGFloat = 8
    var tone: Tone = .normal

    func makeBody(configuration: Configuration) -> some View {
        Surface(style: self, configuration: configuration)
    }

    private struct Surface: View {
        let style: IconButtonStyle
        let configuration: Configuration
        @State private var hovering = false
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .foregroundStyle(foreground)
                .frame(width: style.width ?? style.size, height: style.size)
                .background(background, in: RoundedRectangle(cornerRadius: style.radius))
                .contentShape(RoundedRectangle(cornerRadius: style.radius))
                .opacity(isEnabled ? 1 : 0.4)
                .offset(y: configuration.isPressed ? 1 : 0)
                .onHover { hovering = $0 }
                .animation(Theme.ease, value: hovering)
        }

        private var foreground: Color {
            switch style.tone {
            case .normal: hovering ? Theme.iconStrong : Theme.icon
            case .muted: hovering ? Theme.icon : Theme.iconMuted
            case .strong: Theme.iconStrong
            case .off: Theme.red
            case .active: Theme.textStrong
            case .positive: Theme.greenRing
            }
        }

        private var background: Color {
            switch style.tone {
            case .normal: hovering ? Theme.modSubtle : .clear
            case .muted, .strong: .clear
            case .off: hovering ? Theme.redGlowHover : Theme.redGlow
            case .active: Theme.modNormal
            case .positive: hovering ? Theme.greenGlowHover : Theme.greenGlow
            }
        }
    }
}

struct RowButtonStyle: ButtonStyle {
    var selected = false
    var idle: Color = Theme.channels
    var radius: CGFloat = 8
    var hoverFill: Color = Theme.hover
    var selectedFill: Color = Theme.selected

    func makeBody(configuration: Configuration) -> some View {
        Surface(style: self, configuration: configuration)
    }

    private struct Surface: View {
        let style: RowButtonStyle
        let configuration: Configuration
        @State private var hovering = false

        var body: some View {
            configuration.label
                .foregroundStyle(style.selected || hovering ? Theme.textStrong : style.idle)
                .background(fill, in: RoundedRectangle(cornerRadius: style.radius))
                .contentShape(RoundedRectangle(cornerRadius: style.radius))
                .onHover { hovering = $0 }
        }

        private var fill: Color {
            if style.selected { return style.selectedFill }
            if configuration.isPressed { return Theme.active }
            return hovering ? style.hoverFill : .clear
        }
    }
}

struct MenuRowStyle: ButtonStyle {
    var destructive = false

    func makeBody(configuration: Configuration) -> some View {
        Surface(style: self, configuration: configuration)
    }

    private struct Surface: View {
        let style: MenuRowStyle
        let configuration: Configuration
        @State private var hovering = false
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .typo(14)
                .foregroundStyle(style.destructive ? Theme.redText : hovering ? Theme.textStrong : Theme.text)
                .padding(.horizontal, 8)
                .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
                .background(hovering ? (style.destructive ? Theme.dangerHover : Theme.hover) : .clear, in: RoundedRectangle(cornerRadius: 4))
                .contentShape(RoundedRectangle(cornerRadius: 4))
                .opacity(isEnabled ? 1 : 0.5)
                .onHover { hovering = $0 }
        }
    }
}

struct MenuTitle: View {
    let text: String

    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text.uppercased())
            .typo(12, .semibold)
            .foregroundStyle(Theme.muted)
            .padding(.horizontal, 8)
            .padding(.top, 6)
            .padding(.bottom, 2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension View {
    func menuSurface(width: CGFloat? = 240, padding: CGFloat = 8, radius: CGFloat = 8) -> some View {
        self.padding(padding)
            .frame(width: width, alignment: .leading)
            .background(Theme.menu, in: RoundedRectangle(cornerRadius: radius))
            .hairline(radius: radius)
            .elevated()
    }
}

enum FloatingPlacement {
    case above(HorizontalAlignment)
    case below(HorizontalAlignment)
}

private struct FloatingEntry {
    let anchor: Anchor<CGRect>
    let placement: FloatingPlacement
    let content: AnyView
    let dismiss: () -> Void
}

private struct FloatingKey: PreferenceKey {
    static let defaultValue: [FloatingEntry] = []

    static func reduce(value: inout [FloatingEntry], nextValue: () -> [FloatingEntry]) {
        value.append(contentsOf: nextValue())
    }
}

extension View {
    func floatingMenu(isPresented: Binding<Bool>, placement: FloatingPlacement = .above(.center), @ViewBuilder content: @escaping () -> some View) -> some View {
        anchorPreference(key: FloatingKey.self, value: .bounds) { anchor in
            isPresented.wrappedValue ? [FloatingEntry(anchor: anchor, placement: placement, content: AnyView(content()), dismiss: { isPresented.wrappedValue = false })] : []
        }
    }

    func floatingMenuHost() -> some View {
        overlayPreferenceValue(FloatingKey.self) { entries in
            GeometryReader { proxy in
                if let entry = entries.last {
                    FloatingLayer(entry: entry, rect: proxy[entry.anchor], container: proxy.size)
                }
            }
            .animation(Theme.ease, value: entries.count)
        }
    }
}

private struct FloatingLayer: View {
    let entry: FloatingEntry
    let rect: CGRect
    let container: CGSize

    private static let gap: CGFloat = 8
    private static let margin: CGFloat = 8

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.black.opacity(0.001)
                .contentShape(Rectangle())
                .onTapGesture(perform: entry.dismiss)
            Button("Fechar", action: entry.dismiss)
                .keyboardShortcut(.cancelAction)
                .opacity(0)
                .accessibilityHidden(true)
            entry.content
                .fixedSize()
                .alignmentGuide(.leading) { -originX(width: $0.width) }
                .alignmentGuide(.top) { -originY(height: $0.height) }
                .transition(.scale(scale: 0.96).combined(with: .opacity))
        }
        .frame(width: container.width, height: container.height, alignment: .topLeading)
    }

    private func originX(width: CGFloat) -> CGFloat {
        let alignment: HorizontalAlignment = switch entry.placement {
        case let .above(value), let .below(value): value
        }
        let ideal: CGFloat = switch alignment {
        case .leading: rect.minX
        case .trailing: rect.maxX - width
        default: rect.midX - width / 2
        }
        return min(max(Self.margin, ideal), max(Self.margin, container.width - width - Self.margin))
    }

    private func originY(height: CGFloat) -> CGFloat {
        let ideal: CGFloat = switch entry.placement {
        case .above: rect.minY - height - Self.gap
        case .below: rect.maxY + Self.gap
        }
        return min(max(Self.margin, ideal), max(Self.margin, container.height - height - Self.margin))
    }
}

struct InputField: View {
    let placeholder: String
    @Binding var text: String
    var fontSize: CGFloat = 16
    var height: CGFloat = 40
    var icon: Icon?
    var onSubmit: () -> Void = {}
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            if let icon { IconView(icon, size: 18).foregroundStyle(Theme.iconMuted) }
            TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Theme.muted))
                .textFieldStyle(.plain)
                .typo(fontSize)
                .foregroundStyle(Theme.text)
                .focused($focused)
                .onSubmit(onSubmit)
        }
        .padding(.horizontal, 12)
        .frame(height: height)
        .background(Theme.input, in: RoundedRectangle(cornerRadius: 8))
        .hairline(focused ? Theme.accent : Theme.borderNormal, radius: 8)
        .contentShape(Rectangle())
        .onTapGesture { focused = true }
    }
}

struct SwitchToggleStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            HStack(alignment: .top, spacing: 10) {
                ZStack(alignment: configuration.isOn ? .trailing : .leading) {
                    Capsule().fill(configuration.isOn ? Theme.accent : Theme.switchOff)
                    Capsule().strokeBorder(configuration.isOn ? Color.clear : Theme.borderNormal, lineWidth: 1)
                    Circle().fill(.white).frame(width: 18, height: 18).padding(3).shadow(color: .black.opacity(0.3), radius: 1.5, y: 1)
                }
                .frame(width: 40, height: 24)
                .animation(.easeOut(duration: 0.2), value: configuration.isOn)
                configuration.label
                Spacer(minLength: 0)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isToggle)
        .accessibilityValue(configuration.isOn ? "Ligado" : "Desligado")
    }
}

struct SwitchLabel: View {
    let title: String
    var hint: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).typo(14, .medium).foregroundStyle(Theme.textStrong)
            if let hint { Text(hint).typo(12).foregroundStyle(Theme.muted) }
        }
        .frame(minHeight: 24)
    }
}

struct LevelSlider: View {
    @Binding var value: Double
    var range: ClosedRange<Double> = 0 ... 100
    var fill: Color = Theme.sliderFill
    var label = "Volume"

    private static let thumbWidth: CGFloat = 10

    var body: some View {
        GeometryReader { proxy in
            let travel = max(1, proxy.size.width - Self.thumbWidth)
            let ratio = CGFloat((value - range.lowerBound) / (range.upperBound - range.lowerBound))
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 4).fill(Theme.sliderTrack).frame(height: 8)
                RoundedRectangle(cornerRadius: 4).fill(fill).frame(width: Self.thumbWidth / 2 + travel * ratio, height: 8)
                RoundedRectangle(cornerRadius: 3)
                    .fill(.white)
                    .frame(width: Self.thumbWidth, height: 24)
                    .hairline(Theme.borderStrong, radius: 3)
                    .shadow(color: .black.opacity(0.14), radius: 2, y: 1)
                    .offset(x: travel * ratio)
            }
            .frame(height: 24)
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { drag in
                let next = min(1, max(0, (drag.location.x - Self.thumbWidth / 2) / travel))
                value = (range.lowerBound + Double(next) * (range.upperBound - range.lowerBound)).rounded()
            })
        }
        .frame(height: 24)
        .accessibilityElement()
        .accessibilityLabel(label)
        .accessibilityValue("\(Int(value))")
        .accessibilityAdjustableAction { direction in
            let step = (range.upperBound - range.lowerBound) / 20
            value = min(range.upperBound, max(range.lowerBound, value + (direction == .increment ? step : -step)))
        }
    }
}

struct SelectOption<Value: Hashable>: Identifiable {
    let value: Value
    let title: String

    var id: Value { value }
}

struct SelectField<Value: Hashable>: View {
    let options: [SelectOption<Value>]
    let selection: Value
    let onSelect: (Value) -> Void
    var placeholder = "Escolher"
    @State private var open = false

    var body: some View {
        Button { open.toggle() } label: {
            HStack(spacing: 8) {
                Text(options.first { $0.value == selection }?.title ?? placeholder)
                    .typo(16, .medium)
                    .foregroundStyle(Theme.text)
                    .lineLimit(1)
                Spacer(minLength: 8)
                IconView(.chevronDown, size: 18).foregroundStyle(Theme.icon)
            }
            .padding(.horizontal, 12)
            .frame(height: 40)
            .background(Theme.input, in: RoundedRectangle(cornerRadius: 8))
            .hairline(open ? Theme.accent : Theme.borderNormal, radius: 8)
            .contentShape(RoundedRectangle(cornerRadius: 8))
        }
        .buttonStyle(.plain)
        .floatingMenu(isPresented: $open, placement: .below(.leading)) {
            ScrollView {
                VStack(spacing: 2) {
                    ForEach(options) { option in
                        Button {
                            open = false
                            onSelect(option.value)
                        } label: {
                            HStack(spacing: 8) {
                                Text(option.title).lineLimit(1)
                                Spacer(minLength: 8)
                                if option.value == selection { IconView(.check, size: 16).foregroundStyle(Theme.textBrand) }
                            }
                        }
                        .buttonStyle(MenuRowStyle())
                    }
                }
            }
            .frame(maxHeight: 280)
            .menuSurface(width: 360)
        }
    }
}

struct NoticeBanner: View {
    let text: String

    var body: some View {
        Text(text)
            .typo(14)
            .foregroundStyle(Theme.textStrong)
            .padding(.leading, 14)
            .padding(.trailing, 14)
            .padding(.vertical, 12)
            .background(alignment: .leading) { Theme.accent.frame(width: 4) }
            .background(Theme.surfaceHigher)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .hairline(radius: 8)
            .elevated()
            .frame(maxWidth: 640)
            .transition(.move(edge: .top).combined(with: .opacity))
    }
}

struct ToastBar: View {
    let text: String
    let dismiss: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Text(text).typo(15).fixedSize(horizontal: false, vertical: true)
            Button(action: dismiss) { Text("Fechar").typo(15).underline() }
                .buttonStyle(.plain)
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Theme.redStrong, in: RoundedRectangle(cornerRadius: 8))
        .frame(maxWidth: 560)
    }
}

struct WindowDragArea: NSViewRepresentable {
    final class DragView: NSView {
        override var mouseDownCanMoveWindow: Bool { true }

        override func mouseUp(with event: NSEvent) {
            if event.clickCount == 2 { window?.performZoom(nil) }
            super.mouseUp(with: event)
        }
    }

    func makeNSView(context _: Context) -> DragView { DragView() }

    func updateNSView(_: DragView, context _: Context) {}
}

struct OverlayScrollers: NSViewRepresentable {
    final class Probe: NSView {
        private var observer: NSObjectProtocol?

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            apply()
            if observer == nil {
                observer = NotificationCenter.default.addObserver(forName: NSScroller.preferredScrollerStyleDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
                    MainActor.assumeIsolated { self?.apply() }
                }
            }
        }

        func apply() {
            enclosingScrollView?.scrollerStyle = .overlay
        }

        deinit {
            if let observer { NotificationCenter.default.removeObserver(observer) }
        }
    }

    func makeNSView(context _: Context) -> Probe { Probe() }

    func updateNSView(_ view: Probe, context _: Context) { view.apply() }
}
