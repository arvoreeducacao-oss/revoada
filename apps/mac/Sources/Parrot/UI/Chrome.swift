import Observation

@MainActor
@Observable
final class Chrome {
    static let shared = Chrome()

    var isFullScreen = false
    var soundboardOpen = false
    var settingsOpen = false
    var settingsTab: SettingsTab = .account
}
