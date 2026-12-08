import CoreAudioKit
import CoreMIDI
import ExpoModulesCore
import UIKit

/**
 Web MIDI-shaped MIDI for React Native on iOS / iPadOS (CoreMIDI; USB, network and paired Bluetooth
 MIDI devices all appear as CoreMIDI sources and destinations).

 - Port ids are "in:<kMIDIPropertyUniqueID>" / "out:<kMIDIPropertyUniqueID>", which CoreMIDI keeps
   for the same device across replugging and restarts.
 - Input uses the MIDI 1.0 UMP protocol (MIDIInputPortCreateWithProtocol): every packet's MIDI 1.0
   channel voice messages are turned back into bytes and all packets of one callback go to JS as one
   event. System (clock, active sensing…) and SysEx packets are dropped here.
 - Clock: timestamps crossing the bridge are mach_absolute_time() in ms (the clock of
   MIDIEventPacket.timeStamp and of MIDISendEventList); JS maps them to performance.now()
   (src/clock.ts). A packet timestamp of 0 ("now") is replaced by the time it was received.
 - Sending with a future timestamp is scheduled by CoreMIDI itself; flush() unschedules
   (MIDIFlushOutput).
 */
public class ExpoMidiModule: Module {
  private var client = MIDIClientRef()
  private var inPort = MIDIPortRef()
  private var outPort = MIDIPortRef()
  private var started = false
  private let lock = NSLock()
  /// uniqueID of each open input → the source endpoint it is connected to
  private var openInputs: [MIDIUniqueID: MIDIEndpointRef] = [:]
  private var pairing: PairingDelegate?

  private static let timebase: mach_timebase_info_data_t = {
    var tb = mach_timebase_info_data_t()
    mach_timebase_info(&tb)
    return tb
  }()

  static func hostTimeToMs(_ t: UInt64) -> Double {
    return Double(t) * Double(timebase.numer) / Double(timebase.denom) / 1_000_000.0
  }

  static func msToHostTime(_ ms: Double) -> UInt64 {
    return UInt64(max(0, ms) * 1_000_000.0 * Double(timebase.denom) / Double(timebase.numer))
  }

  public func definition() -> ModuleDefinition {
    Name("ExpoMidi")

    Events("onMidiMessages", "onPortsChanged")

    Function("isSupported") { () -> Bool in
      return true
    }

    Function("nowMs") { () -> Double in
      return ExpoMidiModule.hostTimeToMs(mach_absolute_time())
    }

    // On the main queue: CoreMIDI delivers setup notifications on the run loop of the thread that
    // created the client.
    AsyncFunction("start") { () throws in
      try self.start()
    }.runOnQueue(.main)

    Function("getPorts") { () -> [[String: Any]] in
      return self.listPorts()
    }

    AsyncFunction("openInput") { (id: String) throws in
      try self.openInput(id)
    }

    AsyncFunction("closeInput") { (id: String) in
      self.closeInput(id)
    }

    AsyncFunction("openOutput") { (id: String) throws in
      guard let uid = ExpoMidiModule.uniqueID(id, "out"), ExpoMidiModule.endpoint(uid, .destination) != nil else {
        throw Exception(name: "ERR_MIDI_PORT", description: "No MIDI output \(id)")
      }
    }

    AsyncFunction("closeOutput") { (id: String) in
      self.flush(id)
    }

    Function("send") { (id: String, data: [Int], timestamp: Double) in
      self.send(id, data, timestamp)
    }

    Function("flush") { (id: String) in
      self.flush(id)
    }

    AsyncFunction("showBluetoothPairing") { (promise: Promise) in
      self.showBluetoothPairing(promise)
    }.runOnQueue(.main)

    OnDestroy {
      self.stop()
    }
  }

  // MARK: - Client

  private func start() throws {
    if started {
      return
    }
    var status = MIDIClientCreateWithBlock("Arpeglow" as CFString, &client) { [weak self] notification in
      self?.handle(notification.pointee.messageID)
    }
    guard status == noErr else {
      throw Exception(name: "ERR_MIDI_START", description: "MIDIClientCreate failed (\(status))")
    }
    status = MIDIInputPortCreateWithProtocol(client, "Arpeglow In" as CFString, ._1_0, &inPort) { [weak self] list, refCon in
      self?.receive(list, refCon)
    }
    guard status == noErr else {
      throw Exception(name: "ERR_MIDI_START", description: "MIDIInputPortCreate failed (\(status))")
    }
    status = MIDIOutputPortCreate(client, "Arpeglow Out" as CFString, &outPort)
    guard status == noErr else {
      throw Exception(name: "ERR_MIDI_START", description: "MIDIOutputPortCreate failed (\(status))")
    }
    started = true
  }

  private func stop() {
    lock.lock()
    for (_, source) in openInputs {
      MIDIPortDisconnectSource(inPort, source)
    }
    openInputs.removeAll()
    lock.unlock()
    if started {
      MIDIClientDispose(client) // also disposes its ports
      started = false
    }
  }

  private func handle(_ messageID: MIDINotificationMessageID) {
    switch messageID {
    case .msgSetupChanged, .msgPropertyChanged:
      lock.lock()
      // Forget inputs whose source went away; JS opens them again when the port reconnects.
      for (uid, source) in openInputs where ExpoMidiModule.endpoint(uid, .source) != source {
        MIDIPortDisconnectSource(inPort, source)
        openInputs[uid] = nil
      }
      lock.unlock()
      sendEvent("onPortsChanged", [:])
    default:
      break
    }
  }

  // MARK: - Ports

  private func listPorts() -> [[String: Any]] {
    var ports: [[String: Any]] = []
    for i in 0..<MIDIGetNumberOfSources() {
      if let p = ExpoMidiModule.describe(MIDIGetSource(i), "input") {
        ports.append(p)
      }
    }
    for i in 0..<MIDIGetNumberOfDestinations() {
      if let p = ExpoMidiModule.describe(MIDIGetDestination(i), "output") {
        ports.append(p)
      }
    }
    return ports
  }

  private static func describe(_ endpoint: MIDIEndpointRef, _ type: String) -> [String: Any]? {
    guard endpoint != 0, let uid = intProperty(endpoint, kMIDIPropertyUniqueID) else {
      return nil
    }
    let name = stringProperty(endpoint, kMIDIPropertyDisplayName)
      ?? stringProperty(endpoint, kMIDIPropertyName)
      ?? "MIDI device"
    let offline = (intProperty(endpoint, kMIDIPropertyOffline) ?? 0) != 0
    return [
      "id": "\(type == "input" ? "in" : "out"):\(uid)",
      "name": name,
      "manufacturer": stringProperty(endpoint, kMIDIPropertyManufacturer) ?? "",
      "type": type,
      "state": offline ? "disconnected" : "connected",
    ]
  }

  private static func intProperty(_ obj: MIDIObjectRef, _ key: CFString) -> Int32? {
    var value: Int32 = 0
    return MIDIObjectGetIntegerProperty(obj, key, &value) == noErr ? value : nil
  }

  private static func stringProperty(_ obj: MIDIObjectRef, _ key: CFString) -> String? {
    var value: Unmanaged<CFString>?
    guard MIDIObjectGetStringProperty(obj, key, &value) == noErr, let value else {
      return nil
    }
    let s = value.takeRetainedValue() as String
    return s.isEmpty ? nil : s
  }

  static func uniqueID(_ id: String, _ prefix: String) -> MIDIUniqueID? {
    guard id.hasPrefix(prefix + ":") else {
      return nil
    }
    return MIDIUniqueID(id.dropFirst(prefix.count + 1))
  }

  static func endpoint(_ uid: MIDIUniqueID, _ type: MIDIObjectType) -> MIDIEndpointRef? {
    var obj = MIDIObjectRef()
    var found = MIDIObjectType.other
    guard MIDIObjectFindByUniqueID(uid, &obj, &found) == noErr, found == type, obj != 0 else {
      return nil
    }
    return obj
  }

  // MARK: - Input

  private func openInput(_ id: String) throws {
    guard let uid = ExpoMidiModule.uniqueID(id, "in"), let source = ExpoMidiModule.endpoint(uid, .source) else {
      throw Exception(name: "ERR_MIDI_PORT", description: "No MIDI input \(id)")
    }
    lock.lock()
    defer { lock.unlock() }
    if openInputs[uid] == source {
      return
    }
    if let old = openInputs[uid] {
      MIDIPortDisconnectSource(inPort, old)
    }
    // The connection's refCon carries the uniqueID, so receive() knows which port a packet came from.
    let status = MIDIPortConnectSource(inPort, source, UnsafeMutableRawPointer(bitPattern: Int(uid)))
    guard status == noErr else {
      throw Exception(name: "ERR_MIDI_OPEN", description: "Could not open MIDI input \(id) (\(status))")
    }
    openInputs[uid] = source
  }

  private func closeInput(_ id: String) {
    guard let uid = ExpoMidiModule.uniqueID(id, "in") else {
      return
    }
    lock.lock()
    if let source = openInputs.removeValue(forKey: uid) {
      MIDIPortDisconnectSource(inPort, source)
    }
    lock.unlock()
  }

  /// Runs on a CoreMIDI thread. One bridge event per callback.
  private func receive(_ list: UnsafePointer<MIDIEventList>, _ refCon: UnsafeMutableRawPointer?) {
    let uid = MIDIUniqueID(truncatingIfNeeded: Int(bitPattern: refCon))
    var packets: [[String: Any]] = []
    for packet in list.unsafeSequence() {
      let bytes = ExpoMidiModule.channelVoiceBytes(packet)
      if bytes.isEmpty {
        continue // clock / active sensing / SysEx only: don't wake JS
      }
      let time = packet.pointee.timeStamp == 0 ? mach_absolute_time() : packet.pointee.timeStamp
      packets.append(["timestamp": ExpoMidiModule.hostTimeToMs(time), "data": bytes])
    }
    if !packets.isEmpty {
      sendEvent("onMidiMessages", ["id": "in:\(uid)", "packets": packets])
    }
  }

  /// UMP message size in 32-bit words, by message type (the top 4 bits of the first word).
  private static let umpWords: [Int] = [1, 1, 1, 2, 2, 4, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4]

  /// MIDI 1.0 channel voice messages (UMP type 0x2) of one packet, as MIDI 1.0 bytes.
  static func channelVoiceBytes(_ packet: UnsafePointer<MIDIEventPacket>) -> [Int] {
    let count = Int(packet.pointee.wordCount)
    var out: [Int] = []
    withUnsafeBytes(of: packet.pointee.words) { raw in
      let capacity = raw.count / 4
      var i = 0
      while i < count && i < capacity {
        let word = raw.load(fromByteOffset: i * 4, as: UInt32.self)
        let type = Int(word >> 28)
        if type == 0x2 {
          let status = Int((word >> 16) & 0xff)
          out.append(status)
          out.append(Int((word >> 8) & 0x7f))
          let kind = status & 0xf0
          if kind != 0xc0 && kind != 0xd0 {
            out.append(Int(word & 0x7f))
          }
        }
        i += umpWords[type]
      }
    }
    return out
  }

  // MARK: - Output

  /// data: complete channel voice messages (JS normalised them); timestamp: host ms, 0 = now.
  private func send(_ id: String, _ data: [Int], _ timestamp: Double) {
    guard started, let uid = ExpoMidiModule.uniqueID(id, "out"), let destination = ExpoMidiModule.endpoint(uid, .destination) else {
      return
    }
    var words: [UInt32] = []
    var i = 0
    while i < data.count {
      let status = data[i] & 0xff
      guard status >= 0x80 && status < 0xf0 else {
        i += 1
        continue
      }
      let kind = status & 0xf0
      let length = (kind == 0xc0 || kind == 0xd0) ? 2 : 3
      guard i + length <= data.count else {
        break
      }
      let d1 = UInt32(data[i + 1] & 0x7f)
      let d2 = length == 3 ? UInt32(data[i + 2] & 0x7f) : 0
      words.append(0x2000_0000 | (UInt32(status) << 16) | (d1 << 8) | d2)
      i += length
    }
    if words.isEmpty {
      return
    }
    let time: MIDITimeStamp = timestamp > 0 ? ExpoMidiModule.msToHostTime(timestamp) : 0
    let size = MemoryLayout<MIDIEventList>.size + words.count * MemoryLayout<MIDIEventPacket>.size
    let buffer = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: MemoryLayout<MIDIEventList>.alignment)
    defer { buffer.deallocate() }
    let list = buffer.bindMemory(to: MIDIEventList.self, capacity: 1)
    var packet: UnsafeMutablePointer<MIDIEventPacket>? = MIDIEventListInit(list, ._1_0)
    for w in words {
      guard let current = packet else {
        break
      }
      var word = w
      packet = MIDIEventListAdd(list, size, current, time, 1, &word)
    }
    MIDISendEventList(outPort, destination, list)
  }

  private func flush(_ id: String) {
    if let uid = ExpoMidiModule.uniqueID(id, "out"), let destination = ExpoMidiModule.endpoint(uid, .destination) {
      MIDIFlushOutput(destination)
    }
  }

  // MARK: - Bluetooth pairing

  private func showBluetoothPairing(_ promise: Promise) {
    guard let presenter = appContext?.utilities?.currentViewController() else {
      promise.reject("ERR_NO_VIEW_CONTROLLER", "No view controller to present the Bluetooth MIDI screen from")
      return
    }
    let central = CABTMIDICentralViewController()
    let navigation = UINavigationController(rootViewController: central)
    let delegate = PairingDelegate { [weak self] in
      self?.pairing = nil
      promise.resolve()
    }
    delegate.controller = navigation
    central.navigationItem.rightBarButtonItem = UIBarButtonItem(
      barButtonSystemItem: .done, target: delegate, action: #selector(PairingDelegate.done))
    navigation.presentationController?.delegate = delegate
    pairing = delegate
    presenter.present(navigation, animated: true)
  }
}

/// Closes the pairing screen (Done button or swipe down) and reports it once.
private final class PairingDelegate: NSObject, UIAdaptivePresentationControllerDelegate {
  weak var controller: UIViewController?
  private var onClose: (() -> Void)?

  init(onClose: @escaping () -> Void) {
    self.onClose = onClose
  }

  @objc func done() {
    controller?.dismiss(animated: true) { [weak self] in
      self?.finish()
    }
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    finish()
  }

  private func finish() {
    onClose?()
    onClose = nil
  }
}
