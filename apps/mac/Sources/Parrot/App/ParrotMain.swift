import AppKit

@main
enum ParrotMain {
    @MainActor
    static func main() {
        UserDefaults.standard.set(0, forKey: "AppleFontSmoothing")
        let delegate = AppDelegate()
        NSApplication.shared.delegate = delegate
        NSApplication.shared.run()
    }
}
