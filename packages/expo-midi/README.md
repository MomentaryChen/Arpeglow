# @arpeglow/expo-midi

MIDI for the Arpeglow React Native (Expo) app, with the same shape as the browser's Web MIDI API, so
`@arpeglow/midi-core`'s `MidiHub` works unchanged: `requestMIDIAccess()` resolves with an object that has
live `inputs` / `outputs` maps, `onstatechange`, `input.onmidimessage` and `output.send(data, timestamp)`.

- **iOS / iPadOS**: CoreMIDI. USB, network and Bluetooth LE MIDI (after pairing, see below).
- **Android**: `android.media.midi`. USB and virtual MIDI devices. Bluetooth LE MIDI is **not implemented yet**.

**Targets Expo SDK 58** (expo 58.1, React Native 0.88, iOS 16.4+), built with the Expo Modules API. It needs a
development build (`pnpm exec expo prebuild` / `expo run:*` / EAS Build) and does not run in Expo Go. Without the
native module, `requestMIDIAccess()` rejects with `NotSupportedError`.

## Use with MidiHub

```ts
import { MidiHub } from '@arpeglow/midi-core/midiDevice';
import { isMIDISupported, requestMIDIAccess, showBluetoothPairing, canShowBluetoothPairing } from '@arpeglow/expo-midi';

const hub = new MidiHub(storage /* StorageLike, e.g. a sync wrapper over MMKV */, isMIDISupported() ? 'idle' : 'unsupported');

async function connect() {
  hub.setStatus('requesting');
  try {
    hub.attach(await requestMIDIAccess());
  } catch (e) {
    hub.setStatus('denied', `無法連接 MIDI 裝置：${(e as Error).message}`);
  }
}

// iOS only: let the user connect a Bluetooth piano; the new ports arrive through onstatechange
if (canShowBluetoothPairing()) await showBluetoothPairing();
```

This replaces the fake access the app uses during development one-for-one: `requestMIDIAccess()` returns a
`MIDIAccess` that is assignable to midi-core's `AccessLike` (checked at compile time in
`check/midiCoreCompat.ts`). There is no permission prompt for USB MIDI, so `denied` only happens on errors.

## API

| Export | |
| --- | --- |
| `requestMIDIAccess(options?)` | `Promise<MIDIAccess>`. One shared access per app; calling it again returns the same object. `{ sysex: true }` rejects with `NotSupportedError`. Also rejects with `NotSupportedError` when the native module is missing (Expo Go, web) or the Android device lacks the `android.software.midi` feature. |
| `isMIDISupported()` | `boolean`, synchronous. |
| `showBluetoothPairing()` | iOS: presents Apple's Bluetooth MIDI screen (`CABTMIDICentralViewController`, with a Done button); resolves when it is closed. Android: rejects with `NotSupportedError`. |
| `canShowBluetoothPairing()` | `true` on iOS when the module is present. |
| `MIDIAccess` | `inputs: Map<string, MIDIInput>`, `outputs: Map<string, MIDIOutput>`, `onstatechange(e: { port })`, `sysexEnabled` (false), `clock` (see below), `refresh()`, `dispose()`. |
| `MIDIInput` | `id`, `name`, `manufacturer`, `type: 'input'`, `state: 'connected' \| 'disconnected'`, `connection`, `onmidimessage(e: { data: Uint8Array, timeStamp })`, `onstatechange`, `open()`, `close()`. |
| `MIDIOutput` | the same port fields, `send(data, timestamp?)`, `clear()`, `open()`, `close()`. |
| `MidiStreamParser`, `normalizeOutgoing`, `ClockSync` | the pure helpers below, exported for tests and tools. |

Web MIDI behaviour that `MidiHub` relies on is kept:

- **Ports are stable objects.** A port that is unplugged stays in its map with `state: 'disconnected'`, and is
  the same object when it comes back. `onstatechange` fires once per port that appears, disappears, or
  changes its name.
- **Port ids are stable** across replugging and app restarts, so the saved device is re-selected
  automatically. iOS: `in:<kMIDIPropertyUniqueID>` / `out:<…>`. Android: built from the device's transport,
  manufacturer, product, name and serial number plus the port number, e.g.
  `usb|Yamaha|P-125|P-125|:in:0`. Two identical devices without a serial number get `#2`, `#3`… in plug order.
- **Inputs open lazily.** Setting `onmidimessage` opens the port, and clearing it closes the port. A port
  nobody listens to never sends anything over the bridge. An open input that is unplugged is reopened when it
  comes back. Every port-list change also re-asserts open ports natively, so a replug that happened while JS
  was frozen (the list looks unchanged) still recovers. In that case no `statechange` fires, so `MidiHub` does
  not reset keys held at the moment of unplugging.
- **Outputs open on first `send()`.** On Android, opening is asynchronous; messages sent meanwhile are queued
  and sent in order. `send()` on a disconnected output throws, as in Web MIDI. Opening took about 230 ms on
  the emulator, so the first notes of a song would be late. When the user picks an output (`hub.getSnapshot()
  .outputId` changes), call `access.outputs.get(id)?.open()` to open it ahead of time.
- `output.clear()` drops messages scheduled but not yet sent (`MidiOutScheduler.panic()` calls it).

### Messages

Each `onmidimessage` event carries **one** complete channel voice message (note on/off, CC, program change,
pressure, pitch bend), whatever the device packed into its packets:

- running status is expanded, and several messages in one packet become several events (with the packet's
  time);
- a message split across packets is reassembled;
- SysEx (`sysex: false`), system common and system real-time bytes (0xF8 clock, 0xFE active sensing…) are
  dropped. Real-time-only packets are already dropped on the native side, so a keyboard sending clock or
  active sensing doesn't wake JS.

`send()` accepts the same (running status allowed) and sends only channel voice messages; SysEx, system
common and real-time bytes are dropped.

Native delivery is one bridge event per native callback (iOS: one `MIDIEventList`; Android: one
`MidiReceiver.onSend`), never per byte.

## Clock

`timeStamp` on input events and the `timestamp` argument of `send()` are in the **same clock as the JS
side's `performance.now()`, in ms**, as in the browser, so practice judging can compare them with
`performance.now()`.

The native clocks are:

- iOS: `mach_absolute_time()`, the clock of CoreMIDI packet timestamps, converted to ms with
  `mach_timebase_info`. A packet timestamp of 0 ("now") is replaced by the time it was received.
- Android: `System.nanoTime()` / 1e6, the clock of `MidiReceiver.onSend`'s timestamp. A timestamp of 0 is
  replaced the same way.

React Native does not promise that `performance.now()` uses the same clock or origin (newer versions count
from a time origin near app start), so the offset is **measured, not assumed** (`src/clock.ts`). JS reads
`performance.now()`, the native clock (`nowMs()`, a synchronous JSI call of a few µs), and `performance.now()`
again. It keeps the sample with the shortest round trip out of 5, and sets
`offset = midpoint − native`. The error is at most half that round trip (`access.clock.roundTrip`), normally
well under 0.1 ms. The offset is measured again when it is more than 1 s old (at the next message or send),
and whenever the app returns to the foreground, because sleep can move one clock against the other.

- Input: `timeStamp = nativeTimestamp + offset`, which is when the bytes reached the host.
- Output: `send(data, t)` with `t` in the future is scheduled at `t − offset` on the native clock. A missing
  or past `t` means "now". iOS schedules through CoreMIDI (`MIDISendEventList` with a host time); Android
  schedules on a dedicated audio-priority thread (`ScheduledThreadPoolExecutor`; 1.3–3.5 ms late on a heavily
  loaded emulator). Android doesn't document whether a future `MidiInputPort` timestamp is honoured by every
  driver, and holding messages ourselves makes `clear()` reliable.

## Setup

1. Add the package (as a workspace dependency) and the config plugin to the app:

   ```json
   {
     "expo": {
       "plugins": [["@arpeglow/expo-midi", { "bluetoothAlwaysPermission": "Allow $(PRODUCT_NAME) to connect to Bluetooth MIDI pianos." }]]
     }
   }
   ```

   - **iOS**: the plugin adds `NSBluetoothAlwaysUsageDescription` to Info.plist; iOS kills the app without it
     when the pairing screen opens. Options: a custom string, or `false` to add nothing (don't call
     `showBluetoothPairing()` then). The podspec links `CoreMIDI` and `CoreAudioKit`. No other permission is
     needed for USB MIDI.
   - **Android**: nothing to configure. The module's manifest declares
     `<uses-feature android:name="android.software.midi" android:required="false" />`, so the app still
     installs on devices without MIDI, where `requestMIDIAccess()` rejects. USB MIDI needs no runtime
     permission.
2. Rebuild the native app (`pnpm exec expo prebuild --clean`, then `pnpm exec expo run:ios` / `run:android`, or EAS
   Build).

Metro must be able to read TypeScript from this package (`main` is `src/index.ts`, as in midi-core); Expo's
Metro config transpiles it. Only an `npm pack` install into an app was tried. In the workspace the package
is a symlink, and Metro resolves its `expo` / `react-native` imports upward from `packages/expo-midi`. That
works when they are hoisted to the root `node_modules`. Otherwise add the app's `node_modules` to
`resolver.nodeModulesPaths`, and the repo root to `watchFolders`.

## Bluetooth MIDI

- **iOS**: BLE MIDI instruments only become CoreMIDI ports after they are connected in Apple's pairing
  screen. Call `showBluetoothPairing()` from a button ("Connect Bluetooth piano"). Once the user taps the
  instrument, its ports appear through `onstatechange` like a USB device, and iOS reconnects it later
  without the screen while it stays paired.
- **Android: not implemented (TODO).** It needs a BLE scan for the MIDI service UUID
  `03B80E5A-EDE8-4B33-A751-6CE34EC4C700`, runtime permissions (`BLUETOOTH_SCAN` / `BLUETOOTH_CONNECT` on
  Android 12+, location before that), a device picker, and `MidiManager.openBluetoothDevice()`. The opened
  device then appears through the existing device callback. `showBluetoothPairing()` rejects with
  `NotSupportedError` until then.

## Layout

```
src/parser.ts        MIDI byte stream → messages (running status, SysEx / real-time skipping)      [tested]
src/clock.ts         native clock ↔ performance.now() offset                                        [tested]
src/access.ts        MIDIAccess / MIDIInput / MIDIOutput over a NativeMidiBridge                    [tested, incl. with MidiHub]
src/ExpoMidiModule.ts  the native module (requireOptionalNativeModule('ExpoMidi'))
src/index.ts         requestMIDIAccess, showBluetoothPairing…
ios/                 ExpoMidiModule.swift (CoreMIDI, CoreAudioKit), ExpoMidi.podspec
android/             ExpoMidiModule.kt (android.media.midi)
app.plugin.js        config plugin (Info.plist)
check/               compile-time check against midi-core's AccessLike
types/               minimal `expo` / `react-native` declarations for type-checking without installing them
```

`pnpm --filter ./packages/expo-midi test` runs the unit tests (node:test + tsx); `pnpm --filter ./packages/expo-midi build`
type-checks. Neither needs Expo or React Native installed: they are optional peer dependencies of this package
(the root `pnpm install` still installs them for `mobile`), and `types/` stands in for them.

## Verified / not verified

Verified:

- The TS layer (parser, clock sync, port map / hot-plug, output queueing / scheduling / clear, and an
  end-to-end run through midi-core's `MidiHub` against a fake native bridge) is covered by unit tests.
- Android: the Kotlin module compiles in an Expo SDK 58 app (`assembleRelease`, x86_64) and runs on the
  Android emulator (Android 16, API 36). `requestMIDIAccess()` resolves and lists ports. A virtual loopback
  `MidiDeviceService` in the test app was used to check the rest:
  - opening ports, receiving, and sending;
  - running status `[0x90,60,100,64,100]` arriving as two messages;
  - a 0xF8 byte in the data being dropped;
  - a note scheduled 250 ms ahead arriving 1.3–3.5 ms after its time, on a heavily loaded emulator;
  - a scheduled note cancelled by `clear()` never arriving;
  - the measured clock offset being about 0 ms with a 0.03–0.05 ms round trip (on RN 0.88 Android,
    `performance.now()` is effectively `System.nanoTime()`);
  - native receipt to JS handler taking 2–30 ms on the loaded emulator.

Not verified (no macOS / Xcode / devices here):

- **The Swift module has never been compiled.** It was written against the iOS 16.4 SDK APIs
  (`MIDIClientCreateWithBlock`, `MIDIInputPortCreateWithProtocol` (`._1_0`), `MIDIEventList.unsafeSequence()`,
  `MIDIEventListInit` / `MIDIEventListAdd`, `MIDISendEventList`, `MIDIFlushOutput`,
  `CABTMIDICentralViewController`) and the SDK 58 Expo Modules DSL. Expect small compile fixes on the first
  `expo run:ios`. The parts to check first are `unsafeSequence()` on `UnsafePointer<MIDIEventList>`, the
  optionality of `MIDIEventListAdd`'s result, and `Promise.resolve()`.
- iOS behaviour: hot-plug notifications, UniqueID stability, timestamps, the pairing screen and the config
  plugin output.
- Real USB MIDI devices on Android (the emulator has none), multi-port devices, and identical devices
  without serial numbers. Hot-plug on a device: the device callback path compiles, but only the TS side of
  hot-plug is tested, because the emulator can't unplug a virtual device without killing the app that hosts it.
- Bluetooth MIDI on either platform.
