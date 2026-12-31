import SwiftUI

struct SoundboardView: View {
    private enum Section: String, CaseIterable {
        case favorites, recents, all

        var title: String {
            switch self {
            case .favorites: "Favoritos"
            case .recents: "Recentes"
            case .all: "Todos os sons"
            }
        }

        var icon: Icon {
            switch self {
            case .favorites: .star
            case .recents: .clock
            case .all: .listBullets
            }
        }
    }

    @Environment(AppStore.self) private var store
    var compact = false
    var close: (() -> Void)?
    @State private var query = ""
    @State private var showVolume = false
    @State private var collapsed: Set<Section> = []

    private var columns: [GridItem] { [GridItem(.adaptive(minimum: compact ? 130 : 150), spacing: 8)] }

    var body: some View {
        let board = store.soundboard
        VStack(spacing: 0) {
            header
            if !store.voice.isConnected {
                hint("Fora de uma sala o som toca só para você.")
            }
            if let error = board.lastError {
                Text(error).typo(12).foregroundStyle(Theme.redText).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
            }
            ScrollViewReader { proxy in
                HStack(alignment: .top, spacing: 0) {
                    if !compact { rail(proxy) }
                    ViewThatFits(in: .vertical) {
                        sections
                        ScrollView { sections }.scrollIndicators(.never)
                    }
                }
            }
        }
        .background(Theme.surfaceHigher, in: RoundedRectangle(cornerRadius: 12))
        .hairline(radius: 12)
    }

    private var sections: some View {
        let board = store.soundboard
        return VStack(alignment: .leading, spacing: 10) {
            if needle.isEmpty {
                section(.favorites, sounds: board.ordered.filter { board.favorites.contains($0.id) }, empty: "Passe o mouse num som e clique na estrela. Só você vê os seus favoritos.")
                section(.recents, sounds: board.recents.compactMap(board.sound(id:)), empty: nil)
                section(.all, sounds: board.ordered, empty: "Nenhum som no soundboard ainda.")
            } else {
                let found = board.ordered.filter { Self.normalize($0.name).contains(needle) }
                if found.isEmpty { hint("Nenhum som com esse nome.").padding(.top, 8) }
                grid(found)
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 4)
        .padding(.bottom, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var needle: String { Self.normalize(query) }

    private static func normalize(_ text: String) -> String {
        text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).trimmingCharacters(in: .whitespaces)
    }

    private var header: some View {
        @Bindable var board = store.soundboard
        return HStack(spacing: 6) {
            InputField(placeholder: "Encontre o som perfeito", text: $query, fontSize: 15, icon: .search)
            Button { showVolume.toggle() } label: {
                IconView(.speaker, size: 20).overlay { if board.listenMuted { SlashMark().stroke(style: StrokeStyle(lineWidth: 2.2, lineCap: .round)) } }
            }
            .buttonStyle(IconButtonStyle(tone: board.listenMuted ? .off : showVolume ? .active : .normal))
            .help("Volume do soundboard só para você")
            .accessibilityLabel("Volume do soundboard")
            .floatingMenu(isPresented: $showVolume, placement: .below(.trailing)) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 8) {
                        Button { board.listenMuted.toggle() } label: { IconView(.speaker, size: 18) }
                            .buttonStyle(IconButtonStyle(size: 24, radius: 6, tone: board.listenMuted ? .off : .normal))
                            .accessibilityLabel("Silenciar o soundboard só para mim")
                        LevelSlider(value: Binding(get: { Double(board.listenVolume) }, set: { board.listenVolume = Int($0) }), fill: Theme.green, label: "Volume do soundboard")
                            .opacity(board.listenMuted ? 0.4 : 1)
                        Text("\(board.listenVolume)%").typo(12).monospacedDigit().frame(width: 34, alignment: .trailing)
                    }
                    Text("Só muda o que você ouve.").typo(12)
                }
                .foregroundStyle(Theme.muted)
                .menuSurface(width: 260, padding: 10)
            }
            Button { board.stopAll() } label: { IconView(.stop, size: 18) }
                .buttonStyle(IconButtonStyle(tone: .muted))
                .help("Parar todos os sons")
                .accessibilityLabel("Parar todos os sons")
            if let close {
                Button(action: close) { IconView(.close, size: 20) }
                    .buttonStyle(IconButtonStyle())
                    .help("Fechar")
                    .accessibilityLabel("Fechar soundboard")
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 12)
        .padding(.bottom, 10)
    }

    private func hint(_ text: String) -> some View {
        Text(text).typo(12).foregroundStyle(Theme.muted).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 8)
    }

    private func rail(_ proxy: ScrollViewProxy) -> some View {
        VStack(spacing: 6) {
            ForEach(Section.allCases, id: \.self) { section in
                Button {
                    collapsed.remove(section)
                    withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(section, anchor: .top) }
                } label: { IconView(section.icon, size: 20) }
                    .buttonStyle(RailButtonStyle())
                    .help(section.title)
                    .accessibilityLabel(section.title)
            }
        }
        .padding(.top, 6)
        .padding(.bottom, 10)
        .frame(width: 52)
        .frame(maxHeight: .infinity, alignment: .top)
        .overlay(alignment: .trailing) { Hairline(vertical: true) }
    }

    @ViewBuilder
    private func section(_ section: Section, sounds: [Sound], empty: String?) -> some View {
        if !sounds.isEmpty || empty != nil {
            VStack(alignment: .leading, spacing: 6) {
                SectionHeader(icon: section.icon, title: section == .all ? "\(section.title) · \(sounds.count)" : section.title, collapsed: collapsed.contains(section)) {
                    if collapsed.contains(section) { collapsed.remove(section) } else { collapsed.insert(section) }
                }
                if !collapsed.contains(section) {
                    if sounds.isEmpty, let empty {
                        Text(empty).typo(12).foregroundStyle(Theme.muted).padding(.horizontal, 2).padding(.bottom, 6)
                    }
                    grid(sounds)
                }
            }
            .id(section)
        }
    }

    private func grid(_ sounds: [Sound]) -> some View {
        LazyVGrid(columns: columns, spacing: 8) {
            ForEach(sounds) { SoundTile(sound: $0) }
        }
    }
}

private struct SlashMark: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + rect.width * 0.15, y: rect.maxY - rect.height * 0.15))
        path.addLine(to: CGPoint(x: rect.maxX - rect.width * 0.15, y: rect.minY + rect.height * 0.15))
        return path
    }
}

private struct SectionHeader: View {
    let icon: Icon
    let title: String
    let collapsed: Bool
    let toggle: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 6) {
                IconView(icon, size: 14)
                Text(title).typo(13, .semibold)
                IconView(.chevronDown, size: 12).rotationEffect(.degrees(collapsed ? -90 : 0))
                Spacer(minLength: 0)
            }
            .foregroundStyle(hovering ? Theme.textStrong : Theme.muted)
            .padding(.horizontal, 2)
            .padding(.vertical, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
    }
}

private struct RailButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Surface(configuration: configuration)
    }

    private struct Surface: View {
        let configuration: Configuration
        @State private var hovering = false

        var body: some View {
            configuration.label
                .foregroundStyle(hovering ? Theme.iconStrong : Theme.iconMuted)
                .frame(width: 36, height: 36)
                .background(hovering ? Theme.modStrong : Theme.modMuted, in: RoundedRectangle(cornerRadius: hovering ? 12 : 10))
                .contentShape(RoundedRectangle(cornerRadius: 10))
                .onHover { hovering = $0 }
                .animation(Theme.ease, value: hovering)
        }
    }
}

struct SoundTile: View {
    @Environment(AppStore.self) private var store
    let sound: Sound
    @State private var hovering = false

    var body: some View {
        let board = store.soundboard
        let favorite = board.favorites.contains(sound.id)
        let shortcut = store.shortcuts.shortcut(for: .sound(sound.id))
        Button { board.play(id: sound.id) } label: {
            HStack(spacing: 8) {
                Text(sound.emoji).font(.system(size: 18))
                Text(sound.name).typo(14, .medium).foregroundStyle(Theme.textStrong).lineLimit(1)
            }
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, minHeight: 40)
            .background(hovering ? Theme.modNormal : Theme.modSubtle, in: RoundedRectangle(cornerRadius: 8))
            .contentShape(RoundedRectangle(cornerRadius: 8))
            .opacity(board.loading.contains(sound.id) ? 0.5 : 1)
        }
        .buttonStyle(.plain)
        .overlay(alignment: .trailing) {
            if hovering {
                HStack(spacing: 4) {
                    if let shortcut { KeyCaps(shortcut: shortcut, size: 10) }
                    Button { board.toggleFavorite(sound.id) } label: {
                        IconView(.star, size: 16).foregroundStyle(favorite ? Theme.yellow : Theme.icon)
                    }
                    .buttonStyle(IconButtonStyle(size: 28, radius: 6, tone: .active))
                    .help(favorite ? "Tirar dos favoritos" : "Favoritar")
                    .accessibilityLabel(favorite ? "Tirar \(sound.name) dos favoritos" : "Favoritar \(sound.name)")
                }
                .padding(.leading, 6)
                .padding(.trailing, 5)
                .frame(maxHeight: .infinity)
                .background(Theme.surfaceHighest, in: UnevenRoundedRectangle(bottomTrailingRadius: 8, topTrailingRadius: 8))
            }
        }
        .onHover { hovering = $0 }
        .help(store.voice.isConnected ? "Tocar \(sound.name) na sala" : "Ouvir \(sound.name)")
        .contextMenu {
            Button(favorite ? "Tirar dos favoritos" : "Favoritar") { board.toggleFavorite(sound.id) }
            Button("Definir atalho…") { WindowRouter.shared.showSettings(tab: .shortcuts) }
        }
    }
}
