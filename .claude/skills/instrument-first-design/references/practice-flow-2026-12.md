# Practice-flow proposal (December 2026)

Based on `develop` at `8f6c5dc`. Status: design accepted and being implemented: groups A, B, C and F are merged into
`develop`; D (TAB page without the piano shell) is in the `feat/tab-practice-stage` PR; G (search) is in progress. Shared with the user as a private artifact
("三種樂器的練習流程"). Use it as the worked example of this skill; update the status line when
parts are built.

## Problems found in the code

- Guitar/ukulele nav has 「練習」 (`/chords`, `ChordHubPage`) **and** 「TAB 練習」 (`/tab`), while the
  hub also has a TAB section: two entries for one thing. 「練習紀錄」 is not in the nav.
- Chord play: the 「聽我彈（麥克風）」 `ListenPanel` sits below the transport buttons.
- TAB: `MicPitchPanel` sits at the very bottom of the song card, after the whole piano-derived
  `MidiPreview`; the game needs one more click (「跟彈練習」) after loading.
- Ukulele is the guitar flow with different diagrams; high-G/low-G can only be set in the TAB
  page (`UkuleleStringsToggle`) or the tuner, never before chord play.
- Piano `/midi`: 「開啟檔案／彈奏」 tabs plus a collapsed 「換一首曲子或自己彈」; MIDI and mic setup
  live in the 彈奏 tab; wait/rhythm is a small radio in `PracticePanel`.

Each step in the artifact is marked 這次 (this round) or 之後 (later). Later: 2-chord starter
song (the 〈小星星〉 demo uses C, F, G), strum practice row, sing-along mode, centred strum row and
lyrics, chord-count / TAB-tuning labels, weakest-section results, piano "slow down" hints.

## Proposed flows (skeleton: home → entry → pick → prepare → practice → results)

**Guitar** — entry: one 「練習」 with two equal cards, 和弦跟彈 and TAB 指彈, plus a mixed
"recently practised" list. Prepare card before Play: acoustic/electric (electric: amp or
interface) → explanation + button → browser permission → play string 6 (level light + pitch
check, one tap to tuner overlay) → headphones hint; afterwards collapses to
「🎤 聽得到 · 已調音 · 重新檢查」. Denied → 「只看不判定」. Practice: small mic light at top; TAB
opens straight into light trail + fretboard. Results: on-time/early/late, weakest changes.

**Ukulele** — home: 「拿起烏克麗麗，邊彈邊唱」, a 2-chord first song. Entry: chords + strumming
big, strum patterns as their own row, TAB as a smaller card. Prepare: string 4 high-G/low-G
first (default high-G), quick tune **every** session (string 1), "sing along?" → mic judging off
or rhythm-only, lyrics enlarged. Practice: big 4-string diagrams, strum row centred. Results in
beginner wording. Baritone (DGBE) not supported — state it, don't ask size.

**Piano** — nav unchanged. `/midi` drops the two tabs; picking a song opens a per-song start
screen with two big buttons 學（等待） and 考（節奏）, hands, speed, remembered per song. Input
chooser only on first Start: detected MIDI → "connected, press a key"; else mic (explain +
permission + key test) or screen/computer keys (trial); Safari/iOS → no Web MIDI notice. Then a
status light. Suggest slowing down / wait mode after repeated errors.

## Nav

| Instrument | Now | Proposed |
|---|---|---|
| Guitar | 練習 · TAB 練習 · 找譜 · 調音器 · 介紹 | 練習（和弦／TAB）· 找譜 · 調音器 · 紀錄 · 介紹 |
| Ukulele | same as guitar | same nav; hub content centred on chords and strumming |
| Piano | 練習 · 練習紀錄 · 取得曲子 ▾ · 介紹 | unchanged |

## Implementation groups

- A — shared prepare card for strings + persistent status light; wire to chord play first;
  includes ukulele string-4 choice and every-session tune reminder, and the "again" /
  "slow down" buttons after a run (`ListenPanel`, new component, `tuner/`). Phase 1.
- B — string nav and hub (`App.tsx`, `ChordHubPage`, `ChordHome`). Phase 1.
- C — piano start screen and first-Start input chooser (`MidiPreviewPage`, `PracticePanel`,
  `MidiDevicePanel`), Safari/iOS notice, input status light. Phase 1.
- D — TAB page without the piano shell, uses A with the pitch pipeline; ukulele tuning moves
  into the prepare card; "again" / "slow down" buttons (`TabPracticePage`, `MidiPreview`).
  Phase 2, after A.
- E — docs with each group: privacy policy, intro, CHANGELOG.

Later candidates (not this round): everything marked 之後 above, plus chord-set unlocks,
baritone ukulele, auto-detect high/low G with the tuner.

## Decisions (2026-12-18, the user accepted the proposals)

1. Ukulele TAB is a small card, not side by side with chord play.
2. The prepare card shows in full once, then one line; ukulele tune reminder each session,
   guitar only when out of tune.
3. Piano screen/computer keys: practise yes, scores no, marked as a trial.
