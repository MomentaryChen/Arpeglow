# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Beats per chord can change part-way through a chord sheet.** `{beats: N}` written after the first chord now applies from that line on, until the next `{beats}`, so a sheet can say 2 beats per chord in the verse and 4 in the chorus (previously the last `{beats}` applied to the whole song). A `{beats}` before the first chord is still the whole song's default. Bar lines (`| C G |`) still follow their bar lines. On `/chords/play`, sheets from 「我的和弦譜」 (my chord sheets) get a 「這一段每個和弦」 (each chord in this part) setting: pick 8, 4, 2 or 1 beats (in 4/4) for the part being played, where parts are separated by blank lines or section labels; the sheet text gets the matching `{beats}` lines, other parts keep their timing, and the change is saved back to the sheet. The sheet, preview and the mobile app show these lines as 「以下每個和弦 N 拍」 (each chord N beats from here). The mobile app has no setting for it yet. The editor's 「和弦譜怎麼寫？」 (how to write a sheet) help explains `{beats}`. The logic is `setBlockBeats` / `blockBeats` in `@arpeglow/midi-core/chordSheet`.
- **「簡潔特效」 (simple effects) for the practice waterfall.** Next to the waterfall speed control on `/midi` (piano), a checkbox turns off the sparks, the key-hit flashes and the soft glow around lit and target notes, and draws the canvas at up to 1.5× pixel density instead of 2×. The notes, colours, the glow along the keyboard and the pulsing target outline stay. The choice is remembered in this browser under `yt2midi.fallEffects` (listed in the privacy policy). If you never touch it, the waterfall starts with the full look and switches itself to simple effects for the rest of the visit when, during playback or practice, frames keep taking over 20 ms for two seconds in a row (it is not remembered for the next visit); the checkbox then shows 「（自動）」 (automatic), and unticking it keeps the full look from then on. With the system's reduce-motion setting on, there are no sparks, flashes or pulsing, whichever mode is chosen.

- **End-to-end tests for piano mode.** Piano mode had much less coverage than chord mode; new Playwright specs in `web/e2e` cover its main flow. `piano-search.spec.ts`: consent before searching, the MIDI / download / clear-license filters, sorting, off-topic results, load more, the video detail with the link safety check, zero results, and quota and network errors. `piano-midi.spec.ts` (`/midi`): the demo song, opening a MIDI file with the button and by drag and drop, saving to 我的曲子, play / pause / seek, playback speed, transpose, choosing a hand, and the waterfall, staff, piano roll and full score views. `piano-practice.spec.ts`: play-along with the on-screen keyboard, the computer keyboard and the dev-only Web MIDI mock (`?midimock`), the result card, saving the score and finding it on `/practice`, and the consent step before saving. `piano-transcribe-modes.spec.ts`: `/transcribe` with the model files stubbed (copyright note, picking an audio file, cancel, model load failure), and no 「這是鋼琴模式的功能」 bar on piano pages in piano mode. `piano-mobile.spec.ts`: search and play-along on a Pixel 7 viewport, set with `test.use`. The specs share `web/e2e/piano-helpers.ts`, which mocks every `/api` call (practice scores are kept in memory), builds the MIDI and WAV fixtures in Node, and fails a test on any unexpected `console.error` or page error. One known bug is recorded as a `test.fixme`: on phones the home page scrolls 6px sideways, because `.hero::before` sticks out of its container.

### Changed

- **Chord play-along code is shared through midi-core instead of copied into the app.** The platform-independent parts of chord mode moved from `web/src` and `mobile/src/chords` into `@arpeglow/midi-core`: `playAlong` (play-along rules and settings), `strummer` (strum scheduling), `stringVoice` and `pluckDsp` (the plucked-string voice), `audioTypes` (the structural Web Audio types they run on), `sheetText` (sheet text helpers) and `chordSheetStore` (the chord sheet record, `SheetStore` over an injected backend, and the app's JSON-file backend). The web keeps only its IndexedDB backend (`web/src/chords/sheetStore.ts`, database `arpeglow-chord-sheets` unchanged) and its play engine; the app keeps its play engine and file storage (`chord-sheets.json` unchanged). Where the copies had drifted, the shared code keeps both sides' additions: the app's one-tone-at-a-time warm-up in the strummer, and the web's microphone settings in the play-along settings (in the app they are stored with their defaults and not used). No visible change in either app.
- **The home page loads less JavaScript.** Pages that the piano home page does not show at first are now downloaded only when you open them: the intro, about, terms and privacy pages, 練習紀錄 (practice log), the video details panel, and all chord-mode pages (the guitar / ukulele home, `/chords`, `/chords/edit`, `/chords/find`). While one loads, a short 「載入…」 line is shown, as on the pages that already loaded this way, and hovering a header link starts the download early. The entry script goes from 426.8 kB (138.7 kB gzip) to 281.9 kB (91.0 kB gzip). CI now runs `npm run size -w web` after the build, which prints every chunk's size and fails when the entry script is over its 96 kB gzip budget (`web/scripts/check-bundle-size.mjs`).
- **The practice waterfall is much lighter to draw, with the same look.** Each frame used to build about 85 canvas gradients, turn on `shadowBlur` about 23 times and draw about 290 spark circles. Now the gradients, glows and spark dots are drawn once into small cached images and reused, sparks and flashes come from fixed pools, notes that have already finished are skipped with a binary search, and the canvas is drawn at up to 2× pixel density. Measured in headless Chromium on a dense test song (12,800 notes, about 46 a second, playing from 3:20), median of 3 runs: at a phone size (390 px wide, 3× pixel density) a frame went from 53 ms to 21 ms on average and the share of frames over 20 ms from 99% to 25%, with main-thread time per frame down from 19 ms to 11 ms; the cached images alone bring it to 26 ms and the 2× density cap the rest. At desktop size (1280 px, 1×) the average went from 21 ms to 18 ms and frames over 20 ms from 27% to 10%. With the waterfall hidden the same page runs at 16.7 ms. Screenshots of a paused frame differ in about 0.1% of pixels. `web/e2e/waterfall-perf.spec.ts` repeats the measurement and the screenshots on demand (`WATERFALL_BENCH=1`, `WATERFALL_SHOTS=<folder>`).
- **Privacy policy.** Lists the `yt2midi.fallEffects` waterfall setting, kept only in the browser.

### Fixed

- **Intros written as `( Em7 Cadd9 G D/F# ) x 2` were lost on import.** The chords-over-lyrics conversion did not recognise a chord line whose chords are wrapped in brackets (half- or full-width) followed by a repeat count written apart (`x 2`, `) x 2`), so the line stayed as plain text and took no time: play-along skipped the intro. It now becomes a bar line with the repeat as a comment, like `Intro: C G (x2)` already did. Sheets already saved keep the old text; import them again or paste them into the editor again to convert.
- **More chord sheet styles keep their rhythm on import.** The chords-over-lyrics conversion (used when importing from a video description and by the editor's one-tap conversion) now also:
  - reads time signature and tempo lines: `拍號：3/4`, `Time: 6/8` become `{time: …}`, and `BPM 72`, `速度：72`, `♩=72` become `{tempo: …}`, also when written on one line with the capo (`Capo 2, 拍號 3/4, ♩=90`). Before, a 3/4 song was played in 4/4, one beat too long per chord;
  - treats a chord line that starts and ends with `|` as bars, so `| Am . F . |` is one bar of two chords (2 beats each) instead of two bars;
  - uses a lone `/` as a bar line when the line has no `|`, so `C G / Am F` is two bars of two chords instead of four bars;
  - keeps a chord line that carries a note in brackets (`C  G  (輕刷)`), turning the note into a comment; before, the note made the whole line unreadable and its chords were dropped.
  Dots inside a bar are not counted as beats: `| C . . G |` is split evenly (2 + 2).

## [3.6.0] - 2026-12-10

TAB fingerstyle practice joins chord practice for guitar and ukulele: open a Guitar Pro, MusicXML or MIDI file at `/tab` and practise it on the fretboard and TAB lane, with the file's own strings, frets and fingers where it has them. Fretboard practice now shows left-hand finger numbers. In chord practice you can turn on the microphone for on-time / early / late feedback on chord changes after a short calibration, and practice records are kept on this device. Pages from the other instrument mode say so, the ukulele has its own icon, and the privacy policy covers all of this; no re-consent is needed. The mobile app (still 0.1.0) gets a first version of chord mode, shipped separately from this site release.

### Added

- **TAB fingerstyle practice at `/tab`.** In guitar and ukulele mode, a 「TAB 指彈」 (TAB fingerstyle) card on the home page and on `/chords` opens a page where you open a Guitar Pro (`.gp`, `.gp3`–`.gp5`, `.gpx`) or MusicXML (`.musicxml`, `.xml`, `.mxl`) file, or a MIDI file (button or drag and drop), pick a track when there are several (guitar or ukulele tracks are chosen first), and practise it with the existing practice view fixed to your instrument: the fretboard, the scrolling TAB lane and the play-along. When the track is written for your instrument in standard tuning, the file's own strings and frets are used, capo included, and its left-hand finger marks (1–4) are shown in the fretboard dots and the TAB lane's finger badges; notes without a mark (or marked with the thumb) get the app's finger numbers, worked out on the file's own strings and frets, which also give the hand position. The page says 「弦、品和手指照檔案」 (strings, frets and fingers from the file) when the file has finger marks, or 「弦與品照檔案，手指由程式推算」 (strings and frets from the file, fingers worked out by the app) when it has only strings and frets; otherwise (MIDI files, other tunings such as Drop D or low-G ukulele, or after transposing) the page says why and uses the app's fingering, labelled 「指法由程式推算」 (fingering worked out by the app). Files are read with alphaTab (MPL-2.0, import only), which is downloaded only when a TAB file is opened. Recently opened files are kept on this device only, in the IndexedDB database `arpeglow-tab-files`, and a note asks people to open only files they have the right to use.
- **Finger numbers when practising a MIDI on guitar or ukulele.** The string and fret chosen for each note now come with a left-hand finger (1 index, 2 middle, 3 ring, 4 pinky; open strings 0), worked out by the app: single notes use one finger per fret inside the current hand position, which is kept as long as the music fits and changes only when needed (a one-fret pinky stretch is preferred over a shift and back); chords that match a shape in the chord library, or part of one, including its moved barre forms, use that shape's fingers, and other chords are fingered by fret with an index barre where the lowest fret spans adjacent strings. The fretboard writes the finger inside each lit dot and shows 「第 n 把位」 (position n), or 「移到第 n 把位」 (move to position n) when the hand has to shift. The TAB lane has a 「顯示手指」 (show fingers) toggle that puts a small finger badge next to each fret number; it is on by default for 旋律 (melody) and off for 和弦 (chords) and 照原譜 (as written), and the choice is remembered in this browser under `yt2midi.tabFingers`. Both say the fingering is computed (「指法由程式推算」). MusicXML export adds `<fingering>` next to `<string>` and `<fret>` for fretted notes. The logic lives in `@arpeglow/midi-core/fingerNumbers`; it works from strings and frets only, so it covers high-G and low-G ukulele alike.
- **Chord mode in the mobile app (first version).** The app (still 0.1.0) gets the instrument choice: a 「🎹 鋼琴 / 🎸 吉他 / 🪕 烏克麗麗」 (piano / guitar / ukulele) picker on the home screen, remembered on the device. Guitar and ukulele switch the app to chord mode with the amber accent and no MIDI items: a hub with the demo 〈小星星〉 (Twinkle Twinkle) and 「我的和弦譜」 (my chord sheets, saved in a JSON file in the app's documents folder, with delete and undo); an editor with title, sheet text, a live preview, unknown-chord warnings and the one-tap chords-over-lyrics conversion; and a play-along with the current and next chord diagrams, a beat countdown, beat dots, the strumming pattern, an auto-scrolling sheet (tap a chord to jump), tempo, count-in, metronome, capo (easiest positions marked), transpose, simplify, loop the current line, 練習 / 🎧 試聽 (practise / listen), and the screen kept awake while playing. The play-along strums the chords with the same synthesised plucked-string voice as the web, rendered one note at a time in the background so the screen does not stall. It reuses the midi-core chord modules directly; the web's play-along logic, sheet store, string voice and strummer are ported into `mobile/src/chords` with their tests. Not run on a device or emulator yet. Sheet search, the tuner, microphone feedback and TAB are not in the app yet.
- **Timing feedback with the microphone in chord practice.** In 練習 (practice) mode, `/chords/play` has a 「聽我彈（麥克風）」 (listen to me, microphone) button. The first tap explains what it is for (strum timing only, no chord grading, no score) and that the sound is analysed on the device and never recorded, stored or uploaded; the microphone opens only after that tap and closes when you switch to 試聽 (listen), hide the tab or leave the page. Listen mode, the find and edit pages never use it. A one-time 「校準延遲」 (calibrate latency) step plays 3 + 8 beeps at 70 BPM; you strum along with the last 8 and the device's round-trip latency is the median offset after dropping outliers (at least 5 strums, spread under 35 ms, else it asks you to retry). It is stored in `yt2midi.chordLatency`; feedback only appears once calibrated. On every chord change the current-chord card briefly shows 「準」 (on time), 「早了」 (early) or 「晚了」 (late) with the offset in ms, within a 寬鬆 / 標準 / 嚴格 (±120 / ±80 / ±50 ms) tolerance, plus a running count. While listening, the metronome switches to a soft 3–3.6 kHz beep the strum detector cannot hear, and the chord sound is muted unless you tick 「我戴著耳機」 (I am wearing headphones), because a speaker's strums would be heard as yours. Strum onsets are found in plain TypeScript (log spectral flux over 60–1600 Hz with a noise-floor-relative adaptive threshold) on the play-along's own audio clock, through an AudioWorklet with an AnalyserNode fallback. There is no chord-correctness hint.
- **Chord practice records on this device.** Each practice run (play to finish, or until you switch to listen mode or leave the page; at least 10 s) is saved in the IndexedDB database `arpeglow-chord-practice` (store `sessions`): song, instrument, start time, playing time, tempo, the number of chord changes and, with the microphone on, on-time / early / late / missed counts and the on-time percentage. Listen mode saves nothing. `/chords` shows 「上次練習」 (last practised) and the best on-time percentage for the demo and each sheet, and a 「清除全部」 (clear all) button; the play page lists the latest runs with a delete button for each.
- **Usage records note the instrument.** Search events record the instrument the search was for (piano, guitar or ukulele) and page views record the site's instrument mode, in a new `events.instrument` column (migration `005_events_instrument.sql`; older rows stay empty). The admin overview shows the instrument under each top and zero-result query, lists the same query separately per instrument, and can filter both lists by instrument (`GET /api/admin/stats?instrument=…`).

### Changed

- **Pages from the other practice mode say so instead of silently switching.** Opening a piano page (`/midi`, `/transcribe`, `/practice`) in guitar or ukulele mode, or a chords page (`/chords`, `/chords/edit`, `/chords/play`, `/chords/find`) in piano mode, for example from a shared link, still shows the page, with a small bar above it: 「這是鋼琴模式的功能」 (this is a piano mode feature) with 「切換到鋼琴」 (switch to piano) and 「回吉他首頁」 (back to the guitar home), or in piano mode 「這是吉他、烏克麗麗模式的功能」 with a switch button for each chords instrument and 「回鋼琴首頁」. Switching keeps you on the page. Visitors who never picked an instrument get wording that does not call them piano players and a plain 「回首頁」 (home). The tuner (`/tuner`) has no bar, since its chromatic mode works for any instrument. New mode pages get the bar by being added to the existing path lists in `App.tsx` (`web/src/modeGate.ts`, `web/src/components/ModeGate.tsx`).
- **The server uses the shared chord parser.** Chord names in video descriptions are now recognised with `parseChord` from `@arpeglow/midi-core/chords`, the same code as the web app, instead of a copy of its alias table in `server/src/chordText.ts`. To make that possible the server build type-checks with `tsc --noEmit` and bundles `server/src/index.ts` and `server/src/cli.ts` with esbuild (`server/build.mjs`); `fastify`, `@fastify/static` and `pg` stay external, and the output paths (`server/dist/index.js`, `server/dist/cli.js`) and the Docker image layout are unchanged. One visible difference: a slash chord whose bass is the root (`C/C`) now reads as `C`, as in the web app.
- **Privacy policy.** It now covers the chord practice microphone (only after a tap in practice mode, analysed on the device, nothing recorded or uploaded), the `yt2midi.chordLatency` calibration key, the `arpeglow-chord-practice` practice records (separate from the server-side play-along scores and not removed by the 「刪除我的使用紀錄」 button), the `arpeglow-tab-files` database of recently opened TAB and MIDI files on `/tab` (at most 20, kept only on this device), TAB practice scores sent like MIDI practice scores (a hash of the file and track, and the song title), the `yt2midi.tabFingers` TAB setting, and the instrument chosen when entering the site or searching, which is now part of the usage records after consent and kept for the full retention period like search words. The consent version is unchanged.

### Fixed

- **Ukulele has its own icon.** Guitar and ukulele both showed 🎸 (there is no ukulele emoji). The web now draws its own icons for piano, guitar and ukulele: the ukulele is a smaller instrument with two tuning pegs a side, the guitar has a bigger body and three. They appear in the instrument menu, the 「你彈什麼？」 picker, the chord-mode home, intro, find-sheets and play-along pages. The mobile app, which shows text only, uses 🪕 for the ukulele.

## [3.5.0] - 2026-12-10

Guitar and ukulele get their own way to practise, without MIDI. Pick the instrument you play and the whole site switches to a chords mode: tune with the tuner, find chord sheets on YouTube or paste your own, keep them on your device, and play along with large chord diagrams, the beat and a strumming pattern, or just listen to the strummed chords. Piano mode is unchanged. The terms of service now describe these tools; no re-consent is needed. The mobile app stays at 0.1.0 and is not part of this site release.

### Added

- **Pick the instrument you play, and the whole site follows.** The header has an instrument menu (for example 「鋼琴 ▾」, piano) that lists instruments grouped by family. Choosing 吉他 (guitar) or 烏克麗麗 (ukulele) switches the site to the chords practice mode: an amber accent, a navigation of 練習 (practice, `/chords`), 調音器 (tuner, `/tuner`) and 介紹 (intro) with no MIDI items, and a new home page with C, F and G chord diagrams for that instrument, buttons for the demo song 〈小星星〉 (Twinkle Twinkle, opens the play-along) and for pasting a chord sheet (opens the editor), cards for the play-along, my chord sheets, 「找譜」 (find a sheet, `/chords/find`) and the tuner. First-time visitors see a small 「你彈什麼？」 (what do you play?) choice above the home page; ignoring it keeps piano. Piano users see the same site as before apart from the new menu. The choice is stored in the browser under `yt2midi.instrument` (listed in the privacy policy). Instrument profiles (id, family, practice mode, whether MIDI applies, tuning) live in `@arpeglow/midi-core/instrumentProfiles`, so adding an instrument is one entry.
- **Tuner at `/tuner`.** Tune a guitar (standard E A D G B E), a ukulele (standard high G or low G) or any note in chromatic mode with the microphone. The string you play is picked automatically, or you can lock one; a large note name, a −50…+50 cent meter with a marked in-tune zone (±5 cents) and text such as 「偏低 12 音分」 (12 cents flat) or 「準」 (in tune) show how far off it is, with a shape and text change, not only colour. The chosen tuning is remembered in this browser, the microphone stops when you leave the page, and the audio is analysed in the browser only. Tunings are data in `@arpeglow/midi-core/tunings`, so more instruments can be added as entries. In guitar and ukulele mode the header links to it.
- **My chord sheets at `/chords` and a chord sheet editor at `/chords/edit`.** In guitar and ukulele mode, 練習 (practice) opens a chord practice hub: a demo card for 〈小星星〉 (Twinkle Twinkle, C F G) that links to the play-along, and 「我的和弦譜」 (my chord sheets) with the title, key and capo, the first chords and when each sheet was last edited, plus practise, edit and delete (with undo). The editor has a title field, a sheet textarea with a collapsible cheat sheet (`[C]` inline chords, `| C | G |` bars, `{title}` `{key}` `{capo}` `{tempo}` `{time}` directives, section labels), a live preview with chords above the lyrics and bar lines, unknown chords highlighted with their line number, a list of the chords used, semitone transpose that rewrites only the chord names and keeps the rest of the text as typed, `.txt` / `.cho` / `.chordpro` import, `.txt` export, save, save-and-practise, and a guard on cancel and on closing the tab with unsaved changes. Pasted or imported sheets written the usual web way, with chords on the line above the lyrics, get a one-tap 「轉換成和弦譜格式」 (convert to chord sheet format) offer with a preview first; the converter (`@arpeglow/midi-core/chordsOverLyrics`) counts full-width characters as two columns so chords land on the right Chinese character, turns chord-only lines into bars and reads `Capo 2` / `移調夾 2` / `Key: G` lines. A short notice asks people to paste only sheets they have the right to use. Sheets are stored only in this browser, in the IndexedDB database `arpeglow-chord-sheets`.
- **Reference tones in the tuner.** Under the strings, a 「參考音」 (reference tone) row plays each string's target pitch with a guitar or ukulele sound (chromatic mode plays a plain A4 at 440 Hz); tap again to stop. While it plays, the tuner stops listening to the microphone and says so, so the speaker is not read as your string. The guitar and ukulele sounds are synthesised in the browser (an extended Karplus–Strong plucked string with a small body filter; steel for guitar, nylon for ukulele), so nothing is downloaded and no samples are licensed. Developers can schedule single notes, strums (down / up, muted strings skipped, re-entrant ukulele order kept), and a muted chuck from `web/src/audio/stringVoice.ts`; the chord play-along uses it for its strums.
- Developers have a chord core in `@arpeglow/midi-core` for guitar and ukulele chord practice: chord names (parse, transpose, simplify, name a set of notes), plain-text chord sheets (`[C]lyrics`, `| C | F G |` bars, ChordPro-style `{title: …}` directives) with a beat timeline for play-along, guitar and ukulele chord diagrams with easy variants, and capo suggestions. The chord hub, editor and play-along are built on it.
- **Chord play-along at `/chords/play`.** Play the built-in demo 〈小星星〉 (Twinkle Twinkle, `?demo=twinkle`) or a chord sheet saved on this device (`?id=…`) on guitar or ukulele, made for a phone on a music stand: a large current chord with its diagram, the next chord with a countdown such as 「2 拍後」 (in 2 beats), a beat indicator, a strumming pattern row (presets per time signature), and the sheet with chords above the lyrics that scrolls to keep the current line in view. Controls: play / pause (also the Space key), tempo, a count-in, a metronome click, a capo picker that marks the easiest positions and shows the key you finger, transpose, 「簡化和弦」 (simplify chords, triads with easy shapes), loop the current line, a 「滿版」 (full view) mode and restart; tap a line of the sheet to jump there. The beat follows the audio clock, and the screen stays awake while playing where the browser supports it. There is no scoring and no microphone yet. Chords the app cannot read stay visible on the sheet and are skipped. Count-in, metronome, chord sound, simplify and the chosen strumming pattern are remembered in this browser under `yt2midi.chordPlay`. Chord diagrams everywhere, including the home page, now come from the shared chord library and show finger numbers, barres and the starting fret.
- **The play-along strums the chords.** On each stroke of the chosen strumming pattern, `/chords/play` strums the current chord in the synthesised guitar or ukulele sound: down and up strokes follow the pattern, rests stay silent, and the count-in is metronome only. It plays the shape shown on screen (after transpose and 「簡化和弦」, simplify) with the capo added, so it sounds at the song's real pitch. Strokes are scheduled on the audio clock a little ahead, like the metronome clicks, and are cancelled on pause, seek, tempo or loop changes; the last chord of the song rings out. The notes of every shape in the song are rendered before the first beat so the first strum is on time, and all strings are muted when you leave the page. A 「和弦聲」 (chord sound) toggle next to the metronome switch turns it off; it is on by default and remembered with the other play-along settings. Tapping the page the first time wakes the browser's audio and prepares the chord sounds.
- **Listen to a chord sheet without practising.** A 「練習 / 🎧 試聽」 (practise / listen) switch above the play button on `/chords/play` starts listen mode straight away: no count-in, the chord sound always on, the metronome off unless you turn it on, and the current chord, next chord and sheet scrolling follow the music as in practice. A 「試聽中」 (listening) label says that only the chord accompaniment plays, with no melody. Switching back to 練習 stops and returns to your usual settings; listen mode itself is not remembered. `?listen=1` opens the page in listen mode, and the hub's demo card and each saved sheet have a 「試聽」 (listen) link.
- **Search API for guitar and ukulele chord sheets.** `GET /api/search` takes `instrument=guitar|ukulele`: it searches `<q> 吉他 和弦` / `<q> 烏克麗麗 和弦` (guitar / ukulele, chords) for Chinese input and `<q> guitar chords` / `<q> ukulele chords` otherwise, and ranks videos by how easily a sheet can be obtained from the description: tier 1 chords in the description, tier 2 a free chord-sheet link, tier 3 a free TAB, tier 4 paid or gated (Patreon, shops, courses, e-mail sign-ups), then nothing. Each video carries `sheetTier`, `descriptionChords` and its `sheets` links; shortened links are listed with an unknown tier. `GET /api/videos/:id/chords` returns the chords from one description, fetched live (1 quota unit) and never stored, cached or logged. Each instrument now has its own search profile (`server/src/searchProfiles.ts`); piano search, its query and its cache keys are unchanged. The web app does not use this yet.
- **Find chord sheets on YouTube at `/chords/find`.** In guitar and ukulele mode the header has a 「找譜」 (find sheets) link. Type a song (a hint suggests adding the artist for common titles) and get tutorial videos for your instrument ranked by how easy the sheet is to get, each tagged 「說明裡有和弦，可直接匯入」 (chords in the description, import directly), 「免費和弦譜」 (free chord sheet), 「免費 TAB」 (free TAB), 「付費」 (paid) or 「沒有附譜」 (no sheet). A 「只看有免費譜的」 (only free sheets) filter is on by default when any result has a free sheet, mirroring piano's MIDI filter. The query is kept in `?q=` so results can be shared and the back button works. A video's panel embeds the video and lists its sheet links with type, host and a paid tag; links go through the existing link check before leaving the site, and shortened or unclear links get a short caution. For videos with chords in the description, 「匯入練習」 (import to practise) fetches them only when tapped, converts the chords-over-lyrics layout, shows a preview with the chords, capo and key, and saves the sheet to 「我的和弦譜」 (my chord sheets) on this device with a source line, then opens the play-along or the editor. Searching asks for the same consent as the piano search first. Needs the sheet search API (`/api/search?instrument=…`, `/api/videos/:id/chords`).

### Changed

- **The copy follows the instrument mode.** In guitar and ukulele mode the introduction page (`/intro`) explains the chords mode instead of MIDI: chord sheets, chord diagrams, playing along with the beat and strumming, capo and simplified chords, the tuner, sheets saved on this device, a short how-to-start and the chord-sheet syntax; piano mode keeps the previous introduction. The about page and the static page title and description now cover piano, guitar and ukulele, and the privacy policy lists the chord play-along settings and the chord sheets stored on the device. The READMEs describe the chords mode.
- **The terms of service describe the chord and practice tools; no re-consent needed.** Section 2 (「服務性質」, nature of the service) now covers searching for MIDI and for guitar and ukulele chord sheets and TABs, the practice tools that run in the browser (MIDI preview and practice, audio to MIDI, chord play-along and listen mode, the tuner, TAB practice in progress), chord sheets kept only on the device with description imports fetched on request and not stored or logged, and microphone use, which points to the privacy policy. Section 3 adds that 「免費」 / 「付費」 (free / paid) tags and sheet types are detected automatically and not guaranteed. The consent version is unchanged, so visitors are not asked to agree again.

## [3.4.0] - 2026-12-10

Practice is no longer piano only: play along on guitar or ukulele with a fretboard and a TAB lane, or use a microphone instead of a MIDI keyboard. Guitar MIDI files play as written, and scores export for the chosen instrument. The mobile app stays at 0.1.0 and is not part of this site release.

### Added

- **Play with the microphone.** On the practice page, turn the microphone on and hum, whistle, or play one note at a time. A steady pitch becomes a key: it lights up, the built-in piano can sound it, and recording and play-along count it. Safari and iPhone / iPad can use this where Web MIDI is missing. Chords are still one note at a time. The mobile app (still 0.1.0) has the same control on the player; a new development build is required so the microphone permission is in the native project.
- **Practice on guitar or ukulele.** Next to 「跟彈練習」, pick 鋼琴 / 吉他 / 烏克麗麗 and then the hand (piano) or 旋律 / 和弦 (guitar, ukulele). The whole player follows the instrument, not only play-along: the preview sound, staff, piano roll and full score all use the guitar or ukulele version. A fretboard takes the place of the piano keyboard, and a TAB lane takes the place of the waterfall (the waterfall is drawn against piano keys). Like tab, the highest string is on top. It shows where to play now and marks the next notes with a dashed ring. Transpose is applied before the notes are arranged. The transcribe page stays on piano so it lines up with the original audio. The preview sound is still the piano. Guitar and ukulele scores are not saved to practice records yet.
- **TAB lane for guitar and ukulele.** In the waterfall's place, notes move left along their string to the play line with the fret number on them, and the 「TAB 捲軸」 (TAB scroll) toggle shows or hides it. A band above the top string reads 「數字＝第幾品，0＝空弦」 (the number is the fret, 0 is an open string). One string rings one note at a time, and the lane, the fretboard and the 「等你彈」 (waiting for you) hint all use the same fingering. A legend under the fretboard explains its marks: a solid dot is the note to play now, a dashed ring is the next one, green is a correct note and red is a wrong key.
- **Guitar MIDI files play as written.** A new 「照原譜」 (as written) method keeps every note of a guitar MIDI and only moves out-of-range pitches by an octave. Notes that cannot be held together are kept and marked ✕ on the TAB lane, with a count above the stage. A MIDI file whose notes are mostly guitar opens as guitar / 照原譜 unless you already chose an instrument; otherwise a button offers to switch. The fingering is planned over the whole song so the hand stays in position.
- **Export for guitar and ukulele.** With guitar or ukulele chosen, the full score's MusicXML has one part with a notation staff (guitar sounds an octave lower) and a TAB staff with the string and fret of each note, and a 「下載 MIDI」 (download MIDI) button exports the arranged notes as a single guitar or ukulele track. Piano export is unchanged.
- **Say which instrument is in the source audio.** The Audio to MIDI page has a 「影片裡的樂器」 (instrument in the video) choice: piano, guitar or other. It switches the clean-up settings without running the model again; guitar filters overtones more strictly. The choice is saved with the song and kept in backups, and a guitar transcription opened from 「我的曲子」 (my songs) practises on guitar unless you already picked an instrument. Older songs read as piano.
- **Copyright notice for transcriptions.** The Audio to MIDI page says that a MIDI transcribed from a copyrighted song is for personal practice, next to the introduction and the download button. The terms have a new section 4 on transcription: the tool runs in your browser and fetches nothing from YouTube, you vouch for the audio you use, and you are responsible for how the result is used. Later sections are renumbered.

### Changed

- **Steady practice layout.** The instrument and hand / method picker has its own row at the top of the player, so switching instruments does not move the play-along button, and the stage keeps about the same height for all three instruments. At 390px wide the toolbar buttons wrap instead of being cut off.
- **Waterfall and TAB lane speed as a multiplier.** The speed steps from x0.25 to x4, shows the current level, and is remembered in this browser. It only changes the picture, not the playback speed; the introduction page explains the difference.
- **New header mark.** The header and the browser tab icon show four glowing notes, cyan to pink, climbing a dashed arc on a dark tile.
- The introduction page explains guitar, ukulele and the TAB lane.
- Developers can run headless Playwright end-to-end tests with `npm run test:e2e -w web`; CI runs them too.

### Fixed

- **Fullscreen practice fits the screen.** With the staff and the waterfall both on, they share the height left above the keyboard instead of running past the page, and a staff taller than its box shrinks to fit. In fullscreen the fretboard fills the width and every string stays visible with the staff open.

## [3.3.0] - 2026-12-09

The practice page can fill the screen, switch songs from the player, and keep a wide-range staff on the page. The mobile app stays at 0.1.0 and is not part of this site release.

### Added

- **Stage zoom and fullscreen practice.** The score and keyboard grow in steps (100%, 125%, 150%, 200%). 「滿版」 fills the screen so the keys are tall enough to play. The size is remembered in this browser.
- **Listen to one hand.** While previewing, 雙手 / 右手 / 左手 uses the same split as the staves, after transpose. The other hand is silent and drawn faintly on the waterfall. The file, the download and the key signature stay unchanged. The choice is remembered, and the control hides during play-along.
- **Jump back to a missed note.** A finished play-along lists the time and name of notes you missed. Clicking one sets the existing A–B loop around that note (from half a second before it, at least 0.2 seconds long) and seeks there. If practice is still on, that seek starts the attempt again.

### Changed

- **Change songs from the player.** The song list sits above the score, and 「換一首」 is next to the title, so switching pieces does not mean scrolling past the keyboard.
- **Speed sits with the zoom buttons.** Playback speed is a stepper (0.5×, 0.75×, 原速, 1.25×) in the same control as the stage size and 「滿版」, above the score. Pitch does not change. The original audio still plays only at 原速.

### Fixed

- **Wide-range scrolling staff.** The staff strip is as tall as the piece needs. High ledger lines and stems shift the treble staff down, notes between the staves move the bass staff down, and notes below the bass staff grow the strip. A normal range keeps the previous spacing.

## [3.2.1] - 2026-12-09

The practice page opens ready to listen. The mobile app stays at 0.1.0 and is not part of this site release.

### Changed

- **Listen first.** Opening a song on the practice page no longer starts play-along. The song loads paused at the beginning, so you can press play and hear it, then press 「跟彈練習」 when you want to play along. The most recently opened song, or the built-in Ode to Joy when this browser has none, still loads on its own.

## [3.2.0] - 2026-12-09

Playback, practice and the score picked up the tools people use while learning a piece. The mobile app stays at 0.1.0 and is not part of this site release.

### Added

- **Slower playback, A–B loop, metronome, transpose and volume** (MIDI preview): speed is 0.5×, 0.75×, 1× or 1.25×. Slowing down stretches the song clock, so the piano samples stay at their original pitch. An A–B loop (at least 0.2 seconds) repeats in preview and in play-along; a practice loop starts the attempt again from A. A metronome follows the score's first tempo and meter, with an accent on the downbeat, and play-along can count in one bar first (off by default). Transpose shifts what you hear, practise and download by up to an octave without changing the key signature, and a volume slider sets the master gain. Speed, volume, transpose, metronome and count-in are remembered in this browser. The original audio plays only at 1×.
- **Pin songs** in 「我的曲子」. Pinned songs stay at the top, and a local backup still uses format version 1: the pin is kept when it is present, and older backups still import.
- **Play-along follows the score's hand split.** The notes you must play, and the ones the waterfall dims, follow the same left/right split as the two staves, including left-hand chords that cross middle C. Waterfall colours are unchanged. Notes that belong only to the other hand are ignored; a pitch the hand you are practising uses, or a pitch that is not in the piece, still counts as wrong.
- **Missed notes.** A finished play-along run records which notes you missed (up to 400). The result card and the practice log can show them. Partial runs are still saved but do not count toward bests.
- **Local backup of 「我的曲子」.** Export every saved song and recording to a JSON file and import it on another browser. Nothing is uploaded.
- **MusicXML and print** from the full score.
- **Edit ghost notes** on the Audio to MIDI piano roll before you download or save.
- **Sustain pedal** in an imported MIDI file is honoured while you preview it.
- **Intro demos.** The introduction page plays three short clips (practice, search, transcribe) loaded from this repository, so updating a clip does not require a new site image.

### Changed

- **Playback controls sit on two rows.** Play, time, the seek bar and volume are on the first row; the A–B range is drawn on the seek bar. Speed, loop and practice tools are grouped on the second row. While play-along is on, speed and the metronome move up onto the practice bar.
- The README links the live demo and the introduction page.

### Fixed

- **Search matches traditional and simplified Han titles**, so a query in one form still finds a title written in the other.
- Intro demo videos stay paused until you press play.

## [3.1.0] - 2026-12-09

The website now opens on piano practice, and the repository includes a mobile app skeleton plus a native MIDI module. The mobile app stays at 0.1.0 and is not part of this site release.

### Changed

- **Practice is the front door of the website.** The home page leads with 「開始練習」, the top nav puts 練習 first, and 「找曲子」 and 「音檔轉 MIDI」 sit under 「取得曲子」. Opening `/midi` loads the most recently practised song, or the built-in public-domain demo (Ode to Joy) when this browser has none, and starts play-along. The demo song now lives in `@[REDACTED]/midi-core` so the web app and the mobile app share it. It is not written into 「我的曲子」.

### Added

- **Signed Android APK on a mobile tag.** Pushing `mobile-vX.Y.Z` (not a site `vX.Y.Z` tag) runs `.github/workflows/android-release.yml` when that tag matches `mobile/package.json` and `app.json`. The arm64 APK is attached to the `mobile-vX.Y.Z` GitHub Release as `mobile-X.Y.Z-arm64.apk`. Version rules: `docs/mobile-version.md`.
- **Mobile app skeleton** (`mobile/`, `@arpeglow/mobile` 0.1.0, Expo SDK 58 / React Native 0.88, iPad landscape-first, also phones and Android): open a MIDI file (or a built-in demo song) parsed by midi-core, a Skia waterfall with the web app's glow and sparks over a multi-touch on-screen keyboard, play / pause / seek / speed with the same piano samples through react-native-audio-api, and play-along practice (midi-core `practice`) fed through midi-core's `MidiHub` — for now from the on-screen keyboard and a fake MIDI device, ready for the native MIDI module. Runs as an Expo development build (not yet run on a device or emulator: the Android native build still fails on Windows from a deep folder because of path length; iOS not built). The server Docker image and the main CI job now install only the midi-core, server and web workspaces, and a separate `Mobile` workflow typechecks and tests the app.
- New npm workspace package **`packages/expo-midi`** (`@arpeglow/expo-midi`, an Expo SDK 58 native module) for the coming React Native app: `requestMIDIAccess()` with the same shape as Web MIDI (live input / output port maps with stable ids, hot-plug `onstatechange`, `onmidimessage` with timestamps on the `performance.now()` clock, timestamped `send()` and `clear()`), so midi-core's `MidiHub` works unchanged on iOS (CoreMIDI, plus Apple's Bluetooth MIDI pairing screen) and Android (`android.media.midi`, USB and virtual devices; Bluetooth not yet). No change to the web app or server.

## [3.0.0] - 2026-12-08

yt2MIDI is now **Arpeglow** (琶光) — from finding a song to playing it — with a new logo, yt2MIDI kept as the name of the YouTube search feature, a new source-available license (FSL-1.1-ALv2), and the shared MIDI logic moved into its own package for the coming mobile app.

### Changed

- **Rebrand to Arpeglow** (琶光): the site is now called Arpeglow, "from finding a song to playing it", with a new logo (an arpeggio of glowing notes rising out of piano keys) for the favicon, header and apple-touch icon. yt2MIDI stays as the name of the YouTube search feature (「yt2MIDI 找曲子」). The home page, intro and about pages describe all three steps (find, transcribe, preview and practise), the page title and description are updated and Open Graph tags are added, the default `SITE_NAME` / site name setting is now `Arpeglow`, recordings are saved as `Arpeglow-錄音-….mid`, and the intro page asks for credit as "Arpeglow (formerly yt2MIDI)" and links to the renamed GitHub repository.
- **License changed to FSL-1.1-ALv2** (Functional Source License 1.1, ALv2 Future License) from v3.0.0 on: the code stays public on GitHub and may be used, modified and redistributed for any purpose except a Competing Use (a commercial product or service that substitutes for Arpeglow), and each version also becomes available under Apache-2.0 two years after its release. Code published before the switch (up to and including v2.0.0) remains available under Apache-2.0, and v1.0.0 / v1.1.0 under MIT. `LICENSE`, `NOTICE`, the `license` field of every `package.json`, both READMEs, and the intro, about and footer pages ("開放原始碼" is now "原始碼公開") are updated.
- The DOM-free MIDI and practice logic (practice, score, timing, tempo, recording, MIDI export / file parsing / output scheduling, song keys, the MIDI message parser and device hub, and the "my songs" library logic) moved from `web/src/transcribe/` into a new npm workspace package, `packages/midi-core` (`@arpeglow/midi-core`), so a future mobile app can share it. The browser parts (Web MIDI access, IndexedDB storage) stay in `web`. No behaviour change.
- Both READMEs, `docs/admin-design.md` and `infra/.env.example` (`SITE_NAME=Arpeglow`) now use the Arpeglow name, describe the three steps and the new project structure (`packages/midi-core`), and point at the files that moved to `packages/midi-core/src/`. Internal names (Compose project, volume, image, database) keep the `yt2-midi` prefix on purpose.

## [2.0.0] - 2026-12-08

Keep the MIDI files you open and your recordings in "my songs", track play-along practice scores with history, trends and a practice log page, and enjoy a glowing waterfall with sparks plus a dark look for the staff and full score.

### Added

- **My songs** (MIDI preview): MIDI files you open and your recordings are saved in the browser (IndexedDB) and listed next to the drop zone, so you can click one to play or practise along without picking the file again. Audio to MIDI adds a "Save to my songs" button that stores the same MIDI file as the download. Songs are de-duplicated by content, sorted by last opened, can be deleted one by one, and are capped at 200. Nothing is uploaded; if IndexedDB is unavailable the list is hidden. The privacy policy now lists this storage.
- **Practice scores**: each finished play-along run is saved to the server (after the privacy-policy consent, no login) and the result card shows that song's history: best accuracy, fastest full run, an accuracy trend over full runs and the last 10 runs. Several people can share one browser as separate players with optional nicknames. New **練習紀錄** page (`/practice`) lists every song per player. Songs are recognised by a hash of the source file (MIDI file, audio file or recorded notes), so changing transcription settings keeps one history. Partial runs are recorded but not counted for bests or trends. Data is tied to the anonymous visitor ID, deleted with "delete my data", and removed 365 days after a player's last practice. New migration `003_practice.sql`, endpoints under `/api/practice/*` and the `RATE_LIMIT_PRACTICE_PER_MIN` setting (default 60).

### Changed

- **Livelier waterfall**: falling notes have a soft glow and a highlight, and a note that reaches the keys lights up with a flash and rising sparks, in both dark and light themes. In play-along practice the notes you have to play pulse while the playback waits, a correct key bursts into green sparks, a wrong key flashes red, and the hand you aren't practising is dimmed. The effects keep moving while practice waits for you, stop when nothing is animating, are skipped while the full score covers the view, and are turned off under "reduce motion". Lit keys on the on-screen keyboard have a matching glow. The staff view in the dark theme follows the same look: a dark stage, right-hand (treble) notes in purple and left-hand (bass) notes in blue, softer staff and bar lines, and a green glow on the sounding notes and the play line; the light theme keeps its colours. In both themes a note head gives off a small burst of sparks when it reaches the play line (in practice, when you play that group correctly). The full score also has a dark version in the dark theme (dark paper, the same purple / blue ink, glowing green for the sounding notes) instead of a white page.
- The README license section (English and 中文) now states that personal and commercial use is permitted, spells out the LICENSE / NOTICE obligations when distributing, and asks (without requiring) users to credit yt2MIDI. The intro page's license summary adds the same credit request.

## [1.5.0] - 2026-12-07

Connect a MIDI piano to light up, record, play along and preview through it (or play with the mouse and computer keyboard), Audio to MIDI detects tempo and exports two-hand MIDI, the score finds bars, meter, key and hand split on its own, and search serves first pages from the site's catalog with 50 results per page to save YouTube quota.

### Added

- **Intro page** (`/intro`): feature overview, step-by-step usage for search, Audio to MIDI and MIDI preview, privacy notes, FAQ and an open-source section (Apache-2.0 summary, tech stack, self-hosting, contributing, third-party acknowledgements). 「介紹」 replaces 「關於」 in the top nav, the home, about page and footer link to it, and the top bar has a GitHub link.

- **Site catalog search saves YouTube quota**: when the search cache has nothing for a keyword, the first page now looks in the site's own `videos` table (videos fetched from YouTube in the last 30 days) before calling YouTube. If at least 8 videos are related (3/4 of the query terms in the title) and have a MIDI link after the blocklist is applied, they are returned with `cacheSource: "catalog"` and no quota is used; otherwise search goes to YouTube as before. Catalog results are never written back to `videos` or the search cache, so the 30-day limit is not reset. "Load more" on a catalog result asks YouTube for the first page. If the database is unavailable or slow (1.5 s), search falls back to YouTube. Migration `002_videos_title_search.sql` adds an optional `pg_trgm` index on video titles; if the extension can't be created the migration still succeeds.
- The search API's `cacheSource` is now in the frontend `SearchResponse` type, including the new `catalog` value. Catalog results show "videos collected by this site in the last 30 days" and the load-more button reads "到 YouTube 搜尋更多影片".
- **Tempo detection for transcriptions**: the tempo and beat phase are estimated from the note onsets, and the score uses the detected tempo by default (you can still change it). When the estimate isn't reliable (rubato, free time, too few notes), the score falls back to 120 BPM as before. The page shows which tempo is in use. A tempo you type is kept, and "Back to detected tempo" restores the estimate.
- **Better MIDI downloads from Audio to MIDI**: the file now carries the tempo shown on the score and a 4/4 time signature, and has two tracks, right hand and left hand, split the same way as the score's two staves. An optional "Align to beat" setting quantizes notes to 16ths using the score's rules; it is off by default.
- **Connect a MIDI piano** (MIDI preview, Web MIDI): connect a digital piano, keyboard or controller and pick its input and output; devices follow hot-plugging and the choice is remembered. Keys you play light up on the keyboard and the waterfall, and sound with the built-in piano by default (switch it off for a digital piano that makes its own sound). Preview playback can go to the piano, the built-in sound or both, and pause, seek and stop always release every note. **Play-along practice** waits for you to play each note or chord, marks wrong keys in red, practises both hands, right or left (split at middle C), and shows accuracy at the end. **Record** what you play, with velocity and sustain pedal, preview it on the site and download it as `.mid`. **Play with the mouse**: without a piano, press and hold the on-screen keys (drag for a glissando) to play, record and practise; this also works in browsers without Web MIDI, and clicking a key in the preview now holds the note instead of a fixed short tap. **Play with the computer keyboard**: the home row plays white keys and the row above black keys (A = C4, 1.5 octaves), the letters are shown on the on-screen keys, Z / X change octave, and it can be switched off. The MIDI preview page puts **Open a file** and **Play / record** in two tabs instead of stacking them, with a chip showing whether a piano is connected. MIDI data stays in the browser. Works in Chrome and Firefox; Safari and all browsers on iPhone / iPad don't support Web MIDI and show an explanation instead. Needs HTTPS (or localhost).
- **Harmonic filter** (advanced settings, off by default): removes a note that starts with another note 12 or 19 semitones below it and is much weaker. On synthesized test scores it lowered overall F1 slightly because it also removes real octaves, so it stays opt-in.

### Changed

- **50 results per page instead of 30**: `search.list` costs 100 units whatever `maxResults` is, and `videos.list` costs 1 unit per 50 IDs, so each search now returns up to 50 videos for the same quota. The search cache key version is bumped to `v5` (cached page tokens were made for 30-per-page), so existing entries are refetched once.
- **Link extraction**: the "is there a link on the previous line" check now uses its own regex without the `g` flag, so it keeps no `lastIndex` state between calls, and the manual `lastIndex = 0` resets are gone. Behaviour is unchanged; new tests guard against the state leaking back.
- **Lower memory use during transcription**: model output is written straight into a typed array sized from the audio length, and the per-window tensors that `@spotify/basic-pitch` never freed are now released (42 seconds of audio used to leave about 42 MB behind). Output is bit-identical.
- The BPM box on the staff and full score now updates when the tempo changes.
- **Score bars and meter for music without timing**: on top of the detected tempo, the score now also finds where the first bar starts (including a pickup before it) and whether the piece is in 3/4 or 4/4, so bar lines fall on the downbeats. Changing the tempo recomputes both. MIDI files you open that have no timing get the same tempo detection. Timing written in a MIDI file is always used as is.
- **Key signature** is estimated from the notes when the file has none, and notes are spelled for the key (C♯ in F major, not D♭), so the score shows far fewer accidentals.
- **Left / right hand split** follows the hands' ranges instead of a fixed split at middle C, so left-hand chords that cross middle C stay in the bass staff instead of merging with the melody. The MIDI download's two tracks use the same split.
- Staff layout: measure numbers have their own row above the staff, beams are flatter, each full-score system gets the vertical space its notes need, and the full score prints the title.
- **Clicking the score to jump** snaps to the nearest note or bar start, the scrolling staff glides to it instead of jumping, and a dashed marker shows the target before you click.

### Fixed

- **Smoother full-score playback**: views hidden under the full score no longer redraw every frame, and the score is no longer hit-tested element by element on every frame. With the CPU slowed 4×, a 5-minute piece now plays at about 60 fps instead of about 20 fps.

## [1.4.0] - 2026-12-07

Search results are checked against the song you typed and open on the MIDI filter, the search cache saves YouTube quota and serves stale results while it refreshes, Audio to MIDI runs in a Web Worker with a much smaller download, and the project now has unit tests and CI.

### Added

- **Tests**: backend unit tests for rate limiting and the daily YouTube quota (Pacific-midnight roll-over, including daylight saving time), YouTube URL parsing, query building, recommended sorting and API error mapping (against a local fake API server), and link extraction / MIDI and licence detection. Frontend unit tests for sorting, display formatting and the transcription post-processing (`toFrameNotes`, `frameToTime`). `npm test` at the root runs both; no YouTube API key or database is needed.
- **CI**: a GitHub Actions workflow builds and tests every push to `main` / `develop` and every pull request, and checks that the Docker image builds.

### Changed

- **Search relevance**: results are now checked against the song name you typed (title and description; CJK text is matched by character pairs). Videos that don't mention it are collapsed into a "may be unrelated" section at the bottom instead of mixed into the list, and recommended sorting puts related videos first.
- **MIDI filter by default**: when any related video has a MIDI link, search results open on the "has MIDI link" filter. When none do, all results are shown with a pointer to audio-to-MIDI.
- Known limitation: a Traditional Chinese query does not match a Simplified Chinese title (告白氣球 vs 告白气球), so such videos land in the collapsed section.
- **Search cache keys on the query actually sent to YouTube**, so 「卡農」 and 「卡農 midi」 share one entry and use quota once. Clearing a keyword in the console clears that shared entry. The cache-key version is bumped, so existing entries are refetched once.
- **Stale-while-revalidate**: a cached search past its fresh TTL (`CACHE_TTL_MINUTES`) but under 30 days old is returned right away (`cacheSource: "stale"`) and refreshed in the background. The refresh uses the site-wide daily budget but not the user's per-IP new-search limit; when the budget is used up, the stale result keeps being served instead of an error. Each background refresh is logged as a search event so the quota count is right after a restart, and a failed refresh is not retried for 5 minutes. Hourly cleanup now deletes only entries older than 30 days.
- The in-memory cache evicts the least recently used entry instead of the oldest one.
- **Server routes are split into modules** (internal refactor, no API change). `server/src/index.ts` now only loads the environment, builds the shared services, registers the error handler and routes, serves the web build and starts listening. The routes live in `server/src/routes/`: `search.ts` (health, search, dashboard, config), `linkCheck.ts`, `public.ts` (reports, privacy delete, track) and `adminCatalog.ts` (admin stats, featured, reports, blocklist, cache, whoami). Services are passed in explicitly instead of read from module globals.
- **One error handler for the server.** Routes throw, and the global handler turns database, YouTube and `AppError` errors into the same responses as before. This replaces the `try`/`catch` + `dbError()` block that was repeated in 11 routes.
- **Required body fields are checked with JSON Schema** on `/api/reports`, `/api/privacy/delete`, `/api/track` and `POST /api/admin/blocklist`. Error codes, messages and the order of checks are unchanged, and type coercion is turned off so a schema never rewrites the body. Route-level tests (`app.inject`) now cover validation and error responses.
- The README states that the app must run as a single instance: rate limits, the daily budget, the L1 search cache and in-flight coalescing live in process memory, and horizontal scaling would need these moved to PostgreSQL or Redis.
- **Audio to MIDI runs in a Web Worker**: model loading, warm-up and inference no longer freeze the page, so the progress bar and Cancel respond during transcription. Audio is still decoded on the main thread and handed to the worker without copying. If the worker can't use WebGL but the page can, transcription falls back to the main thread, and the page shows the backend actually used.
- **Smaller transcription bundle**: TensorFlow.js now ships only core, the graph-model converter and the WebGL/CPU backends (no layers/data). The Audio to MIDI page chunk drops from 1,016 KB to 14 KB, and TensorFlow.js (774 KB, down from about 1,000 KB) loads in the worker only when transcription starts.
- **Static file caching and compression**: the build pre-compresses frontend files (brotli and gzip), including the model, whose weights drop from 742 kB to 100 kB over the wire. Hashed `/assets/` files are cached for a year as immutable, `/models/` and `/samples/` for 7 days, and `index.html` is always revalidated.

### Fixed

- **Daily YouTube budget counts the same before and after a restart**: a search that failed before reaching YouTube (`YOUTUBE_UNREACHABLE`, `INTERNAL`) is now refunded, while YouTube API errors still count. The in-memory counter, the startup read-back from the database and the admin "YouTube search calls today" figure share one rule, and requests that joined someone else's in-flight search are no longer counted again after a restart. Background stale-cache refreshes follow the same rule.
- In-memory (L1) cache hits now count toward the cache hit total in the console.
- `youtu.be` links with a short or invalid video ID (for example `https://youtu.be/abc`) were accepted as a video ID; they are now rejected, as the other link forms already were. This affected adding featured videos and video block entries in the admin console.

## [1.3.0] - 2026-12-04

The scrolling staff now shows real engraved notation, the admin console gets a dashboard-style redesign, and the README is now in English.

### Added

- **Admin dashboard**: the Overview page has KPI cards with sparklines and change from the previous day, a daily bar chart you can switch between metrics (with hover tooltips; days with no data show as zero), ranked keyword lists and a thumbnail grid of top videos.
- **Admin sidebar navigation**, grouped by area, with a badge for open reports. On narrow screens it becomes a scrollable bar at the top.
- **English README** (`README.md`) is now the default. The Chinese version moved to `README.zh-TW.md`, and each links to the other.

### Changed

- **The scrolling staff uses standard notation**: engraved notes (VexFlow/Bravura) with quantized note values, stems, flags, beams, dots, rests, ties, accidentals, barlines and measure numbers, in place of oval noteheads with tails. Notes still sit at their beat time and scroll past a fixed cursor. The staff uses the same timing as the full score (with a tempo input when the tempo is assumed), the clef panel shows the key and time signature, and the staff loads on demand, sharing the score engine with the full score.
- Admin pages share one header and section style that matches the homepage. Featured is now a thumbnail tile grid, and Reports show thumbnails, counts by status and a highlight on open reports.

### Fixed

- HTML entities in video titles (for example `&amp;`) are now decoded on the admin Reports and Overview pages.

## [1.2.0] - 2026-12-04

New ways to read music in the MIDI preview — a falling-notes waterfall, a scrolling grand staff and a full engraved score — plus an app icon, the yt2MIDI name and the Apache 2.0 license.

### Added

- **Waterfall view** in MIDI preview and Audio to MIDI: notes fall onto the 88-key keyboard and light the key as they land. Notes below middle C and from middle C up use two colours, sounding notes glow green, and −/+ change the falling speed. On narrow screens it scrolls together with the keyboard, so notes stay aligned with their keys.
- **Scrolling grand staff**: treble and bass staves, spaced in proportion to time, in the Simply Piano style. The green cursor stays fixed and the music flows left during playback. Shows sharps, ledger lines, 8va/8vb for very high or low notes and a tail for each note's length. Click the staff to seek.
- **Full score (🎼)**: a full-screen engraved score, like MuseScore.
  - Imported MIDI files use their own tempo, time signatures and key signature.
  - Notes are quantized to sixteenths and laid out in measures with rests, dots, beams and ties.
  - During playback the cursor moves beat by beat, sounding notes turn green and the page scrolls to the current line.
  - Click a note to seek. Space plays or pauses, Esc closes, and −/+ zoom.
  - Transcriptions have no tempo information, so they assume 4/4 with an editable BPM.
  - The score engine (VexFlow, Bravura font, about 160 KB gzipped) loads only when the full score is first opened.
- **View toggles**: waterfall, staff and piano roll can each be turned on or off. Waterfall is on by default, and the choice is remembered in `localStorage` (`yt2midi.previewViews`).
- **Seek bar** in the player. Dragging pauses playback; releasing resumes from the new position.
- **App icon** (`favicon.svg`, `apple-touch-icon.png`) and brand mark in the site and admin headers. The About page shows the app version.

### Changed

- The piano roll is now an optional view (off by default).
- **License changed from MIT to Apache License 2.0.** Added a `NOTICE` file and set `"license": "Apache-2.0"` in every `package.json`. Code already published under MIT (v1.0.0, v1.1.0 and earlier `main` commits) remains available under MIT.
- **The project's display name is now `yt2MIDI`** (was `YT2MIDI`): page titles, the admin console, the default `SITE_NAME` and the default TOTP issuer. A `siteName` already saved in the database is not changed, and authenticator entries enrolled before keep their old issuer label. Technical identifiers (npm package names, Docker Compose project, database name and volume) are unchanged, so existing deployments keep their data.

## [1.1.0] - 2026-12-04

A user-focused redesign with a light/dark theme, plus MIDI preview with a sampled piano and an 88-key keyboard.

### Added

- **MIDI preview (`/midi`)**: open your own `.mid` file and play it in the browser with a piano sound, piano roll and 88-key keyboard. The file is read locally and never uploaded. All tracks are merged; drum tracks are skipped. Sustain pedal is not played yet.
- **Piano keyboard** under the piano roll on both `/midi` and `/transcribe`: sounding keys light up during playback, and clicking a key auditions it. Sounding notes are also highlighted in the roll.
- **Light / dark theme toggle** in the top bar. Defaults to the system setting; a manual choice is remembered in `localStorage` (`yt2midi.theme`) and applied before first paint. The admin console stays dark.

### Changed

- **UI redesign from the user's point of view**:
  - New top bar with navigation (Find MIDI / Audio to MIDI / MIDI preview / About) and a search box on inner pages.
  - Home page has a large search box with example queries; first-time visitors also see the two tools and a three-step guide, returning visitors go straight to the recommendations.
  - The consent dialog now appears on the first search instead of blocking the page on arrival, and runs the pending search after agreement. No API content is loaded and no visitor ID is created before consent.
  - Search results show counts on each filter, loading skeletons, helpful empty states and at most two badges per card.
  - Video details put the MIDI and download links next to the player (directly under the title on mobile); other links are collapsed.
  - `/transcribe` and `/midi` use step cards; transcription parameters are collapsed under "Advanced settings".
- **Privacy policy** now states that the anonymous visitor ID and usage logs start only after consent (asked on the first search), that actions inside Audio to MIDI and MIDI preview are not logged, and that the theme choice is kept in `localStorage` and never sent to the server.
- **Piano keyboard on narrow screens** starts centred on middle C and scrolls to keep the sounding keys in view during playback.
- **Piano sound for playback**: MIDI preview now uses Salamander Grand Piano samples (CC BY 3.0; 30 mono samples, about 1.5 MB, loaded on demand) instead of a triangle-wave synth, which remains the fallback while samples load or if they fail.
- Seeking or changing transcription parameters during playback no longer re-triggers notes that have already ended; notes still held at the seek point continue from the matching point in the sample.

## [1.0.0] - 2026-12-04

First release: search YouTube for creator-shared MIDI files, plus an in-browser audio-to-MIDI tool and an admin console.

### Added

- **MIDI search**: search YouTube (Data API v3) for MIDI and Synthesia piano videos, embed playback, and extract links from full video descriptions, flagging likely MIDI downloads. The site never downloads or stores any files.
- **Sorting, filtering and license labels**: filters for MIDI links, download links and clear licensing; sort options; license tagging.
- **Dashboard home page** with carousels and grid tiles, deduplicated across sections.
- **Mobile-friendly UI**: list-first layout; video details open full screen on mobile and in a centered dialog on desktop.
- **Link safety check**: confirmation before leaving the site, short-URL expansion, and hardening against malformed percent-encoding with IPv4/IPv6 fallback.
- **Audio to MIDI (`/transcribe`, prototype)**: upload your own audio file and transcribe it in the browser with Spotify Basic Pitch (TensorFlow.js, WebGL). Files are never uploaded. Includes a piano roll, A/B playback (transcription vs. original), live-tunable note thresholds and MIDI download. The page is lazy-loaded, so TensorFlow.js stays out of the main bundle.
- **Admin console (`/admin`)**: password + TOTP login with 90-day trusted devices, session-only API with CSRF checks, first-admin web setup, audit log, live settings, and tabs for stats, reports, blocklist, featured, cache, admins and account.
- **Admin recovery CLI**: `create-admin`, `reset-password`, `reset-totp`, `unlock`, `list-admins`.
- **Reporting and takedown** flow, and draft legal pages (About, Terms, Privacy) with an explicit consent gate.
- **PostgreSQL**: 24-hour search cache, usage analytics, and versioned schema migrations with a `schema_migrations` history and DDL log.
- **Abuse and quota protection** for YouTube API usage.
- **Deployment**: multi-stage Dockerfile and Docker Compose (app + PostgreSQL).

### Fixed

- Transcription no longer freezes the page: note post-processing was ported to typed arrays (identical output to the library, 300x+ faster), and the first-run WebGL shader compile happens during model loading.
- Transcription defaults tuned from accuracy tests (onset threshold 0.7, melodia trick off), which removes most octave/12th harmonic false positives.
- Admin UI aligned with backend error codes; setup mode no longer sticks after first-admin setup.

[3.0.0]: https://github.com/MomentaryChen/Arpeglow/releases/tag/v3.0.0
[2.0.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v2.0.0
[1.5.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v1.5.0
[1.4.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v1.4.0
[1.3.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v1.3.0
[1.2.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v1.2.0
[1.1.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v1.1.0
[1.0.0]: https://github.com/MomentaryChen/yt2MIDI/releases/tag/v1.0.0
