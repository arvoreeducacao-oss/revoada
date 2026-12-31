import AVFoundation
import Foundation
import LiveKit
import Observation

struct VoiceTile: Identifiable {
    let id: String
    let name: String
    let isLocal: Bool
    let speaking: Bool
    let camera: VideoTrack?
    let screen: VideoTrack?
}

struct ScreenSource: Identifiable {
    let id: String
    let title: String
    let isDisplay: Bool
    let source: MacOSScreenCaptureSource
}

private final class RoomBridge: NSObject, RoomDelegate, @unchecked Sendable {
    var onChange: (@MainActor () -> Void)?
    var onDisconnect: (@MainActor (Room, LiveKitError?) -> Void)?
    var onPresence: (@MainActor (MelodyMoment, String?) -> Void)?

    private func changed() {
        Task { @MainActor in self.onChange?() }
    }

    func room(_ room: Room, didDisconnectWithError error: LiveKitError?) {
        Task { @MainActor in self.onDisconnect?(room, error) }
    }

    func room(_: Room, participantDidConnect participant: RemoteParticipant) {
        let userId = participant.identity?.stringValue
        Task { @MainActor in
            self.onPresence?(.enter, userId)
            self.onChange?()
        }
    }

    func room(_: Room, participantDidDisconnect participant: RemoteParticipant) {
        let userId = participant.identity?.stringValue
        Task { @MainActor in
            self.onPresence?(.leave, userId)
            self.onChange?()
        }
    }

    func room(_: Room, didUpdateConnectionState _: ConnectionState, from _: ConnectionState) { changed() }
    func room(_: Room, didUpdateSpeakingParticipants _: [Participant]) { changed() }
    func room(_: Room, participant _: RemoteParticipant, didSubscribeTrack _: RemoteTrackPublication) { changed() }
    func room(_: Room, participant _: RemoteParticipant, didUnsubscribeTrack _: RemoteTrackPublication) { changed() }
    func room(_: Room, participant _: RemoteParticipant, didUnpublishTrack _: RemoteTrackPublication) { changed() }
    func room(_: Room, participant _: LocalParticipant, didPublishTrack _: LocalTrackPublication) { changed() }
    func room(_: Room, participant _: LocalParticipant, didUnpublishTrack _: LocalTrackPublication) { changed() }
    func room(_: Room, participant _: Participant, trackPublication _: TrackPublication, didUpdateIsMuted _: Bool) { changed() }
}

@MainActor
@Observable
final class VoiceEngine {
    static let soundboardTrackName = "soundboard"

    private(set) var channelId: String?
    private(set) var connectingChannelId: String?
    private(set) var isReconnecting = false
    private(set) var micMuted = false
    private(set) var deafened = false
    private(set) var cameraEnabled = false
    private(set) var screenEnabled = false
    private(set) var microphoneDenied = false
    private(set) var tiles: [VoiceTile] = []
    private(set) var speaking: Set<String> = []
    private(set) var inputDevices: [AudioDevice] = []
    private(set) var outputDevices: [AudioDevice] = []
    private(set) var inputDeviceId = ""
    private(set) var outputDeviceId = ""
    private(set) var volumes: [String: Int]
    private(set) var locallyMuted: Set<String> = []
    var lastError: String?
    var soundboardGain: Double = 1 { didSet { applyVolumes() } }
    var dictationEnabled: Bool { didSet { dictationPreferenceChanged() } }

    @ObservationIgnored var onStateChange: (() -> Void)?
    @ObservationIgnored var melodyOf: (@MainActor (String?) -> Int?)?
    @ObservationIgnored private let api: APIClient
    @ObservationIgnored private let bridge = RoomBridge()
    @ObservationIgnored private var room: Room?
    @ObservationIgnored private var micApply: Task<Void, Never>?
    @ObservationIgnored private var soundHolds = 0
    @ObservationIgnored private var micBeforeDeafen: Bool?
    @ObservationIgnored private var mutedBeforePushToTalk: Bool?
    @ObservationIgnored private var mutedBeforePushToMute: Bool?
    @ObservationIgnored private var mutedByDictation = false
    @ObservationIgnored private var dictationWatch: DictationWatch?
    @ObservationIgnored private var preparedSounds: [String: SoundHandle] = [:]

    private static let volumesKey = "parrot.voice.volumes"
    private static let lastRoomKey = "parrot.voice.lastRoom"
    private static let dictationKey = "parrot.voice.dictation"
    private static let inputKey = "parrot.voice.inputDevice"
    private static let outputKey = "parrot.voice.outputDevice"
    private static let musicId = "music"
    private static let soundTail: Duration = .milliseconds(350)

    init(api: APIClient) {
        self.api = api
        let defaults = UserDefaults.standard
        volumes = (defaults.dictionary(forKey: Self.volumesKey) as? [String: Int]) ?? [:]
        dictationEnabled = defaults.object(forKey: Self.dictationKey) as? Bool ?? true
        bridge.onChange = { [weak self] in self?.refresh() }
        bridge.onDisconnect = { [weak self] room, error in self?.roomDisconnected(room, error: error) }
        bridge.onPresence = { [weak self] moment, userId in self?.playMelody(moment, userId: userId) }
        dictationWatch = DictationWatch { [weak self] active in
            Task { @MainActor in self?.dictationChanged(active) }
        }
    }

    var isConnected: Bool { channelId != nil }
    var lastRoomId: String? { UserDefaults.standard.string(forKey: Self.lastRoomKey) }
    var isSpeaking: Bool { tiles.first(where: \.isLocal)?.speaking ?? false }

    func join(channelId target: String) async {
        guard target != channelId, target != connectingChannelId else { return }
        if room != nil { await leave(playSound: false) }
        connectingChannelId = target
        lastError = nil
        do {
            let credentials = try await api.voiceToken(channelId: target)
            guard connectingChannelId == target else { return }
            let next = Room(delegate: bridge, roomOptions: RoomOptions(adaptiveStream: true, dynacast: true))
            try await next.connect(url: credentials.url, token: credentials.token)
            guard connectingChannelId == target else {
                await next.disconnect()
                return
            }
            room = next
            channelId = target
            connectingChannelId = nil
            UserDefaults.standard.set(target, forKey: Self.lastRoomKey)
            refresh()
            onStateChange?()
            playMelody(.enter, userId: nil)
            await publishMicrophone()
            loadDevices()
            refresh()
            if dictationEnabled { dictationWatch?.start() }
        } catch {
            guard connectingChannelId == target else { return }
            connectingChannelId = nil
            lastError = (error as? APIError)?.message ?? "Não consegui entrar na sala."
        }
        onStateChange?()
    }

    private func playMelody(_ moment: MelodyMoment, userId: String?) {
        guard userId != Self.musicId else { return }
        UISounds.shared.play(moment, melody: melodyOf?(userId))
    }

    func leave(playSound: Bool = true) async {
        connectingChannelId = nil
        guard let current = room else { return }
        room = nil
        dictationWatch?.stop()
        await releaseSounds()
        await current.disconnect()
        resetRoomState()
        if playSound { playMelody(.leave, userId: nil) }
        onStateChange?()
    }

    func toggleMute() {
        setMuted(!micMuted)
    }

    func setMuted(_ muted: Bool, playSound: Bool = true) {
        if !muted, deafened {
            setDeafened(false)
            return
        }
        guard muted != micMuted else { return }
        micMuted = muted
        mutedByDictation = false
        if playSound { UISounds.shared.play(muted ? .micOff : .micOn) }
        applyMicState()
        onStateChange?()
    }

    func toggleDeafen() {
        setDeafened(!deafened)
    }

    func setDeafened(_ next: Bool) {
        guard next != deafened else { return }
        deafened = next
        UISounds.shared.play(next ? .hearOff : .hearOn)
        if next {
            micBeforeDeafen = !micMuted
            micMuted = true
        } else {
            micMuted = !(micBeforeDeafen ?? true)
            micBeforeDeafen = nil
        }
        applyMicState()
        applyVolumes()
        onStateChange?()
    }

    func pushToTalk(pressed: Bool) {
        guard room != nil else { return }
        if pressed {
            guard mutedBeforePushToTalk == nil else { return }
            mutedBeforePushToTalk = micMuted
            if deafened { return }
            setMuted(false, playSound: false)
        } else {
            guard mutedBeforePushToTalk != nil else { return }
            mutedBeforePushToTalk = nil
            setMuted(true, playSound: false)
        }
    }

    func pushToMute(pressed: Bool) {
        guard room != nil else { return }
        if pressed {
            guard mutedBeforePushToMute == nil else { return }
            mutedBeforePushToMute = micMuted
            setMuted(true, playSound: false)
        } else {
            guard let before = mutedBeforePushToMute else { return }
            mutedBeforePushToMute = nil
            if !deafened { setMuted(before, playSound: false) }
        }
    }

    func toggleCamera() async {
        guard let room else { return }
        guard await Self.requestAccess(for: .video) else {
            lastError = "A Revoada não tem permissão para usar a câmera. Libere em Ajustes do Sistema › Privacidade e Segurança › Câmera."
            return
        }
        do {
            try await room.localParticipant.setCamera(enabled: !cameraEnabled)
        } catch {
            lastError = "Não consegui ligar a câmera."
        }
        refresh()
        onStateChange?()
    }

    func screenSources() async -> [ScreenSource] {
        let displays = (try? await MacOSScreenCapturer.sources(for: .display)) ?? []
        let windows = (try? await MacOSScreenCapturer.sources(for: .window)) ?? []
        let displayItems = displays.compactMap { $0 as? MacOSDisplay }.enumerated().map { index, display in
            ScreenSource(id: "display:\(display.displayID)", title: displays.count > 1 ? "Tela \(index + 1)" : "Tela inteira", isDisplay: true, source: display)
        }
        let windowItems = windows.compactMap { $0 as? MacOSWindow }.compactMap { window -> ScreenSource? in
            guard let title = window.title, !title.isEmpty, window.windowLayer == 0, let app = window.owningApplication?.applicationName, !app.isEmpty else { return nil }
            return ScreenSource(id: "window:\(window.windowID)", title: "\(app) · \(title)", isDisplay: false, source: window)
        }
        return displayItems + windowItems
    }

    func startScreenShare(_ source: ScreenSource) async {
        guard let room else { return }
        await stopScreenShare()
        do {
            let track = await LocalVideoTrack.createMacOSScreenShareTrack(source: source.source)
            try await room.localParticipant.publish(videoTrack: track)
        } catch {
            lastError = "Não consegui compartilhar a tela. Confira a permissão de Gravação de Tela nos Ajustes do Sistema."
        }
        refresh()
        onStateChange?()
    }

    func stopScreenShare() async {
        guard let room, screenEnabled else { return }
        _ = try? await room.localParticipant.setScreenShare(enabled: false)
        refresh()
        onStateChange?()
    }

    func volume(for identity: String) -> Int { volumes[identity] ?? 100 }

    func setVolume(_ percent: Int, for identity: String) {
        volumes[identity] = min(200, max(0, percent))
        UserDefaults.standard.set(volumes, forKey: Self.volumesKey)
        applyVolumes()
    }

    func setLocallyMuted(_ muted: Bool, identity: String) {
        if muted { locallyMuted.insert(identity) } else { locallyMuted.remove(identity) }
        applyVolumes()
    }

    func selectInput(_ deviceId: String) {
        guard let device = AudioManager.shared.inputDevices.first(where: { $0.deviceId == deviceId }) else { return }
        AudioManager.shared.inputDevice = device
        UserDefaults.standard.set(deviceId, forKey: Self.inputKey)
        inputDeviceId = deviceId
    }

    func selectOutput(_ deviceId: String) {
        guard let device = AudioManager.shared.outputDevices.first(where: { $0.deviceId == deviceId }) else { return }
        AudioManager.shared.outputDevice = device
        UserDefaults.standard.set(deviceId, forKey: Self.outputKey)
        outputDeviceId = deviceId
    }

    func loadDevices() {
        let manager = AudioManager.shared
        inputDevices = manager.inputDevices
        outputDevices = manager.outputDevices
        let defaults = UserDefaults.standard
        if let saved = defaults.string(forKey: Self.inputKey), saved != manager.inputDevice.deviceId, let device = inputDevices.first(where: { $0.deviceId == saved }) {
            manager.inputDevice = device
        }
        if let saved = defaults.string(forKey: Self.outputKey), saved != manager.outputDevice.deviceId, let device = outputDevices.first(where: { $0.deviceId == saved }) {
            manager.outputDevice = device
        }
        inputDeviceId = manager.inputDevice.deviceId
        outputDeviceId = manager.outputDevice.deviceId
    }

    func transmit(soundKey: String, file: URL, duration: TimeInterval) async -> Bool {
        guard room != nil, !microphoneDenied else { return false }
        do {
            let handle: SoundHandle
            if let cached = preparedSounds[soundKey] {
                handle = cached
            } else {
                handle = try await SoundPlayer.shared.prepare(fileURL: file, named: soundKey)
                preparedSounds[soundKey] = handle
            }
            soundHolds += 1
            applyMicState()
            await micApply?.value
            try await handle.play(options: SoundPlaybackOptions(mode: .concurrent, destination: .remote))
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(duration) + Self.soundTail)
                self?.releaseSoundHold()
            }
            return true
        } catch {
            return false
        }
    }

    func stopTransmittedSounds() async {
        await SoundPlayer.shared.stopAll(destination: .remote)
    }

    private func releaseSoundHold() {
        soundHolds = max(0, soundHolds - 1)
        applyMicState()
    }

    private func releaseSounds() async {
        let handles = preparedSounds.values
        preparedSounds.removeAll()
        soundHolds = 0
        for handle in handles { await handle.release() }
    }

    private func publishMicrophone() async {
        guard let room else { return }
        microphoneDenied = !(await Self.requestAccess(for: .audio))
        if microphoneDenied {
            micMuted = true
            lastError = "A Revoada não tem permissão para usar o microfone. Libere em Ajustes do Sistema › Privacidade e Segurança › Microfone."
            return
        }
        do {
            try await room.localParticipant.setMicrophone(enabled: true)
            if micMuted { applyMicState() }
        } catch {
            micMuted = true
            lastError = "Não consegui abrir o microfone."
        }
    }

    private func applyMicState() {
        let previous = micApply
        micApply = Task { [weak self] in
            await previous?.value
            guard let self, let room = self.room, !self.microphoneDenied else { return }
            AudioManager.shared.mixer.micVolume = self.micMuted ? 0 : 1
            _ = try? await room.localParticipant.setMicrophone(enabled: !self.micMuted || self.soundHolds > 0)
            self.refresh()
        }
    }

    private func applyVolumes() {
        guard let room else { return }
        for participant in room.remoteParticipants.values {
            let identity = participant.identity?.stringValue ?? ""
            let silenced = deafened || locallyMuted.contains(identity)
            let voice = silenced ? 0 : VolumeCurve.gain(percent: Double(volume(for: identity)))
            let board = silenced ? 0 : soundboardGain
            for publication in participant.audioTracks {
                guard let track = publication.track as? RemoteAudioTrack else { continue }
                let target = publication.name == Self.soundboardTrackName ? board : voice
                if abs(track.volume - target) > 0.001 { track.volume = target }
            }
        }
    }

    private func refresh() {
        guard let room else { return }
        isReconnecting = room.connectionState == .reconnecting
        let local = room.localParticipant
        cameraEnabled = local.isCameraEnabled()
        screenEnabled = local.isScreenShareEnabled()
        let participants: [Participant] = [local] + room.remoteParticipants.values.sorted { ($0.name ?? "") < ($1.name ?? "") }
        tiles = participants.compactMap { participant in
            guard let identity = participant.identity?.stringValue else { return nil }
            return VoiceTile(
                id: identity,
                name: participant.name ?? identity,
                isLocal: participant === local,
                speaking: participant.isSpeaking,
                camera: participant.isCameraEnabled() ? participant.firstCameraVideoTrack : nil,
                screen: participant.isScreenShareEnabled() ? participant.firstScreenShareVideoTrack : nil
            )
        }
        speaking = Set(tiles.filter(\.speaking).map(\.id))
        applyVolumes()
    }

    private func roomDisconnected(_ disconnected: Room, error: LiveKitError?) {
        guard disconnected === room else { return }
        room = nil
        dictationWatch?.stop()
        Task { await releaseSounds() }
        resetRoomState()
        if let error {
            lastError = error.type == .duplicateIdentity ? "Você entrou nessa sala por outro aparelho ou app." : "A conexão com a sala caiu."
        }
        playMelody(.leave, userId: nil)
        onStateChange?()
    }

    private func resetRoomState() {
        channelId = nil
        isReconnecting = false
        tiles = []
        speaking = []
        cameraEnabled = false
        screenEnabled = false
        deafened = false
        micBeforeDeafen = nil
        mutedBeforePushToTalk = nil
        mutedBeforePushToMute = nil
        mutedByDictation = false
        AudioManager.shared.mixer.micVolume = 1
    }

    private func dictationPreferenceChanged() {
        UserDefaults.standard.set(dictationEnabled, forKey: Self.dictationKey)
        guard room != nil else { return }
        if dictationEnabled { dictationWatch?.start() } else { dictationWatch?.stop() }
    }

    private func dictationChanged(_ active: Bool) {
        guard room != nil else { return }
        if active {
            guard !micMuted else { return }
            setMuted(true, playSound: false)
            mutedByDictation = true
        } else if mutedByDictation {
            mutedByDictation = false
            if !deafened { setMuted(false, playSound: false) }
        }
    }

    private static func requestAccess(for media: AVMediaType) async -> Bool {
        switch AVCaptureDevice.authorizationStatus(for: media) {
        case .authorized: true
        case .notDetermined: await AVCaptureDevice.requestAccess(for: media)
        default: false
        }
    }
}
