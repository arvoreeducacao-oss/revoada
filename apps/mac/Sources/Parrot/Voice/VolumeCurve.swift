import Foundation

enum VolumeCurve {
    private static let perceivedLoudnessExponent = 5.0 / 3.0

    static func gain(percent: Double) -> Double {
        let ratio = max(0, percent) / 100
        return ratio <= 1 ? pow(ratio, perceivedLoudnessExponent) : ratio
    }
}
