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
  notes, flashes and sparks. Notes are coloured by hand, with the same split as the score and practice (midi-core's `splitHands`: the file's tracks when they tell the hands apart, otherwise estimated).
- **Play / pause / seek / speed** (0.5×–1.25×), with piano samples through `react-native-audio-api`
  (a Web Audio API for React Native, so web's player ported almost line for line).
- **On-screen multi-touch keyboard**: chords, several fingers, slide between keys. Keys are sounded and fed into the
  `MidiHub` as source `'screen'`, exactly like the web app. The visible range is fitted to the song and the
  screen width (keys stay ≥ 26 px wide); ◀ ▶ shift it by an octave.
- **Microphone, one note at a time**: 「🎤 麥克風」 (microphone) listens with `react-native-audio-api` (no file is written) and
  midi-core's `pitchInput`. A steady hum, whistle, or single note becomes a key, lights it, can sound the built-in
  piano, and counts in play-along. Chords are still one note after another. The app version stays 0.1.0; picking
  this up on a device needs a new `expo prebuild` so iOS gets the microphone usage text and Android gets
  `RECORD_AUDIO`. Use headphones so the piano is not heard by the microphone again. Leaving the player or
  backgrounding the app turns the microphone off.
- **Play-along practice** (midi-core `practice`): playback waits at each group of notes until you play it (both
  hands, right or left), wrong keys flash red, correct ones burst green, accuracy at the end. A "示範彈奏"
  (demo player) switch lets the fake MIDI piano play the expected notes, which exercises the device input path.
- Landscape-first layout for iPad; also works on phones (and in portrait).

### Chord mode (guitar / ukulele)

The home screen has an instrument picker (「🎹 鋼琴 / 🎸 吉他 / 🎸 烏克麗麗」: piano, guitar, ukulele), stored on the
device like the web's instrument menu. Piano keeps everything above. Guitar and ukulele switch the app to **chord mode**:
the amber accent, and no MIDI on any of its screens.

- **Hub**: the demo 〈小星星〉 (Twinkle Twinkle, C F G) with 跟彈 / 試聽 (play along / listen), and 「我的和弦譜」 (my chord
  sheets) with title, key, first chords, last edit, play / listen / edit / delete (with undo).
- **Editor**: title and sheet text (`[C]lyrics`, `| C | G |` bars, `{key}` `{tempo}` `{capo}` … directives), a live
  preview with chords above the lyrics, unknown chords listed by line, and a one-tap 「轉換成和弦譜格式」 (convert to chord sheet format) offer for sheets
  with chords on the line above the lyrics (midi-core `chordsOverLyrics`). Save, or save and play. Leaving with unsaved
  changes asks first.
- **Play-along**: the current chord with its diagram (midi-core `chordShape`), the next chord with a countdown, beat
  dots, the strumming pattern with the current stroke lit, the sheet that scrolls to the current line (tap a chord to
  jump), tempo, count-in, metronome, chord sound, capo (easiest positions starred), transpose, simplify, loop the current
  line, 練習 / 🎧 試聽 (practise / listen), restart. The screen stays awake while playing (expo-keep-awake). For saved
  sheets (not the demo), the settings have 「這一段每個和弦」 (each chord in this part): 8 / 4 / 2 / 1 beats in 4/4 for
  the part being played (parts are split by blank lines or section labels; bar-line parts follow their bar lines). It
  rewrites that part's `{beats}` lines (midi-core `rebeatBlock` / `setBlockBeats`), saves the sheet back and jumps to
  the start of the same line in the new timing.
- **Sound**: the metronome and the strums use the web's synthesised plucked-string voice (Karplus–Strong, no samples),
  ported onto `react-native-audio-api`. Tones are rendered in JS, one per timer tick in the background (「和弦聲準備中」, preparing the chord sound),
  because Hermes renders much slower than a browser; until all tones of the song are ready only the metronome plays.
- **Storage**: sheets are a JSON file (`chord-sheets.json`) and small settings (`settings.json`: the instrument under
  `arpeglow.instrument`, play-along preferences under `yt2midi.chordPlay`, the language under `arpeglow.locale`) in the app's documents folder
  (expo-file-system). The sheet record has the same fields as the web's IndexedDB record. If the file system fails the
  app falls back to memory and says so on the hub.
- Not in the app yet: 找譜 (sheet search), the tuner, microphone feedback, TAB.

## Interface languages

All interface text is in message catalogs, in Traditional Chinese and English. **English is not switched on yet**: everyone sees Chinese, whatever the device's language. The labels in this file are the Chinese ones, with the English in brackets.

- **Preview English**: run a development build and use the language picker at the bottom of either home screen. The choice is not stored, so closing the app brings Chinese back. Release builds do not show the picker.
- **Switch**: `LOCALE_ROLLOUT` in `src/i18n/rollout.ts`, separate from the website's. When it is on, the first launch follows the device's language, everyone sees the picker, and the choice is stored (`arpeglow.locale` in `settings.json`).
- Still Chinese in English: the iOS microphone permission text in `app.json`, and the title, section names and lyrics of the demo sheet.
- The English layout has not been checked on a device.

How to write and add text is in [`docs/i18n.md`](../docs/i18n.md#mobile-app).

## Running it

Native modules (Skia, audio, later MIDI) mean **Expo Go is not enough**; the app runs as a development build
(`expo-dev-client`). `android/` and `ios/` are not committed (Continuous Native Generation): `expo prebuild`
generates them from `app.json`.

### Android emulator (Windows / macOS / Linux)

Requirements: Node 22, JDK 17+ (21 works), Android SDK with an emulator image (API 34+).

```bash
pnpm install                # at the repository root (pnpm workspaces)
cd mobile
pnpm exec expo run:android  # prebuild + Gradle build + install + start Metro
```

or step by step:

```bash
pnpm exec expo prebuild -p android
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=x86_64 && cd ..
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
pnpm exec expo start --dev-client  # Metro; then open the app on the emulator
adb reverse tcp:8081 tcp:8081      # if the app can't reach Metro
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

Needs either a Mac with Xcode (`pnpm exec expo run:ios`) or an EAS build (`eas build --profile development -p ios`).
**Neither is set up yet** — there is no Mac or EAS project for this repository so far; the iOS config
(`ios.bundleIdentifier`, `supportsTablet`) is in `app.json` and nothing in the code is Android-specific.

### Scripts

| | |
|---|---|
| `pnpm --filter ./mobile typecheck` | `tsc --noEmit` (also `pnpm typecheck:mobile` at the root) |
| `pnpm --filter ./mobile test` | unit tests (node:test + tsx, no device; part of the root `pnpm test`) |
| `pnpm --filter ./mobile check:single-react` | exports an Android bundle with source maps and checks it has exactly one `react` and one `react-native` |

### Release APK

The app version is not the site version. Both `package.json` `version` and `app.json` `expo.version` stay on their own `X.Y.Z` (now `0.1.0`). The rules are in [`docs/mobile-version.md`](../docs/mobile-version.md).

Pushing a `mobile-vX.Y.Z` tag runs `.github/workflows/android-release.yml`: it checks the tag against those two fields, prebuilds, signs an arm64 APK, and attaches `mobile-X.Y.Z-arm64.apk` to the GitHub Release for that tag. A site tag `vX.Y.Z` does not build an APK. The workflow has to be in the tagged commit.

A `0.x` version is published as a pre-release, `1.0.0` and later as a normal release. A mobile release never becomes the repository's "Latest" release; that stays with the site.

The release APK asks for the internet, the microphone and vibration. `android.blockedPermissions` in `app.json` removes three that come from the Expo template and expo-file-system and that the app does not use: the overlay permission (`SYSTEM_ALERT_WINDOW`) and the old storage permissions. Files are opened with the system picker and chord sheets are stored in the app's own folder, so neither needs storage access.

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
  instrumentMode.ts       piano / guitar / ukulele choice (midi-core instrumentProfiles), persisted
  i18n/                   language: device language, stored choice, catalog loading, the switch (rollout.ts)
  **/messages.<locale>.ts, *.messages.<locale>.ts   interface text, next to the code that shows it
  ui/LocalePicker.tsx     language picker of both home screens (development builds only for now)
  storage/                JSON settings (jsonKV), app storage singletons, expo-file-system text files (native)
  chords/playEngine.ts    beat clock + metronome + strums on the shared AudioContext (injectable clock / timers, tested)
  chords/playSource.ts    which sheet the play-along plays (demo or a saved sheet)
  chords/SheetView.tsx    chords-over-lyrics rendering (editor preview, play-along sheet)
  chords/ChordDiagram.tsx chord diagram drawn with Views
  screens/chords/         ChordHubScreen, ChordEditorScreen, ChordPlayScreen
```

- **Shared logic** comes from `@arpeglow/midi-core` (TypeScript source, resolved by Metro from the workspace):
  MIDI parsing (`midiFile`), practice rules (`practice`: steps, hand split, judging, statistics), `MidiHub` and
  message parsing (`midiDevice`), timing / key names, MIDI encoding for the demo song, and the chord mode's
  platform-independent parts shared with the web: play-along rules (`playAlong`), strum scheduling (`strummer`),
  the plucked-string voice (`stringVoice`, `pluckDsp`, on the structural audio types in `audioTypes`), sheet text
  helpers (`sheetText`) and the sheet store with its JSON-file backend (`chordSheetStore`).
- **Clock**: in listen mode the audio clock (`AudioContext.currentTime`) drives the position, so what you see is what
  you hear; in practice mode the engine advances the position per frame and holds it at the next step
  (`Practice.advance`), as on the web.
- **Rendering (60 fps target)**: a `requestAnimationFrame` loop on the JS thread records each frame into an
  `SkPicture` and passes it to the canvas through a Reanimated shared value, so React does not re-render per frame.
  The notes drawn per frame are found by binary search (bounded by what is on screen, not the song length),
  paints are reused, and frames are skipped when nothing changed. Glow is a wider translucent rect rather than a blur.
  If profiling on low-end devices shows JS-thread jank, the next step is moving the draw into a UI-thread worklet
  (Reanimated `useFrameCallback`) with the position computed there from the audio clock anchor.
- **One React per bundle**: the web app uses `react@19.3.1`; Expo SDK 58 pins `react@19.3.0`. pnpm's hoisted layout puts
  19.3.0 in the root `node_modules` and 19.3.1 in `web/node_modules` (the web build dedupes `react` / `react-dom`, see
  `web/vite.config.ts`); which copy is hoisted can change when dependencies change. `experiments.autolinkingModuleResolution` (app.json) makes Metro resolve
  `react`, `react-native` and the native modules from this app for every importer, including hoisted packages.
  `pnpm --filter ./mobile check:single-react` verifies an exported bundle.
- **Monorepo / CI**: with `nodeLinker: hoisted`, `pnpm install --filter` does not narrow the install, so CI jobs and the
  Docker build stage install the whole workspace, Expo / React Native included. The server image itself only gets the
  server's production dependencies (`pnpm deploy --prod`), so Expo / React Native never enter it.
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
- Chord mode has not been run on a device either: it is covered by unit tests (play-along rules, engine clock / metronome / strums / warm-up on a fake audio context, sheet storage, instrument choice), the typecheck and an exported Android bundle. How the plucked-string voice sounds and how long it takes to render on a phone are unverified.
- Not profiled on a real mid-range device.

## Credits

Piano samples: **Salamander Grand Piano V3** by Alexander Holm, licensed under
[CC BY 3.0](http://creativecommons.org/licenses/by/3.0/) — downmixed to mono, trimmed by register (14 s in the bass, up to 12 s in the middle, the whole recording at the top) and re-encoded for this
project (see `web/public/samples/piano/LICENSE.txt`; the app bundles those same files). The credit is also shown on
the app's home screen.
