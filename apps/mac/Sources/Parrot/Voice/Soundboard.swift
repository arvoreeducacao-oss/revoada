import AVFoundation
import Foundation
import Observation

enum SoundboardError: LocalizedError {
    case unsupportedFormat

    var errorDescription: String? { "Esse som está num formato que o app do Mac ainda não toca." }
}

@MainActor
@Observable
final class Soundboard {
    private(set) var sounds: [Sound] = []
    private(set) var favorites: Set<String>
    private(set) var recents: [String]
    private(set) var loading: Set<String> = []
    var listenVolume: Int { didSet { listenSettingsChanged() } }
    var listenMuted: Bool { didSet { listenSettingsChanged() } }
    var lastError: String?

    @ObservationIgnored private let api: APIClient
    @ObservationIgnored private let voice: VoiceEngine
    @ObservationIgnored private var monitors: [AVAudioPlayer] = []

    private static let favoritesKey = "parrot.soundboard.favorites"
    private static let recentsKey = "parrot.soundboard.recents"
    private static let volumeKey = "parrot.soundboard.volume"
    private static let mutedKey = "parrot.soundboard.muted"
    private static let recentsLimit = 12

    init(api: APIClient, voice: VoiceEngine) {
        self.api = api
        self.voice = voice
        let defaults = UserDefaults.standard
        favorites = Set(defaults.stringArray(forKey: Self.favoritesKey) ?? [])
        recents = defaults.stringArray(forKey: Self.recentsKey) ?? []
        listenVolume = defaults.object(forKey: Self.volumeKey) as? Int ?? 100
        listenMuted = defaults.bool(forKey: Self.mutedKey)
        voice.soundboardGain = listenGain
    }

    var listenGain: Double { listenMuted ? 0 : VolumeCurve.gain(percent: Double(listenVolume)) }

    var ordered: [Sound] {
        sounds.sorted { left, right in
            let leftFavorite = favorites.contains(left.id)
            let rightFavorite = favorites.contains(right.id)
            if leftFavorite != rightFavorite { return leftFavorite }
            return left.name.localizedCaseInsensitiveCompare(right.name) == .orderedAscending
        }
    }

    func sound(id: String) -> Sound? { sounds.first { $0.id == id } }

    func load() async {
        guard let loaded = try? await api.sounds() else { return }
        sounds = loaded
    }

    func upsert(_ sound: Sound) {
        if let index = sounds.firstIndex(where: { $0.id == sound.id }) {
            sounds[index] = sound
        } else {
            sounds.append(sound)
        }
    }

    func remove(id: String) {
        sounds.removeAll { $0.id == id }
    }

    func toggleFavorite(_ id: String) {
        if favorites.contains(id) { favorites.remove(id) } else { favorites.insert(id) }
        UserDefaults.standard.set(Array(favorites), forKey: Self.favoritesKey)
    }

    func play(id: String) {
        guard let sound = sound(id: id) else { return }
        Task { await play(sound) }
    }

    func play(_ sound: Sound) async {
        guard !loading.contains(sound.id) else { return }
        loading.insert(sound.id)
        defer { loading.remove(sound.id) }
        do {
            let prepared = try await preparedFile(for: sound)
            monitor(prepared.url)
            remember(sound.id)
            guard let channelId = voice.channelId else { return }
            let sent = await voice.transmit(soundKey: prepared.url.lastPathComponent, file: prepared.url, duration: prepared.duration)
            if sent { try? await api.announceSound(id: sound.id, channelId: channelId) }
        } catch {
            lastError = (error as? LocalizedError)?.errorDescription ?? "Não consegui tocar \(sound.name)."
        }
    }

    func stopAll() {
        monitors.forEach { $0.stop() }
        monitors.removeAll()
        Task { await voice.stopTransmittedSounds() }
    }

    private func monitor(_ url: URL) {
        monitors.removeAll { !$0.isPlaying }
        guard listenGain > 0, let player = try? AVAudioPlayer(contentsOf: url) else { return }
        player.volume = Float(min(1, listenGain))
        player.play()
        monitors.append(player)
    }

    private func remember(_ id: String) {
        recents = Array(([id] + recents.filter { $0 != id }).prefix(Self.recentsLimit))
        UserDefaults.standard.set(recents, forKey: Self.recentsKey)
    }

    private func listenSettingsChanged() {
        UserDefaults.standard.set(listenVolume, forKey: Self.volumeKey)
        UserDefaults.standard.set(listenMuted, forKey: Self.mutedKey)
        voice.soundboardGain = listenGain
        monitors.forEach { $0.volume = Float(min(1, listenGain)) }
    }

    private func preparedFile(for sound: Sound) async throws -> (url: URL, duration: TimeInterval) {
        let directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "Parrot/sounds", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let target = directory.appending(path: "\(sound.id)-\(Int(sound.volume)).caf")
        if let existing = try? AVAudioFile(forReading: target) {
            return (target, Double(existing.length) / existing.processingFormat.sampleRate)
        }
        let data = try await api.download(api.soundFileURL(id: sound.id))
        let gain = Float(sound.volume / 100)
        return try await Task.detached(priority: .userInitiated) {
            try Self.transcode(data, mime: sound.mime, gain: gain, to: target)
        }.value
    }

    private nonisolated static func transcode(_ data: Data, mime: String, gain: Float, to target: URL) throws -> (url: URL, duration: TimeInterval) {
        let extensions = ["audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/webm": "webm", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/flac": "flac"]
        let source = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).\(extensions[mime.lowercased()] ?? "mp3")")
        try data.write(to: source)
        defer { try? FileManager.default.removeItem(at: source) }
        guard let input = try? AVAudioFile(forReading: source), input.length > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: input.processingFormat, frameCapacity: AVAudioFrameCount(input.length)) else {
            throw SoundboardError.unsupportedFormat
        }
        try input.read(into: buffer)
        if gain != 1, let channels = buffer.floatChannelData {
            for channel in 0 ..< Int(buffer.format.channelCount) {
                let samples = channels[channel]
                for frame in 0 ..< Int(buffer.frameLength) {
                    samples[frame] = max(-1, min(1, samples[frame] * gain))
                }
            }
        }
        let staging = target.deletingLastPathComponent().appending(path: "\(UUID().uuidString).caf")
        do {
            let output = try AVAudioFile(forWriting: staging, settings: buffer.format.settings, commonFormat: .pcmFormatFloat32, interleaved: false)
            try output.write(from: buffer)
        }
        _ = try? FileManager.default.replaceItemAt(target, withItemAt: staging)
        if !FileManager.default.fileExists(atPath: target.path) { try FileManager.default.moveItem(at: staging, to: target) }
        return (target, Double(buffer.frameLength) / buffer.format.sampleRate)
    }
}
