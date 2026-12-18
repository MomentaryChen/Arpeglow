# Note threshold evaluation

Measures how accurately the transcription post-processing (`toNotes` in `web/src/transcribe/postprocess.ts`) recovers
known notes for different `NoteParams`, so presets are chosen by accuracy rather than by note count.
It was written to pick the defaults for recording a YouTube video's sound (`/transcribe?yt=…`,
`CAPTURE_THRESHOLDS` in `web/src/transcribe/sourcePresets.ts`).

## What it does

1. **Render** (`render.ts`, `scores.ts`): six generated piano scores (about 35–58 s each, 141–392 notes) are rendered with
   the Salamander piano samples the site already ships (`web/public/samples/piano`, CC BY 3.0). Every score is generated
   in code; the only borrowed material is the figuration of Bach's Prelude in C, BWV 846 (public domain). Styles: pop
   ballad (broken-chord left hand, melody doubled in octaves in the chorus), up-tempo pop (syncopated chords, 16th
   fills), fast 16th-note runs at 120 BPM (about 125 ms per note), dense four-voice chords with octave bass, a soft
   nocturne (pp–mp, triplet ornaments) and the BWV 846 pattern. Velocity sets both the gain and a low-pass, so soft notes
   are darker as well as quieter.
   Each score is rendered under five conditions:

   | condition | sustain pedal | reverb (RT60, wet energy) | level (RMS) | slow level swell | codec |
   |---|---|---|---|---|---|
   | `dry` | no | none | −20 dBFS | none | none |
   | `pedal` | yes | none | −20 dBFS | none | none |
   | `pedal_reverb` | yes | 1.2 s, 30% | −20 dBFS | none | none |
   | `yt` | yes | 1.2 s, 30% | −18 dBFS | ±4 dB | opus 128 kbps round trip |
   | `yt_hard` | yes | 2.2 s, 50% | −30 dBFS | ±8 dB | opus 96 kbps round trip |

   Pedal changes once per bar (or half bar); a note held into a pedal keeps sounding until the pedal is released.
   The output is 22050 Hz mono, as the model receives it, plus the ground truth (pitch, onset, sounding offset).
2. **Infer**: runs the same Basic Pitch model the site serves (`web/public/models/basic-pitch`) once per clip on the
   tfjs CPU backend in Node, through the package's `evaluateModel`, and caches the frame and onset activations.
   The streaming capture path cuts the same windows (`streamWindows.ts`), so its activations are identical.
3. **Sweep**: runs the app's real `toNotes` for every grid point (onset threshold 0.30–0.70 in 0.05 steps, frame
   threshold 0.20–0.40, minimum note length 40–120 ms; melodia off and harmonic filter off, as in the piano preset)
   and scores the notes like `mir_eval.transcription`: pitch exact, onset within ±50 ms, maximum bipartite matching.
   It reports precision, recall and F1 per clip and the macro average per condition, plus an onset+offset variant
   (offset within max(50 ms, 20% of the note's length)). It also prints the median onset error of matched notes
   (an alignment check) and how much the note count grows when the thresholds are lowered.

The selection rule, fixed before looking at the numbers: highest macro onset F1 over the capture-like conditions
(`yt`, `yt_hard`), taking a point inside the plateau rather than the single best grid point, and checking the
per-clip regressions against the current default.

## Rerun

```sh
cd web
pnpm exec tsx scripts/note-eval/noteEval.ts render <dir>   # about 30 s
pnpm exec tsx scripts/note-eval/noteEval.ts infer <dir>    # about 3 min per clip on the CPU backend
pnpm exec tsx scripts/note-eval/noteEval.ts sweep <dir>    # about 40 s
```

`<dir>` defaults to `arpeglow-note-eval` in the system temp folder. The rendered audio and activations (about
200 MB for 30 clips) stay there; do not commit them. Inference can run in several processes:
`SHARD=0/6 … SHARD=5/6 pnpm exec tsx scripts/note-eval/noteEval.ts infer <dir>` (each process skips clips that are
already done). Set `PICK="onset 0.65 frame 0.30 min 60"` on `sweep` to print the per-clip table for a given grid point.
Needs `ffmpeg` (with libopus) on `PATH`.

## Results (December 2026)

30 clips, 225 grid points. Median onset error of matched notes is 0.4–3.0 ms in every condition, so the renders and
the ground truth line up.

Macro onset F1 (precision / recall) per condition:

| condition | current default (onset 0.70, frame 0.30, min 120 ms) | chosen for capture (onset 0.65, frame 0.30, min 60 ms) |
|---|---|---|
| `dry` | 0.902 (0.943 / 0.874) | 0.902 (0.898 / 0.914) |
| `pedal` | 0.890 (0.952 / 0.842) | 0.897 (0.911 / 0.889) |
| `pedal_reverb` | 0.848 (0.945 / 0.779) | 0.870 (0.920 / 0.831) |
| `yt` | 0.842 (0.944 / 0.769) | 0.866 (0.920 / 0.824) |
| `yt_hard` | 0.780 (0.939 / 0.681) | 0.814 (0.904 / 0.750) |
| capture-like (`yt` + `yt_hard`) | 0.811 | 0.840 |

Onset+offset F1 over the capture-like conditions: 0.203 → 0.196. Offsets barely move with these thresholds; they are
low for every setting because the truth uses the pedal-extended sounding length while the model ends a note when its
decay fades below the frame threshold (median about 0.5 s early with pedal). On `dry`, onset+offset F1 is 0.451 for
both settings.

Other points from the sweep (macro onset F1, capture-like conditions):

| params | capture-like | `dry` |
|---|---|---|
| onset 0.70, frame 0.30, min 120 (current default) | 0.811 | 0.902 |
| onset 0.70, frame 0.30, min 60 | 0.827 | 0.900 |
| onset 0.65, frame 0.30, min 120 | 0.823 | 0.905 |
| **onset 0.65, frame 0.30, min 60 (chosen)** | **0.840** | **0.902** |
| onset 0.65, frame 0.30, min 40 (best grid point) | 0.846 | 0.898 |
| onset 0.60, frame 0.30, min 60 | 0.840 | 0.897 |
| onset 0.60, frame 0.25, min 40 (best on `yt_hard` alone) | 0.843 | 0.869 |
| onset 0.50, frame 0.30, min 60 | 0.776 | 0.859 |

- The gain comes mostly from fast passages and pedal/reverb: `fast_runs` goes from 0.688 to 0.751 (`yt`) and from
  0.574 to 0.665 (`yt_hard`), `pop_upbeat` / `yt_hard` from 0.749 to 0.806. At 120 ms many 16th notes are dropped once
  reverb blurs their onsets.
- The largest per-clip loss on capture-like clips is `soft_nocturne` / `yt_hard`, 0.944 → 0.928; on `dry` the soft
  nocturne drops from 0.966 to 0.903 (more extra notes). Lowering further (onset 0.60) makes these losses larger.
- 40 ms and 30 ms give the same notes (both round to 3 frames) and score 0.006 higher than 60 ms on the capture-like
  set but lower on `dry`; 60 ms sits inside the plateau, away from the edge of the grid.
- Onset 0.5 adds many more notes but scores **below** the current default (0.776). On the capture-like clips,
  lowering the onset threshold from 0.7 to 0.5 adds 29–38% notes, 0.5 + 60 ms adds 44–56% and 0.4 + 60 ms adds
  102–116%; on the real 4:15 cover that prompted this the growth was 45%, 66% and 137%, so these clips are somewhat
  easier than that recording but show the same trend.

**Separate observation (not shipped):** the chosen point is no worse than the current default on `dry` and better
with pedal and reverb, so the upload (piano) preset may also benefit from onset 0.65 / 60 ms on real recordings. The
earlier measurement that set the piano preset (see the main README) found the 120 ms minimum hurt a 16th-note clip.
The upload defaults are unchanged here.

## What this does not represent

- Only one piano (Salamander, single velocity layer, pitch-shifted by up to one semitone) and a synthetic reverb;
  real covers use other pianos, microphones, mastering and room sound.
- The scores are generated, not performed: timing is exact, and there is no rubato, half-pedalling or voicing nuance.
- No vocals, drums or other instruments; guitar and "other" sources were not measured. The capture thresholds are
  applied to them too because they only correct for recording conditions, not for the instrument.
- No YouTube loudness normalization or the browser's tab-capture processing beyond one opus round trip.
- Offset accuracy depends on the ground-truth convention for the pedal (see above), so onset F1 is the deciding metric.
