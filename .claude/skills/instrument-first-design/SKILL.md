---
name: instrument-first-design
description: Design web/app UX for this repo from each instrument's point of view (piano, guitar, ukulele, and any instrument added later) instead of reusing the piano layout. Use whenever designing or redesigning a page, entry flow, navigation, practice screen, onboarding, microphone/MIDI input setup, or results screen in web/ or mobile/, when adding a new instrument profile, or when the user says 設計、流程、練習模式、進入流程、不直覺、導覽、從樂器角度.
---

# Instrument-first design

Arpeglow serves several instruments (`packages/midi-core/src/instrumentProfiles.ts`). Most pages
were first built for piano (MIDI, waterfall, `MidiPreview`). Users have found the guitar and
ukulele flows unintuitive because they are piano screens with a different chord diagram.
Design every flow per instrument, then check the instruments side by side.

The research behind this skill (December 2026, about 20 practice apps) is in
[references/research.md](references/research.md). The practice-flow proposal it produced is in
[references/practice-flow-2026-12.md](references/practice-flow-2026-12.md). Read both before
designing a practice-related flow.

## Process

1. **Read the current code on `origin/develop`**, not the local checkout (it is often on an old
   branch). Map what each instrument sees today: nav (`web/src/App.tsx`), home
   (`Home.tsx` / `ChordHome.tsx`), hub, song picker, practice screen, where input (mic / MIDI)
   is set up, results, and practice log.
2. **Research first if the area is new.** Look at how dedicated apps for *that* instrument do it
   (see the app list in `references/research.md`). Run one research agent per instrument in
   parallel; ask for onboarding order, input-setup timing, navigation grouping, practice screen,
   results, and cited URLs.
3. **Consult the advisor** (when the session has the `advisor` tool) with the code map and
   research before writing the design.
4. **Write one flow per instrument** with the same skeleton so they can be compared:
   home → practice entry → pick a song → **prepare (before Start)** → practice → results.
   Add a before/after nav table.
5. **Side-by-side check (blocking).** Put the sections for two instruments next to each other.
   If they differ only in the instrument's name, the design is not done.
6. **Separate this round from later candidates.** New features found in research (courses,
   unlock-by-chord-set, sing-along mode…) go to a "later candidates" list unless the user asks
   for them.
7. **Mark every step "this round" or "later"**, and make sure each "this round" item is owned
   by an implementation group (one agent / worktree / PR to `develop` per group). The user
   dispatches agents from that table.
8. Deliver as a private artifact page in Chinese when the session has an artifact tool
   (otherwise a Markdown file in the scratchpad), ending with 2–3 questions only the user can
   decide.

## Rules the user stated (2026-12-18)

- Design from each instrument's point of view; do not keep the piano layout just because it
  exists.
- Guitar/ukulele chord practice and TAB practice both belong under **練習** (practice).
- For guitar the microphone is the main input, so its setup must be seen **early**, not at the
  bottom of a page.
- Research how existing apps and sites for that instrument work **before** designing the entry
  flow, so the result is easy to pick up.

## Defaults derived from research

These came from the December 2026 research. The user's decisions override them; record a
decision here when the user makes one.

Decided by the user on 2026-12-18:

- Ukulele TAB is secondary: a smaller card in the practice hub, not equal to chord play.
- The prepare card shows in full the first time, then collapses to one status line. Ukulele
  reminds to tune every session; guitar only when it hears the strings out of tune.
- Piano screen / computer keys can be used to practise but do not count toward scores; they are
  labelled as a trial.

- **Input is ready at the moment of Start.** Not in a first-run wizard and not at the bottom of
  the page: when the user picks a song and presses Start, a short "prepare" card comes first.
  After it passes once, it collapses to a small always-visible status light that reopens it.
- **Explain, then ask for permission.** A one-line "we need to hear your instrument; sound is
  analysed only on this device" before the browser prompt. Never open the mic on page load.
- **Always a fallback.** Mic denied or missing → "只看不判定" (follow along without judging).
  No MIDI → mic or on-screen/computer keys marked as a trial. Safari/iOS has no Web MIDI: say so
  up front.
- **One "practice" entry per instrument.** Material types (chord sheets, TAB, MIDI songs) are
  choices inside practice, not separate top-level nav items.
- **Learn, then test.** Wait mode (learn) and rhythm mode (scored) are the two big choices on a
  song's start screen, not a small radio inside a panel.
- **Results tell you what to do next.** Weakest section / chord change, "slow this part down",
  "again"; recorded in the practice log.
- **Remember per song and per device.** Hands, speed, tuning, input choice, calibration.

## Instrument lenses

| | Piano | Guitar | Ukulele |
|---|---|---|---|
| Main material | MIDI songs, hands | Chords **and** TAB, equal weight | Chords + strumming first; TAB is a smaller card, not side by side (decided 2026-12-18) |
| Input | MIDI (auto-detect, "press a key to confirm"), mic, screen keys | Mic only (acoustic) / amp or interface (electric) | Mic only; nylon strings, quieter |
| Prepare step | First Start only: pick input | Acoustic/electric → mic → play string 6 (level + pitch) → tuner shortcut → headphones | String 4 high-G / low-G → mic → play string 1 → **quick tune every session** → "sing along?" |
| Practice screen focus | Waterfall / staff, hands, wait vs rhythm | Current + next chord, strum, judge badge; TAB highway + fretboard | Big 4-string diagrams, strum row centred, lyrics |
| Results wording | Section mastery, accuracy | On-time / early / late, weak changes | Plain words for beginners and kids |
| Pitfalls | Too many device questions first; forcing MIDI | Mic hidden or late; electric guitar without amp; TAB and chords split | Treating it as a small guitar; singing confusing the mic; baritone (DGBE) chords |

When adding a new instrument, add a column here and a section in `references/research.md`
before designing its pages.

## Repo constraints a design must respect

- **Mic privacy.** Mic opens only after the user presses a button in practice; the privacy
  policy (`web/src/components/Legal.tsx`, sections 2 and localStorage) must be updated whenever
  a flow or a stored setting changes.
- **Check the mic code before promising anything about it.** As of `8f6c5dc`: chord play uses
  onset detection (`chords/listenMic.ts` via `practiceListen.ts`); TAB and piano practice
  (`transcribe/PracticePanel.tsx`) use pitch (`transcribe/micPitch.ts`) and, in rhythm mode,
  also open `listenMic` for onsets; latency calibration is shared (`yt2midi.chordLatency`).
  Grep the imports again before designing; a redesign should unify the prepare UI and
  permission flow, not rewrite the analysis.
- **Keep URLs.** `/tab`, `/chords/play`, `/chords/edit`, `/midi`, `/practice` are shared and
  bookmarked; `modeGate.ts` relies on `NOTES_ONLY_PATHS` / `CHORDS_ONLY_PATHS` in `App.tsx`.
- **Local tests are headless** (Playwright, Android emulator `-no-window`); use pnpm.
- Docs and PRs in English (see the `english-docs-and-prs` skill); UI text stays Chinese.
