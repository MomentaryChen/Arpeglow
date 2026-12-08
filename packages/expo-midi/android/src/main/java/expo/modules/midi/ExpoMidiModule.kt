package expo.modules.midi

import android.content.Context
import android.content.pm.PackageManager
import android.media.midi.MidiDevice
import android.media.midi.MidiDeviceInfo
import android.media.midi.MidiDeviceStatus
import android.media.midi.MidiInputPort
import android.media.midi.MidiManager
import android.media.midi.MidiOutputPort
import android.media.midi.MidiReceiver
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Web MIDI-shaped MIDI for React Native on Android (android.media.midi; USB and virtual devices).
 *
 * Naming is inverted on Android: a device's *output* port is what we receive from (a Web MIDI
 * "input"), and a device's *input* port is what we send to (a Web MIDI "output").
 *
 * Threads:
 * - [handler] (a HandlerThread at audio priority) owns all device / port state changes and receives
 *   device callbacks; AsyncFunctions post onto it.
 * - [scheduler] (one thread) performs every send, in order, at its timestamp.
 * - Incoming MIDI arrives on the framework's port reader thread and is forwarded from there.
 *
 * Clock: timestamps crossing the bridge are System.nanoTime() in ms (the clock of
 * MidiReceiver.onSend's timestamp); JS maps them to performance.now() (src/clock.ts).
 */
class ExpoMidiModule : Module() {
  private class PortRef(val info: MidiDeviceInfo, val number: Int, val isInput: Boolean)

  private var thread: HandlerThread? = null
  private lateinit var handler: Handler
  private val scheduler = ScheduledThreadPoolExecutor(1) { r ->
    Thread({
      Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
      r.run()
    }, "ExpoMidi-send")
  }
  private var manager: MidiManager? = null
  @Volatile private var started = false

  /** id → port, rebuilt on every device change (handler thread) */
  @Volatile private var ports: Map<String, PortRef> = emptyMap()
  @Volatile private var portList: List<Map<String, Any>> = emptyList()

  /** Open devices by MidiDeviceInfo.id, with callbacks waiting for a device being opened */
  private val devices = HashMap<Int, MidiDevice>()
  private val opening = HashMap<Int, MutableList<(MidiDevice?) -> Unit>>()

  /** Our input id → open device output port + its receiver */
  private val inputs = HashMap<String, Pair<MidiOutputPort, MidiReceiver>>()
  /** Our output id → open device input port (read by send() on the JS thread) */
  private val outputs = ConcurrentHashMap<String, MidiInputPort>()
  /** Bumped by flush(): scheduled sends from an older generation are dropped */
  private val generations = ConcurrentHashMap<String, AtomicInteger>()

  private val deviceCallback = object : MidiManager.DeviceCallback() {
    override fun onDeviceAdded(device: MidiDeviceInfo) = devicesChanged()
    override fun onDeviceRemoved(device: MidiDeviceInfo) {
      closeDevice(device.id)
      devicesChanged()
    }
    override fun onDeviceStatusChanged(status: MidiDeviceStatus) = Unit
  }

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "React context is not available", null)

  override fun definition() = ModuleDefinition {
    Name("ExpoMidi")

    Events("onMidiMessages", "onPortsChanged")

    Function("isSupported") {
      context.packageManager.hasSystemFeature(PackageManager.FEATURE_MIDI)
    }

    Function("nowMs") {
      System.nanoTime() / 1_000_000.0
    }

    AsyncFunction("start") { promise: Promise ->
      if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_MIDI)) {
        promise.reject("ERR_MIDI_UNSUPPORTED", "This device does not support MIDI (android.software.midi)", null)
        return@AsyncFunction
      }
      ensureThread().post {
        try {
          if (!started) {
            val m = context.getSystemService(Context.MIDI_SERVICE) as? MidiManager
              ?: throw IllegalStateException("MidiManager is not available")
            manager = m
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
              m.registerDeviceCallback(MidiManager.TRANSPORT_MIDI_BYTE_STREAM, Executor { handler.post(it) }, deviceCallback)
            } else {
              @Suppress("DEPRECATION")
              m.registerDeviceCallback(deviceCallback, handler)
            }
            started = true
          }
          rebuildPorts()
          promise.resolve(null)
        } catch (e: Exception) {
          promise.reject("ERR_MIDI_START", e.message ?: "Could not start MIDI", e)
        }
      }
    }

    Function("getPorts") {
      portList
    }

    AsyncFunction("openInput") { id: String, promise: Promise ->
      onHandler(promise) {
        if (inputs.containsKey(id)) return@onHandler promise.resolve(null)
        val ref = ports[id]?.takeIf { it.isInput }
          ?: return@onHandler promise.reject("ERR_MIDI_PORT", "No MIDI input $id", null)
        withDevice(ref.info) { device ->
          if (inputs.containsKey(id)) return@withDevice promise.resolve(null)
          val port = device?.openOutputPort(ref.number)
            ?: return@withDevice promise.reject("ERR_MIDI_OPEN", "Could not open MIDI input $id (in use?)", null)
          val receiver = InputReceiver(id)
          port.connect(receiver)
          inputs[id] = port to receiver
          promise.resolve(null)
        }
      }
    }

    AsyncFunction("closeInput") { id: String, promise: Promise ->
      onHandler(promise) {
        inputs.remove(id)?.let { (port, receiver) ->
          runCatching { port.disconnect(receiver) }
          runCatching { port.close() }
          ports[id]?.let { releaseIfUnused(it.info.id) }
        }
        promise.resolve(null)
      }
    }

    AsyncFunction("openOutput") { id: String, promise: Promise ->
      onHandler(promise) {
        if (outputs.containsKey(id)) return@onHandler promise.resolve(null)
        val ref = ports[id]?.takeIf { !it.isInput }
          ?: return@onHandler promise.reject("ERR_MIDI_PORT", "No MIDI output $id", null)
        withDevice(ref.info) { device ->
          if (outputs.containsKey(id)) return@withDevice promise.resolve(null)
          val port = device?.openInputPort(ref.number)
            ?: return@withDevice promise.reject("ERR_MIDI_OPEN", "Could not open MIDI output $id (in use?)", null)
          outputs[id] = port
          promise.resolve(null)
        }
      }
    }

    AsyncFunction("closeOutput") { id: String, promise: Promise ->
      onHandler(promise) {
        outputs.remove(id)?.let { port ->
          generation(id).incrementAndGet()
          runCatching { port.close() }
          ports[id]?.let { releaseIfUnused(it.info.id) }
        }
        promise.resolve(null)
      }
    }

    // Synchronous so the JS side keeps Web MIDI's void send(); the actual write happens on [scheduler].
    Function("send") { id: String, data: List<Int>, timestamp: Double ->
      val port = outputs[id] ?: return@Function
      val bytes = ByteArray(data.size) { data[it].toByte() }
      val gen = generation(id)
      val myGen = gen.get()
      val task = Runnable {
        if (gen.get() == myGen) {
          try {
            // stamp with the actual send time (a virtual device or the receiving end may use it)
            port.send(bytes, 0, bytes.size, System.nanoTime())
          } catch (_: Exception) {
            // port closed or device gone; the device callback updates the port list
          }
        }
      }
      val delayNs = if (timestamp > 0) (timestamp * 1_000_000.0).toLong() - System.nanoTime() else 0L
      if (delayNs > 0) scheduler.schedule(task, delayNs, TimeUnit.NANOSECONDS) else scheduler.execute(task)
    }

    Function("flush") { id: String ->
      generation(id).incrementAndGet()
      outputs[id]?.let { port -> scheduler.execute { runCatching { port.flush() } } }
    }

    AsyncFunction("showBluetoothPairing") { promise: Promise ->
      // TODO(android-ble): scan for the BLE MIDI service (03B80E5A-EDE8-4B33-A751-6CE34EC4C700) with
      // BLUETOOTH_SCAN / BLUETOOTH_CONNECT runtime permissions, then MidiManager.openBluetoothDevice().
      // The opened device then shows up through the device callback like a USB device.
      promise.reject("ERR_UNSUPPORTED", "Bluetooth MIDI pairing is not implemented on Android yet", null)
    }

    OnDestroy {
      shutdown()
    }
  }

  // ---------- incoming ----------

  /** Forwards one framework callback as one bridge event; real-time bytes are dropped here. */
  private inner class InputReceiver(private val id: String) : MidiReceiver() {
    override fun onSend(msg: ByteArray, offset: Int, count: Int, timestamp: Long) {
      var n = 0
      for (i in offset until offset + count) if ((msg[i].toInt() and 0xff) < 0xf8) n++
      if (n == 0) return // clock / active sensing only: don't wake JS
      val data = ArrayList<Int>(n)
      for (i in offset until offset + count) {
        val b = msg[i].toInt() and 0xff
        if (b < 0xf8) data.add(b)
      }
      val ts = (if (timestamp > 0) timestamp else System.nanoTime()) / 1_000_000.0
      try {
        sendEvent("onMidiMessages", mapOf("id" to id, "packets" to listOf(mapOf("timestamp" to ts, "data" to data))))
      } catch (_: Exception) {
        // JS runtime going away (reload); never let it kill the port reader thread
      }
    }
  }

  // ---------- devices and ports (handler thread) ----------

  private fun ensureThread(): Handler {
    if (thread == null) {
      val t = HandlerThread("ExpoMidi", Process.THREAD_PRIORITY_URGENT_AUDIO)
      t.start()
      thread = t
      handler = Handler(t.looper)
    }
    return handler
  }

  private inline fun onHandler(promise: Promise, crossinline block: () -> Unit) {
    if (!started) {
      promise.reject("ERR_MIDI_NOT_STARTED", "Call start() first", null)
      return
    }
    handler.post {
      try {
        block()
      } catch (e: Exception) {
        promise.reject("ERR_MIDI", e.message ?: e.toString(), e)
      }
    }
  }

  private fun generation(id: String) = generations.getOrPut(id) { AtomicInteger() }

  private fun currentDevices(): List<MidiDeviceInfo> {
    val m = manager ?: return emptyList()
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      m.getDevicesForTransport(MidiManager.TRANSPORT_MIDI_BYTE_STREAM).toList()
    } else {
      @Suppress("DEPRECATION")
      m.devices.toList()
    }
  }

  private fun devicesChanged() {
    rebuildPorts()
    sendEvent("onPortsChanged", emptyMap<String, Any>())
  }

  /**
   * Port ids must survive unplugging and app restarts (the app stores the chosen id), so they are
   * built from the device's properties, not MidiDeviceInfo.getId() (which changes on every plug).
   * Identical devices without a serial number are told apart by order: "#2", "#3"…
   */
  private fun rebuildPorts() {
    val next = LinkedHashMap<String, PortRef>()
    val list = ArrayList<Map<String, Any>>()
    val seen = HashMap<String, Int>()
    for (info in currentDevices().sortedBy { it.id }) {
      val p = info.properties
      val manufacturer = p.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER) ?: ""
      val product = p.getString(MidiDeviceInfo.PROPERTY_PRODUCT) ?: ""
      val name = p.getString(MidiDeviceInfo.PROPERTY_NAME)?.takeIf { it.isNotBlank() }
        ?: product.ifBlank { "MIDI device" }
      val serial = p.getString(MidiDeviceInfo.PROPERTY_SERIAL_NUMBER) ?: ""
      val transport = when (info.type) {
        MidiDeviceInfo.TYPE_USB -> "usb"
        MidiDeviceInfo.TYPE_BLUETOOTH -> "ble"
        else -> "virtual"
      }
      var key = "$transport|$manufacturer|$product|$name|$serial"
      val count = (seen[key] ?: 0) + 1
      seen[key] = count
      if (count > 1) key += "#$count"

      val portInfos = info.ports
      fun portName(type: Int, n: Int, total: Int): String {
        val pn = portInfos.firstOrNull { it.type == type && it.portNumber == n }?.name ?: ""
        return if (total > 1 && pn.isNotBlank() && pn != name) "$name $pn" else name
      }
      // device output ports → our inputs
      for (n in 0 until info.outputPortCount) {
        val id = "$key:in:$n"
        next[id] = PortRef(info, n, true)
        list.add(portMap(id, portName(MidiDeviceInfo.PortInfo.TYPE_OUTPUT, n, info.outputPortCount), manufacturer, "input"))
      }
      // device input ports → our outputs
      for (n in 0 until info.inputPortCount) {
        val id = "$key:out:$n"
        next[id] = PortRef(info, n, false)
        list.add(portMap(id, portName(MidiDeviceInfo.PortInfo.TYPE_INPUT, n, info.inputPortCount), manufacturer, "output"))
      }
    }
    ports = next
    portList = list
    // forget open ports whose device is gone (closeDevice already closed them)
    inputs.keys.retainAll(next.keys)
    outputs.keys.retainAll(next.keys)
  }

  private fun portMap(id: String, name: String, manufacturer: String, type: String) =
    mapOf("id" to id, "name" to name, "manufacturer" to manufacturer, "type" to type, "state" to "connected")

  private fun withDevice(info: MidiDeviceInfo, cb: (MidiDevice?) -> Unit) {
    devices[info.id]?.let { return cb(it) }
    opening[info.id]?.let { it.add(cb); return }
    opening[info.id] = mutableListOf(cb)
    val m = manager ?: return finishOpening(info.id, null)
    m.openDevice(info, { device -> finishOpening(info.id, device) }, handler)
  }

  private fun finishOpening(infoId: Int, device: MidiDevice?) {
    if (device != null) devices[infoId] = device
    val waiting = opening.remove(infoId) ?: return
    for (cb in waiting) cb(device)
    releaseIfUnused(infoId)
  }

  /** Close a device when none of its ports is open any more. */
  private fun releaseIfUnused(infoId: Int) {
    val device = devices[infoId] ?: return
    val used = inputs.keys.any { ports[it]?.info?.id == infoId } || outputs.keys.any { ports[it]?.info?.id == infoId }
    if (!used) {
      devices.remove(infoId)
      runCatching { device.close() }
    }
  }

  private fun closeDevice(infoId: Int) {
    val gone = ports.filterValues { it.info.id == infoId }.keys
    for (id in gone) {
      inputs.remove(id)?.let { (port, receiver) ->
        runCatching { port.disconnect(receiver) }
        runCatching { port.close() }
      }
      outputs.remove(id)?.let { port ->
        generation(id).incrementAndGet()
        runCatching { port.close() }
      }
    }
    devices.remove(infoId)?.let { runCatching { it.close() } }
  }

  private fun shutdown() {
    val h = thread?.let { handler } ?: return
    h.post {
      runCatching { manager?.unregisterDeviceCallback(deviceCallback) }
      for ((port, receiver) in inputs.values) {
        runCatching { port.disconnect(receiver) }
        runCatching { port.close() }
      }
      inputs.clear()
      for (port in outputs.values) runCatching { port.close() }
      outputs.clear()
      for (d in devices.values) runCatching { d.close() }
      devices.clear()
      started = false
      thread?.quitSafely()
      thread = null
    }
    scheduler.shutdownNow()
  }
}
