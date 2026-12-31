import SwiftUI
import XCTest
@testable import Parrot

final class DesignTests: XCTestCase {
    func testPathParserHandlesLinesAndImplicitRepeats() {
        let bounds = SVGPath.parse("M0 0h10v10h-10z").boundingRect
        XCTAssertEqual(bounds, CGRect(x: 0, y: 0, width: 10, height: 10))
        let compact = SVGPath.parse("M.5.5l1-1 1,1").boundingRect
        XCTAssertEqual(compact.minX, 0.5, accuracy: 0.001)
        XCTAssertEqual(compact.maxX, 2.5, accuracy: 0.001)
        XCTAssertEqual(compact.minY, -0.5, accuracy: 0.001)
    }

    func testPathParserTurnsArcsIntoACircle() {
        let bounds = SVGPath.parse("M0,5a5,5,0,1,0,10,0a5,5,0,1,0-10,0z").boundingRect
        XCTAssertEqual(bounds.minX, 0, accuracy: 0.01)
        XCTAssertEqual(bounds.minY, 0, accuracy: 0.01)
        XCTAssertEqual(bounds.width, 10, accuracy: 0.02)
        XCTAssertEqual(bounds.height, 10, accuracy: 0.02)
    }

    func testEveryIconDrawsInsideItsBox() {
        for icon in Icon.allCases {
            let glyph = icon.glyph
            XCTAssertFalse(glyph.segments.isEmpty, icon.rawValue)
            for segment in glyph.segments {
                let bounds = SVGPath.parse(segment.data).boundingRect
                XCTAssertFalse(bounds.isEmpty, icon.rawValue)
                XCTAssertTrue(CGRect(x: -1, y: -1, width: glyph.box + 2, height: glyph.box + 2).contains(bounds), "\(icon.rawValue) \(bounds)")
            }
        }
    }

    func testStageGridFollowsTheWebLayout() {
        let wide = CGSize(width: 1600, height: 900)
        let tall = CGSize(width: 600, height: 900)
        XCTAssertEqual(GridPlan(count: 1, size: wide, gap: 8).columns, 1)
        XCTAssertEqual(GridPlan(count: 2, size: wide, gap: 8).columns, 2)
        XCTAssertEqual(GridPlan(count: 2, size: tall, gap: 8).columns, 1)
        XCTAssertEqual(GridPlan(count: 4, size: wide, gap: 8).columns, 2)
        XCTAssertEqual(GridPlan(count: 6, size: wide, gap: 8).columns, 3)
        XCTAssertEqual(GridPlan(count: 9, size: tall, gap: 8).columns, 2)
        XCTAssertTrue(GridPlan(count: 12, size: wide, gap: 8).scrolls)
        let plan = GridPlan(count: 4, size: wide, gap: 8)
        XCTAssertLessThanOrEqual(plan.tile.width * 2 + 8, wide.width)
        XCTAssertLessThanOrEqual(plan.tile.height * 2 + 8, wide.height)
    }

    @MainActor
    func testOnlyShortEmojiMessagesAreJumbo() {
        XCTAssertTrue(MessageText.isJumbo("🦜🎉"))
        XCTAssertTrue(MessageText.isJumbo("👍"))
        XCTAssertFalse(MessageText.isJumbo("ok 👍"))
        XCTAssertFalse(MessageText.isJumbo("123"))
        XCTAssertFalse(MessageText.isJumbo(""))
    }

    @MainActor
    func testMentionsBecomeNamesWithoutMarkers() {
        let data = Data(#"{"id":"u1","email":"ana@example.com","name":"Ana"}"#.utf8)
        guard let user = try? JSONDecoder().decode(User.self, from: data) else { return XCTFail("user") }
        let rendered = MessageText.render("oi <@u1>, **tudo** bem?", users: ["u1": user], size: 16)
        XCTAssertEqual(String(rendered.characters), "oi @Ana, tudo bem?")
    }

    @MainActor
    func testLinksOnlyOpenTheWebAndShowTheirDestination() {
        func links(_ content: String) -> [(String, URL)] {
            let rendered = MessageText.render(content, users: [:], size: 16)
            return rendered.runs[\.link].compactMap { link, range in link.map { (String(rendered[range].characters), $0) } }
        }
        func text(_ content: String) -> String { String(MessageText.render(content, users: [:], size: 16).characters) }

        XCTAssertTrue(links("[Ver o relatório](smb://servidor/x)").isEmpty)
        XCTAssertTrue(links("[abrir](file:///etc/passwd) e [app](vnc://host)").isEmpty)
        XCTAssertEqual(text("[Ver o relatório](smb://servidor/x)"), "Ver o relatório")

        let disguised = links("[Ver o relatório](https://example.com/a)")
        XCTAssertEqual(disguised.map(\.0), ["https://example.com/a"])
        XCTAssertEqual(disguised.map(\.1.absoluteString), ["https://example.com/a"])

        let mixed = links("[**Ver** o relatório](https://example.com/a)")
        XCTAssertEqual(mixed.map(\.0), ["https://example.com/a"])

        let plain = links("olha https://example.com/a?b=1 aqui")
        XCTAssertEqual(plain.map(\.0), ["https://example.com/a?b=1"])
        XCTAssertEqual(text("olha https://example.com/a?b=1 aqui"), "olha https://example.com/a?b=1 aqui")
    }

    func testAttachmentAddressesStayOnTheWeb() {
        guard let server = URL(string: "https://parrot.example.com") else { return XCTFail("server") }
        let api = APIClient(serverURL: server, token: nil)
        XCTAssertEqual(api.absoluteURL("/uploads/a.png")?.absoluteString, "https://parrot.example.com/uploads/a.png")
        XCTAssertEqual(api.absoluteURL("https://cdn.example.com/a.png")?.absoluteString, "https://cdn.example.com/a.png")
        XCTAssertNil(api.absoluteURL("smb://servidor/x"))
        XCTAssertNil(api.absoluteURL("file:///etc/passwd"))
        XCTAssertNil(api.absoluteURL(""))
    }
}
