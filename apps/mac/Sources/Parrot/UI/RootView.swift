import SwiftUI

struct RootView: View {
    @Environment(AppStore.self) private var store

    private static let soundboardWidth: CGFloat = 640
    private static let controlsHeight: CGFloat = 84

    var body: some View {
        ZStack(alignment: .top) {
            if store.phase == .ready {
                HStack(spacing: 0) {
                    SidebarView().frame(width: Theme.sidebarWidth)
                    detail
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(Theme.bgLower)
                        .overlay(alignment: soundboardOnStage ? .bottom : .bottomLeading) { soundboard }
                }
                .background(Theme.bgLowest)
                .floatingMenuHost()
                if Chrome.shared.settingsOpen { SettingsOverlay() }
            } else {
                LoginView()
            }
            if let notice = store.notice {
                NoticeBanner(text: notice).padding(.top, 12)
            }
        }
        .animation(.easeOut(duration: 0.2), value: store.notice)
        .animation(.easeOut(duration: 0.16), value: Chrome.shared.settingsOpen)
        .animation(.easeOut(duration: 0.16), value: Chrome.shared.soundboardOpen)
        .preferredColorScheme(.dark)
        .tint(Theme.accent)
        .environment(\.openURL, OpenURLAction { $0.isWebLink ? .systemAction : .discarded })
        .ignoresSafeArea()
        .frame(minWidth: 940, minHeight: 600)
    }

    private var soundboardOnStage: Bool {
        guard let selected = store.selectedChannelId else { return false }
        return selected == store.voice.channelId
    }

    @ViewBuilder private var soundboard: some View {
        if Chrome.shared.soundboardOpen {
            GeometryReader { geometry in
                SoundboardView(close: { Chrome.shared.soundboardOpen = false })
                    .frame(width: min(Self.soundboardWidth, geometry.size.width - 24))
                    .frame(maxHeight: geometry.size.height * 0.72)
                    .fixedSize(horizontal: false, vertical: true)
                    .elevated()
                    .padding(.bottom, soundboardOnStage ? Self.controlsHeight : 12)
                    .padding(.horizontal, 12)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: soundboardOnStage ? .bottom : .bottomLeading)
            }
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }

    @ViewBuilder private var detail: some View {
        if let channel = store.selectedChannelId.flatMap(store.channel(id:)) {
            switch channel.kind {
            case .text: ChatView(channel: channel).id(channel.id)
            case .voice: VoiceRoomView(channel: channel).id(channel.id)
            }
        } else {
            Text("Escolha um canal na barra lateral.").typo(16).foregroundStyle(Theme.muted)
        }
    }
}
