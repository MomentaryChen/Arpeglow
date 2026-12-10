# Research: can the browser microphone tell which chord a guitar or ukulele player strums?

Status: research prototype, not shipped code. Nothing here is imported by `web/` or `mobile/`.

## Question

The chord practice mode (guitar and ukulele: follow a chord sheet, change on the beat, strum) has no
MIDI input. The only signal is the browser microphone, and the site today detects one pitch at a time
(`web/src/transcribe/micPitch.ts`, YIN in `packages/midi-core/src/pitchInput.ts`).

Can we tell, in real time, whether the player strummed the **expected** chord (C vs Am vs F vs G), and
whether they changed chord **on time**? The first version of the practice screen ships without scoring;
this document decides whether and how scoring comes later.

## Short answer

| Feedback | Verdict on synthetic audio | Trust it in the product? |
|---|---|---|
| "You strummed" + **on time / late** (onset vs beat) | Single strums: onset found 100% in quiet conditions, but 9–14% missed with a loud chord still ringing, background music, or the held-out timbre; timing error a few ms. Sequences: late changes caught 98–100% | **Yes, after a per-device latency calibration.** Most of the real-world error will be audio input latency, which this study cannot measure. |
| **Chord matched / not matched** for clearly different chords (C vs Am, G vs Em, F vs Dm, Am vs F) | Guitar: about 95% of correct chords accepted; on these four pairs 4 of 400 wrong strums accepted (1%). Ukulele: about 96% accepted, 0 of 320 (95% upper bound under 1%) | **Yes, as a soft hint** ("sounds like the right chord" / "doesn't sound like Am"), only with headphones or the backing track muted, and only after the real-recording check below. |
| Chords that differ by one note on guitar (E/E7, A/A7, D/D7, G/G7, D/Dm, E/Em) | Guitar false accept 18–50% in one direction (40 strums per chord) | **No.** Treat these as the same chord for feedback. |
| "One string is wrong" (a finger not pressed, a muted string) | Guitar: still accepted 71% / 91% of the time. Ukulele: 13% / 68% | **No** on guitar. Ukulele "missing finger" could be a later experiment. |
| A **score** (percent of chords right) | Changes at 160 BPM are accepted only 78–81% of the time, so a correct player loses 20% | **Not yet.** A score only after the real-world validation passes. |
| With the backing track playing through the speaker | At -6 dB the guitar verifier accepts a wrong chord 85% of the time | **Never** score with the backing track on the speaker (echo cancellation is off in `micPitch.ts`). |

These numbers are an **upper bound**: the audio is synthesized, the strings are clean physical models,
and real guitars, phone microphones and rooms will be worse. Recommendation in [Recommendation](#recommendation).

## Approaches surveyed

Verification of a **known expected chord** is much easier than open chord recognition: we only need to
decide "is this the expected chord, or one of the few chords the player is likely to confuse it with?"

| Approach | What it is | Fit | License / size |
|---|---|---|---|
| Chroma (pitch-class profile) + binary chord templates | Fold the spectrum into 12 pitch classes, cosine against chord templates | Simple, but the 3rd and 5th harmonics of each string leak into other pitch classes (C's 3rd harmonic is G, E's is B), so C looks like Cmaj7 | Own code, a few KB |
| Harmonic-aware / NNLS chroma (Mauch & Dixon 2010, "Chordino") | Explain the log-frequency spectrum as non-negative sums of note templates with harmonics, then fold | Removes most harmonic leakage | Own code, a few KB (the Chordino Vamp plugin itself is GPL; we only reimplemented the idea) |
| **NNLS note activations vs exact voicings** | Same NNLS, but compare the note vector with the voicing the chart asks for (x32010 for C), not a pitch-class set | Uses everything we know: instrument, tuning, voicing. Best of the three here | Own code, a few KB |
| basic-pitch (already shipped, `web/public/models/basic-pitch/`) | CNN, note posteriors from 2 s windows at 22.05 kHz | Excellent note posteriors on our clips, but a fixed 2 s input and heavy compute | Apache-2.0; model 0.9 MB, needs tfjs (already in the web bundle) |
| Strum onsets: spectral flux (log, SuperFlux-style max filter), adaptive median threshold | Standard onset detector | Good fit for strums | Own code |
| Meyda | JS audio features (chroma, spectral flux, RMS) | Usable, but its chroma is plain FFT-bin folding, no harmonic handling; we would still need our own matching | MIT, 556 kB unpacked |
| Essentia.js | WASM port of Essentia: HPCP chroma, chord detection, onsets | Technically strong | **AGPL-3.0, 10 MB**: cannot ship under FSL-1.1-ALv2 |
| aubio / aubiojs | Onsets and pitch | Fine algorithms | aubio is **GPL-3.0** (aubiojs declares no license): avoid |
| pitchfinder | Monophonic pitch | Not polyphonic | GPL-3.0 |
| pitchy | Monophonic pitch (McLeod) | Not polyphonic | MIT |

Licenses and sizes are from `npm view <pkg> license dist.unpackedSize` (December 2026).

## Method

### Data: synthesized strums

No recordings were available. `src/synth.ts` and `src/render.ts` synthesize strums at 48 kHz:

- **Strings:** extended Karplus–Strong with an all-pass fractional delay (pitch exact to the cent),
  noise excitation low-passed by velocity, a pick-position comb, per-string decay. A second, held-out
  engine is additive with string inharmonicity (stiff steel string) and frequency-dependent decay. It was
  never used for tuning.
- **Instruments and voicings** (`src/instruments.ts`): guitar E2–E4 standard tuning with C x32010,
  G 320003, Am x02210, F 133211 and the small F xx3211 (accepted as F), D xx0232, Dm xx0231, Em 022000,
  E 022100, A x02220, E7 020100, A7 x02020, D7 xx0212, G7 320001, C7 x32310, Bm x24432, Fmaj7 xx3210.
  Ukulele re-entrant GCEA with C 0003, G 0232, Am 2000, F 2010, Dm 2210, Em 0432, D 2220, A 2100,
  E7 1202, A7 0100, G7 0212, C7 0001.
- **Strums:** down strums low to high, up strums over the top four strings (25%), inter-string gap
  5–30 ms, velocity 0.4–1 with ±30% per string, whole-instrument detune ±20 cents plus 10 cents (std)
  per string.
- **Body and room:** body resonances (different per timbre), small Schroeder reverb (0–30% wet), pink
  room noise at 15–30 dB SNR, and a 4th-order microphone high-pass at 120 Hz.
- **Conditions** (all test-only except "realistic"): clean; realistic; noisy (8 dB SNR); phone mic
  (250 Hz high-pass, which removes the fundamentals of the four low guitar strings, 15 dB SNR, more
  reverb); detuned (±30 c global, 20 c per string); soft strum (velocity 0.15–0.35); nylon timbre;
  held-out additive timbre; previous chord still ringing (a different chord strummed 250 ms earlier and
  not damped); background music (a piano-like other chord at -6 dB).
- **Mistakes:** one finger not pressed (each fretted string set to open in turn, e.g. C x02010), one
  sounding string muted (dead thud), and no strum at all (room noise only).
- **Sequences:** 16-beat progressions (C G Am F, G Em C D, Am F C G; ukulele C G Am F, F Dm C G,
  C Am F G) at 80, 120 and 160 BPM, one strum per beat, chord change every 2 beats, earlier strums keep
  ringing. The simulated player jitters by 20 ms (std), is late by 80–250 ms on 25% of changes, strums the
  old chord again on 12% and a wrong chord on 5%.

**Real recordings.** I looked for labelled guitar or ukulele chord recordings that are CC0 or public
domain. I found:

- single unlabelled CC0 clips, on
  [Freesound "Acoustic Guitar Chords"](https://freesound.org/people/eqavox/sounds/683953) (download needs
  an account) and [OpenGameArt](https://opengameart.org/node/16326);
- [IDMT-SMT-Guitar](https://zenodo.org/record/7544110), which is CC BY-NC-ND 4.0;
- [IDMT-SMT-Chords](https://zenodo.org/record/7544213), whose license I did not confirm as CC0. It is
  MIDI-rendered anyway.

None is usable as a labelled test set under the rules for this study, so **no real recordings were
used**. This is the
biggest limit of the study; see [Real-world validation](#real-world-validation).

### Analysis

`src/dsp.ts`, `src/chords.ts`, all plain TypeScript with no dependencies:

1. **Frames:** Hann window, FFT 8192 at 48 kHz (170 ms), hop 1024. Spectral peaks between 60 Hz and
   1.6 kHz, with parabolic interpolation; magnitudes are square-rooted.
2. **Tuning:** weighted circular mean of peak deviations from the equal-tempered grid, estimated from
   the same window (no prior knowledge of the player's tuning).
3. **Semitone spectrum** from the peaks, then **NNLS** (multiplicative updates, 80 iterations) against
   a dictionary of note templates (16 harmonics, amplitude 0.85^(h-1)) covering the instrument's range.
4. **Three verifiers**, each giving a similarity per candidate:
   - `chroma-peaks`: peaks folded to 12 pitch classes, cosine against an 84-chord vocabulary
     (12 roots x major, minor, 7, maj7, m7, sus2, sus4).
   - `chroma-nnls`: NNLS activations folded to pitch classes, same vocabulary.
   - `notes-nnls`: NNLS activations compared with the exact voicing of every library chord.
5. **Score** = similarity(expected) - best similarity of any other candidate, and the window is rejected
   outright if similarity(expected) is below a floor (2nd percentile of correct strums in training).
   Accept when the score passes a threshold.
6. **Onsets:** log spectral flux with a 3-bin max filter on the previous frame (FFT 1024, hop 256,
   5.3 ms), threshold = 10 + 1.6 x median of the last 24 frames, one frame of look-ahead, 130 ms
   refractory so the six strings of a strum give one onset.

The decision window starts at the onset; "latency" below is the time from the first string struck to the
end of the window.

### Train / test split

Analysis parameters (FFT size, frequency ceiling, peak compression, harmonic decay) were chosen by
`src/grid.ts` on **train seeds** of the realistic condition only (AUC at 300 ms). The onset parameters
were chosen by `src/onsetGrid.ts` on separate seeds of the realistic, soft, noisy and ringing
conditions. Chord thresholds were fitted on train seeds (Youden's J, realistic condition only) and
frozen. Every number below is on **test seeds**. For chord verification, every condition other than
"realistic" was never seen during tuning. For onsets, soft, noisy and ringing were seen, with different
seeds.

## Results

Full tables: [`results/eval-output.md`](results/eval-output.md); raw numbers: `results/results.json`.
8 renders per chord and condition (guitar 17 voicings = 136 clips, ukulele 12 = 96 clips per condition),
plus 40 per chord for the confusable-pair table.

### Accuracy against time after the strum (notes-nnls, realistic)

TPR = expected chord played and accepted. FPR = any other library chord played and accepted.

| Instrument | 100 ms | 150 ms | 200 ms | 300 ms | 500 ms |
|---|---|---|---|---|---|
| guitar TPR / FPR | 90.4% / 27.6% | 90.4% / 8.9% | 95.6% / 6.0% | 94.9% / 2.3% | 95.6% / 1.5% |
| ukulele TPR / FPR | 88.5% / 7.4% | 97.9% / 1.8% | 96.9% / 0.3% | 95.8% / 0.0% | 93.8% / 0.0% |

Before about 150 ms not every string has been struck (a slow strum takes 150 ms) and the 170 ms frame
still holds sound from before the strum. **About 300 ms after the strum is the earliest a chord verdict is
worth showing.**

### Method comparison (realistic, 300 ms)

| Instrument | Method | AUC | TPR | FPR, all wrong chords | FPR, confusable pairs |
|---|---|---|---|---|---|
| guitar | chroma-peaks | 0.962 | 90.4% | 8.5% | 30.8% |
| guitar | chroma-nnls | 0.990 | 92.6% | 2.7% | 17.0% |
| guitar | **notes-nnls** | **0.993** | **94.9%** | **2.3%** | **12.5%** |
| ukulele | chroma-peaks | 0.998 | 99.0% | 2.5% | 16.7% |
| ukulele | chroma-nnls | 1.000 | 97.9% | 0.1% | 0.7% |
| ukulele | **notes-nnls** | **1.000** | **95.8%** | **0.0%** | **0.0%** |

Plain chroma is not good enough: harmonics make C look like Cmaj7 and E7 look like Emaj7. Removing
harmonics (NNLS) and comparing against the exact voicing both help.

### Confusable pairs (notes-nnls, 300 ms, realistic, 40 fresh strums per chord)

"Accept X when Y played" is the false accept count in that direction. When the count is 0 the bracket
gives the 95% upper bound (rule of three). The F rows have 80 strums because both F shapes are played.

| Instrument | X | Y | Accept X when Y played | Accept Y when X played | AUC (X / Y) |
|---|---|---|---|---|---|
| guitar | C | Am | 0/40 (<8%) | 0/40 (<8%) | 1.00 / 1.00 |
| guitar | G | Em | 1/40 | 1/40 | 0.97 / 1.00 |
| guitar | F | Dm | 0/40 (<8%) | 0/80 (<4%) | 1.00 / 1.00 |
| guitar | Am | F | 0/80 (<4%) | 2/40 | 1.00 / 1.00 |
| guitar | Am | Fmaj7 | 1/40 | 9/40 | 1.00 / 0.93 |
| guitar | C | C7 | 3/40 | 0/40 (<8%) | 1.00 / 1.00 |
| guitar | D | Dm | 8/40 | 1/40 | 1.00 / 1.00 |
| guitar | E | Em | 7/40 | 7/40 | 1.00 / 1.00 |
| guitar | G | G7 | 13/40 | 10/40 | 0.93 / 0.98 |
| guitar | E | E7 | 19/40 | 3/40 | 0.95 / 0.87 |
| guitar | A | A7 | 20/40 | 2/40 | 1.00 / 1.00 |
| guitar | D | D7 | 19/40 | 0/40 (<8%) | 1.00 / 1.00 |
| ukulele | C | Am | 0/40 (<8%) | 0/40 (<8%) | 1.00 / 1.00 |
| ukulele | Am | F | 0/40 (<8%) | 0/40 (<8%) | 1.00 / 1.00 |
| ukulele | F | Dm | 0/40 (<8%) | 0/40 (<8%) | 1.00 / 1.00 |
| ukulele | G | Em | 0/40 (<8%) | 0/40 (<8%) | 1.00 / 1.00 |
| ukulele | C | C7 | 1/40 | 0/40 (<8%) | 1.00 / 1.00 |
| ukulele | G | G7 | 0/40 (<8%) | 0/40 (<8%) | 1.00 / 1.00 |

Pooled over C/Am, G/Em, F/Dm and Am/F in both directions: guitar 4 of 400 wrong strums accepted (1%),
ukulele 0 of 320. The chords beginners mix up because the shapes look alike are easy to tell apart.

On guitar, chords that differ by **one note on one string** are not reliable at a single global
threshold. The worst case is a triad expected and its 7th chord played (E/E7, A/A7, D/D7): about half
are accepted, because the 7th chord contains the whole triad. The AUC is often still near 1.0, so a
**per-pair threshold** could separate some of them on synthetic audio. That is worth trying on real
recordings, but don't build on it yet.

### Robustness (notes-nnls, 300 ms, thresholds from the realistic train set)

| Condition | Guitar TPR / FPR | Ukulele TPR / FPR |
|---|---|---|
| clean | 97.8% / 1.8% | 96.9% / 0.0% |
| realistic | 94.9% / 2.3% | 95.8% / 0.0% |
| noisy, SNR 8 dB | 91.9% / 2.7% | 93.8% / 0.0% |
| phone mic, 250 Hz high-pass | 87.5% / 3.2% | 95.8% / 0.0% |
| detuned strings, 20 c per string | 91.9% / 2.7% | 92.7% / 0.0% |
| soft strum | 94.9% / 2.4% | 95.8% / 0.0% |
| nylon timbre | 96.3% / 1.6% | n/a |
| held-out additive timbre | 100% / 0.3% | 99.0% / 0.0% |
| **previous chord still ringing (250 ms earlier, undamped)** | **58.8% / 7.4%** | **53.1% / 1.2%** |
| **background music, other chord at -6 dB** | **39.7% / 8.8%** | **19.8% / 2.8%** |

Noise, detuning, soft playing, a phone-like high-pass and an unseen timbre cost a few points. Two things
break it: **another harmonic source in the room** and **a loud, undamped previous chord**. The ringing
case is the worst case (any chord, loud, only 250 ms earlier); in the sequence test below, where the
previous chord has had a whole beat to decay, correct changes are accepted far more often. Subtracting
the pre-onset spectrum ("only new energy") made things worse (see the sequence table), so it is not
recommended.

### Backing track leaking into the microphone

`micPitch.ts` turns echo cancellation off. If the practice screen plays a backing track that contains
the expected chord through the speaker:

| Backing level vs strum | Guitar: wrong chord accepted | Ukulele: wrong chord accepted |
|---|---|---|
| -20 dB | 1.6% | 0% |
| -12 dB | 19.8% | 3.3% |
| -6 dB | 85.2% | 23.6% |

A backing track on the speaker makes the verifier say "matched" no matter what the player does.
Chord feedback needs headphones, the backing track muted while listening, or a working echo canceller
(which then has to be tested, since echo cancellation also damages music).

### Mistakes inside a chord (notes-nnls, 300 ms)

| Mistake | Guitar: still accepted as the intended chord | Ukulele |
|---|---|---|
| One finger not pressed (string rings open) | 71% | 13% |
| One string muted | 91% | 68% |
| No strum, room noise only | 1.6% | 0% |

The guitar verifier cannot hear a single wrong string (C played as x02010 is accepted every time).
The ukulele has only four strings, so one open string changes a quarter of the chord and is caught
87% of the time; a muted string mostly is not.

### Strum onsets and timing

Ground truth is the moment the first string is struck. Error = detected - truth.

| Condition | Guitar: missed / mean abs error / P95 | Ukulele: missed / mean abs error / P95 |
|---|---|---|
| realistic | 0 of 64 / 1.3 ms / 1.3 ms | 0 of 48 / 2.1 ms / 6.7 ms |
| noisy, SNR 8 dB | 0 / 1.5 ms / 4.0 ms | 0 / 1.3 ms / 1.3 ms |
| soft strum | 0 / 1.4 ms / 1.3 ms | 0 / 1.7 ms / 6.7 ms |
| previous chord ringing | 9 / 3.2 ms / 14.7 ms | 0 / 1.3 ms / 1.3 ms |
| background music | 8 / 4.5 ms / 30.7 ms | 5 / 4.7 ms / 25.3 ms |
| held-out additive timbre (slower attack) | 6 / 2.3 ms / 4.0 ms | 0 / 1.3 ms / 1.3 ms |

So 9–14% of single strums are missed when a loud chord is still ringing, music is playing, or the attack
is less sharp. There were almost no double triggers within a strum (1 in about 1,000), and no false onsets
on stationary room noise. Speech, taps on the guitar body and TV sound were not tested. The detector fires on the first
loud string, which is about 30–40 ms **before** the strum's centre; a rhythm grader must decide which
one counts as "the strum" (we recommend the first string, i.e. what the detector reports). The onset is
confirmed about 15 ms after it happens.

Synthetic attacks are perfectly sharp and the synthetic clock is perfect, so these errors are
unrealistically small. In the browser, **input latency** (rough figures, not measured here: tens of ms on
desktop, often 50–150 ms or more on Android, far more over Bluetooth) dominates and varies per device; it cannot be measured here. Any
"on time / late" verdict needs a per-device calibration step (strum along with a click for a few bars and
store the average offset), the same way rhythm games do it.

### Changing chord on the beat (sequence test, notes-nnls)

| Instrument | Tempo | Onset found | Timing verdict right | Late changes caught | Correct change accepted | Wrong / unchanged chord caught |
|---|---|---|---|---|---|---|
| guitar | 80 BPM | 100% | 100% | 100% | 97.5% | 100% |
| guitar | 120 BPM | 99.2% | 99.7% | 97.8% | 86.0% | 97.1% |
| guitar | 160 BPM | 97.7% | 99.7% | 100% | 77.9% | 100% |
| ukulele | 80 BPM | 100% | 100% | 100% | 98.8% | 100% |
| ukulele | 120 BPM | 100% | 100% | 100% | 94.1% | 100% |
| ukulele | 160 BPM | 100% | 100% | 100% | 81.3% | 100% |

"Late" means more than 80 ms after the beat. About 160 changes and 30 wrong or unchanged strums per row.
Forgetting to change chord, or strumming a different song chord, is caught almost every time. The weak
point is the other side: at fast tempos the previous chord is still loud and the window before the next
strum is short, so **a correct change is wrongly flagged 14–22% of the time at 120–160 BPM**. Missing a
change is caught; a correct change is sometimes doubted. With "only new energy" subtraction the correct
changes drop further (70–88% accepted), so plain windows are better.

### CPU cost

Measured in Node 22 on this machine (single thread, warmed up, median). Exact figures are in
`results/eval-output.md`.

| Stage | Cost | Rate | Share of one desktop core |
|---|---|---|---|
| FFT 8192 + peak picking | 0.36–0.49 ms per frame | 47 frames/s if run continuously | 1.7–2.3% |
| Onset flux (FFT 1024) | 0.04–0.05 ms per frame | 188 frames/s | 0.8–1.0% |
| Decision (NNLS + all templates) | 0.10–0.12 ms per strum | ~2 strums/s | < 0.1% |
| **Total** | | | **2.5–3.3%** (the committed run: 3.3%) |

(One run on the same machine while other jobs were running measured 6.6%; treat 2.5–7% as the desktop
range.)

A mid-range phone runs this kind of JavaScript about 3–5x slower than a desktop core (an estimate, not
measured), so running everything continuously would take roughly 8–35% of one phone core. The large FFT
is only needed for the few frames after each onset (about 8 frames per strum), so the real budget is
mostly the onset detector: **roughly 3–10% of one phone core**. That fits in an AudioWorklet or a worker next to the existing rAF loop.

**basic-pitch** (the model the site already ships): its input is a fixed 2 s window at 22.05 kHz. In
Node on the tfjs **wasm** backend it takes **155 ms per window**; on the plain-JS **cpu** backend (what
`tfjs-lite.ts` falls back to without WebGL) **3.7 s per window**. On a phone, expect roughly 0.5–1 s per
inference on wasm (WebGL not measured here; `tfjs-lite.ts` bundles webgl with a cpu fallback, not wasm). Its note posteriors were excellent on our clips
(`src/benchBasicPitch.ts`, 6 clips per chord, strum at the right edge of the window, 300 ms after the
strum): AUC 0.999 guitar / 1.000 ukulele, and it separated E from E7 (AUC 1.00) where NNLS could not, but
G vs G7 was still only 0.89. One inference per strum is possible on a desktop, borderline on a phone, and
it would need the wasm backend added to the bundle. It is the upgrade path if the cheap verifier is not
good enough on real recordings, not the first choice.

## Limits

- **Synthetic audio only.** Karplus–Strong strings are cleaner and more harmonic than real ones; real
  guitars have body noise, fret buzz, sympathetic strings, pick noise and uneven strums. Every accuracy
  number here is an upper bound. The held-out timbre scoring *better* than the tuning timbre shows the
  synthetic task is easy, not that real guitars will be fine.
- **Microphones.** Phone and laptop microphones, automatic gain, noise suppression and Bluetooth headsets
  were simulated only as a high-pass filter and noise. `micPitch.ts` already asks for echo cancellation,
  noise suppression and auto gain to be off (`ideal: false`); some browsers ignore that.
- **Other sound in the room** (backing track on a speaker, a teacher playing along, a TV) breaks chord
  verification. Not solvable by thresholds.
- **Ringing chords.** Real players damp strings when they change shape; our sequences never damp, which is
  pessimistic for open strings that are re-fretted and realistic for open strings that stay open.
- **Sample sizes.** The pair table uses 40 strums per chord. The condition and near-miss tables use 8
  per chord, so treat their per-chord rates as coarse.
- **Input latency** is per device and not modelled.
- **Input level.** The onset threshold (`delta: 10` on log spectral flux) is an absolute constant, and
  input level was varied only through strum velocity. Real microphone gain varies a lot, so the
  threshold needs re-tuning or level normalisation on real recordings.
- **Strumming patterns** with muted "chucks", palm muting, fingerpicking and arpeggios were not tested. A
  chuck will trigger an onset and fail the chord check; the grader must ignore strums the chart does not ask
  for, or the pattern must be known.

## Recommendation

1. **Version one (no scoring) is the right call.** Ship the chord sheet and metronome as planned.
2. **Next: strum timing, with calibration.** Detect strums with the spectral-flux detector (a few percent of a
   phone core) and show "on time / early / late" against the beat, after a one-time "strum with the click"
   calibration. This is the most trustworthy signal we have.
3. **Then: a soft chord hint, not a grade.** Use `notes-nnls` (NNLS notes vs the expected voicing) with
   the decision **300 ms after the strum** (budget: 300 ms window + less than 5 ms compute + display),
   and show it only as a hint: "sounds like the chord" or "doesn't sound like Am yet". Rules:
   - only when headphones are in use or the backing track is muted (or proven quiet at the mic);
   - treat chords that differ by one note on guitar (E/E7, G/G7, D/Dm, E/Em, A/A7, D/D7) as the same;
     per-pair thresholds are the thing to try once real recordings exist;
   - no per-string feedback on guitar;
   - at tempos above about 100 BPM, judge only strums with at least 300 ms before the next one, or only
     the first strum of each chord.
   - when unsure (score near the threshold), say nothing. A missing hint costs less than a wrong "no".
4. **A score** (percent of chords right) only if the real-world validation below meets its targets.
5. **No new dependencies are needed** for steps 2 and 3 (all plain TypeScript, a few KB). Do not ship
   Essentia.js (AGPL) or aubio (GPL). basic-pitch stays the fallback if real recordings show the cheap
   verifier is not good enough.

## Real-world validation

Before any scoring, record real players and rerun this evaluation on the recordings:

- **Players and instruments:** at least 10 guitar players (steel and nylon, from beginners to
  intermediate) and 6 ukulele players, each on their own instrument.
- **Devices and rooms:** each player records on their own phone (Android and iOS where Safari supports
  `getUserMedia`) and a laptop; at least one quiet room and one noisy room.
- **Script:** a 2-minute session per device: each library chord strummed 4 times with a click at 80 BPM; one
  progression (C G Am F) at 80 and 120 BPM; then the same with deliberate mistakes on cue (wrong chord,
  no change, a finger lifted, late changes); one take with the backing track on the speaker.
- **Labels:** the cue sheet gives the intended chord and beat. Hand-check onsets on a 10% sample.
- **Pass criteria for showing a chord hint:** at least 90% of correct chords accepted and no more than 5%
  of wrong chords accepted on the C/Am, G/Em, F/Dm and Am/F pairs, on 80% of devices.
- **Pass criteria for timing feedback:** after calibration, onset error P95 under 40 ms on 80% of devices.
- **License:** ask participants to release the recordings under CC0 so they can live in the repo as a
  regression set.

## Reproduce

```sh
cd docs/research/chord-listening
node --experimental-strip-types src/demo.ts          # one strum per chord, top candidates per method
node --experimental-strip-types src/grid.ts          # parameter search on train seeds (about 2 min)
node --experimental-strip-types src/onsetGrid.ts     # onset parameter search
node --experimental-strip-types src/eval.ts > results/eval-output.md   # all tables (about 10 min)
npm install && node --experimental-strip-types src/benchBasicPitch.ts  # basic-pitch speed and accuracy
```

Node 22.6 or newer (type stripping). `src/demo.ts --wav <dir>` writes the synthesized strums as WAV files.
The prototype has its own `package.json`; only `benchBasicPitch.ts` needs `npm install` (basic-pitch and
tfjs, dev-only). Everything is seeded and reproducible.
