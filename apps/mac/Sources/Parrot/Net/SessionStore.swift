import Foundation

enum SessionStore {
    private static let serverKey = "parrot.serverUrl"

    private static var tokenFile: URL {
        let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appending(path: Bundle.main.bundleIdentifier ?? "Parrot", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        return directory.appending(path: "session")
    }

    static var serverURL: URL {
        get { UserDefaults.standard.string(forKey: serverKey).flatMap(URL.init(string:)) ?? APIClient.defaultServerURL }
        set { UserDefaults.standard.set(newValue.absoluteString, forKey: serverKey) }
    }

    static var token: String? {
        get {
            guard let data = try? Data(contentsOf: tokenFile), let value = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else { return nil }
            return value
        }
        set {
            guard let newValue else {
                try? FileManager.default.removeItem(at: tokenFile)
                return
            }
            FileManager.default.createFile(atPath: tokenFile.path, contents: Data(newValue.utf8), attributes: [.posixPermissions: 0o600])
        }
    }
}
