import AppKit
import AuthenticationServices
import SwiftUI

@MainActor
final class WebLogin: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?

    func start(url: URL) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "parrot") { callback, error in
                if let callback {
                    continuation.resume(returning: callback.absoluteString)
                } else {
                    continuation.resume(throwing: error ?? CancellationError())
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() { continuation.resume(throwing: CancellationError()) }
        }
    }

    nonisolated func presentationAnchor(for _: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { WindowRouter.shared.anchor ?? ASPresentationAnchor() }
    }
}

struct LoginView: View {
    @Environment(AppStore.self) private var store
    @State private var webLogin = WebLogin()
    @State private var code = ""
    @State private var server = ""
    @State private var devEmail = ""
    @State private var showOptions = false
    @State private var showServer = false
    @State private var waiting = false

    var body: some View {
        GeometryReader { geometry in
            ScrollView {
                card
                    .padding(.horizontal, 16)
                    .padding(.vertical, 36)
                    .frame(maxWidth: .infinity, minHeight: geometry.size.height)
            }
            .scrollIndicators(.never)
        }
        .background(Theme.brandDeep)
        .onAppear { server = store.api.serverURL.absoluteString }
    }

    private var card: some View {
        VStack(spacing: 12) {
            Image(nsImage: Theme.logo)
                .resizable()
                .interpolation(.high)
                .frame(width: 80, height: 80)
                .accessibilityHidden(true)
            Text("Revoada").typo(24, .bold).foregroundStyle(Theme.textStrong)
            Text("Entre com a conta do seu time.")
                .typo(16)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button(waiting ? "Aguardando o navegador…" : "Entrar com Google", action: signIn)
                .buttonStyle(SolidButtonStyle(kind: .primary, height: 44, fill: true))
                .disabled(waiting)
                .keyboardShortcut(.defaultAction)
                .padding(.top, 8)
            Text("O login abre numa janela do sistema. Quando terminar, a Revoada volta sozinha.")
                .typo(12)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            if store.phase == .connecting {
                HStack(spacing: 8) {
                    ProgressView().controlSize(.small)
                    Text("Conectando…").typo(13).foregroundStyle(Theme.muted)
                }
            }
            if let error = store.loginError {
                Text(error).typo(13).foregroundStyle(Theme.redText).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            }

            disclosure(showOptions ? "Esconder o código" : "O app não voltou? Cole o código") { showOptions.toggle() }
            if showOptions {
                HStack(spacing: 8) {
                    InputField(placeholder: "código da página de login", text: $code, fontSize: 14, onSubmit: useCode)
                    Button("Entrar", action: useCode)
                        .buttonStyle(SolidButtonStyle(height: 40))
                        .disabled(code.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            disclosure(showServer ? "Esconder" : "Servidor") { showServer.toggle() }
            if showServer {
                VStack(alignment: .leading, spacing: 8) {
                    Text("URL do servidor").typo(12).foregroundStyle(Theme.muted)
                    InputField(placeholder: APIClient.defaultServerURL.absoluteString, text: $server, fontSize: 14, onSubmit: applyServer)
                    if isLocalServer {
                        Text("Login dev (sem Google)").typo(12).foregroundStyle(Theme.muted).padding(.top, 4)
                        HStack(spacing: 8) {
                            InputField(placeholder: "ana@example.com", text: $devEmail, fontSize: 14, onSubmit: devSignIn)
                            Button("Entrar", action: devSignIn)
                                .buttonStyle(SolidButtonStyle(height: 40))
                                .disabled(!devEmail.contains("@"))
                        }
                    }
                }
            }
        }
        .padding(32)
        .frame(width: 420)
        .background(Theme.bgLower, in: RoundedRectangle(cornerRadius: 12))
        .hairline(radius: 12)
        .elevated()
    }

    private func disclosure(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).typo(12).underline().foregroundStyle(Theme.muted).padding(.horizontal, 8).padding(.vertical, 4).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var isLocalServer: Bool {
        guard let host = URL(string: server)?.host() else { return false }
        return ["localhost", "127.0.0.1"].contains(host)
    }

    private func applyServer() {
        if !store.setServer(server) { store.loginError = "Esse endereço de servidor não é válido." }
    }

    private func signIn() {
        applyServer()
        guard let url = store.api.loginURL() else { return }
        authenticate(url)
    }

    private func devSignIn() {
        applyServer()
        guard let url = store.api.loginURL(devEmail: devEmail.trimmingCharacters(in: .whitespaces)) else { return }
        authenticate(url)
    }

    private func authenticate(_ url: URL) {
        waiting = true
        store.loginError = nil
        Task {
            defer { waiting = false }
            do {
                store.login(pasted: try await webLogin.start(url: url))
            } catch {
                let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin || error is CancellationError
                if !cancelled { store.loginError = "O login não terminou. Tente de novo ou cole o código." }
            }
        }
    }

    private func useCode() {
        applyServer()
        store.login(pasted: code)
        code = ""
    }
}
