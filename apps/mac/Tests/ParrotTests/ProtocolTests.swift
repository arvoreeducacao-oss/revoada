import Carbon.HIToolbox
import XCTest
@testable import Parrot

final class ProtocolTests: XCTestCase {
    private func decode(_ json: String) throws -> ServerEvent {
        try JSONDecoder().decode(ServerEvent.self, from: Data(json.utf8))
    }

    private let user = #"{"id":"u1","email":"ana@example.com","name":"Ana Lima","avatarUrl":null,"isBot":false,"profile":{"font":"default"},"status":"dnd","statusText":"focada","melody":25}"#

    func testReadyCarriesUsersChannelsAndVoice() throws {
        let event = try decode(#"{"type":"ready","me":\#(user),"users":[\#(user)],"channels":[{"id":"c1","name":"geral","kind":"text","position":0,"userLimit":null},{"id":"v1","name":"Sala 1","kind":"voice","position":0,"userLimit":2}],"online":["u1"],"voice":[{"userId":"u1","channelId":"v1","muted":true,"deafened":false,"camera":false,"screen":true}],"stages":[]}"#)
        guard case let .ready(me, users, channels, online, voice) = event else { return XCTFail("expected ready") }
        XCTAssertEqual(me.status, .dnd)
        XCTAssertEqual(MelodyMoment.enter.file(for: me.melody), "enter-2")
        XCTAssertEqual(users.map(\.name), ["Ana Lima"])
        XCTAssertEqual(channels.last?.userLimit, 2)
        XCTAssertEqual(channels.last?.kind, .voice)
        XCTAssertEqual(online, ["u1"])
        XCTAssertEqual(voice.first?.screen, true)
        XCTAssertEqual(voice.first?.muted, true)
    }

    func testMessageParsesFractionalDatesAndBotCards() throws {
        let event = try decode(#"{"type":"message","message":{"id":"m1","channelId":"c1","author":\#(user),"content":"oi <@u1>","attachments":[{"id":"a1","url":"/attachments/a1.png","name":"print.png","mime":"image/png","size":10,"width":800,"height":600}],"card":{"kind":"player","track":{"title":"Aquarela"},"state":"playing"},"createdAt":"2026-11-12T14:41:36.129Z","editedAt":null,"replyTo":null,"reactions":[{"emoji":"👍","userIds":["u1"]}]}}"#)
        guard case let .message(message) = event else { return XCTFail("expected message") }
        XCTAssertEqual(message.createdAt.timeIntervalSince1970, 1_794_494_496.129, accuracy: 0.001)
        XCTAssertNil(message.editedAt)
        XCTAssertEqual(message.card?.title, "Aquarela")
        XCTAssertEqual(message.attachments.first?.isImage, true)
        XCTAssertEqual(message.reactions.first?.userIds, ["u1"])
    }

    func testEventsTheAppDoesNotHandleStayDecodable() throws {
        guard case let .unknown(type) = try decode(#"{"type":"coup","channelId":"v1","game":null}"#) else { return XCTFail("expected unknown") }
        XCTAssertEqual(type, "coup")
    }

    func testUserWithoutOptionalFieldsFallsBackToDefaults() throws {
        let decoded = try JSONDecoder().decode(User.self, from: Data(#"{"id":"u2","name":"Bot"}"#.utf8))
        XCTAssertEqual(decoded.status, .online)
        XCTAssertFalse(decoded.isBot)
        XCTAssertEqual(decoded.email, "")
    }

    func testSqliteStyleDatesParse() {
        XCTAssertNotNil(ServerDate.parse("2026-11-12 14:41:36"))
        XCTAssertNil(ServerDate.parse(nil))
    }
}

final class ShortcutTests: XCTestCase {
    func testDisplayOrdersModifiersLikeTheSystem() {
        let shortcut = Shortcut(kVK_Space, cmdKey, shiftKey, optionKey, controlKey)
        XCTAssertEqual(shortcut.display, "⌃⌥⇧⌘Espaço")
        XCTAssertEqual(Shortcut(kVK_F13).keys, ["F13"])
    }

    @MainActor
    func testFactoryShortcutsNeverCollide() {
        let factory = ShortcutStore.factoryBindings
        XCTAssertEqual(Set(factory.values).count, factory.count)
        XCTAssertNotNil(factory[ShortcutAction.pushToTalk.rawValue])
        XCTAssertNotNil(factory[ShortcutAction.palette.rawValue])
    }

    func testTargetKeysRoundTrip() {
        XCTAssertEqual(ShortcutTarget(key: "sound:abc"), .sound("abc"))
        XCTAssertEqual(ShortcutTarget(key: ShortcutTarget.action(.toggleMute).key), .action(.toggleMute))
        XCTAssertNil(ShortcutTarget(key: "nope"))
    }
}

final class VolumeCurveTests: XCTestCase {
    func testHalfSliderSoundsLikeHalfVolume() {
        XCTAssertEqual(20 * log10(VolumeCurve.gain(percent: 50)), -10, accuracy: 0.1)
        XCTAssertEqual(VolumeCurve.gain(percent: 100), 1)
        XCTAssertEqual(VolumeCurve.gain(percent: 200), 2)
        XCTAssertEqual(VolumeCurve.gain(percent: -5), 0)
    }
}
