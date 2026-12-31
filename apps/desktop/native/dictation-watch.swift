import AppKit
import CoreAudio
import Foundation

let dictationBundlePrefixes = ["com.electron.wispr-flow"]
let announcers = CommandLine.arguments.dropFirst()

func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}

func processObjects() -> [AudioObjectID] {
  var addr = address(kAudioHardwarePropertyProcessObjectList)
  let system = AudioObjectID(kAudioObjectSystemObject)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(system, &addr, 0, nil, &size) == noErr else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &addr, 0, nil, &size, &ids) == noErr else { return [] }
  return ids
}

func isCapturing(_ process: AudioObjectID) -> Bool {
  var addr = address(kAudioProcessPropertyIsRunningInput)
  var running: UInt32 = 0
  var size = UInt32(MemoryLayout<UInt32>.size)
  return AudioObjectGetPropertyData(process, &addr, 0, nil, &size, &running) == noErr && running != 0
}

func bundleID(_ process: AudioObjectID) -> String? {
  var addr = address(kAudioProcessPropertyBundleID)
  var value: Unmanaged<CFString>?
  var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
  guard AudioObjectGetPropertyData(process, &addr, 0, nil, &size, &value) == noErr else { return nil }
  return value?.takeRetainedValue() as String?
}

// Some apps keep the microphone open between dictations, so they tell us when they dictate instead.
var announced = Set<String>()
let notifications = DistributedNotificationCenter.default()
for app in announcers {
  notifications.addObserver(forName: Notification.Name("\(app).dictation.began"), object: nil, queue: .main) { _ in announced.insert(app) }
  notifications.addObserver(forName: Notification.Name("\(app).dictation.ended"), object: nil, queue: .main) { _ in announced.remove(app) }
}

func anAppIsDictating() -> Bool {
  announced = announced.filter { !NSRunningApplication.runningApplications(withBundleIdentifier: $0).isEmpty }
  return !announced.isEmpty
}

func dictating() -> Bool {
  anAppIsDictating() || processObjects().contains { process in
    guard isCapturing(process), let id = bundleID(process) else { return false }
    return dictationBundlePrefixes.contains { id.hasPrefix($0) }
  }
}

setvbuf(stdout, nil, _IOLBF, 0)

// The parent closes our stdin when it quits, so we never outlive the app.
Thread.detachNewThread {
  while readLine() != nil {}
  exit(0)
}

var last: Bool?
Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in
  let now = dictating()
  if now != last {
    last = now
    print(now ? "1" : "0")
  }
}
RunLoop.main.run()
