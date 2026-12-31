import CoreAudio
import Foundation

final class DictationWatch: @unchecked Sendable {
    private static let bundlePrefixes = ["com.electron.wispr-flow"]
    private static let interval: DispatchTimeInterval = .milliseconds(100)

    private let queue = DispatchQueue(label: "parrot.dictation-watch", qos: .utility)
    private var timer: DispatchSourceTimer?
    private var last = false
    private let onChange: @Sendable (Bool) -> Void

    init(onChange: @escaping @Sendable (Bool) -> Void) {
        self.onChange = onChange
    }

    func start() {
        queue.async { [self] in
            guard timer == nil else { return }
            let source = DispatchSource.makeTimerSource(queue: queue)
            source.schedule(deadline: .now(), repeating: Self.interval)
            source.setEventHandler { [self] in
                let now = Self.isDictating()
                guard now != last else { return }
                last = now
                onChange(now)
            }
            timer = source
            source.resume()
        }
    }

    func stop() {
        queue.async { [self] in
            timer?.cancel()
            timer = nil
            guard last else { return }
            last = false
            onChange(false)
        }
    }

    private static func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }

    private static func processObjects() -> [AudioObjectID] {
        var target = address(kAudioHardwarePropertyProcessObjectList)
        let system = AudioObjectID(kAudioObjectSystemObject)
        var size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &target, 0, nil, &size) == noErr else { return [] }
        var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(system, &target, 0, nil, &size, &ids) == noErr else { return [] }
        return ids
    }

    private static func isCapturing(_ process: AudioObjectID) -> Bool {
        var target = address(kAudioProcessPropertyIsRunningInput)
        var running: UInt32 = 0
        var size = UInt32(MemoryLayout<UInt32>.size)
        return AudioObjectGetPropertyData(process, &target, 0, nil, &size, &running) == noErr && running != 0
    }

    private static func bundleID(_ process: AudioObjectID) -> String? {
        var target = address(kAudioProcessPropertyBundleID)
        var value: Unmanaged<CFString>?
        var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(process, &target, 0, nil, &size, &value) == noErr else { return nil }
        return value?.takeRetainedValue() as String?
    }

    private static func isDictating() -> Bool {
        processObjects().contains { process in
            guard isCapturing(process), let id = bundleID(process) else { return false }
            return bundlePrefixes.contains { id.hasPrefix($0) }
        }
    }
}
