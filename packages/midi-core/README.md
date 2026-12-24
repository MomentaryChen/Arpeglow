# @arpeglow/midi-core

DOM-free MIDI and practice logic, shared by the web app (`web/`) and the future mobile (Expo / React Native) app.

## What belongs here

- Pure TypeScript that runs unchanged in a browser, in Node (the tests) and in React Native.
- No DOM or browser APIs: no `window`, `document`, `navigator`, `localStorage`, `indexedDB`, `File` / `Blob`, `performance.now()`, `requestAnimationFrame`, Web Audio or Web MIDI. Pass such things in (an injected store, clock or MIDI access object, or a structural type such as `{ arrayBuffer(): Promise<ArrayBuffer> }`) and keep the browser implementation in `web/`.
- No React, no UI, no transcription model code.

`tsconfig.json` type-checks the package without the DOM library (`pnpm --filter ./packages/midi-core build`, part of the root `pnpm build`), so a browser API used by mistake fails the build.

## Modules

Imported per module, e.g. `import { Practice } from '@arpeglow/midi-core/practice'`. The package exports its TypeScript source (`./src/*.ts`); the consuming bundler (Vite, Metro) compiles it. The server bundles the modules it imports (currently `chords`) into `server/dist` with esbuild (`server/build.mjs`); the server's `tsc` check uses Node-style resolution, so a module the server imports must not use extensionless relative imports.

| Module | Contents |
| --- | --- |
| `note` | The `Note` type |
| `i18n`, `i18nPseudo` | Interface languages: locale list, typed message catalogs, loading and switching; the generated test locale. See [docs/i18n.md](../../docs/i18n.md) |
| `music/messages` | Words shared by the web and mobile interfaces: instruments, judgements, modes, notes, beats |
| `timing` | Tempo, meter and key (`Timing`), seconds ↔ beats |
| `score` | Quantising and hand splitting for the staff and full score |
| `tempo` | Tempo and beat-phase detection from note onsets |
| `practice` | Play-along practice state and stats |
| `takeCompare` | Records what you played in a run and matches it to the song |
| `dynamics` | Dynamics feedback after a run: level, evenness, hand balance, bars that stand out |
| `instrument` | Piano, guitar, and ukulele practice: tunings and playable melody or chord arrangement |
| `recording` | Recording what you play, sustain pedal, recording → MIDI file |
| `midiExport` | Writing MIDI files (tempo, two hands, optional quantising) |
| `midiFile` | Parsing MIDI files into notes |
| `midiOut` | Scheduling notes to a MIDI output, all notes off |
| `midiDevice` | MIDI message parsing, key / pedal state, `MidiHub` (device list and selection over an injected MIDI access and storage) |
| `pitchInput` | Monophonic microphone pitch: a YIN estimate and the note on / off tracker (stability, vibrato hysteresis). No Web Audio |
| `songKey` | Song hashes used to group practice scores |
| `songLibrary` | "My songs" logic (`SongLibrary`) over a `SongStore`, plus an in-memory store |
| `playAlong` | Chord play-along rules: sheet preparation, beat clock, current / next chord, strum patterns, capo choices, loops, saved settings |
| `strummer` | `ChordStrummer`: schedules the play-along's strums ahead on the audio clock (warm all at once, or one tone at a time with `warmStep`) |
| `stringVoice` | Plucked-string voice: renders tones into cached buffers and plays them through an injected audio context (`audioTypes`) |
| `pluckDsp` | Karplus–Strong guitar / ukulele synthesis, pure computation |
| `audioTypes` | The structural Web Audio types `stringVoice` and `strummer` use (the browser's `AudioContext` and react-native-audio-api both fit) |
| `sheetText` | Chord sheet text helpers: transpose, summary, preview lines, titles, file names |
| `chordTokens` | Where each chord sits in the sheet's source text, and text edits that change only those characters |
| `chordKey` | Key estimate from a list of chords (borrowed chords, minor keys; says nothing when unclear) |
| `chordBeats` | Syllables sung per chord, and which chords probably last half a bar |
| `sheetCheck` | Automatic chord sheet check: findings with place, explanation and optional fix |
| `chordCorrection` | AI correction of a chord sheet: lyric-free prompt, reply validation, applying edits |
| `chordSheetStore` | "My chord sheets": record shape, `SheetStore` over an injected `SheetBackend`, in-memory and JSON-file backends |

Browser-only counterparts stay in `web/src/transcribe/`: `midiAccess.ts` (Web MIDI access, the shared `midiHub()`), `songStore.ts` (IndexedDB store, the shared `songLibrary()`); in `web/src/chords/`, `sheetStore.ts` (IndexedDB chord sheet backend, the shared `sheetStore()`) and `playEngine.ts` (the play-along's `AudioContext` and timers). The mobile app keeps its own `playEngine.ts` and gives `JsonSheetBackend` a file from expo-file-system.

## Tests

```sh
pnpm --filter ./packages/midi-core test
```
