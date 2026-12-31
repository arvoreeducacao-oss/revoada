import AVFoundation

enum UISound: String {
    case micOn = "mic-on"
    case micOff = "mic-off"
    case hearOn = "hear-on"
    case hearOff = "hear-off"
    case poke
    case mentioned
}

enum MelodyMoment: String {
    case enter, leave

    static let count = 24

    func file(for melody: Int?) -> String {
        "\(rawValue)-\((melody ?? 0) % Self.count + 1)"
    }
}

@MainActor
final class UISounds {
    static let shared = UISounds()

    private var players: [String: AVAudioPlayer] = [:]
    private static let volume: Float = 0.5
    private static let enabledKey = "parrot.uiSounds.enabled"

    var isEnabled: Bool {
        get { UserDefaults.standard.object(forKey: Self.enabledKey) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: Self.enabledKey) }
    }

    func play(_ sound: UISound) { play(file: sound.rawValue) }

    func play(_ moment: MelodyMoment, melody: Int?) { play(file: moment.file(for: melody)) }

    private func play(file: String) {
        guard isEnabled, let player = player(for: file) else { return }
        player.currentTime = 0
        player.play()
    }

    private func player(for file: String) -> AVAudioPlayer? {
        if let cached = players[file] { return cached }
        guard let url = Bundle.main.resourceURL?.appending(path: "ui-sounds/\(file).mp3"),
              let player = try? AVAudioPlayer(contentsOf: url) else { return nil }
        player.volume = Self.volume
        player.prepareToPlay()
        players[file] = player
        return player
    }
}
