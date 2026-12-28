# Arpeglow (琶光) — from finding a song to playing it

<img src="web/public/favicon.svg" width="72" alt="Arpeglow icon" />

**English** | [繁體中文](README.zh-TW.md)

**Demo: <https://free-vm.tail0aa9e3.ts.net>** · [Introduction](https://free-vm.tail0aa9e3.ts.net/intro)

Arpeglow (formerly yt2MIDI) takes you from finding a song to playing it. Pick 鋼琴 (piano), 吉他 (guitar) or 烏克麗麗 (ukulele) in the instrument switcher at the top right; each instrument has its own pages.

**Piano**

1. **Find it with yt2MIDI** (「yt2MIDI 找曲子」, the 找曲子 header item): type a song title and the site searches YouTube for MIDI videos and Synthesia piano tutorials, then lists and embeds them on the page. It is a page of its own, `/find`; results are at `/find?q=<title>`, and 「換樂器再找」 re-runs the title for guitar or ukulele sheets (see [Guitar and ukulele: chords mode](#guitar-and-ukulele-chords-mode)).
   It also extracts the links creators put in each video's **full description** and flags the ones that look like MIDI downloads.
   The site itself **never downloads or re-hosts** any file, and its server never fetches audio or video from YouTube.
2. **Audio to MIDI** (`/transcribe`): no MIDI out there? Transcribe your own audio file to MIDI with AI, entirely in the browser, in three steps: choose audio, listen to the result, fix it. 「用範例試試」 (try an example) needs no file of your own, and your own AI can suggest corrections (see [AI correction](#ai-correction-advanced)).
   You can also record a YouTube video's sound while it plays in the embedded player and transcribe it as it records (Beta): desktop Chrome and Edge capture the tab's audio, other browsers record the speakers with the microphone. The recording stays in browser memory and is never saved or uploaded (see [Recording a YouTube video](#recording-a-youtube-video)).
3. **Practise** (`/midi`): play a MIDI file, the built-in demo or one of your songs on a scrolling staff (the default), a falling-notes waterfall or both, or open the full score, and play along. Three screens follow each other: the [song library](#choosing-a-song-midi-chords), the song's own page with 「學（等待）」 (learn, wait mode) and 「考（節奏）」 (test, rhythm mode), and practice filling the whole screen. The first Start asks what you play with.
   Connect a MIDI piano or keyboard in Chrome or Firefox on the desktop (Safari and iPhone / iPad can't use Web MIDI; the on-screen keyboard, the computer keyboard and the microphone work everywhere, but the on-screen and computer keyboards are a trial that is not scored), record what you play, and keep your songs in the browser.
4. **Practice records** (`/practice`): wait-mode and rhythm-mode scores per song, with the best and latest runs, a daily goal, a progress curve and suggestions for what to practise today (see [Daily goal and suggestions](#daily-goal-progress-curve-and-suggestions-practice)).
5. **Mini drills** (`/drills`): two minutes of note reading or rhythm tapping, no song needed. Guitar and ukulele have their own (see [Mini drills](#mini-drills-drills)).

**Guitar and ukulele** (chords mode)

- **Practice** (「練習」, `/chords`): one entry for both kinds of practice, laid out per instrument. Your songs come first, as sheets to swipe through ([Choosing a song](#choosing-a-song-midi-chords)): guitar treats chords and 「TAB 指彈」 (TAB fingerstyle) as equals, ukulele puts songs to sing first and shows their first line. The starter course, demos and mini drills are below.
- **Chords** (`/chords/play`, `/chords/find`): chord diagrams, chord-sheet play-along with strumming patterns and microphone timing, and a chord-sheet search. The editor (`/chords/edit`) checks a sheet for likely mistakes, and your own AI can suggest corrections without seeing the lyrics. Before play-along a 「開始前準備」 (get ready) card sets up the microphone: acoustic or electric guitar, or high or low G on ukulele, then one open string to check that the mic hears it and that it is in tune.
- **TAB practice** (`/tab`): a rhythm game on a scrolling TAB lane with a light trail, for Guitar Pro, MusicXML and MIDI files, My songs and a built-in demo, judged in wait mode or by the microphone in rhythm mode. 「改指法」 (change fingering) points out spots that are hard to play and moves a note to another string and fret. Ukulele can be played with high or low G.
- **Tuner** (`/tuner`), **transcription** (`/transcribe`, saving straight to TAB practice) and **practice records** (`/practice`, the instrument's own daily goal, suggestions, TAB scores and chord play-along log).

See [Guitar and ukulele: chords mode](#guitar-and-ukulele-chords-mode).

A mobile app is in development; it is not released yet.

| Part | Stack |
|---|---|
| Frontend | React 19 + Vite + TypeScript |
| Backend | Node.js + Fastify + TypeScript |
| Shared logic | `@arpeglow/midi-core` (TypeScript, no DOM) |
| Data source | YouTube Data API v3 (official API) |

## Project structure

pnpm workspaces:

| Folder | Contents |
|---|---|
| `web/` | The React frontend: search, audio to MIDI (`web/src/transcribe/`, including the model and Web Worker), MIDI preview and piano practice, chords (`web/src/chords/`), TAB practice (`web/src/tab/`), the tuner (`web/src/tuner/`), sign-in and sync, the admin console, and the browser-only parts (Web MIDI access, IndexedDB storage) |
| `packages/midi-core/` | `@arpeglow/midi-core`: the DOM-free MIDI and practice logic (practice, rhythm judging, score, timing, tempo, recording, MIDI export / parsing / output scheduling, song keys, MIDI message parsing and device hub, "my songs" logic, chord sheets and shapes, tunings, string arrangement, the TAB game score and light-trail layout). Pure TypeScript with no browser APIs, type-checked without the DOM library, so it can be shared by the web app and the mobile app in development. See [its README](packages/midi-core/README.md) |
| `server/` | The Fastify backend: YouTube search, caching, usage tracking, practice scores, admin API, migrations |
| `infra/` | Dockerfile and Docker Compose files for deployment and local PostgreSQL |
| `docs/` | Design notes (`docs/admin-design.md`, `docs/account-sync-design.md`, `docs/mobile-version.md`, `docs/oauth-setup.md`), the interface language guide and glossary (`docs/i18n.md`, `docs/i18n-glossary.md`), backup and restore runbooks (`docs/runbooks/`), research notes (`docs/research/`), the design archive (`docs/design/`) and the introduction page's demo clips (`docs/demo/`) |

## Why Node.js for the backend

The backend does only three things:
1. Keeps the API key hidden from the frontend.
2. Builds the query string, e.g. appending `midi` automatically.
3. Caches search results to save API quota.

It uses the same language as React, so types can be shared, and deployment is a single Node process.
If AI transcription such as "audio to MIDI" is ever done server-side, a separate Python service can be added.

## Getting a YouTube API key

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/).
2. Under "APIs & Services → Library", enable **YouTube Data API v3**.
3. Under "Credentials", create an **API key**. Restricting it to YouTube Data API v3 under "API restrictions" is recommended.
4. Copy `server/.env.example` to `server/.env` and fill in:
   ```
   YOUTUBE_API_KEY=your-key
   ```

> **Quota note:** each search calls `search.list` once plus `videos.list` once, and `search.list` is expensive.
> The default daily quota allows a limited number of searches; see the
> [official quota documentation](https://developers.google.com/youtube/v3/determine_quota_cost) for exact numbers.
> The backend caches search results in PostgreSQL for 24 hours; see "Search cache" below.

## Development

Needs Node 22 and pnpm (the version is pinned in `package.json` → `packageManager`; `corepack enable` installs it).

```bash
pnpm install
pnpm db:up      # start a local PostgreSQL with Docker (127.0.0.1:5433); skip if you don't need usage tracking
pnpm dev        # start server (http://localhost:8787) and web (http://localhost:5173) together
```

Open http://localhost:5173 during development. Vite proxies `/api` to the backend.

| Command | Description |
|---|---|
| `pnpm db:up` / `pnpm db:down` | Start or stop the local development PostgreSQL |
| `pnpm db:psql` | Open psql on the database |
| `pnpm test` | Run all tests (shared package, backend and frontend); needs no YouTube API key or database |
| `pnpm lint` | Run ESLint over `web`, `server`, `mobile` and the shared packages (`eslint.config.js`). Correctness rules only, no formatting; errors fail CI, `react-hooks/exhaustive-deps` is a warning. Chinese text outside a message catalog is an error |
| `pnpm lint:i18n <path>` | The same check for one path, e.g. to find text that has to move to a message catalog ([docs/i18n.md](docs/i18n.md)) |
| `pnpm --filter ./packages/midi-core test` / `pnpm --filter ./server test` / `pnpm --filter ./web test` | Run the shared package, backend or frontend tests only |
| `pnpm --filter ./web size` | After a build: list every chunk and fail when the entry (90 kB) or a main page downloads more gzipped JavaScript than its budget. The budgets are in `web/scripts/check-bundle-size.mjs`; CI runs this |

### Interface languages

The interface is written in Traditional Chinese and translated to English: the website, the admin console and the [mobile app](mobile/README.md#interface-languages). **English is not switched on yet**, because the translation is still to be reviewed, so everyone sees Chinese whatever their browser's language. To preview English on the website, add `?lang=en` to an address; it lasts until the tab is closed (`?lang=zh-TW` goes back). `LOCALE_ROLLOUT` in `web/src/i18n/rollout.ts` will turn on following the browser's language and the language menu in the footer; the mobile app has its own switch. Song titles, lyrics and other content are not translated.

Text lives in typed message catalogs next to the code (`messages.zh-TW.ts`, `messages.en.ts`); a missing translation is a type error. Only the chosen language is downloaded. [docs/i18n.md](docs/i18n.md) explains how to write text, find what is not translated and add a language, and lists what to check before English is switched on, and [docs/i18n-glossary.md](docs/i18n-glossary.md) lists the terms.

### End-to-end UI tests (Playwright)

Browser tests live in `web/e2e/*.spec.ts` (outside the `pnpm test` glob). They always run headless in Chromium; Playwright starts its own Vite dev server on port 5317 (change it with `E2E_PORT`), and `/api` is stubbed with `page.route`, so no backend or database is needed.

```bash
pnpm exec playwright install chromium   # once, downloads the browser
pnpm --filter ./web test:e2e           # everyday suite, headless; the HTML report goes to web/playwright-report (not opened automatically)
pnpm --filter ./web test:e2e:slow      # release suite: only the @slow tests (alias: test:e2e:release)
pnpm --filter ./web test:e2e:all       # both
```

The specs cover the piano, chords, TAB, tuner, transcription and YouTube recording pages, with fixtures generated in the tests (`?midimock` and `?micmock` stand in for a MIDI device and the microphone).

Tests tagged `@slow` (they run the real Basic Pitch model, or wait on real time for more than about 8 s) are left out of the everyday suite and run in the release suite. The ones that run the model are also tagged `@model` and run one at a time, because two of them at once can starve each other until both time out. Running a file directly (`pnpm exec playwright test e2e/<file>` in `web/`) runs all of its tests.

CI runs the everyday suite on every pull request and push (the `e2e` job, two shards with 4 workers each) and uploads the report when it fails. The release suite runs in `.github/workflows/e2e-release.yml` (the `E2E release suite` check) on pull requests to `main` and on demand (`workflow_dispatch`). Before a release, make sure it passes on the release PR.

A pull request or push that only changes Markdown, `docs/`, `.claude/` or `.cursor/` does not run `ci.yml`. Dependabot (`.github/dependabot.yml`) opens grouped update pull requests to `develop` every week. It leaves out TensorFlow.js 4.x and the versions the Expo SDK decides (React, React Native and its native modules), so update those by hand. GitHub reads that file from `main` only.

## Production deployment (Docker Compose)

Deployment files live in `infra/`:

| File | Purpose |
|---|---|
| `infra/Dockerfile` | Multi-stage build producing a single image (backend + frontend static files) |
| `infra/docker-compose.yml` | Production: app + PostgreSQL. The database exposes no public port |
| `infra/docker-compose.dev.yml` | Local development: PostgreSQL only |
| `infra/.env.example` | Deployment settings template |
| `infra/backup/` | Daily `pg_dump` to Cloud Storage (script + systemd timer). Setup: [docs/runbooks/backup.md](docs/runbooks/backup.md), restore: [docs/runbooks/restore.md](docs/runbooks/restore.md) |

Optional sign-in: Google / Microsoft console setup and the env variables are in [docs/oauth-setup.md](docs/oauth-setup.md). Install backups and do one restore drill before turning it on.

```bash
cd infra
cp .env.example .env      # fill in YOUTUBE_API_KEY, POSTGRES_PASSWORD, ADMIN_TOKEN (setup key)
docker compose up -d --build
docker compose logs -f app
```

- The site is served at `http://<host>:${APP_PORT}`, default 8787.
- The app container is capped at 256 MB with a 128 MB Node heap, the same as the e2-micro demo VM (`APP_MEM_LIMIT`, `APP_HEAP_MB` in `.env`). Raise both on a bigger machine.
- Database data lives in the named volume `yt2-midi_pgdata`. `docker compose down` keeps it; only `-v` deletes it.
- Internal names keep the old `yt2-midi` / `yt2midi` prefix on purpose (Compose project `yt2-midi`, volume `yt2-midi_pgdata`, image `yt2-midi-app`, container `yt2-midi-app-1`, database user and name `yt2midi`), so existing deployments and data keep working after the rename to Arpeglow.
- For HTTPS, put a reverse proxy such as Caddy or Nginx in front.
- **Run exactly one `app` instance** (don't add `replicas` or `docker compose up --scale app=N`). See the single-instance note under [Abuse protection and quota safeguards](#abuse-protection-and-quota-safeguards).

You can also run it without Docker:

```bash
pnpm build
pnpm start          # Fastify serves both the API and the frontend static files
```

The backend build type-checks with `tsc --noEmit` and bundles `server/src/index.ts` and `server/src/cli.ts` with esbuild (`server/build.mjs`), so the parts of `@arpeglow/midi-core` the server uses (the chord-name parser) end up inside `server/dist`; runtime packages such as `fastify` and `pg` stay external.
`pnpm build` also writes `.br` / `.gz` copies next to the frontend files (`web/scripts/compress.mjs`), and Fastify sends them based on `Accept-Encoding`.
Hashed files under `/assets/` are cached for a year (`immutable`), `/models/` and `/samples/` for 7 days, and `index.html` uses `no-cache`, so a new deploy shows up on the next page load.

## Install and offline use (`web/sw/sw.ts`)

The site can be installed from the browser (Chrome and Edge: the install button in the address bar; iPhone and iPad: Share → Add to Home Screen). Installed or not, practice, the tuner and audio to MIDI work offline once each page has been opened, and used, online.

A service worker does the caching. It exists only in production builds, so `pnpm dev` and the everyday e2e suite never see it.

| Request | What happens |
|---|---|
| Pages | Network first, so a deploy shows up on the next load. The stored `index.html` is used only when the server cannot be reached |
| `/assets/` (hashed files) | Cache first, stored when first used. Nothing large is downloaded ahead: alphaTab and the transcription worker are fetched only by people who open those pages |
| `/models/`, `/samples/` | Cache first, stored when first used. The cache name is a hash of these files, so a deploy that does not change them downloads nothing again |
| `/api/` and other sites | Never cached and never touched by the service worker |

- **Needs a connection**: search, sign-in and sync, the YouTube player, AI correction, and any page not opened before. Such a page shows a short notice instead.
- **After a deploy** the new service worker fetches the new versions of the files that browser had already stored, then deletes the old cache. This is best effort: if a file's name changes, open the page online once more.
- **Browsers may delete stored data.** Safari removes it after about seven days without a visit to a site that is not on the home screen, and any browser may when space runs out. The page then has to be opened online again. Songs and records kept in the browser are under the same limits; export or sync what matters.
- Icons in `web/public/icons/` are drawn from `favicon.svg` by `node scripts/pwa-icons.mjs` (in `web/`).
- `pnpm build && pnpm --filter ./web test:e2e:pwa` tests all this against the real server and build; no database is needed.

## Audio to MIDI (`/transcribe`, prototype)

Users upload their own audio (or record a YouTube video's sound, see [Recording a YouTube video](#recording-a-youtube-video)) and it is transcribed to MIDI by AI **in the browser**. The audio file is never uploaded and the backend is not involved, so the site's "no downloading, no re-hosting" stance is unchanged. The resulting MIDI stays on the device too, unless the user saves it to 「我的曲子」 (my songs) and signs in, in which case it syncs privately to their account (see [Sign-in and privacy](#sign-in-and-privacy)).

The page has three steps. They are views of one page, not routes, because the model output, the decoded audio and the edits live only in memory; the step is kept in the history state (`transcribeFlow.ts`, on the same `stepFlow.ts` as `/midi`), so the browser's Back button goes back one step and `?yt=` stays in the address. A reload starts at step 1.

1. **「選音檔」 (choose audio)**: the file, 「用範例試試」 (try an example: a short synthesized clip for the current instrument, `web/public/samples/examples/`, downloaded only when pressed), the instrument in the video, and recording a YouTube video. Progress and Cancel stay here. Going back here keeps the last result until another file is chosen; 「回到結果」 (back to the result) opens it again.
2. **「結果」 (result)**: name, note count and tempo, a listen-only player (`ListenPlayer.tsx`) that plays the transcription, the original or both, and three actions: 「存到我的曲子並練習」 (save to my songs and practise), 「下載 MIDI」 (download) and 「修正」 (fix). Piano shows the views chosen on the song page (「試聽時顯示」, staff by default); guitar and ukulele show TAB and the fretboard.
3. **「修正」 (fix)**: everything that changes the notes, in tabs: 「改音符」 (edit notes, piano only), 「轉譜設定」 (transcription settings), 「速度」 (tempo and quantizing) and 「AI 校正」 (AI correction). The player stays next to the tabs, so every change can be heard and seen.

There is no practice on this page: saving opens the song at `/midi?song=<key>` on piano and `/tab?song=<key>` on guitar and ukulele. What is heard is what is exported, including quantizing; the transpose set for practice is ignored here, because practice applies it again. If the browser cannot store songs or the library is full, the page says so and the download still works.

| Item | Details |
|---|---|
| Model | [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Apache-2.0), run with TensorFlow.js, on the GPU when WebGL is available |
| Threading | Model loading and inference run in a Web Worker (`transcribe.worker.ts`, WebGL via `OffscreenCanvas`), so the progress bar and Cancel button stay responsive. Audio decoding stays on the main thread (Web Audio isn't available in workers) and the resampled audio is transferred, not copied. If the worker can only get the CPU backend but the page can use WebGL, it falls back to the main thread; the backend actually used is shown with the result |
| Model files | `web/public/models/basic-pitch/` (about 900 KB, copied from the `@spotify/basic-pitch` package; update them when upgrading the package) |
| Code | `web/src/transcribe/`: `engine.ts` (decode, resample to 22050 Hz, worker client, notes), `inference.ts` (tfjs model loading and inference), `activations.ts` (model output buffer), `postprocess.ts` (notes, harmonic filter), `transcribe.worker.ts`, `player.ts` (playback), `TranscribePage.tsx` (state) with one component per step: `ChooseStep.tsx`, `ResultSheet.tsx`, `FixPanel.tsx`. `packages/midi-core/src/`: `tempo.ts` (tempo detection), `midiExport.ts` (MIDI file) |
| Loading | The page is code-split with `React.lazy` ; before a transcription starts it needs about 34 kB gzipped on top of the entry. The player and the MIDI writer (`resultTools.ts`) are downloaded together with the model when a transcription starts, and the AI correction when 「修正」 is opened. TensorFlow.js is downloaded only when transcription starts, inside the worker (about 155 kB brotli). The main-thread fallback has its own copy (`inference-*.js`), because Vite builds workers as a separate bundle; it is downloaded only when the fallback is used. `@tensorflow/tfjs` is aliased to `tfjs-lite.ts` (core + converter + WebGL/CPU backends, without layers/data) in `vite.config.ts` |
| Limits | Audio up to 10 minutes; pitch bends (contours) are not kept, to save memory |

Changing the transcription parameters (onset threshold, frame threshold, minimum note length, whether to infer notes without onsets) only reruns post-processing, not the model.
Solo piano works best; audio mixed with vocals or drums produces many extra notes.

**Post-processing is our own port** (`web/src/transcribe/postprocess.ts`): the package's built-in `outputToNotesPoly` has an
O(matrix size × note count) problem in the melodia trick, blocking the main thread for 10–20 seconds on a 3-minute recording. The port uses Float32Array,
produces output identical to the original, and is more than 300× faster (about 20 ms for 3 minutes of audio).

**Default parameters are tuned from measurements**: onset threshold 0.7 with the melodia trick off (the package defaults are 0.5 and on).
Tested by rendering known scores with Salamander piano samples, F1 improved from 0.51–0.95 to 0.89–0.99;
most of the extra notes with the package defaults were octave and twelfth overtones.

**Inference memory**: model output is written straight into a `Float32Array` sized from the audio length, instead of collecting `number[][]` and flattening it (the result is bit-identical).
`@spotify/basic-pitch` never disposes the tensors it creates for each 2-second window, so `inference.ts` wraps each window in a tfjs engine scope.
Before this, 42 seconds of audio left 268 tensors (42 MB) behind.

**Tempo**: `tempo.ts` estimates one tempo and beat phase from the note onsets (onset autocorrelation with a prior around 110 BPM, then a fine search). The result is folded into 60–180 BPM.
The beat phase is the weighted average of the onsets within a beat, then moved onto the nearest 16th-note grid line (`alignToSixteenths`, the same step the staff uses for its first bar), so dotted or uneven rhythms do not put the grid between two 16th lines. Music that does not sit on 16ths (mostly triplets) keeps the average.
Reliability is checked in 10-second windows, each aligned to its own beat phase. If, after subtracting what random timing would give, less than 60% of the onsets land on the 16th-note grid, the estimate is discarded and the score falls back to 120 BPM.
This happens with rubato, free time, or drift above about 3%. Slow drift is accepted, and the score uses the average tempo.
The result shows the detected tempo and you can change it in 「速度」. The MIDI download always uses the same tempo the score shows.
Known limits:
- One tempo for the whole piece.
- The MIDI file has no downbeat or meter detection (always 4/4); only the score view guesses them (last item).
- Very fast pieces may come out at half tempo.
- Triplets and 6/8 were not tested.
- The score view guesses its first bar and meter (`placeBars` in `web/src/transcribe/analysis.ts`) on the beat grid from `estimatePhase`, moving it only by whole beats, so the staff and the quantized MIDI export use the same grid lines.

**MIDI export**: the file has the tempo and 4/4, and two tracks, right hand and left hand, with the same split as the treble and bass staves.
"Align to beat" quantizes onsets and ends to 16ths with the same rule the score uses (`quantizeNote` in `score.ts`), on a grid starting at the detected beat phase.
It is off by default: with a wrong tempo, an unquantized file still sounds right but a quantized one doesn't. When the tempo drifts, a warning appears next to the option.

**Harmonic filter** (「轉譜設定」, off by default): drops a note that starts within 2 frames (about 23 ms) of another note 12 or 19 semitones below it and has less than 0.6× its amplitude.

**Instrument in the video** (piano / guitar / other): only switches the post-processing preset, no model re-run; the last choice is remembered. Piano and "other (vocals, mix)" use exactly the defaults above.
Guitar turns the harmonic filter on with a stricter 0.5× amplitude ratio (conservative, because guitar chords already contain many real octaves and twelfths). These values are **not measured on real guitar recordings** yet and need tuning.
A guitar transcription saved to My songs is marked as a guitar source: opened from 「TAB 指彈」 (`/tab`) in guitar mode it starts on the original arrangement (照原譜) instead of the melody, unless the user has picked a method before. On the piano practice page (`/midi`) it plays as piano, like every song there.

**Guitar and ukulele mode.** `/transcribe` belongs to both modes, so guitar and ukulele users never see the mode notice there. Its entry is 「從音檔或 YouTube 轉譜」 on `/tab` (no extra header item). In these modes the page:

- starts on the guitar preset every time, and neither reads nor writes `yt2midi.transcribeSource`, so the piano-mode choice is untouched (`stringTranscribe.ts`). Ukulele uses the guitar preset too: it is also a plucked, decaying sound with strong octave and twelfth partials, and there is no ukulele recording to tune a separate preset against.
- shows the result on a TAB lane and the instrument's fretboard instead of the staff and the keyboard, without the note editor (the lane shows the arranged notes, whose order doesn't match the transcription).
- has a field for pasting a YouTube link (`parseYouTubeInput` in `ytLink.ts`), which opens `/transcribe?yt=<id>`, because guitar mode has no MIDI search to start from.

**Recorded video sound** (`/transcribe?yt=…`, Beta) uses lower thresholds than an uploaded file: onset 0.65 and a 60 ms minimum note length (frame threshold 0.3 as before), on top of the instrument preset. They were chosen by note F1 against known scores rendered with pedal, reverb, level changes and an opus round trip: macro onset F1 0.811 → 0.840 on the YouTube-like clips, unchanged (0.902) on dry clips. Uploaded files keep the defaults above. The evaluation script, the table and its limits are in `web/scripts/note-eval/README.md`.

**Measurements** were run on 13 synthesized clips: 9 known scores rendered with the Salamander samples (about 30–55 s each) plus reverb versions of 4. Several clips deliberately include real octaves and twelfths where the upper note is softer. The model ran in Node on the tfjs CPU backend. The test harness for these measurements is not in the repo (the later capture threshold evaluation is: `web/scripts/note-eval/`).

| Item | Result |
|---|---|
| Tempo, steady tempo (11 clips) | Within 0.1% on 10. The 16th-note scale with reverb was rejected as unreliable and fell back to 120 |
| Tempo, rubato (±12%) and random onsets | Both rejected as unreliable (fall back to 120) |
| Tempo, linear drift (synthetic onsets) | 1–2% drift accepted (average tempo); 3% over 30 s accepted, over 90 s rejected; 5% rejected |
| 16th-note quantization (share of consecutive onset intervals quantized correctly; 10 clips with a detected tempo) | Export grid (detected tempo + phase): 100% on every clip, also with 0.03–0.37 s of silence added at the start. Score grid (detected tempo, phase 0; measured before the score guessed its first bar): 100% without leading silence, 51–100% (average 0.80–0.99) with it. Fixed 120 BPM: 18–100% (most 55–80%) |
| Harmonic filter, overall note F1 (onset ±50 ms) | 0.813 → 0.802 with the filter. Clips without real octaves improve slightly (for example 0.969 → 0.996), clips with octave/twelfth doublings drop (for example 0.669 → 0.590). Recall of real upper octaves/twelfths falls from 47% to 34%, so it stays off |

These clips are a harsher, octave-heavy set, so their F1 is not comparable with the 0.89–0.99 above.
On this set the package defaults (onset 0.5, melodia on) score 0.804 overall versus 0.813 for the current defaults; they do better on the chord- and octave-heavy clips. The defaults are unchanged.
The low F1 on the 16th-note scale clip (0.69) comes from the 120 ms minimum note length: its 16ths last about 115 ms. With 60 ms it rises to 0.85.

**TensorFlow.js stays on 3.x for now.** `@spotify/basic-pitch` (latest is 1.0.1) depends on `@tensorflow/tfjs ^3.2.0` as a regular dependency, not a peer dependency.
Upgrading our own packages to 4.22 works, because `vite.config.ts` aliases the package's `@tensorflow/tfjs` import, and on the CPU backend tfjs 4 gives bit-identical model output.
Even so, it leaves two major versions in `node_modules`, and the TensorFlow.js chunk (`inference-*.js`) grows from 196 kB to 208 kB gzipped (272 kB with the WebGPU backend). WebGL/WebGPU behaviour inside the worker could not be checked in a browser.

### AI correction (advanced)

「AI 校正」 (AI correction), a tab of the fix step on `/transcribe`, asks the user's own AI which notes to delete or add. The backend is not involved.

- **What is sent**: a table of the current notes plus **candidates**, notes that missed the threshold but were heard (`web/src/transcribe/correctionCandidates.ts`), each with its onset strength and energy. No audio, file name or title. Long songs are split into parts of at most 400 rows.
- **What comes back**: a JSON list of edits, `delete` or `add` (from the candidates only). `packages/midi-core/src/noteCorrection.ts` builds the prompt and checks the reply: a reply for another song or an older version of the notes, or a truncated one, is rejected whole; single bad edits are skipped. When the AI wants to delete more than 20% of the notes, the deletes start unticked.
- **API key** (`web/src/transcribe/aiProviders.ts`): the browser calls the chosen service directly: Claude, ChatGPT (OpenAI), Gemini, Grok, OpenRouter, Alibaba Cloud Bailian (GLM and Qwen) or DeepSeek. The last two are for users in mainland China. The services are data in `PROVIDERS`; a new one also needs its host in `server/src/csp.ts`, and must accept calls from web pages (CORS). Zhipu's own API does not, so GLM is offered through Bailian and OpenRouter. The key goes only to the chosen service. It is kept in memory, and in `localStorage` only when the user asks. The [Content-Security-Policy](#content-security-policy-serversrccspts) keeps foreign scripts from running and reading it; the page still recommends a key with a spending limit.
- **Chat subscription**: copy the prompt, paste the reply. Anthropic does not allow third-party sites to offer Claude.ai login, so a subscription cannot be connected directly.
- **Quality**: see "AI correction" in `web/scripts/note-eval/README.md`.

**Chord sheets** have the same step on `/chords/edit`, in the 「檢查」 (check) panel under the preview (`web/src/chords/ChordAiPanel.tsx`, `packages/midi-core/src/chordCorrection.ts`). It sends chords, how many syllables are sung on each (a number only), beats, bars, common section names, key, capo, tempo, meter and instrument, never lyrics, title, artist or comments. The AI may only answer "chord number N becomes X" or "lasts N beats"; each edit is checked and replaces only that chord in the text. The quality of its suggestions has not been measured.

### Recording a YouTube video

When there is no MIDI for a song, the user can record a YouTube video's sound in their own browser and transcribe it with the same Basic Pitch pipeline.

**Flow**

1. A search result's detail panel links to `/transcribe?yt=<videoId>&title=<title>` (built by `ytTranscribeHref`, read back by `parseYtTranscribe`). In guitar and ukulele mode, which have no MIDI search, the user pastes a video link on `/transcribe` instead.
2. The page shows the embedded YouTube player (youtube-nocookie.com, IFrame API) and a record button. The video doesn't autoplay, and recording starts only when the button is pressed.
3. On click, desktop Chrome and Edge open the browser's screen-share dialog (`getDisplayMedia`), where the user shares this tab with its audio. Other browsers can't capture tab audio, so the page first shows a dialog explaining that the microphone will record the video's sound from the speakers (use speakers, not headphones; less accurate), and only after the user confirms asks for the microphone (`getUserMedia`, with echo cancellation, noise suppression and auto gain off). Either way the sound is recorded with `MediaRecorder` while the video plays from 0:00. Desktop Chrome and Edge can also choose 「改用麥克風錄音」 (use the microphone instead).
4. Transcription runs while recording (see below). Recording stops at the end of the video, at the 10-minute limit, or when the user stops it; only the last few seconds are left to transcribe.

**Transcribing while recording** (`liveTranscribe.ts`, `streamWindows.ts`, `liveAlign.ts`): the model starts loading when recording starts. An AudioWorklet (`ytCaptureTap.worklet.js`) on the shared AudioContext taps the captured track; the audio is downmixed, resampled to 22050 Hz and cut into the same windows as Basic Pitch's `evaluateModel`, and each window runs in the transcription worker as soon as its audio has arrived. The card shows 「已轉譜到 m:ss」 (transcribed up to m:ss). After stopping, the remaining windows run, and the tap is lined up with the `MediaRecorder` file by cross-correlating the first and last 10 s. During recording an inaudible −120 dB DC signal keeps Chrome from moving the silent AudioContext to a timer-driven sink, which drops captured audio. If the tap can't start, falls behind real time, loses audio or doesn't line up, the recording is transcribed as a whole file instead. The `MediaRecorder` file is still decoded for 「原音」 (original audio) playback.

**Browser support**

| Browser | Recording a video's sound |
|---|---|
| Chrome, Edge (desktop) | Tab audio |
| Firefox (desktop) | Microphone: its screen sharing can't capture tab audio |
| Safari (macOS) | Microphone: its screen sharing can't capture tab audio (not tested) |
| iPhone, iPad, Android | Microphone: no `getDisplayMedia` (not tested; playback may get quieter while the microphone is open) |
| Page opened over plain `http` | None: no `navigator.mediaDevices` |

The choice is `captureMode` in `ytLink.ts`: `tab` for desktop Chromium brands from `navigator.userAgentData` (`canCaptureTabAudio`), `mic` when `getUserMedia` and `MediaRecorder` exist, otherwise `none`, where the page falls back to uploading an audio file. If the video hasn't started playing 3 seconds after recording starts (mobile browsers often block playback that isn't started by a tap), the page asks the user to press play.

**Privacy**

- The recorded audio (tab audio, or the microphone, which may also pick up room sound) lives only in browser memory while the page is open. Transcribing while recording keeps less than one model window plus 10 s at the start and end, and hands windows to the worker. The microphone is opened only after the user confirms the dialog and is closed when recording stops. It is never saved to a file, never put in IndexedDB, and never uploaded.
- The site's server never downloads anything from YouTube; the sound comes from the official embedded player playing in the user's own tab.
- Only the resulting notes / MIDI persist, and only if the user downloads the MIDI or saves it to 「我的曲子」 (my songs); signed in, that syncs privately to their account. There is no shared server-side library of notes keyed by video.
- Practice scores use the hash of the saved MIDI file as the song key, like any other song, and the song name sent with a score is the video title (or a name containing the video ID when there is no title). Scores from before practice moved off this page used a hash of the video ID, which anyone who knows the video ID can compute.

**Code**: `web/src/transcribe/ytLink.ts` (link format, `isVideoId`, file names, browser support check) and the capture component in `web/src/transcribe/`.

**Policy risk (known and accepted by the site owner).** YouTube API Services Developer Policies III.E.1 (do not download, store or copy audiovisual content, or enable others to) and III.I (do not separate, isolate or modify the audio or video components) may be read as prohibiting this feature, even though the recording happens in the user's browser and the site never stores the audio. The site's search depends on the YouTube Data API key, so the practical risk is that the key is suspended. The planned follow-up is to ask YouTube for written approval. Separately, a transcription of a copyrighted song may be a reproduction or adaptation of the musical work; the terms (section 4) limit it to personal practice and put responsibility for the rights on the user.

## Guitar and ukulele: chords mode

The instrument switcher at the top right of the header (three segments: 鋼琴, 吉他, 烏克麗麗; a menu when they do not fit) sets the practice mode for the whole site, and each instrument has its own pages. Piano uses the notes mode described in the rest of this README (`/midi`, `/find`, `/transcribe`, `/practice`). Guitar and ukulele use the **chords** mode (`/chords`, `/tab`, `/tuner`, `/transcribe`, `/practice`), which has no MIDI search; the piano pages `/midi` and `/find` are piano only, and guitar and ukulele practise MIDI files on `/tab`. The header (練習 (practice, holding both chord play-along and TAB), 找譜, 調音器, 紀錄 (records, `/practice`), 介紹), home page, footer and introduction page (`/intro`) show the chord features. Transcription (`/transcribe`) belongs to both modes: in guitar and ukulele mode it is reached from 「從音檔或 YouTube 轉譜」 on `/tab` and saves back to `/tab` (see [Audio to MIDI](#audio-to-midi-transcribe-prototype)). So does 練習紀錄 (practice records, `/practice`), which shows only the current instrument's records. The choice is stored as `yt2midi.instrument` in `localStorage`.

**Finding songs and sheets.** Search sits in the same place, the second header item, for every instrument: 找曲子 (find songs) for piano at `/find?q=<title>`, and 找譜 (find sheets) for guitar and ukulele at `/chords/find?q=<title>`. The piano home page has no search, only an entry to `/find`; other piano pages have a search box in the header on wide screens. Search used to be on the piano home page: old links to `/?q=<title>` redirect to `/find`, keeping their other parameters. The search box, the consent step and the "nothing found" state are shared; result cards stay per instrument (piano: MIDI link and licence badges; guitar and ukulele: how easy the sheet is to get). Each search still asks for one instrument only, because each instrument is a different YouTube query and cache and every new search spends the site's quota. On a results page, 「換樂器再找」 (search again with another instrument) re-runs the same title for the instrument you press, and only then: piano goes to `/find?q=`, guitar and ukulele go to `/chords/find?q=<title>&in=guitar|ukulele`. It does not change the site's instrument; a 「切換到…模式」 (switch to … mode) button does that when you want it. After a MIDI, TAB or chord-sheet link passes the 「即將離開本站」 (leaving the site) check, the panel shows 「下載後到練習開啟」 (open it in practice after downloading) with a button to `/midi`, `/tab` or `/chords/edit`; the site never downloads third-party files itself. With no results or no MIDI, piano offers 「找不到 MIDI？把音檔轉成 MIDI」 (no MIDI? transcribe audio, Beta). The 「找曲子」 button in the `/midi` library opens `/find`; `/chords` (「還沒有譜？」, no sheet yet?) links to `/chords/find`, also with the most recently practised title.

| Feature | Status |
|---|---|
| Tuner (`/tuner`) | Available. Standard guitar, ukulele (high or low G) or chromatic tuning with the microphone; the audio is analysed in the browser only. The tuning is stored as `yt2midi.tuning`; the tuner opens on the strings of the site's instrument (for ukulele, the high or low G chosen last), and chromatic mode is kept. Choosing a ukulele tuning (high or low G) also sets string 4 for ukulele practice on `/tab` and the chord play-along's strums (`yt2midi.ukuleleStrings`); choosing guitar or chromatic leaves that setting alone |
| Chord diagrams | Available on the chords home page (C, F, G for the chosen instrument) |
| Chord play-along (`/chords/play`) | Available. The chord sheet moves with the beat, shows the next chord shape and a strumming pattern, strums the current chord along with the pattern in a synthesised guitar or ukulele sound (「和弦聲」, chord sound, can be turned off), and can simplify chords or suggest a capo. 「試聽」 (listen, `?listen=1`) just plays the chord accompaniment without a count-in (chords only, no melody). While practising, a full-screen stage covers the site header: 「大字」 (big letters) shows the current and next chord (guitar) or the lyrics to sing now and next (ukulele), and 「整頁譜」 (whole sheet) shows the sheet. Player settings, including that choice per instrument, are stored as `yt2midi.chordPlay` |
| Prepare card (`/chords/play`, practice mode) | Available. 「開始前準備」 (get ready) sits before the play button: guitar picks 木吉他／電吉他 (acoustic / electric, `yt2midi.guitarKind`; an unplugged electric guitar needs an amp or an audio interface), ukulele picks string 4 high or low G (`yt2midi.ukuleleStrings`); a one-line reason and 「開啟麥克風」 (turn on the mic) button (the mic never opens on page load); then string 6 (guitar) or string 1, A (ukulele) is checked for level and pitch (±15 cents), with 「音不準 → 開調音器」 (out of tune, open the tuner). Denied or missing mic offers 「只看不判定」 (play along without judging). After one pass it collapses to a status light above the chord stage (「開始聽」 start listening turns the mic on, then it reads like 「聽得到 · 已調音」; 「重新檢查」 check again), stored per instrument as `yt2midi.stringPrepare`. Ukulele is reminded to tune every visit; guitar only when the last check was out of tune. After a run, 「再練一次」 (again) and 「放慢再練」 (slow down, 5 BPM slower) restart the song; a run judged by the microphone also shows its counts on the sheet and circles the weakest chord change, with a button that loops it |
| My chord sheets (`/chords`, `/chords/edit`) | Available. Paste or write a chord sheet and keep it on this device (IndexedDB `arpeglow-chord-sheets`). It is uploaded only when the user signs in, and then kept privately for that account. The editor checks the sheet without AI (`packages/midi-core/src/sheetCheck.ts`): probable major/minor slips, chords that probably last half a bar (few syllables, and the part then fits a multiple of 4 bars), unreadable chords, repeats written as comments, and missing key, tempo or sections; [AI correction](#ai-correction-advanced) is optional |
| TAB practice (`/tab`) | Available. The guitar and ukulele TAB rhythm game, opened from the 「TAB 指彈」 card on the practice page; see [TAB practice](#tab-practice-tab) |
| Practice records (`/practice`) | Available. TAB rhythm-mode and wait-mode scores kept in this browser (synced to the account when signed in) and a summary of the chord play-along log; see [TAB practice](#tab-practice-tab) |

Chord sheets are plain text, a small subset of ChordPro (full syntax in `packages/midi-core/src/chordSheet.ts`):

```text
{title: Twinkle Twinkle}
{key: C}
{capo: 0}
{tempo: 90}

[C]Twinkle twinkle [F]little [C]star
| C | F C | G | C |
```

- `[C]lyrics`: a chord in brackets, placed before the syllable where it changes.
- `[C:2]lyrics`: this chord lasts 2 beats, whatever `{beats: …}` says. Lyric lines only; in bar lines the bars set the length.
- `| C | F G |`: a bar line; two chords in a bar split it, an empty bar keeps the previous chord.
- `{title: …}`, `{artist: …}`, `{key: …}`, `{capo: …}`, `{tempo: …}`, `{time: 3/4}`: song information, one per line.
- Section labels such as `[Chorus]`, `副歌：` or `{chorus}`; comments with `# …` or `{comment: …}`.

### Daily goal, progress curve and suggestions (`/practice`)

The top of 練習紀錄 (practice records) is the same for every instrument, but shows only the current instrument's data.

**「今天練什麼」 (what to practise today).** Up to three weak spots, one per song first, songs practised in the last 60 days first. Only results below 85% are suggested. On ukulele, chord changes come before TAB.

| Instrument | Source | Link |
|---|---|---|
| Piano | Section mastery (`yt2midi.sectionMastery`) | `/midi?song=<key>&section=<n>&part=<hand>&mode=<wait\|rhythm>` (`?demo=1` for the demo) |
| Guitar, ukulele: chords | The weakest chord change of runs judged by the microphone (`yt2midi.weakSpots`); for older runs, the song's last on-time rate | `/chords/play?id=<sheet>&change=<n>` (or `?demo=<id>`) |
| Guitar, ukulele: TAB | The weakest section of each song and method (`yt2midi.weakSpots`); for older runs, the last score | `/tab?song=<key>&section=<n>&part=<method>&mode=<wait\|rhythm>` (or `?file=`, `?demo=1`) |

`section` and `change` count from 1. The link sets the loop, hand or method, and mode, but never starts playing or opens the microphone. Songs, files and sheets that are no longer on the device are left out; a chord sheet edited after the run opens without the loop, because the position may have moved.

**「今天練了多久」 (how long you practised today).** A goal per instrument (10 minutes by default, 5 to 60, or off), the streak of days that met it, and the last 7 days. Days follow the browser's time zone, and practice across midnight is split between the two days. Each day keeps the goal it had, so raising the goal does not break an old streak.

| What | Counts as practice time |
|---|---|
| Piano and TAB play-along | While running, not paused. Gaps of more than 30 seconds without a note count as 30 seconds |
| Piano trial (on-screen or computer keyboard) | Yes, although the run is not scored and is never suggested |
| Chord play-along, 「練習」 (practice) | While playing, count-in included, with or without the microphone |
| Previews, 「試聽」 (listen), 「只看不判定」 (watch only) on `/tab`, mini drills (`/drills`) | No |

One stretch counts for at most 60 minutes. A run is counted when the song is played to its end without a loop.

**「進步曲線」 (progress curve).** The last 30 runs of one song and method: on-time rate for rhythm mode and chord play-along, accuracy for wait mode. Different songs and measures are never mixed in one line.

Practice time (400 days), goals and weak spots (60 chord songs, 60 TAB entries) are stored only in this browser's localStorage. They are **not synced** in this version, even when signed in; 「登出並清除這台裝置上的資料」 (sign out and clear this device) removes them. Code: `practiceDays.ts` and `practiceFocus.ts` in `packages/midi-core/src/`; `practiceDays.ts`, `practiceSpot.ts` and `components/{PracticeToday,ProgressCurve}.tsx`, `components/focusItems.ts` in `web/src/`.

### TAB practice (`/tab`)

「TAB 指彈」 (`/tab`, reached from a card on the 「練習」 (practice) page, `/chords`) is the guitar and ukulele practice page.

**Songs.** 「先玩示範曲」 (play the demo first, `/tab?demo=1`) loads the built-in Ode to Joy arranged for the site's instrument. The page also opens Guitar Pro (`.gp`, `.gp3`–`.gp5`, `.gpx`) and MusicXML (`.musicxml`, `.xml`, `.mxl`) files, MIDI files and songs from My songs (`/tab?song=<key>`), and 「從音檔或 YouTube 轉譜」 leads to transcription. MIDI sources get the 旋律／和弦／照原譜 (melody / chords / original) method picker and start on melody; TAB files play the file's own arrangement. The file's own strings and frets are used when it has them in standard tuning for the chosen instrument; otherwise the fingering is worked out by the app and labelled 「指法由程式推算」 (fingering worked out by the app). The open song stays in the URL (`?demo=1`, `?song=<key>`, `?file=<id>`). Files are read with [alphaTab](https://github.com/CoderLine/alphaTab) (MPL-2.0, import only, loaded only when a TAB file is opened); recently opened files are kept on this device (IndexedDB `arpeglow-tab-files`, at most 20) and sync privately to the account when the user signs in.

**Changing songs.** 「換一首」 (change song) above the stage, in the pause strip and next to the result opens a menu with the demo, recently opened files, My songs and 「開檔案」 (open a file); files can also be dropped anywhere on the page. The same menu (`web/src/components/SongPicker.tsx`, a modal `<dialog>`) is used by piano practice (`/midi`: demo, My songs, a MIDI file, the library) and chord play-along (`/chords/play`: chord sheets and demo songs). It pauses playback, leaves the stage mounted, and never starts sound or the microphone.

**The lane.** The strings run edge to edge and fill the stage (six for guitar, four for ukulele). Large fret numbers move to a hit line in the instrument's colour, each with its finger number beside it; the next bar has a pale blue background, and the current and coming positions are written out. The numbers are not coloured by finger; the light trail and the fretboard keep the finger colours (cyan index, blue middle, purple ring, pink little finger). Rhythm mode shows 準／早／晚／漏掉 (on time / early / late / missed) with the timing difference; wait mode shows a burst ring per finished step and 「錯音」 (wrong note). Score, combo and accuracy in the current section come from `@arpeglow/midi-core/gameScore`. The **light trail** (「光軌」) lights one slot of a rising arc per note group you play, section by section (`@arpeglow/midi-core/lightTrail`; 「顯示光軌」, `yt2midi.lightTrail`). The fretboard (指板) is collapsed while the lane is shown; 「顯示指板」 (`yt2midi.showFretboard`) opens it, and clicking its cells is how to play without a microphone or instrument. The stage is saddle brown for guitar and magenta for ukulele (`web/src/instrumentPalette.ts`).

**Playability check and changing places.** 「改指法」 (change fingering), available when the song is not playing, opens a panel (`web/src/tab/PlaceEditor.tsx`) to move a note to another string and fret of the same pitch; tapping a number on the lane does the same. The rules are in `web/src/tab/playCheck.ts` (no AI): a note without a place, two notes at once on one string, a stretch over 127 mm on guitar or 100 mm on ukulele, or a shift of more than 3 frets in less than 80 ms + 20 ms per fret at the current speed. Changes (`web/src/tab/tabPlaces.ts`) are kept in `yt2midi.tabPlaces` on this device only, per song, instrument, tuning, method and transposition, and apply only while string + fret still gives the note's pitch.

**Prepare and start.** Once a song is loaded the light trail, TAB lane and fretboard are the main view, with the track picker, method (旋律／和弦／照原譜) and mode (等待／節奏) above them and the player bar and view toggles below. The shared 「開始前準備」 (prepare) card (`web/src/prepare/`, also used by chord play-along) comes before Start: guitar picks acoustic or electric, ukulele picks string 4 (see below), then one line explains the microphone and 「開啟麥克風」 asks for it (never on page load). Playing the test string (guitar string 6 E2, ukulele string 1 A4) shows a level light and whether it is in tune, using the same pitch tracker as practice (`web/src/transcribe/micPitch.ts`, mapped by `web/src/tab/pitchProbe.ts`). Its 「開始練習」 starts the game straight away; there is no separate 「跟彈練習」 (play along) button. 「只看不判定」 (watch only) plays the song without judging, also when the microphone is denied; rhythm mode then asks for the microphone first, wait mode can still be played on the fretboard. After the card has passed once it collapses to a status line (「聽得到 · 已調音 · 重新檢查」) that reopens it; ukulele is reminded to tune every visit, guitar only when the last test was out of tune (`yt2midi.stringPrepare`, shared with chord play-along). A finished run offers 「再練一次」 (again) and 「放慢再練」 (slow down one speed step and restart). 「還沒有譜？找譜」 links to `/chords/find?q=<song title>`.

**While playing and paused.** Practising covers the whole screen. While playing there is one row above the strings (microphone state with 「開始聽」 / 「停止聽」, progress, and what to play or the last verdict; also 「顯示指板」 while the microphone is not listening), then the light trail and the lane, then the bar with Play, position and speed. On screens up to 640 px wide the light trail is a 40 px strip and the score is shown only when paused; on screens up to 520 px high the trail is hidden during practice. Pausing adds a strip with 「重新開始」 (restart), 「結束練習」 (end), 「更多設定」 (more settings: loop, metronome, count-in, transpose, views, method and mode) and the microphone extras, and brings back the switches for the trail, fingers and fretboard. `Esc` ends practice. `MidiPreview` puts the state in `data-string-phase` (`ready`, `play`, `pause`, `done`) and `web/src/tab/tab.css` only styles it.

**Modes.** 等待 (wait) stops at each step until it is played: by clicking the fretboard, a MIDI keyboard, or the microphone's single-note pitch. 節奏 (rhythm) keeps going and judges by the microphone: timing comes from the chord page's onset detector (a pitch note-on arrives 100–200 ms after the pluck), pitch identity from the pitch tracker. Chord steps are judged on onset time only; single notes on pitch and timing. The windows are ±75 / ±110 / ±150 ms (strict / standard / loose; piano uses ±50 / ±80 / ±120 ms). The settings are separate from piano (`yt2midi.stringPracticeMode`, `yt2midi.stringRhythmLevel`, `yt2midi.stringRhythmBacking`) and the microphone latency is shared with chord play-along (`yt2midi.chordLatency`).

**Ukulele string 4.** A 「4 弦」 (string 4) switch in the prepare card (a 「4 弦：高音 G」 chip on the status line reopens it) picks high G (G4, default) or low G (G3). It remembers the last ukulele tuning chosen there or in the tuner (`yt2midi.ukuleleStrings`); it also updates the tuner when the tuner is on a ukulele tuning, never a guitar or chromatic one. With low G the arrangement keeps G3–B3 on string 4, and the fretboard, TAB lane, judging, playback, MusicXML export and the chord play-along's strums use G3. A ukulele TAB file in standard high-G or low-G tuning is played in the file's tuning, with a note when it differs from the switch.

**Practice records.** In guitar or ukulele mode, 練習紀錄 (`/practice`) lists that instrument's records from this browser: rhythm-mode scores (`yt2midi.pianoRhythmScores`, tagged with instrument and method) and wait-mode results (`yt2midi.stringWaitScores`), one row per song and method with best and latest, expandable to the last 10 runs, plus a summary of the chord play-along log. Each instrument keeps its own latest 100 runs in each store. Signed out, nothing is sent to the server and no consent is needed; signed in, both stores sync privately to the account. Piano wait-mode scores still go to `/api/practice`.

**Known limits**
- Microphone judging was tested only with synthetic audio and a fake microphone: the onset path for strummed chords is unit-tested, the browser test (`e2e/string-rhythm.spec.ts`) uses a silent stream with simulated pitches, and the prepare-card test (`e2e/tab-prepare.spec.ts`) feeds a pure sine tone, not a real string. It runs two microphone streams at once (onset detector and pitch tracker); Safari and iOS were not tested.
- Backing played through speakers can leak into the microphone; the page recommends headphones.
- In first position the fret number and its finger badge are often the same digit.

## Choosing a song (`/midi`, `/chords`)

The piano library and the guitar and ukulele practice page share one layout (`web/src/components/songShelf/`):

- **「接著練」 (carry on)**: a pile of sheets. The song practised last is in front, with where to carry on and one button; recent songs and the next course lesson show behind it. On guitar the second sheet is of the other kind (chords or TAB) when there is one.
- **「全部」 (all)**: one horizontal strip with every song, divided into groups. The index tabs jump to a group and follow the scrolling. A small control changes what divides the strip: 「熟悉度」 (how well known), 「來源」 (source) or, for guitar and ukulele, 「種類」 (chords or TAB). Nothing is filtered away, and there are no manual tags. With more than 12 songs of your own there is also a search box.

Both rows scroll by swiping, with a trackpad, by pressing and dragging with the mouse, with the previous and next buttons, and with Left, Right, Home and End. The mouse wheel still scrolls the page. Pinned songs come first in their group. Pins on chord sheets, TAB files and lessons stay on this device (`yt2midi.shelfPins`); pins in My songs sync as before.

**How well known** is worked out from practice records already on the device (`packages/midi-core/src/songShelf.ts`); it is not stored:

| State | Rule |
|---|---|
| 「還沒練」 (not practised) | No practice record. Opening a song is not practice |
| 「熟了」 (known) | In at least one way of practising the whole song (both hands on piano), the latest full run or every section is at 85% or better, and no section or chord change is below 85% |
| 「練習中」 (learning) | Any other record |

The records are section mastery, rhythm and wait scores, chord play-along sessions, weak spots and course progress. Piano scores kept on the server are not used, because they do not say which hand was practised. The button opens the weakest section or chord change when the records name one, and otherwise the whole song.

## Starter courses (「入門課程」)

A graded set of built-in songs for each instrument, for people who have no sheet yet. The lessons are listed in order in the piano library (`/midi`) and on the guitar and ukulele practice page (`/chords`), with the finished ones and the next one marked; none is locked. They are also cards among your songs, with 「課程」 (course) as their source. A lesson opens in the normal practice page through `?lesson=<id>` on `/midi`, `/tab` or `/chords/play`, so every practice feature works on it. An open lesson is not saved to My songs.

**When a lesson is done.** One judged run from the first note to the last, at any speed:

| Practice | Threshold |
|---|---|
| Wait mode (`/midi`, `/tab`) | 80% accuracy |
| Rhythm mode (`/midi`, `/tab`) | 70% on time |
| Chord play-along with the microphone | 60% of chord changes on time (missed ones count against you) |

Looped sections and runs that start in the middle do not count, and piano lessons with two hands need both. Piano runs with the on-screen or computer keyboard are trials, as elsewhere on the site, so they do not complete a lesson. Clicking the fretboard in TAB wait mode does count, because the site already keeps scores for it. The microphone hears when a chord is strummed, not whether it is the right chord. Progress (`yt2midi.courseProgress`) stays in this browser and is not synced.

**Tunes and sources.** Everything is in the public domain and arranged in code for this site; no third-party MIDI or sheet files are used.

| # | Piano | Teaches | Source |
|---|---|---|---|
| 1 | Hot Cross Buns | Right hand, three notes | English traditional (18th-century street cry) |
| 2 | Mary Had a Little Lamb | Right hand, five-finger position | American traditional (19th century) |
| 3 | Lightly Row | Left hand, five-finger position | German folk tune “Hänschen klein” |
| 4 | Frère Jacques | Hands take turns | French traditional round (18th century) |
| 5 | Jingle Bells (chorus) | Hands together, one long left-hand note per bar | James Lord Pierpont (1822–1893), 1857 |
| 6 | Twinkle Twinkle Little Star | Two left-hand notes per bar | French tune “Ah ! vous dirai-je, maman” (published 1761) |
| 7 | London Bridge | Dotted rhythm, two-note chords | English traditional (18th century) |
| 8 | Au clair de la lune | G major, broken chords | French folk song (18th century) |
| 9 | O du lieber Augustin | 3/4 waltz bass, right hand shifts | Austrian folk song (17th–18th century) |
| 10 | Minuet in G (first half) | A left-hand melody of its own | Christian Petzold (1677–1733), Notebook for Anna Magdalena Bach, 1725 |

| # | Guitar | Teaches | Source |
|---|---|---|---|
| 1 | Drunken Sailor | Em, D; one downstroke per beat | Traditional sea shanty (early 19th century) |
| 2 | London Bridge | G, D | English traditional (18th century) |
| 3 | Silent Night | G, C, D in 3/4 | Franz Xaver Gruber (1787–1863), 1818; English words John Freeman Young (1820–1885) |
| 4 | Red River Valley | G, C, D; folk strum | North American traditional (19th century) |
| 5 | Wayfaring Stranger | Em, Am, C, G, D; waltz strum | American traditional (19th century) |
| 6 | Frère Jacques (TAB) | First melody, strings 1–4 | French traditional round (18th century) |
| 7 | Brahms' Lullaby (TAB) | Long 3/4 melody | Johannes Brahms (1833–1897), Op. 49 No. 4, 1868 |
| 8 | Greensleeves (TAB) | Dotted rhythm, minor-key sharps | English traditional (16th century) |

| # | Ukulele | Teaches | Source |
|---|---|---|---|
| 1 | Mary Had a Little Lamb | C, G7; one downstroke per beat | American traditional; words Sarah Josepha Hale (1788–1879), 1830 |
| 2 | Jingle Bells (chorus) | Adds F | James Lord Pierpont (1822–1893), 1857 |
| 3 | Auld Lang Syne | Adds Am; two chords in a bar | Scottish traditional; words Robert Burns (1759–1796) |
| 4 | Amazing Grace | Waltz strum in 3/4 | Tune “New Britain” (published 1829); words John Newton (1725–1807) |
| 5 | She'll Be Coming 'Round the Mountain | Folk strum, faster | American traditional (19th century) |
| 6 | Lightly Row (TAB) | First melody | German folk tune “Hänschen klein” |
| 7 | Auld Lang Syne (TAB) | Dotted rhythm, up to fret 5 | Scottish traditional (18th century) |

**Code**: `packages/midi-core/src/course*.ts` (lessons, note notation, completion rules and progress, with tests for bar lengths, key, range and hand overlap) and `web/src/course/`. The hash of a lesson's MIDI file is the key of its practice scores, so do not change the notes of a published lesson; a test pins the hashes.

**Known limits**: nobody has played these arrangements on a real instrument yet. They were checked by unit tests and simulated input only.

## Mini drills (`/drills`)

「小練習」 (mini drills) needs no song: each drill takes about two minutes and ends with a score and what to do next. The page follows the instrument switcher and has no mode notice. Piano opens it from the bar on the home page, guitar and ukulele from a card on the 「練習」 (practice) page, `/chords`. The drill in progress is in the URL (`/drills?d=notes&l=treble`), so the back button returns to the list.

| Instrument | Drill | Levels |
|---|---|---|
| Piano | 「認音」 (note reading), 20 questions | treble C4–C5; bass C3–C4; both staves; ledger lines; accidentals |
| Piano | 「打拍子」 (rhythm tapping), 6 two-bar rhythms in notation, each tapped twice | quarters; eighths; rests; syncopation and dots; 16ths |
| Guitar | 「刷弦拍子」 (strum timing), 6 one-bar strums as down / up arrows, each played four times | down strums; down-up; a silent beat; the folk strum; 16ths |
| Guitar | 「指板找音」 (find the note on the neck), 20 questions | roots on strings 6 and 5; open position; frets 5–9; accidentals |
| Ukulele | 「刷法拍子」 (strum timing), as above | down strums; down-up; the island strum; chucks (切音); a silent beat; 16ths |
| Ukulele | 「四根弦找音」 (find the note on four strings), 20 questions | melody notes on strings 1 and 2; all strings; accidentals |

- **Note reading** takes a MIDI piano, the on-screen keyboard or the computer keyboard (which moves to the octave of the question by itself). A wrong key shows its name and the right one, and the question ends when the right key is pressed. Only the first answer counts. A missed note returns within three questions and is more likely next time. As on `/midi`, the on-screen and computer keyboards are a trial: their best is kept separately from the MIDI piano's.
- **Rhythm tapping** gives a one-bar count-in and a metronome, and takes the space bar, the button on the page or any key of a connected MIDI keyboard. Judging is the piano rhythm mode's (`RhythmPractice`, on time within ±80 ms, tighter for 16ths). The score is on-time taps ÷ (expected taps + extra taps). It uses the delay calibrated in piano rhythm mode (`yt2midi.pianoLatency`), or the output latency the browser reports. Slow (×0.75) and fast (×1.25) keep their own best.
- **Strum timing** draws the hand moving down and up all the time; pale arrows are strokes that miss the strings. A tap plays a guitar or ukulele strum, or a chuck.
- **Finding notes** asks for a note on a named string, and the same note on another string is wrong. The ukulele follows the high or low G setting (`yt2midi.ukuleleStrings`).

Results are in `localStorage` (`yt2midi.drills`: up to 80 bests, the last 60 results and the notes still being missed). They are not synced and not sent to the server. Levels, question choice and scoring are DOM-free in `packages/midi-core/src/` (`drillQuiz.ts`, `noteDrill.ts`, `fretDrill.ts`, `tapDrill.ts`, `drillRecords.ts`); the page is in `web/src/drills/`.

**Known limits**
- Drills never open the microphone, so a real guitar or ukulele is not heard: tapping trains timing, not strokes, and a tap does not tell a down strum from an up strum.
- Tested with simulated MIDI and key events only, not with a real instrument. Delay on Bluetooth headphones can make every tap look late; there is no calibration on this page.
- Only 4/4.

## Connect a MIDI piano (`/midi`, Web MIDI)

On the MIDI preview page (`/midi`) you can connect a digital piano, keyboard or MIDI controller to the computer (USB or Bluetooth MIDI) and use it with the site. It uses the browser's [Web MIDI API](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API). MIDI messages are handled **only in your browser** and are never sent to the server.

The page has three steps, one screen each. The browser's back button (or the tablet's back gesture) goes back one step (`web/src/transcribe/pianoFlow.ts`; the URL stays `/midi`).

1. **Library.** The songs to carry on with, and every song and lesson in one strip ([Choosing a song](#choosing-a-song-midi-chords)); also 「開 MIDI 檔」 (open a MIDI file; dropping one anywhere works too), 「接琴與錄音」 (piano connection and recording) and 「找曲子」 (find songs).
2. **Song page.** Hand, speed, 「學（等待）」 (learn, wait mode) and 「考（節奏）」 (test, rhythm mode), remembered per song (`yt2midi.pianoSongPrefs`), next to a preview that plays the song. 「練習設定」 (practice settings) opens the settings.
3. **Practice.** Fills the screen and keeps it awake where the browser supports it. Only a pause button, the song, the input light and the position stay visible. Pausing shows hand, speed, 「循環這一小節」 (loop this bar), 「從頭」 (from the top), settings and the ways out. `Esc` ends practice and goes back to the song page. Dragging across the staff loops those bars; two fingers or the mouse wheel scroll it. The result covers the practice screen when the run ends.

Settings are one dialog with four tabs: sound, view, method, and piano and microphone. 「練習時顯示」 (show while practising) in the view tab picks the staff (default), the waterfall or both (`yt2midi.focusWaterfall`). 「力度回饋」 (dynamics feedback) in the same tab turns the dynamics section of the result off (`yt2midi.dynamicsFeedback`).

The first Start asks once which input you play with (`yt2midi.pianoInput`): a connected MIDI piano (press a key to confirm; it also asks whether the piano makes its own sound, so the computer does not double it, and 「電腦發聲」 (computer sound) in the settings changes that later), the microphone (opened only by a button press), or the on-screen / computer keyboard as a trial that is not scored. Browsers without Web MIDI (Safari, and every browser on iPhone / iPad) get a notice there. After that, the 「輸入」 (input) light reopens the choice. The device panel and the recorder stay mounted when their dialog is closed, so the piano's sound and a recording in progress aren't interrupted.

**My songs** (我的曲子): MIDI files you open and your recordings are saved automatically in the browser's IndexedDB and listed in the library, so next time you click one to play or practise along without picking the file again. Audio to MIDI results are saved only when you press 「存到我的曲子並練習」 (save to my songs and practise), as the same MIDI file the download gives you; they aren't saved automatically, so adjusting the settings doesn't add a new song each time.
- Songs are keyed by file content: opening the same file again only updates its name and last-opened time instead of adding a duplicate. Each group in the library is sorted by last practised or opened, pinned songs first, and each song can be deleted.
- Recordings also keep their raw data, so a reopened recording still previews with the sustain pedal applied and can be downloaded as .mid again.
- Up to 200 songs; when full, new ones aren't saved and a notice says so.
- Stored only in this browser and **not uploaded to the server** unless the user signs in, in which case songs sync privately to their account. Signed out, clearing browser data, switching browsers or using a private window hides them. If IndexedDB is unsupported or can't be opened, the list is hidden and everything else works as before.
- Browsers may clear site data on their own: when storage runs low, and **Safari** deletes the site's IndexedDB and other storage if you don't interact with the site during 7 days of Safari use. Keep your own copy of songs that matter.

| Feature | Details |
|---|---|
| Connect | Click "連接鋼琴 / 電子琴" (Connect piano). The browser asks for MIDI access only then, never on page load. Inputs and outputs are listed and follow hot-plugging. The chosen devices are remembered in `localStorage` (`yt2midi.midiInput`, `yt2midi.midiOutput`) and reconnected when they are plugged in again. With a single input and nothing chosen before, it is selected automatically |
| Live keys | Keys held on the piano (or held by the sustain pedal, CC64) light up in amber on the keyboard and as a glow at the bottom of the waterfall. They also play with the built-in piano sound, on by default so controllers without speakers are heard; turn it off for a digital piano that makes its own sound |
| Piano sound | The built-in piano follows touch: softer than velocity 90 it gets darker as well as quieter, harder it gets brighter. 「觸鍵音色」 (touch tone, on by default, `yt2midi.pianoTouchTone`) in the sound tab of the settings turns that off. 「殘響」 (reverb, `yt2midi.pianoReverb`) adds a small room or a hall; it is off by default. Both apply to live keys, playback and rhythm-mode backing, and can be changed while notes sound |
| Play with the mouse | No piano needed: press and hold the on-screen keys with the mouse or touch to play, release to stop, and drag across keys for a glissando. Like a real piano they light up and count for recording and play-along practice (fixed velocity 90, since a mouse has none), but on the piano a run that uses them is a trial and is not scored. Works even in browsers without Web MIDI |
| Play with the computer keyboard | The home row A S D F G H J K L ; ' plays white keys and the row above (W E T Y U O P) plays black keys; A is C of the current octave, 1.5 octaves in all (C4–F5 by default). The letters are shown on the on-screen keys; Z / X or the buttons below the keyboard change octave. Keys are matched by physical position, so it works with an IME switched on, and it never fires while typing in a text field or with Ctrl / ⌘ / Alt held. It can be switched off below the keyboard (stored as `yt2midi.computerKeys` in `localStorage`). Touch-only devices don't show the letters |
| Play with the microphone | Without a MIDI keyboard, turn the microphone on and hum, whistle, or play a single-note instrument (recorder, flute, one string). A pitch has to hold for about 70 ms before it counts as a key, then it takes the same path as a real piano: the key lights up, the built-in piano sounds, and recording and play-along both hear it. Only one note at a time (about C2–C7); play chord tones one by one. To repeat the same note, leave a gap of about 70 ms. A held note has to drift about 70 cents before it moves to the next key, so vibrato is not scored as a wrong note. The built-in piano is on by default — use headphones, or the microphone hears the piano and counts it as you. That switch is stored as `yt2midi.micMonitor`. It works in Safari and on iPhone / iPad. The page must be allowed to use the microphone, over HTTPS or localhost |
| Play to the piano | With an output selected, preview playback can use the piano, the built-in sound, or both. Notes follow the player's timeline. Pause, seeking, stop, the end of the piece, switching or unplugging the output and leaving the page all send a note off for every note still on, then sustain off (CC64 = 0) and all notes off (CC123) |
| Play-along practice | 「學（等待）」 (learn, wait mode) on `/midi` stops the playhead at the next group of notes until you play them on the piano; a chord counts once all its notes have been pressed. Wrong keys turn red until released. Practise both hands, the right hand or the left hand: the hands follow the MIDI file's tracks when they tell the hands apart (track names, or two piano tracks an octave or more apart), otherwise they are estimated from the pitch ranges. The staves, waterfall colours, suggested fingering and MIDI download use the same split. On the scrolling staff the notes to play get a pulsing ring and their name, played notes turn green, a wrong key draws a red ghost note, and held notes show a sustain ribbon. Rhythm mode (節奏) keeps playing and judges each group on time, early or late. A finished run shows accuracy, groups right first time, correct and wrong notes, and time. On `/midi` a line under the staff says what to press and the keyboard is a short strip. |
| Dynamics feedback | After a wait-mode or rhythm-mode run on a connected piano, the result has a 「力度」 (dynamics) section: overall level, how even each hand was, which hand was louder, and up to four places (bars) that stood out; tap one to loop it. 「看對照」 (compare) also draws each note's velocity. If the MIDI file has real dynamics, the overall level and the bars are compared with it; if its velocities are flat, or are estimates from a transcription in My songs, only your own playing is described. It is information only: it never changes scores, verdicts or section mastery, and it is not stored or sent. It is calculated once, after the run, so it adds nothing to a key press. See the limitations below |
| Practice scores | After agreeing to the privacy policy, every finished wait-mode run is saved to the server (no login) and the result shows that song's best, an accuracy trend and recent runs; rhythm-mode runs and section mastery stay in this browser, and sync privately to the account when signed in. Piano runs played with the on-screen or computer keyboard are trials: the result is shown, but the score, rhythm score and section mastery are not saved. Several players can share a browser, nicknames optional; the 練習紀錄 page (`/practice`) lists all songs (in guitar or ukulele mode it shows that instrument's own records instead, see [TAB practice](#tab-practice-tab)). Kept 365 days after the last practice; deletable from the privacy page. After sign-in the browser's players are claimed by the account (`POST /api/account/claim`) and kept until the account is deleted |
| Record | "錄下我的彈奏" (Record) captures notes with velocity and the sustain pedal. The recording opens in the preview (waterfall, staff, full score) and "下載 .mid" downloads it: two tracks split like the transcription download, CC64 on both, and a tempo from `tempo.ts` (120 when it isn't reliable; it only sets the file's beat grid, note times are unchanged) |

Code: in `packages/midi-core/src/`, `midiDevice.ts` (message parsing, key and pedal state, device hub), `pitchInput.ts` (microphone monophonic pitch: YIN estimate and note on / off), `midiOut.ts` (output scheduling and all-notes-off), `practice.ts`, `recording.ts`, `pianoTone.ts` (velocity curves, filter and reverb impulse response), `takeCompare.ts` (your playing matched to the song), `dynamics.ts` (dynamics feedback), `songLibrary.ts` (my songs); in `web/src/transcribe/`, `midiAccess.ts` (Web MIDI access), `songStore.ts` (IndexedDB storage), `player.ts` (voices and playback), `pianoSound.ts` (sound settings), `pianoRoom.ts` (the shared reverb), `screenPiano.ts` (on-screen keyboard), `computerKeys.ts` (computer keyboard), `micPitch.ts` (microphone), `MicPitchPanel.tsx`, `MidiDevicePanel.tsx`, `PracticePanel.tsx`, `MidiRecorder.tsx`, `PianoLibrary.tsx`, `PianoSongPage.tsx`, `PianoSettings.tsx`, `PianoPause.tsx` and `StaffLoopOverlay.tsx` (the screens of `/midi`), `MySongs.tsx` (the song list on `/tab`). The pure logic has unit tests that use a fake `MIDIAccess` and synthetic sine waves.
In `pnpm dev`, open `/midi?midimock` for a fake device: send input from the console with `window.midiMock.send([0x90, 60, 100])` (`[0xb0, 64, 127]` for the sustain pedal); `window.midiMock.sent` logs what is sent to the output and `unplug()` / `plug()` simulate hot-plugging. `/midi?micmock` feeds a pitch with `window.micMock.tone(440)` without opening the microphone, through the same stability gate. Production builds include neither.

**Limitations**
- **A physical piano connects in Chrome and Firefox (desktop). Safari and every browser on iPhone / iPad do not support Web MIDI, so a piano can't be connected there.** These browsers show an explanation; you can still record and practise with the microphone or the mouse on the on-screen keyboard, and the rest of the site works as usual. Chromium-based browsers such as Edge also have Web MIDI but were not tested.
- The microphone hears one note at a time. Piano chords and strummed guitar are not reliable; harmonics get counted as extra notes. Pitch detection is tested with synthetic waveforms, not a real microphone. The path into the keys and play-along is exercised in development with `?micmock`.
- The page must be served over **HTTPS (or from localhost)**; browsers only expose Web MIDI in secure contexts.
- The first time, the browser asks for permission to access MIDI devices. **Firefox** (108 and later) asks you to install a **site permission add-on** for the site, which is what enables Web MIDI there; per MDN, the prompt appears when MIDI devices are connected, so plug the piano in before clicking Connect. If you deny access, allow MIDI for the site in the browser's site settings and reload.
- The built-in piano has one recorded layer per note. Touch changes its tone with a filter, so a hard note is a brighter copy of the same recording, not a different one, and the highest keys change little. Reverb settings do not affect a connected piano's own sound, the metronome or the guitar and ukulele voices. The sound was checked by measuring rendered audio, not by ear.
- The built-in player doesn't play the sustain pedal of imported files; for recordings the preview lengthens notes held by the pedal instead (the downloaded file keeps CC64).
- Only on/off pedal states are recorded (half-pedal values in between are dropped). Output uses MIDI channel 1 only.
- Output timing relies on timers; in a background tab browsers slow timers down, so playback to the piano can stutter there.
- Left and right hand follow the MIDI file's tracks only when the tracks clearly are the two hands (rules in `trackHands.ts`). For a file with one track, unlabelled files with three or more tracks, recordings and transcriptions, the hands are estimated from the pitch ranges and can be wrong where they cross. A transcription downloaded earlier keeps the hands estimated at that time.
- Dynamics feedback:
  - **Its thresholds (the constants in `dynamics.ts`) were chosen by reasoning and synthetic data, not measured on a real piano.** Every piano turns touch into velocity differently, so "louder than the song" depends on the piano as well as on you; the margin is wide (14 of 127) for that reason.
  - It needs a keyboard that sends velocity. Runs with any note from the on-screen keyboard, the computer keyboard or the microphone show nothing. When every key press has the same velocity, it says the piano does not report touch.
  - It needs at least 12 correct notes, 8 per hand for evenness and hand balance, and 4 bars with 3 notes each to name bars. Below that the part is left out. Wrong notes are not counted.
  - Evenness compares each note with its neighbours, so a crescendo is not uneven, but accents you play on purpose are, unless the file has them too.
  - Only note velocities are read from the file, not volume or expression messages (CC7, CC11). A transcription downloaded and opened again as a .mid cannot be told from other files, so its estimated velocities may be compared.
- Not tested with real hardware: the automated checks use a fake device (unit tests, and a headless Chrome run against `?midimock` that is not in the repo).

## Admin console (`/admin`)

The admin UI is at `https://<site>/admin` and uses **username + password + TOTP two-factor authentication** (spec in `docs/admin-design.md`).
Every `/api/admin/*` endpoint (except setup and login) requires a logged-in session cookie; without one it returns 401.

### Creating the first admin (web setup)

1. Set `ADMIN_TOKEN` (a long random string) in `infra/.env` and start the service.
   To generate one: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
2. Open `/admin`. While the database has no admins, a "set up admin" form appears: enter the setup key (= `ADMIN_TOKEN`), a username, and a password (at least 12 characters).
3. Scan the QR code with an app such as Google Authenticator and enter one 6-digit code to log in.

- Once the first admin exists, the setup API is permanently disabled (returns 409); add further admins in the console's "Admins" tab.
- **`ADMIN_TOKEN` is only a setup key** and cannot be used to call admin APIs (`Authorization: Bearer` is ignored). If unset, setup is disabled.
- At login you can tick "remember this device for 90 days"; afterwards only username and password are needed on that device. It is invalidated by a password change, TOTP reset, account deactivation, or revocation under "My account".
- 5 consecutive wrong passwords or codes lock the account for 15 minutes (doubling for every further 5, up to 24 hours); each IP gets at most 10 login attempts per 15 minutes.
- Sessions expire after 2 hours idle or 12 hours after login. They are stored in the database, so restarting the service does not log anyone out.

### Recovery CLI

For forgotten passwords, lost TOTP devices, or when all admins are locked out (reads `DATABASE_URL`; every action is written to the audit log with actor `cli`):

```bash
# On the VM: sudo docker exec -it yt2-midi-app-1 node server/dist/cli.js <command>
node server/dist/cli.js list-admins
node server/dist/cli.js create-admin <username>    # prompts for a password with a TTY (no echo); without a TTY, generates and prints a 24-char random password once
node server/dist/cli.js reset-password <username>  # same as above, and revokes all sessions and trusted devices
node server/dist/cli.js reset-totp <username>      # re-enroll TOTP at next login, and revokes all sessions and trusted devices
node server/dist/cli.js unlock <username>          # clear failed attempts and lockout
```

### Audit log and live settings

- **Audit log** (`admin_audit`): one entry for every change and every login / logout (who, what, target, before/after values, result).
  Actions by logged-in admins record the IP; **failed logins by unauthenticated users record only the attempted username, not the IP**. Passwords, codes, secrets and tokens are never recorded.
  Kept for `AUDIT_RETENTION_DAYS` days (default 730).
- **Live settings** (`settings`): site name, operator, contact email, terms date, consent version, daily YouTube search cap, cache duration, rate limits, the search query templates (`searchTemplates`, see [Chord-sheet search](#chord-sheet-search-guitar-and-ukulele)), etc. can be edited in the console;
  database values take precedence over env. Settings marked "applies after restart" (cache duration, retention days, per-IP rate limits) need a restart.
  `YOUTUBE_API_KEY`, the database password, and `ADMIN_TOKEN` cannot be viewed or changed from the UI.

### Admin environment variables

| Variable | Description |
|---|---|
| `ADMIN_TOKEN` | Setup key for the first admin; empty = setup disabled |
| `TRUST_PROXY` | Required behind a reverse proxy (see "Abuse protection"). When set, the CSRF check compares `Origin` against `X-Forwarded-Host` |
| `COOKIE_SECURE` | Whether admin cookies get `Secure`, default `true`. Browsers allow Secure cookies on `http://localhost`, so it rarely needs changing; set `false` only when testing over plain http on a non-localhost host |
| `ADMIN_ALLOWED_ORIGINS` | Extra allowed `Origin` values (comma-separated), e.g. Vite's `http://localhost:5173` in development |
| `AUDIT_RETENTION_DAYS` | Audit log retention in days, default 730 |

Mutating requests (POST / PUT / PATCH / DELETE) must carry the site's own `Origin`, and requests with a body must use `Content-Type: application/json`;
otherwise they get 403 `BAD_ORIGIN` / 415 `UNSUPPORTED_MEDIA_TYPE`.

## Database schema changes (migrations)

All schema changes live in `server/migrations/`, one file per change, applied in order automatically at app startup (`server/src/migrate.ts`).

| Rule | Details |
|---|---|
| File name | `NNN_description.sql`, NNN at least 3 digits, e.g. `002_add_video_tags.sql`. An invalid name or duplicate version makes the app refuse to start |
| Applying | Each file runs in its own transaction and rolls back entirely on failure; multiple instances starting at once still apply it only once |
| Record | Table `schema_migrations`: version, file name, content SHA-256, applied at, duration, applied by (`app@host` / `cli@host`) |
| Immutable | If an applied file has been edited (hash differs), the app refuses to start. Schema changes always go in a new, next-numbered file |
| Restrictions | No statements that can't run inside a transaction (e.g. `CREATE INDEX CONCURRENTLY`) |

`001_baseline.sql` is the full schema from before migrations were introduced (all `IF NOT EXISTS`); applying it to an existing database changes nothing and only records it as applied.

Check status (read-only; exit code 2 if any file has been modified):

```bash
node server/dist/cli.js migrations
# production
docker compose exec app node server/dist/cli.js migrations
```

### DDL log

Postgres is configured with `log_statement=ddl`: every `CREATE` / `ALTER` / `DROP`, including ones run directly in psql, is written to `log/postgresql-YYYY-MM.log` in the data directory.
The log lives with the data volume, so it survives container rebuilds. Each line shows the time, user, database, `app=` (`yt2-midi-app` / `yt2-midi-cli` / `psql`) and connection source.

```bash
docker compose exec db sh -c 'cat "$PGDATA"/log/*.log'
```

## Search and ranking

- **50 per page**: for every search, whether the first page or each "load more" (with `pageToken`), the backend returns at most 50 videos. Set by `PAGE_SIZE` in `server/src/youtube.ts`. `search.list` costs 100 units however many results it returns, and `videos.list` costs 1 unit per 50 IDs, so the page size is the API maximum of 50 to get the most videos for the same quota.
- **Default sort (recommended)**: compares the following in order; videos whose creator hides the like count go last within their group:
  1. Clear licensing info (see "License badges")
  2. Has a MIDI link
  3. Likes
  4. Views
- After "load more", the frontend re-sorts the whole list. You can also sort by likes, views, or upload date.

## Search cache (PostgreSQL)

Search results are cached in two layers, **with no separate cache server needed**:

| Layer | Location | Default TTL | Setting |
|---|---|---|---|
| L1 | Process memory (up to 500 entries, least recently used evicted first) | 5 minutes | `MEMORY_CACHE_TTL_MINUTES` |
| L2 | PostgreSQL `search_cache` table | 24 hours fresh, kept up to 30 days | `CACHE_TTL_MINUTES` (max 30 days, per YouTube policy) |

The cache key is the query **as actually sent to YouTube**: the backend appends ` midi` when the keyword has neither "midi" nor "synthesia", so 「卡農」 and 「卡農 midi」 share one entry and cost quota only once.

Lookup order:
1. Check L1; on a miss check L2, and a fresh L2 hit backfills L1.
2. If L2 only has an entry that is past its fresh TTL but younger than 30 days, it is returned immediately (**stale-while-revalidate**) and refreshed in the background.
   The background refresh counts toward the site-wide daily YouTube budget but not toward the user's per-IP new-search limit; if the budget is used up, the stale entry keeps being served. A successful refresh is written to L1, L2 and the `videos` table. Each refresh is logged as a `search` event (`cached = false`, no visitor) so the quota count survives a restart; after a failed refresh the same keyword is not retried for 5 minutes.
3. With no cache entry at all, the first page first tries the **site catalog search** (next section); if it finds enough, the result is returned without calling YouTube.
4. Only if there is no usable entry is YouTube called. The result is written to both L1 and L2.

Other behavior:
- **Coalescing identical concurrent queries**: identical queries arriving at the same time hit YouTube only once.
- **Falls back to YouTube when the database is down**: reading L2 times out after 1.5 seconds, then L2 is skipped and search still works.
- **Automatic cleanup**: entries older than 30 days (and entries from older cache-key versions) are deleted hourly.
- **Hit counting**: L1 hits are counted in memory and added to `search_cache.hit_count` once a minute, so the console's hit total includes them.
- **Size**: one entry is about 35–40 KB of JSON (50 videos per page), compressed automatically by Postgres. Under the default quota there are at most about 100 new entries per day, so the table stays a few MB.

The search API's `cacheSource` field tells where the result came from:

| Value | Meaning | Uses quota |
|---|---|---|
| `memory` | L1 hit | No |
| `database` | L2 hit | No |
| `stale` | Past the fresh TTL but under 30 days old; refreshed in the background | No (the background refresh uses site-wide quota) |
| `shared` | Joined an identical in-flight query | No |
| `catalog` | Site catalog search: videos in this site's `videos` table updated within 30 days | No |
| `null` | Actually called YouTube | Yes |

Cache status and today's quota usage are shown in the console's "Cache" tab, where you can also clear one keyword (all pages) or the whole cache
(`GET / DELETE /api/admin/cache?q=`).

### Site catalog search (saves quota)

Every result fetched from YouTube is stored in the `videos` table. When the search cache has nothing for a keyword (no L1, L2, stale entry or in-flight query), the first page first looks in `videos` for videos whose title contains the keyword. If there are enough, they are returned directly (`cacheSource: "catalog"`) and no YouTube quota is used.

- **Threshold**: after the blocklist is applied, at least 8 videos must be both related and have a MIDI link (`CATALOG_MIN_MIDI` in `server/src/catalog.ts`). Search results open on the "has MIDI link" filter, and 8 videos is about one screen; with fewer, the user would probably press "load more" anyway, so it is better to ask YouTube for 50.
- **Relevance**: the same `relevance.ts` as YouTube results, but `videos` does not store descriptions, so **only the title is matched**, with a stricter bar: at least 3/4 of the query terms must appear in the title (`CATALOG_RELEVANCE`; regular search uses 1/2). Only related videos are returned, at most one page (50), in recommended order. Queries with no terms to match (for example just "piano") skip the catalog.
- **YouTube API policy**: only videos refreshed from YouTube within 30 days (`videos.updated_at`) are used, featured videos included. Catalog results are **not** written back to `videos` or `search_cache`, so using a video in a catalog result never resets its 30-day clock.
- **Load more**: a catalog result's `nextPageToken` is `catalog:youtube`. "Search YouTube for more" then asks YouTube for the first page (normal cache and quota rules), and the frontend appends it, skipping videos already shown.
- **Consistency**: the blocklist, analytics (`cached = true`, not counted as YouTube quota) and the per-user new-search limit are handled as for a cache hit.
- **When the database is unavailable**: a catalog lookup that throws or takes over 1.5 seconds counts as "not enough", and YouTube is called as usual; search never fails because of it.
- **Index**: migration `002_videos_title_search.sql` tries to enable `pg_trgm` and build a GIN index on `lower(title)` so terms of 3+ characters don't need a table scan. Without permission to create the extension it only logs a NOTICE, the migration still succeeds and the catalog search scans the table. Terms shorter than 3 characters (such as the CJK bigram 「卡農」) can't use a trigram index anyway; `videos` only keeps 30 days of data, so the scan is cheap.
- **Known limitations**:
  - Only titles are matched, so a video that names the song only in its description is not found, and Traditional vs Simplified Chinese (告白氣球 vs 告白气球) doesn't match. In those cases the threshold isn't met and YouTube is called.
  - A single-term query (such as 「告白」 or "hello") also counts other songs whose title contains that term as related (「告白」 can return 「告白氣球」 videos). This is deliberate so that common short queries like 「卡農」 or "canon" also save quota; "search YouTube for more" is always available.
  - Catalog results are not refreshed from YouTube in the background; a query goes back to YouTube only once its videos expire from the catalog (30 days without being refreshed by any YouTube search).

## Dashboard (recommended videos on 找曲子)

Before any search, 找曲子 (find songs, `/find`) shows:

| Section | Source |
|---|---|
| 精選 (featured) | Videos added by admins via `/api/admin/featured` |
| 近 7 天熱門 (trending, last 7 days) | Sorted by "opens + 2 × download link clicks" |
| 大家剛剛在看 (recently watched) | Videos opened most recently |
| 大家搜過的 MIDI (MIDI videos others searched) | Videos that appeared in search results with a MIDI link, sorted by likes |

- The dashboard **never exposes anyone's search keywords**, only videos.
- Results are cached on the backend for 60 seconds.
- If the database is not configured or is down, it returns empty lists and the frontend shows only search instructions.

### Managing featured videos

Add (YouTube URL or 11-character video ID, note, sort order; lower numbers first) or remove them in the console's "Featured videos" tab.

If a video is not in the database yet, the backend fetches it from YouTube once when adding, costing 1 unit.

### YouTube data retention

Under the YouTube API Services Developer Policies, data obtained from the API may not be stored for more than 30 days without refreshing. Every 6 hours the backend automatically:
- Deletes videos not refreshed for 30 days (except featured ones).
- Refetches featured videos not refreshed for more than 7 days.
- Removes videos that have been deleted or made private from the featured list.

## Abuse protection and quota safeguards

| Limit | Default | Setting |
|---|---|---|
| `/api` requests per IP | 120 / minute | `RATE_LIMIT_API_PER_MIN` |
| Sign-in starts and returns per IP (optional sign-in) | 20 / 15 minutes each | `RATE_LIMIT_AUTH_PER_15MIN` |
| Searches per IP (including cache hits) | 20 / minute | `RATE_LIMIT_SEARCH_PER_MIN` |
| New searches per IP that **actually reach YouTube** | 10 / hour, 30 / day | `RATE_LIMIT_YOUTUBE_PER_HOUR` / `_PER_DAY` |
| Reports per IP | 5 / hour | `RATE_LIMIT_REPORT_PER_HOUR` |
| Link safety checks per IP | 30 / minute | `RATE_LIMIT_LINK_CHECK_PER_MIN` |
| Short-URL expansions per IP that actually connect (cache hits excluded) | 15 / minute | `RATE_LIMIT_LINK_EXPAND_PER_MIN` |
| **Site-wide** YouTube searches per day (day boundary in Pacific Time) | 90 | `DAILY_YOUTUBE_SEARCH_BUDGET` |

Details:
- **Only real YouTube calls count**: cache hits and coalesced requests don't.
- **Failed calls count only if they reached YouTube**: a YouTube API error (`QUOTA_EXCEEDED`, `API_KEY_INVALID`, `YOUTUBE_<reason>`) counts, because YouTube may still charge quota for it. `YOUTUBE_UNREACHABLE` (network error or timeout) and `INTERNAL` are refunded. The in-memory counter and the startup read-back use the same rule (`countsAgainstQuota` / `QUOTA_COUNTED_SQL` in `server/src/limits.ts`).
- **When the site-wide budget runs out**: songs someone already searched still work; new songs get `DAILY_BUDGET_EXHAUSTED` (503) with how long until it resets.
- **When YouTube reports the quota exhausted**: no further attempts until midnight Pacific Time.
- **Survives restarts**: today's usage is read back from the database at startup.
- **When a limit is exceeded**: returns 429 (or 503) with a `Retry-After` header and a message; the frontend shows the wait time.

> ⚠️ **Single instance only (for now)**: rate-limit and daily-budget counters, the L1 search cache and in-flight request coalescing all live in **a single process's memory**. With multiple instances, each counts separately, so the effective limits and the daily budget become the setting × the number of instances.
> Horizontal scaling would first require moving these counters to shared storage such as PostgreSQL or Redis.
> The site-wide daily budget is read back from the database at startup, so restarts don't reset it.
>
> ⚠️ **Always set `TRUST_PROXY` behind a reverse proxy**. With Nginx, Caddy or Cloudflare in front and no setting, everyone looks like the same IP and gets rate-limited together.
> It can be `true` (trust all proxies), a number (trust that many hops), or a list of IPs/CIDRs. Leave it empty when serving directly, otherwise users can spoof `X-Forwarded-For`.
>
> For a public launch, adding Cloudflare (WAF, Bot Fight Mode, or Turnstile challenges during incidents) is recommended. That needs your own Cloudflare account, so it isn't built into the code.

## Content-Security-Policy (`server/src/csp.ts`)

The backend sends a Content-Security-Policy with every frontend file. Pages run only the site's own scripts and the YouTube player API, and load from or connect to only the hosts on the list.

- **Using a new external host in the frontend** means adding it to `csp.ts`. The Vite dev server sends the same list, so a missing host already fails in development and in the e2e tests. Only scripts are looser there, because Vite injects inline ones.
- **The service worker and the web manifest** are limited to the site's own files (`worker-src`, `manifest-src`).
- **Inline scripts** in `web/index.html` are allowed by hash, computed from the built file when the server starts. Do not add `unsafe-inline` to `script-src`.
- **A reverse proxy** in front of the site must not replace the header. Other sites cannot show this one in a frame (`frame-ancestors 'none'`).
- **Limits**: inline styles are allowed. The policy cannot stop a browser extension, or a compromised dependency that ships inside the site's own bundle.

## Link safety checks (`server/src/linkSafety.ts`)

Links in video descriptions never open directly. When a user clicks one, the frontend opens a "you are leaving this site" dialog, calls `GET /api/link-check?u=<url>`, and shows the real destination and any warnings; the user leaves only after clicking "Continue". The `link_click` usage event is recorded when "Continue" is clicked.

**1. Static rules** (applied to the final URL)

| Code | Level | Condition |
|---|---|---|
| `executable` | ⛔ danger | Points to an executable (`.exe`, `.msi`, `.apk`, `.bat`, `.scr`, `.dmg` …), including double extensions like `song.mid.exe` |
| `userinfo` | ⛔ danger | URL embeds credentials, e.g. `https://youtube.com@evil.example/` |
| `private-address` | ⛔ danger | Points to a private, loopback or reserved address (including `169.254.169.254`) or `localhost` / `.local` / `.internal` |
| `ip-host` | ⚠️ warn | Uses a public IP directly |
| `punycode` | ⚠️ warn | Domain contains `xn--` (may impersonate another site with look-alike characters) |
| `port` | ⚠️ warn | Port other than 80 / 443 |
| `http` | ℹ️ info | Unencrypted connection |
| `known-host` / `trusted` | ℹ️ info | Common sharing site / openly licensed site |

**2. Short-URL expansion**: only pure redirect services in `SHORTENER_HOSTS` are expanded (bit.ly, tinyurl, t.co, goo.gl …). "Continue" goes to the **checked final URL**, not the original short URL (so the destination can't be swapped after the check).

SSRF protection:
- The server **only connects to short-URL services**. When a redirect target isn't a short-URL service, only the `Location` URL is read; the server does not connect to it.
- Each hop does its own DNS resolution and is rejected if **any** result is a private / loopback / reserved / metadata address (including IPv4 embedded via IPv4-mapped, NAT64 and 6to4).
- Connections are pinned to the just-checked IP (custom `lookup`) to prevent DNS rebinding.
- Only ports 80 / 443, at most 5 hops, 3-second timeout per hop, no cookies, no page content read.
- Expansion happens only on user click; results are cached in memory for 10 minutes; there is a per-IP rate limit; concurrent checks of the same URL connect only once.

**3. Blocklist**: if the original URL, any hop, or the final URL is on the blocklist (`url` or `host`), the result is `verdict: "blocked"` and the frontend offers no "Continue".

`verdict`: `blocked` > `danger` (the button turns red: "Continue anyway") > `warn` > `ok`. If the check fails (e.g. rate-limited), the frontend shows "safety check could not be completed" and lets the user decide.

> ⚠️ This is only a basic check. It does **not** query malicious-URL databases (Google Safe Browsing / Web Risk, etc.; see future plans), and it can't detect malicious files hosted on legitimate sites (e.g. Google Drive).

To add a short-URL service, add its domain to `SHORTENER_HOSTS`; smart-link services (`lnk.to`, `smarturl.it`) are landing pages themselves and should not be added.

Tests: `pnpm --filter ./server test` (covers SSRF protection, redirects, timeouts and static rules).

## Reports and takedowns

- **User reports**: every video and every link has a "Report" button, with four reasons: infringement, broken, inappropriate, other; contact info is optional.
- **Reports never block automatically**: all are reviewed by a human, so reports can't be abused to take down other people's content.
- **Blocklist**: block by `video`, `channel`, `url` (single link) or `host` (whole domain).
  - **Filtered at response time**: search results (including old cached ones), the dashboard and featured videos take effect **immediately**; the browser-side dashboard cache may lag up to 1 more minute.
  - **When only a link is blocked**: the video stays, the link is removed, and MIDI and download badges are recomputed.
  - **Multi-instance sync**: synced from the database every 60 seconds.

Handled in the admin console:
- "Reports" tab: list reports by status (open / blocked / dismissed / all), block or dismiss.
  Default block: the reported link if one was specified, otherwise the whole video; you can also choose a scope (e.g. the whole channel).
- "Blocklist" tab: block directly without a report (e.g. for an emailed takedown notice; value can be a URL), or unblock.

On each new report the backend writes a warn-level log line `[moderation] 收到新的檢舉` ("new report received"), which you can hook alerts to.

## License badges

All badges are **automatically detected claims**. The UI only says "creator states", and **never says "legal" or "licensed"**.

| Badge | Condition |
|---|---|
| Creator states: public domain | Description mentions public domain (or 公有領域) |
| Creator states: CC license | Description mentions Creative Commons, CC BY, CC0 |
| Creator states: free to use | Description mentions free to use, royalty free (or 可自由使用) |
| YouTube marks CC BY | The video is set to a CC license on YouTube. This licenses **the video itself** and doesn't necessarily cover MIDI files in the description |
| Openly licensed site link | A **MIDI link** in the description points to a site in `TRUSTED_HOSTS` (linking only to IMSLP sheet music doesn't count) |

Detection is deliberately narrow: "free download" or "free MIDI" only means free of charge, not a license.

`TRUSTED_HOSTS` only includes sources **whose own licensing statements have been verified**, as of 2026-12-04:

| Site | Included | Reason |
|---|---|---|
| **Mutopia Project** | ✅ Yes | Its legal page states all works are CC BY / CC BY-SA or public domain; the actual license is on each work's page |
| **IMSLP** | ✅ Yes | States it hosts public-domain and openly licensed (CC BY / BY-SA / CC0) works, judged under Canadian copyright law |
| BitMidi | ❌ No | No licensing statement; file origins unknown |
| MuseScore | ❌ No | Could not verify: the site refused access |
| piano-midi.de | ❌ No | Could not verify |

"Openly licensed site" is judged separately from link type: these sites don't necessarily offer MIDI files, so links to them aren't automatically treated as "MIDI links".

Note: **a public-domain piece doesn't mean the MIDI file is public domain**. Whoever arranged or sequenced the MIDI may hold copyright in that file.

## Legal pages (draft)

| Page | Content |
|---|---|
| `/about` | About the site and disclaimer |
| `/terms` | Terms of service: agreement to the YouTube Terms of Service, third-party link disclaimer, audio-to-MIDI user responsibility, report and takedown process |
| `/privacy` | Privacy policy: written to the items required by YouTube API Developer Policy III.A.2, with a button to delete your own anonymous records. It also describes optional sign-in: what an account stores, private sync, retention, export and account deletion |

Related behavior:
- **First search**: a consent dialog asks the user to agree to the site's terms, the YouTube Terms of Service, and the privacy policies of this site and Google. Before agreeing:
  - Recommended videos, thumbnails and the player are not loaded.
  - Search is disabled.
  - No anonymous ID is created on the user's device and no usage is recorded.
  - Legal pages can be read normally.
  - `/transcribe?yt=<id>` (a pasted YouTube link in guitar or ukulele mode, or a shared link in any mode) shows the same terms as a consent step on the page and embeds nothing from YouTube until the user agrees. Agreeing there counts for search too, and the reverse.
- **Footer**: always shows the disclaimer and policy links.
- **On material changes to the terms**: increment `CONSENT_VERSION` and everyone is asked to agree again.

### Sign-in and privacy

Sign-in is optional and off until `PUBLIC_ORIGIN` and a provider are configured (`docs/account-sync-design.md`). The privacy policy and terms already describe it, phrased as "if you sign in":
- **Identity**: OpenID Connect with the `openid` scope only. The site gets a provider subject, never an e-mail, name or picture. No IP address or user agent is stored on accounts or sessions.
- **Private locker**: chord sheets, chord practice records, rhythm-mode scores, guitar and ukulele wait-mode scores, section mastery, 「我的曲子」 (my songs: MIDI bytes and note data, never audio), TAB files and history sync to the account and are readable only by its owner. To act on a rights holder's notice, an admin can look up one account by its exact id and see the titles, sizes and dates of its chord sheets, songs and TAB files, never their content. No sharing, no public URLs, no cross-account deduplication. Without sign-in all of it stays on the device as before.
- **Piano practice**: after sign-in the browser's anonymous players are claimed by the account. Signed in, players are owned by the account (the 20-player cap counts per account); signed out, only the browser's anonymous players are visible.
- **Retention**: account data has no automatic deletion in v1 (there is no e-mail to warn users first); the 365-day practice purge applies only to anonymous players. Daily database backups are kept off the VM for 7 days.
- **User control**: export, and account deletion (`POST /api/account/delete`), which removes the account, its sessions, identities, synced items and practice players in one transaction. 「刪除我的使用紀錄」 (delete my usage records) removes anonymous data only.
- **Copyright**: the terms add the user's confirmation that they may keep what they sync, notice and takedown for synced content through the existing report channel, and closing repeat infringers' accounts.
- **Before launch**: raise the `consentVersion` live setting (env `CONSENT_VERSION`, see [Audit log and live settings](#audit-log-and-live-settings)) so every visitor agrees to the new policy.

Operator information comes from environment variables. **If unset, the pages show "not set" in red; the code never makes anything up:**
- `OPERATOR_NAME`: operator name
- `CONTACT_EMAIL`: contact email
- `GOVERNING_LAW`: governing law
- `LEGAL_EFFECTIVE_DATE`: effective date

> ⚠️ The legal pages are **drafts**; have a lawyer review them before launch. In particular:
> - Safe-harbor requirements for online service providers under Taiwan's Copyright Act.
> - Audio to MIDI: a MIDI transcribed from a copyrighted song may be a reproduction or adaptation of the musical work. Terms section 4 and the notices on `/transcribe` limit it to personal practice and put responsibility on the user. Confirm this wording, and that the tool stays clear of Article 87(1)(7) (providing a program intended for public infringement).
> - Recording a YouTube video's sound for transcription ([Recording a YouTube video](#recording-a-youtube-video)): YouTube Developer Policies III.E.1 (no downloading or storing copies of audiovisual content, nor enabling others to) and III.I (no separating or isolating the audio component) may be read as prohibiting it, which puts the YouTube Data API key at risk. Also check that practice scores keep a key derived from the video ID (and possibly the video title) for up to 365 days, against the 30-day rule in III.E.4. Follow-up: ask YouTube for written approval, and confirm the wording of terms section 4 and the privacy policy.
> - Whether the site's categorization and ranking of YouTube data comply with YouTube Developer Policies III.C.5 (no modifying search results) and III.E.4.h (derived metrics).
> - How link-level takedowns relate to III.I.4 (no removing links in API Data).
> - Reports and the blocklist keep video IDs and links **indefinitely** (to keep takedowns enforced); how this relates to the 30-day rule in III.E.4.
>   Video IDs and links in `events` are cleared after 30 days, keeping only event type and time.
> - Optional sign-in and cloud sync: the terms (section 5, and the user-content takedown and repeat-infringer items in section 7) rely on the hosting-provider safe harbour in Chapter VI-1 of Taiwan's Copyright Act. Have someone who knows Taiwanese copyright law confirm the wording before sign-in is switched on.
> - The **EU User Consent Policy** required by YouTube API Services Terms 9.2 is not yet handled. If the service targets EU users, this needs separate work.

## Public launch checklist

- [ ] `infra/.env`: set `OPERATOR_NAME`, `CONTACT_EMAIL`, `GOVERNING_LAW`, `LEGAL_EFFECTIVE_DATE`.
- [ ] Set up HTTPS on the reverse proxy (Caddy / Nginx / Cloudflare) and set `TRUST_PROXY`.
- [ ] After logging into the console, call `GET /api/admin/whoami` from **another computer** to confirm the server sees the user's real IP. If everyone shows the same IP, e.g. the Docker gateway's `172.x.x.x`, rate limiting will treat everyone as one person.
- [ ] Rotate to a new YouTube API key restricted to YouTube Data API v3 and to the server's IP.
- [ ] Generate a new `ADMIN_TOKEN` (setup key) and database password, then create the first admin at `/admin` and set up TOTP.
- [ ] Have a lawyer review the legal pages.
- [ ] Hook alerts to the `[moderation] 收到新的檢舉` log line so reports are handled within the promised business days.
- [ ] As traffic grows, apply for a quota extension per YouTube policy (requires a public URL for the privacy policy page).

## Usage tracking (PostgreSQL)

When `DATABASE_URL` is set, the backend creates the tables at startup and adds new columns to older tables automatically, with no manual migration.
The database connection timeout is 3 seconds, and it reconnects within about 30 seconds after the database recovers. When the database has problems:
- **`DATABASE_URL` not set**: only tracking stops; search works normally.
- **Set but unreachable**:
  - If the blocklist **has loaded successfully before**: the in-memory copy is used and search works normally.
  - If the blocklist **has never loaded** (e.g. the database was down at startup): cached searches still respond, but **new YouTube searches are refused** (`MODERATION_UNAVAILABLE`) so taken-down content can't reappear.

**How "people" are counted**: on first visit the browser generates an anonymous UUID, stores it in localStorage, and sends it with every request.
One browser counts as one person. What the system records:
- **IP**: not written to the database or logs (logs record only the method and the path without query string); used only in memory for rate limiting.
  Exception: **the admin console records admins' actions and IPs** (audit log and sessions); visitors are unaffected.
- **Personal data**: the only personal data is contact info users **voluntarily enter** in the report form, deleted automatically one year after the report is closed.
- **Retention**: usage records are deleted automatically after `EVENTS_RETENTION_DAYS` days (default 400).
- **Self-service deletion**: users can click "Delete my usage records" on the privacy policy page to delete their records immediately (`POST /api/privacy/delete`). This deletes only **anonymous** data (events and practice players with no account); account data is removed by deleting the account.
Clearing browser data, switching browsers, or using private mode all count as a new visitor.

### All times are UTC

- All time columns are `timestamptz`, and both the database and connection sessions are set to UTC (`-c timezone=UTC` in compose).
- API timestamps are always ISO 8601 UTC, e.g. `2026-12-04T06:31:03.660Z`.
- The frontend uses `Intl` to display them in the browser's time zone.

| Table | Content |
|---|---|
| `visitors` | First and last visit time of each anonymous visitor |
| `events` | `page_view` visits, `search` (keyword, page, result count, MIDI count, cached or not, error code, duration), `video_select` video picks, `link_click` download link clicks |
| `videos` | Videos that appeared in search results: title, likes, views, extracted links |
| `featured_videos` | Featured videos |
| `search_cache` | Search result cache (L2) |
| `reports` | User reports |
| `blocklist` | Blocklist |

### Stats API

The console's "Overview" tab uses `GET /api/admin/stats?days=30&tz=Asia/Taipei` (login required).
`tz` decides how "daily" is split, default UTC; the frontend sends the browser's time zone.

It returns:
- Total visitors, today's visitors, today's searches.
- How many times the YouTube search API was actually called today (Pacific Time, i.e. the day YouTube's quota resets).
- Daily visitors, visits, searches, clicks.
- Top keywords, zero-result keywords, top videos.

### Useful SQL

```sql
-- Daily unique visitors (choose the day-boundary time zone yourself)
SELECT (created_at AT TIME ZONE 'Asia/Taipei')::date AS day, count(DISTINCT visitor_id)
FROM events GROUP BY 1 ORDER BY 1 DESC;

-- Top searches
SELECT lower(query), count(*) FROM events WHERE type = 'search' AND page = 1
GROUP BY 1 ORDER BY 2 DESC LIMIT 20;

-- Most-clicked download sites
SELECT split_part(url, '/', 3) AS host, count(*) FROM events WHERE type = 'link_click'
GROUP BY 1 ORDER BY 2 DESC;
```

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Health check; reports whether the API key and database are configured |
| GET | `/api/search?q=song&pageToken=&page=` | Search MIDI videos, up to 30 per call, in recommended order. Header `X-Visitor-Id` identifies the visitor |
| GET | `/api/search?q=song&instrument=guitar\|ukulele` | Search guitar or ukulele tutorial videos ranked by how easily a chord sheet can be obtained (see [Chord-sheet search](#chord-sheet-search-guitar-and-ukulele)). Without `instrument`, or with `instrument=piano`, it is the MIDI search above, unchanged |
| GET | `/api/videos/:id/chords?instrument=guitar\|ukulele` | Chords from one video's description, fetched live (1 quota unit), never stored. Returns `{videoId, title, channel, text, capo?, key?}` or 404 `NO_CHORDS` |
| GET | `/api/dashboard` | Recommended videos on `/find`: featured, trending, recently watched, MIDI videos others searched |
| POST | `/api/track` | Frontend events: `page_view`, `video_select`, `link_click` |
| GET | `/api/link-check?u=url` | Link safety check: expands short URLs, returns the final URL, warnings and `verdict` |
| GET | `/api/admin/stats?days=30&tz=` | Usage stats 🔒 |
| GET / POST | `/api/admin/featured` | List or add featured videos 🔒 |
| DELETE | `/api/admin/featured/:videoId` | Remove a featured video 🔒 |
| GET / DELETE | `/api/admin/cache?q=` | View cache status and today's quota usage (returns `{cache, quota}`), or clear the search cache 🔒 |
| GET | `/api/admin/whoami` | Client IP as seen by the server, for checking `TRUST_PROXY` 🔒 |
| GET | `/api/config` | Site and operator settings (for legal pages) |
| POST | `/api/reports` | User report |
| POST | `/api/privacy/delete` | User deletes their own anonymous usage records (not account data) |
| POST | `/api/account/claim` | Header `X-Visitor-Id`. Attaches this browser's anonymous practice players to the signed-in account; idempotent. Returns `{practicePlayers}` |
| POST | `/api/account/delete` | Body `{"confirm":"DELETE"}`. Deletes the signed-in account and everything it owns, clears the session cookie; 204. 400 `CONFIRM_REQUIRED` without the confirmation |
| GET | `/api/account/notices` | In-app notices for the signed-in account (takedowns), `{items, unread}` |
| POST | `/api/account/notices/:id/read` | Mark one of your own notices read; 204 |
| GET | `/api/admin/reports?status=open` | Report list 🔒 |
| POST | `/api/admin/reports/:id/resolve` | Resolve (block or dismiss) 🔒 |
| GET / POST | `/api/admin/blocklist` | Blocklist / block directly 🔒 |
| DELETE | `/api/admin/blocklist/:id` | Unblock 🔒 |
| GET / POST | `/api/admin/setup` | Web setup of the first admin (only while no admin exists) |
| POST | `/api/admin/auth/login`, `/api/admin/auth/totp` | Login (password → TOTP) |
| GET / POST | `/api/admin/auth/me`, `logout`, `password`, `devices` | My account, logout, change password, trusted devices 🔒 |
| GET / POST | `/api/admin/users`… | Admin accounts 🔒 |
| GET | `/api/admin/audit` | Audit log 🔒 |
| GET / PUT / DELETE | `/api/admin/settings/:key` | Live settings 🔒 |
| GET | `/api/admin/accounts/:id` | Look up a user account by exact id: metadata of synced chord sheets, songs and TAB files (never content), takedowns, notices 🔒 |
| POST | `/api/admin/accounts/:id/takedown`, `lift`, `close` | Remove items after a rights holder's notice (user gets an in-app notice), lift a removal, close a repeat infringer's account 🔒 |

🔒 = requires an admin console session cookie (`docs/admin-design.md`)

Error codes:
- `YOUTUBE_API_KEY_MISSING` (503): API key not configured.
- `QUOTA_EXCEEDED` (429): daily quota used up.
- `API_KEY_INVALID` (500): invalid API key.
- `YOUTUBE_UNREACHABLE` (502): can't reach YouTube.
- `RATE_LIMITED` / `RATE_LIMITED_NEW_SEARCH` (429): rate limit exceeded.
- `DAILY_BUDGET_EXHAUSTED` (503): site-wide new-search budget for today used up.
- `MODERATION_UNAVAILABLE` (503): blocklist can't be loaded; new searches paused.
- `BAD_INSTRUMENT` (400): `instrument` is not `piano`, `guitar` or `ukulele` (the chords endpoint accepts only `guitar` or `ukulele`).
- `INVALID_VIDEO` (400): the video ID is not 11 characters of `[A-Za-z0-9_-]`.
- `NO_CHORDS` (404): the video's description has no importable chords, or the video does not exist or is blocked.

## Chord-sheet search (guitar and ukulele)

Each instrument has its own search profile in `server/src/searchProfiles.ts`: the query template
and the words that count as already typed, the words ignored when matching the song title, what is
extracted from each description, the ranking, the cache namespace, and whether the site catalog is
used. The route only looks the profile up. Piano keeps today's behaviour exactly: the same query
(`<q> midi`), the same cache keys, the site catalog and the `videos` table. Guitar and ukulele do
not read or write the catalog, which holds MIDI videos.

**Query.** Input with CJK characters gets `<q> 吉他 和弦` / `<q> 烏克麗麗 和弦` (guitar / ukulele,
chords); other input gets `<q> guitar chords` / `<q> ukulele chords`. A word the user already typed
(吉他, guitar, 烏克麗麗, ukulele, uke, 和弦, chords) is not added again. The templates for all three
instruments, including piano's ` midi`, are editable in admin → 「設定」 (settings) → 搜尋查詢範本
(the `searchTemplates` setting, `server/src/searchTemplates.ts`): per instrument and input language,
the ordered words to append with their aliases, plus the words ignored when matching titles. Admins
type plain words; the server builds the regexes. 「試算」 (try it) shows the resulting query without
calling YouTube. The cache key is `v5:<instrument>:<query>|<pageToken>`; piano keys have no
instrument part. While an instrument's template equals the built-in default its queries and keys are
exactly as before; an edited template adds `@<hash>:` after the instrument part, so old results are
not reused. Usage events log the
user's own text, as for piano, plus the instrument (`events.instrument`, migration
`005_events_instrument.sql`): search events record the instrument profile the search used, page views
the site's instrument mode at the time. Rows from before the column are `NULL`, shown as 「未記錄」
(not recorded). The admin overview shows the instrument under each top and zero-result query and
can filter both lists by instrument.

**Sheet tiers** (`server/src/sheetTiers.ts`, `server/src/chordText.ts`), from the description only;
linked pages are never fetched. Chord names are recognised with `parseChord` from `@arpeglow/midi-core/chords`, the same parser the web app uses:

| Tier | Meaning |
|---|---|
| 1 | Chords importable from the description (chords above lyrics, a per-section progression, bar lines or inline `[C]`), not just a "chords used" list |
| 2 | A free chord sheet for this song: a chord site (91pu, Ultimate Guitar, U-FRET…), a PDF, a Drive / Dropbox / Box file, or a teacher's page for the song |
| 3 | A free TAB or Guitar Pro file for this song (Songsterr, gtp.tw, `.gp5`, a link labelled only TAB) |
| 4 | Paid or gated, shown as 「付費」 (paid): Patreon, sheet stores, shops, courses, memberships, e-mail sign-ups, including Japanese wording such as 会員, 購入 and ショップ |
| null | Nothing, or only links behind a URL shortener (reurl.cc, bit.ly…), whose destination is unknown |

Home pages, catalogues, chord books and e-books, and links whose path names a different song are
not counted. Each video in a guitar or ukulele search carries `sheetTier`, `descriptionChords`
(tier 1) and `sheets` (`{url, host, label, kind, tier, paid}`; `kind` is `chords`, `tab`, `pdf`,
`cloud`, `site` or `unknown`). Sheet links go through the static link-safety rules and the
blocklist like MIDI links. Results are ordered relevant first, then tier 1, 2, 3, 4 and none,
keeping YouTube's order within a tier. The rules come from the study in
[`docs/research/chord-sheet-sources`](docs/research/chord-sheet-sources/README.md).

**Chords endpoint.** `GET /api/videos/:id/chords` calls `videos.list` for one ID (1 unit) every
time. Descriptions often hold lyrics, so the text is never cached, stored or logged and no usage
event is written. It shares the search rate limits (per minute, and the per-visitor new-search
limits per hour and day) and stops when the daily budget is used up. The daily budget counts
searches (about 101 units each), so every 100 chord lookups count as one search; this counter
lives in memory only and restarts at zero.

## Link classification rules (`server/src/links.ts`)

| Category | Condition |
|---|---|
| **MIDI** | URL ends in `.mid` / `.midi`; or comes from a MIDI sharing site (musescore, onlinesequencer, bitmidi…); or the same or previous line mentions MIDI |
| **Download** | Comes from a file-sharing or creator platform (Google Drive, MEGA, Dropbox, Patreon, Gumroad…) |
| **Other** | Everything else |

To support a new site, add its domain to `MIDI_HOSTS` or `DOWNLOAD_HOSTS`.

## License

From v3.0.0 on, this project's code is **source-available** under the [Functional Source License, Version 1.1, ALv2 Future License (FSL-1.1-ALv2)](LICENSE); see [NOTICE](NOTICE) for the copyright notice and licensing history. It is not an OSI-approved open-source license.

- You may use, copy, modify and redistribute the code for any purpose **except a Competing Use**: offering it to others in a commercial product or service that substitutes for Arpeglow or offers substantially the same functionality.
- Internal use, non-commercial education and research, and self-hosting for your own use are all permitted.
- Each version also becomes available under the **Apache License 2.0 two years after it is released**.
- When you redistribute the code or a modified version, include `LICENSE` (or a link to it) and keep the copyright notices.
- Code published before the switch (up to and including v2.0.0) remains available under Apache-2.0; v1.0.0 and v1.1.0 also remain available under MIT.
- If you use this project, a credit such as "Based on Arpeglow (formerly yt2MIDI)" with a link to this repository is appreciated. This is a request, not a license requirement.
- Third-party packages are used under their own licenses; `@spotify/basic-pitch` and `@tensorflow/tfjs` are Apache-2.0, so keep their license notices when distributing the bundled frontend. `@coderline/alphatab` is MPL-2.0 and is used unmodified as a dependency; its source is available from its own repository.
- Use of the YouTube Data API is still subject to the [YouTube API Services Terms of Service](https://developers.google.com/youtube/terms/api-services-terms-of-service).
- This license covers only this project's code, not the videos or MIDI files listed on the site.
