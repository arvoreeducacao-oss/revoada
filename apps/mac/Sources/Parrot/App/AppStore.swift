import AppKit
import Foundation
import Observation
import UserNotifications

struct VoiceOccupant: Identifiable {
    let user: User
    let state: VoiceParticipant

    var id: String { user.id }
}

@MainActor
@Observable
final class AppStore {
    enum Phase {
        case loggedOut, connecting, ready
    }

    static let shared = AppStore()
    static let historyPageSize = 50

    private(set) var phase: Phase = .loggedOut
    private(set) var me: User?
    private(set) var users: [String: User] = [:]
    private(set) var channels: [Channel] = []
    private(set) var online: Set<String> = []
    private(set) var voiceParticipants: [VoiceParticipant] = []
    private(set) var messages: [String: [Message]] = [:]
    private(set) var historyExhausted: Set<String> = []
    private(set) var unread: [String: Int] = [:]
    private(set) var mentioned: Set<String> = []
    private(set) var isSocketOpen = false
    var selectedChannelId: String? { didSet { selectionChanged() } }
    var loginError: String?
    var notice: String?

    let api: APIClient
    let voice: VoiceEngine
    let soundboard: Soundboard
    let shortcuts: ShortcutStore
    @ObservationIgnored private let socket: RealtimeSocket
    @ObservationIgnored private var historyLoading: Set<String> = []
    @ObservationIgnored private var noticeDismissal: Task<Void, Never>?
    private static let selectedChannelKey = "parrot.activeChannel"
    private static let noticeDuration: Duration = .seconds(5)

    private init() {
        api = APIClient(serverURL: SessionStore.serverURL, token: SessionStore.token)
        voice = VoiceEngine(api: api)
        soundboard = Soundboard(api: api, voice: voice)
        shortcuts = ShortcutStore()
        socket = RealtimeSocket(api: api)
        socket.onEvent = { [weak self] event in self?.handle(event) }
        socket.onStateChange = { [weak self] open in self?.isSocketOpen = open }
        socket.onUnauthorized = { [weak self] in self?.sessionExpired() }
        voice.onStateChange = { [weak self] in self?.reportVoiceState() }
        voice.melodyOf = { [weak self] userId in
            guard let userId else { return self?.me?.melody }
            return self?.users[userId]?.melody
        }
        shortcuts.onTrigger = { [weak self] target, pressed in self?.perform(target, pressed: pressed) }
    }

    var textChannels: [Channel] { channels.filter { $0.kind == .text }.sorted { $0.position < $1.position } }
    var voiceChannels: [Channel] { channels.filter { $0.kind == .voice }.sorted { $0.position < $1.position } }
    var currentVoiceChannel: Channel? { voice.channelId.flatMap(channel(id:)) }
    var totalUnread: Int { unread.values.reduce(0, +) }

    func channel(id: String) -> Channel? { channels.first { $0.id == id } }
    func user(id: String) -> User? { users[id] }

    func occupants(of channelId: String) -> [VoiceOccupant] {
        voiceParticipants
            .filter { $0.channelId == channelId }
            .compactMap { state in users[state.userId].map { VoiceOccupant(user: $0, state: state) } }
            .sorted { $0.user.name.localizedCaseInsensitiveCompare($1.user.name) == .orderedAscending }
    }

    func voiceChannelId(of userId: String) -> String? {
        voiceParticipants.first { $0.userId == userId }?.channelId
    }

    func start() {
        shortcuts.apply()
        guard api.token != nil else { return }
        phase = .connecting
        socket.connect()
    }

    func login(pasted value: String) {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let token = URLComponents(string: trimmed)?.queryItems?.first { $0.name == "token" }?.value ?? trimmed
        guard !token.isEmpty, !token.contains(" ") else {
            loginError = "Esse código não parece válido."
            return
        }
        loginError = nil
        api.token = token
        SessionStore.token = token
        phase = .connecting
        socket.connect()
    }

    func setServer(_ text: String) -> Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: trimmed), let scheme = url.scheme, ["http", "https"].contains(scheme), url.host() != nil else { return false }
        api.serverURL = url
        SessionStore.serverURL = url
        return true
    }

    func logout() {
        Task {
            await voice.leave(playSound: false)
            await api.logout()
            clearSession()
        }
    }

    func joinVoice(_ channelId: String) {
        guard let channel = channel(id: channelId), channel.kind == .voice else { return }
        Task {
            await voice.join(channelId: channel.id)
            if let error = voice.lastError { show(notice: error) }
        }
    }

    func leaveVoice() {
        Task { await voice.leave() }
    }

    func poke(_ user: User) {
        guard let channelId = voiceChannelId(of: user.id) else { return }
        Task {
            do {
                try await api.poke(channelId: channelId, userId: user.id)
                show(notice: "Você cutucou \(user.name).")
            } catch {
                show(notice: error.localizedDescription)
            }
        }
    }

    func setStatus(_ status: PresenceStatus) {
        Task {
            do { try await api.setStatus(status) } catch { show(notice: error.localizedDescription) }
        }
    }

    func setStatusText(_ text: String) {
        Task {
            do { try await api.setStatusText(text) } catch { show(notice: error.localizedDescription) }
        }
    }

    func loadHistory(_ channelId: String) {
        guard messages[channelId] == nil else { return }
        fetchHistory(channelId, before: nil)
    }

    func loadOlder(_ channelId: String) {
        guard let oldest = messages[channelId]?.first else { return }
        fetchHistory(channelId, before: oldest.id)
    }

    func send(_ text: String, to channelId: String, replyTo: String?, attachments: [Attachment] = []) {
        let content = encodeMentions(text.trimmingCharacters(in: .whitespacesAndNewlines))
        guard !content.isEmpty || !attachments.isEmpty else { return }
        Task {
            do { try await api.sendMessage(channelId: channelId, content: content, replyTo: replyTo, attachmentIds: attachments.map(\.id)) } catch { show(notice: error.localizedDescription) }
        }
    }

    func upload(_ fileURL: URL) async -> Attachment? {
        do {
            return try await api.uploadAttachment(fileURL: fileURL)
        } catch {
            show(notice: error.localizedDescription)
            return nil
        }
    }

    func edit(_ message: Message, content: String) {
        let clean = encodeMentions(content.trimmingCharacters(in: .whitespacesAndNewlines))
        guard !clean.isEmpty, clean != message.content else { return }
        Task {
            do { try await api.editMessage(channelId: message.channelId, messageId: message.id, content: clean) } catch { show(notice: error.localizedDescription) }
        }
    }

    func delete(_ message: Message) {
        Task {
            do { try await api.deleteMessage(channelId: message.channelId, messageId: message.id) } catch { show(notice: error.localizedDescription) }
        }
    }

    func toggleReaction(_ emoji: String, on message: Message) {
        guard let me else { return }
        let mine = message.reactions.first { $0.emoji == emoji }?.userIds.contains(me.id) ?? false
        Task {
            do { try await api.setReaction(channelId: message.channelId, messageId: message.id, emoji: emoji, on: !mine) } catch { show(notice: error.localizedDescription) }
        }
    }

    func show(notice text: String) {
        notice = text
        noticeDismissal?.cancel()
        noticeDismissal = Task { [weak self] in
            try? await Task.sleep(for: Self.noticeDuration)
            guard !Task.isCancelled else { return }
            self?.notice = nil
        }
    }

    func displayText(_ content: String) -> String {
        guard content.contains("<@") else { return content }
        var output = content
        for user in users.values where output.contains("<@\(user.id)>") {
            output = output.replacingOccurrences(of: "<@\(user.id)>", with: "@\(user.name)")
        }
        return output
    }

    func perform(_ target: ShortcutTarget, pressed: Bool) {
        switch target {
        case let .sound(id):
            if pressed { soundboard.play(id: id) }
        case let .action(action):
            perform(action, pressed: pressed)
        }
    }

    func perform(_ action: ShortcutAction, pressed: Bool = true) {
        switch action {
        case .pushToTalk:
            voice.pushToTalk(pressed: pressed)
            return
        case .pushToMute:
            voice.pushToMute(pressed: pressed)
            return
        default:
            break
        }
        guard pressed else { return }
        switch action {
        case .toggleMute: voice.toggleMute()
        case .toggleDeafen: voice.toggleDeafen()
        case .leaveVoice: leaveVoice()
        case .rejoinLastRoom:
            if !voice.isConnected, let last = voice.lastRoomId { joinVoice(last) }
        case .palette: PaletteController.shared.toggle()
        case .toggleWindow: WindowRouter.shared.toggleMain()
        case .toggleCamera: Task { await voice.toggleCamera() }
        case .stopSounds: soundboard.stopAll()
        case .pushToTalk, .pushToMute: break
        }
    }

    private func handle(_ event: ServerEvent) {
        switch event {
        case let .ready(me, users, channels, online, voice):
            self.me = me
            self.users = Dictionary(users.map { ($0.id, $0) }) { _, latest in latest }
            self.channels = channels
            self.online = Set(online)
            voiceParticipants = voice
            phase = .ready
            restoreSelection()
            reportVoiceState()
            Task { await soundboard.load() }
            requestNotificationPermission()
        case let .message(message):
            received(message)
        case let .messageUpdated(message):
            guard let index = messages[message.channelId]?.firstIndex(where: { $0.id == message.id }) else { return }
            messages[message.channelId]?[index] = message
        case let .messageDeleted(channelId, messageId):
            messages[channelId]?.removeAll { $0.id == messageId }
        case let .presence(userId, isOnline):
            if isOnline { online.insert(userId) } else { online.remove(userId) }
        case let .user(user):
            users[user.id] = user
            if user.id == me?.id { me = user }
        case let .channel(channel):
            channels.removeAll { $0.id == channel.id }
            channels.append(channel)
        case let .channelDeleted(channelId):
            channels.removeAll { $0.id == channelId }
            messages[channelId] = nil
            if selectedChannelId == channelId { selectedChannelId = textChannels.first?.id }
        case let .voice(participants):
            voiceParticipants = participants
        case let .voiceMoved(userId, channelId, byUserId):
            guard userId == me?.id, voice.isConnected, voice.channelId != channelId else { return }
            let mover = users[byUserId]?.name
            let room = channel(id: channelId)?.name ?? "outra sala"
            show(notice: mover.map { "\($0) moveu você para \(room)." } ?? "Você foi para \(room).")
            joinVoice(channelId)
        case let .poke(_, byUserId):
            UISounds.shared.play(.poke)
            let name = users[byUserId]?.name ?? "Alguém"
            show(notice: "\(name) cutucou você.")
            notify(title: "\(name) cutucou você", body: "Tem gente chamando na sala de voz.", evenInDoNotDisturb: true)
        case let .sound(sound):
            soundboard.upsert(sound)
        case let .soundDeleted(soundId):
            soundboard.remove(id: soundId)
            shortcuts.forgetSounds(except: Set(soundboard.sounds.map(\.id)))
        case .typing, .soundPlayed, .unknown:
            break
        }
    }

    private func received(_ message: Message) {
        if messages[message.channelId] != nil, messages[message.channelId]?.contains(where: { $0.id == message.id }) == false {
            messages[message.channelId]?.append(message)
        }
        guard message.author.id != me?.id else { return }
        let isVisible = selectedChannelId == message.channelId && NSApp.isActive && WindowRouter.shared.isMainVisible
        guard !isVisible else { return }
        unread[message.channelId, default: 0] += 1
        guard mentions(message.content) else { return }
        mentioned.insert(message.channelId)
        guard me?.status != .dnd else { return }
        UISounds.shared.play(.mentioned)
        let channelName = channel(id: message.channelId).map { "#\($0.name)" } ?? "Revoada"
        notify(title: "\(message.author.name) em \(channelName)", body: displayText(message.content))
    }

    private func mentions(_ content: String) -> Bool {
        guard let me else { return false }
        if content.contains("<@\(me.id)>") { return true }
        return content.range(of: #"(^|\s)@(everyone|here|todos|aqui)\b"#, options: .regularExpression) != nil
    }

    private func encodeMentions(_ text: String) -> String {
        guard text.contains("@") else { return text }
        var output = text
        for user in users.values.sorted(by: { $0.name.count > $1.name.count }) where output.localizedCaseInsensitiveContains("@\(user.name)") {
            output = output.replacingOccurrences(of: "@\(user.name)", with: "<@\(user.id)>", options: .caseInsensitive)
        }
        return output
    }

    private func fetchHistory(_ channelId: String, before: String?) {
        guard !historyLoading.contains(channelId) else { return }
        historyLoading.insert(channelId)
        Task {
            defer { historyLoading.remove(channelId) }
            guard let page = try? await api.messages(channelId: channelId, before: before) else { return }
            if page.count < Self.historyPageSize { historyExhausted.insert(channelId) }
            let known = Set((messages[channelId] ?? []).map(\.id))
            let merged = page.filter { !known.contains($0.id) } + (messages[channelId] ?? [])
            messages[channelId] = merged.sorted { $0.createdAt < $1.createdAt }
        }
    }

    private func selectionChanged() {
        guard let selectedChannelId else { return }
        unread[selectedChannelId] = nil
        mentioned.remove(selectedChannelId)
        UserDefaults.standard.set(selectedChannelId, forKey: Self.selectedChannelKey)
    }

    func markSelectedAsRead() {
        selectionChanged()
    }

    private func restoreSelection() {
        if let selectedChannelId, channel(id: selectedChannelId) != nil { return }
        let saved = UserDefaults.standard.string(forKey: Self.selectedChannelKey)
        selectedChannelId = saved.flatMap(channel(id:))?.id ?? textChannels.first?.id ?? voiceChannels.first?.id
    }

    private func reportVoiceState() {
        guard phase == .ready else { return }
        socket.send(VoiceStatePayload(channelId: voice.channelId, muted: voice.micMuted, deafened: voice.deafened, camera: voice.cameraEnabled, screen: voice.screenEnabled))
    }

    private func sessionExpired() {
        Task {
            await voice.leave(playSound: false)
            clearSession()
            loginError = "Sua sessão expirou. Entre de novo."
        }
    }

    private func clearSession() {
        socket.disconnect()
        api.token = nil
        SessionStore.token = nil
        me = nil
        users = [:]
        channels = []
        online = []
        voiceParticipants = []
        messages = [:]
        unread = [:]
        mentioned = []
        historyExhausted = []
        phase = .loggedOut
    }

    private func requestNotificationPermission() {
        guard Bundle.main.bundleIdentifier != nil else { return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func notify(title: String, body: String, evenInDoNotDisturb: Bool = false) {
        guard Bundle.main.bundleIdentifier != nil, evenInDoNotDisturb || me?.status != .dnd else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }
}
