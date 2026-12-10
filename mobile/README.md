# Arpeglow mobile (`@arpeglow/mobile`)

The Arpeglow (琶光) app for iPad, iPhone and Android, built with **Expo SDK 58 / React Native 0.88 / React 19.3**.
First milestone: on an iPad, open a MIDI file → connect a piano → waterfall → play along with right / wrong judging.
iOS and iPadOS have no Web MIDI, which is why this is a native app rather than the web page.

Status (v0.1.0): everything except real MIDI hardware. MIDI input goes through midi-core's `MidiHub` with a
**fake MIDI access** for now; the native module (`packages/expo-midi`, CoreMIDI / android.media.midi) is being
built separately and plugs into one function (see [MIDI](#midi-what-is-mocked-and-where-the-native-module-plugs-in)).

- App name: **Arpeglow**. Bundle id / Android package: **`com.momentarychen.arpeglow`** — a placeholder that may
  change before store submission.
- License: FSL-1.1-ALv2, like the rest of the repository.

## What it does

- **Open a `.mid` file** (expo-document-picker, any file type — validated by parsing) or the built-in demo song
  (Ode to Joy, public domain). Files are parsed by midi-core (`readMidiFile` / `parseMidiBytes`); the player shows
  the song info (length, notes, tracks, tempo, time / key signature, range).
- **Waterfall** of notes falling onto a piano keyboard (`@shopify/react-native-skia`), with the web app's glowing
  notes, flashes and sparks. Notes are coloured by hand (split at middle C, midi-core's `HAND_SPLIT`).
- **Play / pause / seek / speed** (0.5×–1.25×), with piano samples through `react-native-audio-api`
  (a Web Audio API for React Native, so web's player ported almost line for line).
- **On-screen multi-touch keyboard**: chords, several fingers, slide between keys. Keys are sounded and fed into the
  `MidiHub` as source `'screen'`, exactly like the web app. The visible range is fitted to the song and the
  screen width (keys stay ≥ 26 px wide); ◀ ▶ shift it by an octave.
- **Microphone, one note at a time**: 「🎤 麥克風」 listens with `react-native-audio-api` (no file is written) and
  midi-core's `pitchInput`. A steady hum, whistle, or single note becomes a key, lights it, can sound the built-in
  piano, and counts in play-along. Chords are still one note after another. The app version stays 0.1.0; picking
  this up on a device needs a new `expo prebuild` so iOS gets the microphone usage text and Android gets
  `RECORD_AUDIO`. Use headphones so the piano is not heard by the microphone again. Leaving the player or
  backgrounding the app turns the microphone off.
- **Play-along practice** (midi-core `practice`): playback waits at each group of notes until you play it (both
  hands, right or left), wrong keys flash red, correct ones burst green, accuracy at the end. A "示範彈奏"
  (demo player) switch lets the fake MIDI piano play the expected notes, which exercises the device input path.
- Landscape-first layout for iPad; also works on phones (and in portrait).

## Running it

Native modules (Skia, audio, later MIDI) mean **Expo Go is not enough**; the app runs as a development build
(`expo-dev-client`). `android/` and `ios/` are not committed (Continuous Native Generation): `expo prebuild`
generates them from `app.json`.

### Android emulator (Windows / macOS / Linux)

Requirements: Node 22, JDK 17+ (21 works), Android SDK with an emulator image (API 34+).

```bash
npm install                      # at the repository root (npm workspaces)
cd mobile
npx expo run:android             # prebuild + Gradle build + install + start Metro
```

or step by step:

```bash
npx expo prebuild -p android
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=x86_64 && cd ..
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
npx expo start --dev-client      # Metro; then open the app on the emulator
adb reverse tcp:8081 tcp:8081    # if the app can't reach Metro
```

**Windows and long paths**: with the repository in a deep folder, the native builds of react-native-worklets and
react-native-audio-api fail with `ninja: error: mkdir(CMakeFiles/...): No such file or directory` (the SDK's CMake 3.22
ninja is not long-path aware, even with `LongPathsEnabled`). `subst` does not help (Node resolves the drive back, and
React Native codegen then fails with "different roots"). **Clone to a short path** (e.g. `C:\src\arpeglow`), or
install a newer CMake (3.31+, whose ninja is long-path aware) from the SDK manager. Moving the CMake staging
directories to a short folder (below, in the generated `android/settings.gradle`) fixes react-native-worklets, but
react-native-audio-api's object paths were still too long from `D:\projects\worktree\yt2-midi--feat-mobile-app`:

```groovy
gradle.beforeProject { p ->
  ['com.android.library', 'com.android.application'].each { id ->
    p.plugins.withId(id) {
      p.android.externalNativeBuild.cmake.buildStagingDirectory = new File("C:/tmp/cx/${p.name}")
    }
  }
}
```

### iOS / iPadOS

Needs either a Mac with Xcode (`npx expo run:ios`) or an EAS build (`eas build --profile development -p ios`).
**Neither is set up yet** — there is no Mac or EAS project for this repository so far; the iOS config
(`ios.bundleIdentifier`, `supportsTablet`) is in `app.json` and nothing in the code is Android-specific.

### Scripts

| | |
|---|---|
| `npm run typecheck -w mobile` | `tsc --noEmit` (also `npm run typecheck:mobile` at the root) |
| `npm test -w mobile` | unit tests (node:test + tsx, no device; part of the root `npm test`) |
| `npm run check:single-react -w mobile` | exports an Android bundle with source maps and checks it has exactly one `react` and one `react-native` |

### Release APK

The app version is not the site version. Both `package.json` `version` and `app.json` `expo.version` stay on their own `X.Y.Z` (now `0.1.0`). The rules are in [`docs/mobile-version.md`](../docs/mobile-version.md).

Pushing a `mobile-vX.Y.Z` tag runs `.github/workflows/android-release.yml`: it checks the tag against those two fields, prebuilds, signs an arm64 APK, and attaches `mobile-X.Y.Z-arm64.apk` to the GitHub Release for that tag. A site tag `vX.Y.Z` does not build an APK. The workflow has to be in the tagged commit.

The keystore is not in the repo. Add it under **Settings → Secrets and variables → Actions**, using one name from each row (the first match wins):

| | |
|---|---|
| Keystore file, base64 | `ANDROID_KEYSTORE_BASE64`, `KEYSTORE_BASE64`, or `RELEASE_KEYSTORE_BASE64` |
| Key alias | `ANDROID_KEY_ALIAS`, `KEY_ALIAS`, or `RELEASE_KEY_ALIAS` |
| Keystore password | `ANDROID_KEYSTORE_PASSWORD`, `KEYSTORE_PASSWORD`, or `RELEASE_KEYSTORE_PASSWORD` |
| Key password | `ANDROID_KEY_PASSWORD`, `KEY_PASSWORD`, or `RELEASE_KEY_PASSWORD` (omit if it is the same as the keystore password) |

Encode the file with `base64 -w 0 my-upload-key.keystore` (PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("my-upload-key.keystore"))`). **Actions → Android release → Run workflow** builds the same APK and uploads it as an artifact, without publishing a Release. That button appears after the workflow file is on `main`.

## Architecture

```
src/
  App.tsx                 home ⇄ player
  screens/HomeScreen.tsx  open a file / demo song, MIDI panel
  screens/PlayerScreen.tsx transport, practice controls, stage
  engine.ts               Engine: player + practice + MidiHub, no React / native imports (unit-tested)
  audio/player.ts         port of web/src/transcribe/player.ts (+ speed), on a structural Web Audio type
  audio/samples.ts        sample list / onset / nearest sample (from web's piano.ts)
  audio/pianoAssets.ts    requires the mp3s from web/public/samples/piano, decodes them
  audio/context.ts        the react-native-audio-api AudioContext
  audio/micPitch.ts       microphone → pitchInput → MidiHub source 'mic' (native; not imported by unit tests)
  midi/hub.ts             the app's MidiHub and the MIDI access provider (the swap point)
  midi/fakeAccess.ts      fake AccessLike: virtual piano + virtual output, plug / unplug
  keyboard/layout.ts      key geometry (web's keyRect, for a visible range), hit testing, range fitting
  keyboard/touchTracker.ts multi-touch → key press / release
  waterfall/noteWindow.ts binary search for the notes on screen
  stage/drawStage.ts      Skia drawing: waterfall (port of web's Waterfall.tsx) + keyboard
  stage/Stage.tsx         frame loop, Skia canvas, touch layer
```

- **Shared logic** comes from `@arpeglow/midi-core` (TypeScript source, resolved by Metro from the workspace):
  MIDI parsing (`midiFile`), practice rules (`practice`: steps, hand split, judging, statistics), `MidiHub` and
  message parsing (`midiDevice`), timing / key names, MIDI encoding for the demo song.
- **Clock**: in listen mode the audio clock (`AudioContext.currentTime`) drives the position, so what you see is what
  you hear; in practice mode the engine advances the position per frame and holds it at the next step
  (`Practice.advance`), as on the web.
- **Rendering (60 fps target)**: a `requestAnimationFrame` loop on the JS thread records each frame into an
  `SkPicture` and passes it to the canvas through a Reanimated shared value, so React does not re-render per frame.
  The notes drawn per frame are found by binary search (bounded by what is on screen, not the song length),
  paints are reused, and frames are skipped when nothing changed. Glow is a wider translucent rect rather than a blur.
  If profiling on low-end devices shows JS-thread jank, the next step is moving the draw into a UI-thread worklet
  (Reanimated `useFrameCallback`) with the position computed there from the audio clock anchor.
- **One React per bundle**: the web app resolves `react@19.3.1` (root `node_modules`); Expo SDK 58 pins `react@19.3.0`
  (installed in `mobile/node_modules`). `experiments.autolinkingModuleResolution` (app.json) makes Metro resolve
  `react`, `react-native` and the native modules from this app for every importer, including hoisted packages.
  `npm run check:single-react -w mobile` verifies an exported bundle.
- **Monorepo / CI**: the server Docker image and the main CI job install only `packages/midi-core`, `server` and `web`
  (`npm ci --workspace …`), so Expo / React Native never enter the image or slow the web build.
  `.github/workflows/mobile.yml` runs the mobile typecheck and tests when `mobile/` or `packages/midi-core/` change.
  `.github/workflows/android-release.yml` builds the signed release APK when a `mobile-vX.Y.Z` tag is pushed ([`docs/mobile-version.md`](../docs/mobile-version.md)).

## MIDI: what is mocked and where the native module plugs in

Everything MIDI goes through **one `MidiHub`** (`src/midi/hub.ts` → `midiHub()`), the same class the web app uses.
The hub gets its devices from a midi-core `AccessLike` (the Web MIDI `MIDIAccess` shape: `inputs`, `outputs`,
`onstatechange`, `InputLike.onmidimessage`, `OutputLike.send`).

Today the access is **`createFakeMidiAccess()`** (`src/midi/fakeAccess.ts`): one input "虛擬鋼琴（示範）" whose notes the
app can emit (the practice demo player uses it), one output that records what was sent, and plug / unplug for
hot-plug testing. When `packages/expo-midi` lands, register it once at startup:

```ts
import { requestMIDIAccess } from '@arpeglow/expo-midi';
import { setMidiAccessProvider } from './src/midi/hub';

setMidiAccessProvider(() => requestMIDIAccess()); // must resolve to an AccessLike
```

Nothing else changes: the device list, input selection, practice judging, key highlights and the waterfall's
light columns all read the hub. The on-screen keyboard keeps feeding the hub as source `'screen'`; device input is
sounded with the built-in piano (midi-core `liveTransitions`, including the sustain pedal).

Also mocked / not yet done:

- The remembered input / output device is kept in memory (`MemoryStorage`), not persisted across launches.
- No MIDI output during playback yet (web's `MidiOutScheduler` is ready in midi-core; it needs the native output).

## Known gaps

- **Not yet run on any device or emulator.** The JS bundle exports and the unit tests pass, but the Android debug build from this repo's Windows worktree failed in the native (CMake) step on path length (see above); iOS needs a Mac or EAS. The waterfall rendering, touch, audio and 60 fps target are therefore unverified on hardware.
- No "my songs" library, practice score history or server sync (the web app has them).
- No staff / full-score view, no original-audio playback.
- Not profiled on a real mid-range device.

## Credits

Piano samples: **Salamander Grand Piano V3** by Alexander Holm, licensed under
[CC BY 3.0](http://creativecommons.org/licenses/by/3.0/) — downmixed to mono, trimmed to 5 s and re-encoded for this
project (see `web/public/samples/piano/LICENSE.txt`; the app bundles those same files). The credit is also shown on
the app's home screen.
