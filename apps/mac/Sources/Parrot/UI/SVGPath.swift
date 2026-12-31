import SwiftUI

enum SVGPath {
    static func parse(_ data: String) -> Path {
        var scanner = Scanner(bytes: Array(data.utf8))
        var path = Path()
        var current = CGPoint.zero
        var subpathStart = CGPoint.zero
        var lastControl: CGPoint?
        var command: UInt8 = 0

        while !scanner.isAtEnd {
            if let next = scanner.command() {
                command = next
            } else if command == 0 || command == UInt8(ascii: "Z") || command == UInt8(ascii: "z") {
                break
            }
            let relative = command >= UInt8(ascii: "a")
            let base = relative ? current : .zero
            var control: CGPoint?

            switch Character(UnicodeScalar(command)).uppercased() {
            case "M":
                guard let point = scanner.point() else { return path }
                current = point + base
                subpathStart = current
                path.move(to: current)
                command = relative ? UInt8(ascii: "l") : UInt8(ascii: "L")
            case "L":
                guard let point = scanner.point() else { return path }
                current = point + base
                path.addLine(to: current)
            case "H":
                guard let x = scanner.number() else { return path }
                current.x = x + base.x
                path.addLine(to: current)
            case "V":
                guard let y = scanner.number() else { return path }
                current.y = y + base.y
                path.addLine(to: current)
            case "C":
                guard let first = scanner.point(), let second = scanner.point(), let end = scanner.point() else { return path }
                path.addCurve(to: end + base, control1: first + base, control2: second + base)
                control = second + base
                current = end + base
            case "S":
                guard let second = scanner.point(), let end = scanner.point() else { return path }
                let first = lastControl.map { current.reflected(over: $0) } ?? current
                path.addCurve(to: end + base, control1: first, control2: second + base)
                control = second + base
                current = end + base
            case "Q":
                guard let handle = scanner.point(), let end = scanner.point() else { return path }
                path.addQuadCurve(to: end + base, control: handle + base)
                control = handle + base
                current = end + base
            case "T":
                guard let end = scanner.point() else { return path }
                let handle = lastControl.map { current.reflected(over: $0) } ?? current
                path.addQuadCurve(to: end + base, control: handle)
                control = handle
                current = end + base
            case "A":
                guard let rx = scanner.number(), let ry = scanner.number(), let rotation = scanner.number(), let large = scanner.flag(), let sweep = scanner.flag(), let end = scanner.point() else { return path }
                addArc(to: &path, from: current, to: end + base, radii: CGSize(width: rx, height: ry), rotation: rotation, largeArc: large, sweep: sweep)
                current = end + base
            case "Z":
                path.closeSubpath()
                current = subpathStart
            default:
                return path
            }
            lastControl = control
        }
        return path
    }

    private static func addArc(to path: inout Path, from start: CGPoint, to end: CGPoint, radii: CGSize, rotation: CGFloat, largeArc: Bool, sweep: Bool) {
        guard start != end else { return }
        var rx = abs(radii.width)
        var ry = abs(radii.height)
        guard rx > 0, ry > 0 else {
            path.addLine(to: end)
            return
        }
        let phi = rotation * .pi / 180
        let cosPhi = cos(phi)
        let sinPhi = sin(phi)
        let halfX = (start.x - end.x) / 2
        let halfY = (start.y - end.y) / 2
        let x1 = cosPhi * halfX + sinPhi * halfY
        let y1 = -sinPhi * halfX + cosPhi * halfY
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 {
            rx *= sqrt(lambda)
            ry *= sqrt(lambda)
        }
        let numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
        let denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1
        var factor = denominator == 0 ? 0 : sqrt(max(0, numerator / denominator))
        if largeArc == sweep { factor = -factor }
        let centerX1 = factor * rx * y1 / ry
        let centerY1 = -factor * ry * x1 / rx
        let center = CGPoint(x: cosPhi * centerX1 - sinPhi * centerY1 + (start.x + end.x) / 2, y: sinPhi * centerX1 + cosPhi * centerY1 + (start.y + end.y) / 2)
        let startVector = CGPoint(x: (x1 - centerX1) / rx, y: (y1 - centerY1) / ry)
        let endVector = CGPoint(x: (-x1 - centerX1) / rx, y: (-y1 - centerY1) / ry)
        let startAngle = atan2(startVector.y, startVector.x)
        var delta = atan2(startVector.x * endVector.y - startVector.y * endVector.x, startVector.x * endVector.x + startVector.y * endVector.y)
        if !sweep, delta > 0 { delta -= 2 * .pi }
        if sweep, delta < 0 { delta += 2 * .pi }

        let segments = max(1, Int(ceil(abs(delta) / (.pi / 2) - 0.0001)))
        let step = delta / CGFloat(segments)
        let handle = 4 / 3 * tan(step / 4)
        let project: (CGFloat, CGFloat) -> CGPoint = { x, y in
            CGPoint(x: center.x + rx * x * cosPhi - ry * y * sinPhi, y: center.y + rx * x * sinPhi + ry * y * cosPhi)
        }
        var angle = startAngle
        for _ in 0 ..< segments {
            let next = angle + step
            path.addCurve(
                to: project(cos(next), sin(next)),
                control1: project(cos(angle) - handle * sin(angle), sin(angle) + handle * cos(angle)),
                control2: project(cos(next) + handle * sin(next), sin(next) - handle * cos(next))
            )
            angle = next
        }
    }

    private struct Scanner {
        let bytes: [UInt8]
        var index = 0

        var isAtEnd: Bool {
            mutating get {
                skipSeparators()
                return index >= bytes.count
            }
        }

        mutating func command() -> UInt8? {
            skipSeparators()
            guard index < bytes.count else { return nil }
            let byte = bytes[index]
            let isLetter = (byte >= UInt8(ascii: "A") && byte <= UInt8(ascii: "Z")) || (byte >= UInt8(ascii: "a") && byte <= UInt8(ascii: "z"))
            guard isLetter else { return nil }
            index += 1
            return byte
        }

        mutating func number() -> CGFloat? {
            skipSeparators()
            let start = index
            if index < bytes.count, bytes[index] == UInt8(ascii: "-") || bytes[index] == UInt8(ascii: "+") { index += 1 }
            var digits = consumeDigits()
            if index < bytes.count, bytes[index] == UInt8(ascii: ".") {
                index += 1
                digits += consumeDigits()
            }
            guard digits > 0 else {
                index = start
                return nil
            }
            if index + 1 < bytes.count, bytes[index] == UInt8(ascii: "e") || bytes[index] == UInt8(ascii: "E") {
                let mark = index
                index += 1
                if index < bytes.count, bytes[index] == UInt8(ascii: "-") || bytes[index] == UInt8(ascii: "+") { index += 1 }
                if consumeDigits() == 0 { index = mark }
            }
            return Double(String(decoding: bytes[start ..< index], as: UTF8.self)).map { CGFloat($0) }
        }

        mutating func point() -> CGPoint? {
            guard let x = number(), let y = number() else { return nil }
            return CGPoint(x: x, y: y)
        }

        mutating func flag() -> Bool? {
            skipSeparators()
            guard index < bytes.count, bytes[index] == UInt8(ascii: "0") || bytes[index] == UInt8(ascii: "1") else { return nil }
            defer { index += 1 }
            return bytes[index] == UInt8(ascii: "1")
        }

        private mutating func consumeDigits() -> Int {
            let start = index
            while index < bytes.count, bytes[index] >= UInt8(ascii: "0"), bytes[index] <= UInt8(ascii: "9") { index += 1 }
            return index - start
        }

        private mutating func skipSeparators() {
            while index < bytes.count, [UInt8(ascii: " "), UInt8(ascii: ","), 0x0A, 0x09, 0x0D].contains(bytes[index]) { index += 1 }
        }
    }
}

private extension CGPoint {
    static func + (left: CGPoint, right: CGPoint) -> CGPoint { CGPoint(x: left.x + right.x, y: left.y + right.y) }

    func reflected(over control: CGPoint) -> CGPoint { CGPoint(x: 2 * x - control.x, y: 2 * y - control.y) }
}

@MainActor
private enum IconCache {
    struct Layer {
        let path: Path
        let evenOdd: Bool
    }

    static var layers: [Icon: [Layer]] = [:]

    static func layers(for icon: Icon) -> [Layer] {
        if let cached = layers[icon] { return cached }
        let glyph = icon.glyph
        var transform = CGAffineTransform(scaleX: 1 / glyph.box, y: 1 / glyph.box)
        if glyph.mirrored { transform = transform.translatedBy(x: glyph.box, y: 0).scaledBy(x: -1, y: 1) }
        let built = glyph.segments.map { Layer(path: SVGPath.parse($0.data).applying(transform), evenOdd: $0.evenOdd) }
        layers[icon] = built
        return built
    }
}

struct IconView: View {
    let icon: Icon
    var size: CGFloat = 20

    init(_ icon: Icon, size: CGFloat = 20) {
        self.icon = icon
        self.size = size
    }

    var body: some View {
        let layers = IconCache.layers(for: icon)
        Canvas { context, canvasSize in
            let scale = CGAffineTransform(scaleX: canvasSize.width, y: canvasSize.height)
            for layer in layers {
                context.fill(layer.path.applying(scale), with: .foreground, style: FillStyle(eoFill: layer.evenOdd))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
