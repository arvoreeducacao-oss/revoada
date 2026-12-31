import Foundation

@MainActor
final class RealtimeSocket {
    var onEvent: ((ServerEvent) -> Void)?
    var onStateChange: ((Bool) -> Void)?
    var onUnauthorized: (() -> Void)?

    private let api: APIClient
    private let session = URLSession(configuration: .default)
    private var task: URLSessionWebSocketTask?
    private var reconnect: Task<Void, Never>?
    private var generation = 0
    private var wanted = false
    private static let reconnectDelay: Duration = .seconds(2)
    private static let unauthorizedCloseCode = 4001

    init(api: APIClient) {
        self.api = api
    }

    func connect() {
        wanted = true
        open()
    }

    func disconnect() {
        wanted = false
        generation += 1
        reconnect?.cancel()
        reconnect = nil
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
        onStateChange?(false)
    }

    func send<T: Encodable>(_ payload: T) {
        guard let task, let data = try? JSONEncoder().encode(payload), let text = String(data: data, encoding: .utf8) else { return }
        task.send(.string(text)) { _ in }
    }

    private func open() {
        guard wanted, let url = api.webSocketURL else { return }
        generation += 1
        let current = generation
        task?.cancel(with: .goingAway, reason: nil)
        let next = session.webSocketTask(with: url)
        next.maximumMessageSize = 16 * 1024 * 1024
        task = next
        next.resume()
        receive(from: next, generation: current)
    }

    private func receive(from socket: URLSessionWebSocketTask, generation current: Int) {
        socket.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.generation == current else { return }
                switch result {
                case let .success(message):
                    self.handle(message)
                    self.receive(from: socket, generation: current)
                case .failure:
                    self.closed(socket)
                }
            }
        }
    }

    private func handle(_ message: URLSessionWebSocketTask.Message) {
        let data: Data? = switch message {
        case let .string(text): text.data(using: .utf8)
        case let .data(raw): raw
        @unknown default: nil
        }
        guard let data, let event = try? JSONDecoder().decode(ServerEvent.self, from: data) else { return }
        if case .ready = event { onStateChange?(true) }
        onEvent?(event)
    }

    private func closed(_ socket: URLSessionWebSocketTask) {
        onStateChange?(false)
        if socket.closeCode.rawValue == Self.unauthorizedCloseCode {
            wanted = false
            onUnauthorized?()
            return
        }
        guard wanted else { return }
        reconnect?.cancel()
        reconnect = Task { [weak self] in
            try? await Task.sleep(for: Self.reconnectDelay)
            guard !Task.isCancelled else { return }
            self?.open()
        }
    }
}
