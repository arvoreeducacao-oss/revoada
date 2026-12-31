import Foundation
import UniformTypeIdentifiers

struct APIError: LocalizedError {
    let status: Int
    let message: String

    var errorDescription: String? { message }
    var isUnauthorized: Bool { status == 401 }
}

struct VoiceToken: Decodable {
    let url: String
    let token: String
}

private struct ErrorBody: Decodable {
    let error: String?
}

private struct Acknowledged: Decodable {}

final class APIClient: @unchecked Sendable {
    static let defaultServerURL = (Bundle.main.object(forInfoDictionaryKey: "RevoadaServerURL") as? String).flatMap(URL.init(string:)) ?? URL(string: "http://localhost:4000")!

    private let lock = NSLock()
    private var storedServerURL: URL
    private var storedToken: String?
    private let session: URLSession

    init(serverURL: URL, token: String?) {
        storedServerURL = serverURL
        storedToken = token
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 20
        session = URLSession(configuration: configuration)
    }

    var serverURL: URL {
        get { lock.withLock { storedServerURL } }
        set { lock.withLock { storedServerURL = newValue } }
    }

    var token: String? {
        get { lock.withLock { storedToken } }
        set { lock.withLock { storedToken = newValue } }
    }

    func absoluteURL(_ path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        let url = URL(string: path, relativeTo: serverURL)?.absoluteURL
        return url?.isWebLink == true ? url : nil
    }

    var webSocketURL: URL? {
        guard let token, var components = URLComponents(url: serverURL, resolvingAgainstBaseURL: false) else { return nil }
        components.scheme = components.scheme == "http" ? "ws" : "wss"
        components.path = "/ws"
        components.queryItems = [URLQueryItem(name: "token", value: token)]
        return components.url
    }

    func loginURL(devEmail: String? = nil) -> URL? {
        guard var components = URLComponents(url: serverURL, resolvingAgainstBaseURL: false) else { return nil }
        if let devEmail {
            components.path = "/auth/dev"
            components.queryItems = [URLQueryItem(name: "email", value: devEmail)]
        } else {
            components.path = "/auth/google"
        }
        return components.url
    }

    func me() async throws -> User { try await request("GET", "/me") }

    func messages(channelId: String, before: String? = nil) async throws -> [Message] {
        try await request("GET", "/channels/\(channelId)/messages" + (before.map { "?before=\($0)" } ?? ""))
    }

    func sendMessage(channelId: String, content: String, replyTo: String?, attachmentIds: [String] = []) async throws {
        let payload: [String: Any] = ["content": content, "replyTo": replyTo ?? NSNull(), "attachmentIds": attachmentIds]
        let _: Message = try await perform("POST", "/channels/\(channelId)/messages", payload: try JSONSerialization.data(withJSONObject: payload), contentType: "application/json")
    }

    func uploadAttachment(fileURL: URL) async throws -> Attachment {
        let boundary = "parrot-\(UUID().uuidString)"
        let mime = UTType(filenameExtension: fileURL.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let name = fileURL.lastPathComponent.replacingOccurrences(of: "\"", with: "_")
        var payload = Data()
        payload.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(name)\"\r\nContent-Type: \(mime)\r\n\r\n".utf8))
        payload.append(try Data(contentsOf: fileURL))
        payload.append(Data("\r\n--\(boundary)--\r\n".utf8))
        return try await perform("POST", "/uploads", payload: payload, contentType: "multipart/form-data; boundary=\(boundary)", timeout: 300)
    }

    func editMessage(channelId: String, messageId: String, content: String) async throws {
        let _: Message = try await request("PATCH", "/channels/\(channelId)/messages/\(messageId)", body: ["content": content])
    }

    func deleteMessage(channelId: String, messageId: String) async throws {
        let _: Acknowledged = try await request("DELETE", "/channels/\(channelId)/messages/\(messageId)")
    }

    func setReaction(channelId: String, messageId: String, emoji: String, on: Bool) async throws {
        let encoded = emoji.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? emoji
        let _: Message = try await request(on ? "PUT" : "DELETE", "/channels/\(channelId)/messages/\(messageId)/reactions/\(encoded)")
    }

    func voiceToken(channelId: String) async throws -> VoiceToken { try await request("GET", "/voice/\(channelId)/token") }

    func poke(channelId: String, userId: String) async throws {
        let _: Acknowledged = try await request("POST", "/voice/\(channelId)/poke", body: ["userId": userId])
    }

    func sounds() async throws -> [Sound] { try await request("GET", "/sounds") }

    func announceSound(id: String, channelId: String) async throws {
        let _: Acknowledged = try await request("POST", "/sounds/\(id)/play", body: ["channelId": channelId])
    }

    func soundFileURL(id: String) -> URL { serverURL.appending(path: "sounds/\(id)/file") }

    func setStatus(_ status: PresenceStatus) async throws {
        let _: User = try await request("PATCH", "/me", body: ["status": status.rawValue])
    }

    func setStatusText(_ text: String) async throws {
        let _: User = try await request("PATCH", "/me", body: ["statusText": text])
    }

    func logout() async {
        let _: Acknowledged? = try? await request("POST", "/auth/logout", body: [String: String]())
    }

    func download(_ url: URL) async throws -> Data {
        let (data, response) = try await session.data(from: url)
        guard let http = response as? HTTPURLResponse, (200 ..< 300).contains(http.statusCode) else {
            throw APIError(status: (response as? HTTPURLResponse)?.statusCode ?? 0, message: "Não consegui baixar o arquivo.")
        }
        return data
    }

    private func request<T: Decodable>(_ method: String, _ path: String, body: [String: String?]? = nil) async throws -> T {
        let payload = try body.map { try JSONSerialization.data(withJSONObject: $0.mapValues { $0 ?? NSNull() as Any }) }
        return try await perform(method, path, payload: payload, contentType: payload == nil ? nil : "application/json")
    }

    private func perform<T: Decodable>(_ method: String, _ path: String, payload: Data?, contentType: String?, timeout: TimeInterval? = nil) async throws -> T {
        guard let url = URL(string: path, relativeTo: serverURL) else { throw APIError(status: 0, message: "Endereço inválido.") }
        var request = URLRequest(url: url)
        request.httpMethod = method
        if let timeout { request.timeoutInterval = timeout }
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "authorization") }
        if let payload, let contentType {
            request.setValue(contentType, forHTTPHeaderField: "content-type")
            request.httpBody = payload
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw APIError(status: 0, message: "Não consegui falar com o servidor.")
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200 ..< 300).contains(status) else {
            let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
            throw APIError(status: status, message: message ?? "O servidor respondeu \(status).")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }
}

extension URL {
    var isWebLink: Bool {
        guard let scheme = scheme?.lowercased() else { return false }
        return scheme == "http" || scheme == "https"
    }
}
