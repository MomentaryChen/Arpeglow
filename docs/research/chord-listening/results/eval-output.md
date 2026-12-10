## Verification accuracy, realistic condition (test seeds)

TPR = expected chord played and accepted. FPR = a different library chord played and accepted. Threshold fitted on train seeds (Youden J); "TPR @ FPR 5%" uses the train threshold that allowed 5% FPR.

| Instrument | Method | Latency | AUC | TPR | FPR (all wrong chords) | FPR (confusable pairs) | TPR @ FPR 5% (test FPR) |
|---|---|---|---|---|---|---|---|
| guitar | chroma-peaks | 100 ms | 0.848 | 68.4% | 16.0% | 39.3% | 34.6% (5.8%) |
| guitar | chroma-peaks | 150 ms | 0.907 | 87.5% | 20.6% | 52.7% | 52.9% (5.8%) |
| guitar | chroma-peaks | 200 ms | 0.948 | 89.0% | 11.4% | 37.9% | 66.9% (4.9%) |
| guitar | chroma-peaks | 300 ms | 0.962 | 90.4% | 8.5% | 30.8% | 79.4% (5.4%) |
| guitar | chroma-peaks | 500 ms | 0.964 | 94.9% | 10.6% | 42.4% | 80.9% (5.1%) |
| guitar | chroma-nnls | 100 ms | 0.872 | 73.5% | 17.5% | 48.7% | 39.7% (3.7%) |
| guitar | chroma-nnls | 150 ms | 0.955 | 85.3% | 8.4% | 37.9% | 73.5% (4.1%) |
| guitar | chroma-nnls | 200 ms | 0.979 | 94.9% | 7.5% | 37.9% | 92.6% (4.9%) |
| guitar | chroma-nnls | 300 ms | 0.990 | 92.6% | 2.7% | 17.0% | 96.3% (5.4%) |
| guitar | chroma-nnls | 500 ms | 0.993 | 92.6% | 2.5% | 16.5% | 99.3% (5.6%) |
| guitar | notes-nnls | 100 ms | 0.897 | 90.4% | 27.6% | 59.4% | 52.9% (3.6%) |
| guitar | notes-nnls | 150 ms | 0.959 | 90.4% | 8.9% | 33.9% | 82.4% (4.4%) |
| guitar | notes-nnls | 200 ms | 0.988 | 95.6% | 6.0% | 29.5% | 94.9% (4.4%) |
| guitar | notes-nnls | 300 ms | 0.993 | 94.9% | 2.3% | 12.5% | 96.3% (4.9%) |
| guitar | notes-nnls | 500 ms | 0.995 | 95.6% | 1.5% | 9.4% | 96.3% (5.1%) |
| ukulele | chroma-peaks | 100 ms | 0.921 | 85.4% | 20.9% | 58.3% | 62.5% (4.3%) |
| ukulele | chroma-peaks | 150 ms | 0.988 | 95.8% | 6.9% | 36.8% | 92.7% (6.2%) |
| ukulele | chroma-peaks | 200 ms | 0.997 | 97.9% | 2.9% | 19.4% | 100.0% (5.6%) |
| ukulele | chroma-peaks | 300 ms | 0.998 | 99.0% | 2.5% | 16.7% | 100.0% (5.6%) |
| ukulele | chroma-peaks | 500 ms | 0.998 | 99.0% | 2.4% | 16.7% | 100.0% (5.6%) |
| ukulele | chroma-nnls | 100 ms | 0.963 | 93.8% | 11.8% | 54.2% | 82.3% (5.2%) |
| ukulele | chroma-nnls | 150 ms | 0.999 | 100.0% | 1.7% | 11.1% | 100.0% (6.1%) |
| ukulele | chroma-nnls | 200 ms | 1.000 | 96.9% | 0.2% | 1.4% | 100.0% (5.5%) |
| ukulele | chroma-nnls | 300 ms | 1.000 | 97.9% | 0.1% | 0.7% | 100.0% (5.4%) |
| ukulele | chroma-nnls | 500 ms | 1.000 | 97.9% | 0.1% | 0.7% | 100.0% (5.4%) |
| ukulele | notes-nnls | 100 ms | 0.971 | 88.5% | 7.4% | 34.0% | 83.3% (4.8%) |
| ukulele | notes-nnls | 150 ms | 0.999 | 97.9% | 1.8% | 11.1% | 100.0% (6.8%) |
| ukulele | notes-nnls | 200 ms | 1.000 | 96.9% | 0.3% | 2.1% | 100.0% (5.1%) |
| ukulele | notes-nnls | 300 ms | 1.000 | 95.8% | 0.0% | 0.0% | 100.0% (5.2%) |
| ukulele | notes-nnls | 500 ms | 1.000 | 93.8% | 0.0% | 0.0% | 100.0% (4.9%) |

## Confusable pairs (notes-nnls, 300 ms, realistic, 40 fresh test renders per chord)

"Accept X when Y played" is the false-positive rate for that direction, with counts; 95% upper bound by the rule of three when the count is 0. AUC separates X-played from Y-played clips scored as X.

| Instrument | X | Y | TPR(X) | accept X when Y played | AUC X vs Y | TPR(Y) | accept Y when X played | AUC Y vs X |
|---|---|---|---|---|---|---|---|---|
| guitar | C | Am | 100.0% | 0/40 (<8%) | 1.000 | 100.0% | 0/40 (<8%) | 1.000 |
| guitar | G | Em | 95.0% | 1/40 (3%) | 0.969 | 100.0% | 1/40 (3%) | 0.998 |
| guitar | F | Dm | 100.0% | 0/40 (<8%) | 1.000 | 100.0% | 0/80 (<4%) | 1.000 |
| guitar | Am | F | 100.0% | 0/80 (<4%) | 1.000 | 100.0% | 2/40 (5%) | 1.000 |
| guitar | C | Fmaj7 | 100.0% | 0/40 (<8%) | 1.000 | 92.5% | 0/40 (<8%) | 1.000 |
| guitar | Am | Fmaj7 | 100.0% | 1/40 (3%) | 0.999 | 92.5% | 9/40 (23%) | 0.931 |
| guitar | E | E7 | 100.0% | 19/40 (48%) | 0.947 | 77.5% | 3/40 (8%) | 0.865 |
| guitar | A | A7 | 100.0% | 20/40 (50%) | 0.996 | 97.5% | 2/40 (5%) | 0.998 |
| guitar | G | G7 | 95.0% | 13/40 (33%) | 0.930 | 97.5% | 10/40 (25%) | 0.980 |
| guitar | C | C7 | 100.0% | 3/40 (8%) | 1.000 | 100.0% | 0/40 (<8%) | 1.000 |
| guitar | D | D7 | 100.0% | 19/40 (48%) | 0.999 | 100.0% | 0/40 (<8%) | 1.000 |
| guitar | D | Dm | 100.0% | 8/40 (20%) | 1.000 | 100.0% | 1/40 (3%) | 1.000 |
| guitar | E | Em | 100.0% | 7/40 (18%) | 0.999 | 100.0% | 7/40 (18%) | 0.995 |
| ukulele | C | Am | 100.0% | 0/40 (<8%) | 1.000 | 95.0% | 0/40 (<8%) | 1.000 |
| ukulele | Am | F | 95.0% | 0/40 (<8%) | 1.000 | 97.5% | 0/40 (<8%) | 1.000 |
| ukulele | F | Dm | 97.5% | 0/40 (<8%) | 0.999 | 97.5% | 0/40 (<8%) | 0.999 |
| ukulele | G | Em | 100.0% | 0/40 (<8%) | 1.000 | 100.0% | 0/40 (<8%) | 1.000 |
| ukulele | C | C7 | 100.0% | 1/40 (3%) | 1.000 | 92.5% | 0/40 (<8%) | 1.000 |
| ukulele | A | A7 | 100.0% | 0/40 (<8%) | 1.000 | 97.5% | 0/40 (<8%) | 0.983 |
| ukulele | G | G7 | 100.0% | 0/40 (<8%) | 1.000 | 100.0% | 0/40 (<8%) | 1.000 |
| ukulele | D | Dm | 97.5% | 0/40 (<8%) | 0.998 | 97.5% | 0/40 (<8%) | 1.000 |
| ukulele | A | Am | 100.0% | 0/40 (<8%) | 1.000 | 95.0% | 0/40 (<8%) | 1.000 |

## Robustness by condition (300 ms, Youden threshold from realistic train seeds)

| Instrument | Condition | chroma-peaks TPR / FPR | chroma-nnls TPR / FPR | notes-nnls TPR / FPR |
|---|---|---|---|---|
| guitar | clean | 97.1% / 7.5% | 94.9% / 2.3% | 97.8% / 1.8% |
| guitar | realistic | 90.4% / 8.5% | 92.6% / 2.7% | 94.9% / 2.3% |
| guitar | noisy (SNR 8 dB) | 79.4% / 7.1% | 86.8% / 2.5% | 91.9% / 2.7% |
| guitar | phone mic (HP 250 Hz, SNR 15) | 81.6% / 9.0% | 88.2% / 3.1% | 87.5% / 3.2% |
| guitar | detuned strings (20 c std) | 85.3% / 8.4% | 87.5% / 3.1% | 91.9% / 2.7% |
| guitar | soft strum | 93.4% / 8.2% | 94.1% / 2.7% | 94.9% / 2.4% |
| guitar | nylon timbre (guitar) | 97.1% / 8.0% | 94.9% / 2.4% | 96.3% / 1.6% |
| guitar | held-out timbre (additive, inharmonic) | 100.0% / 5.3% | 100.0% / 0.6% | 100.0% / 0.3% |
| guitar | previous chord still ringing | 51.5% / 11.1% | 38.2% / 4.3% | 58.8% / 7.4% |
| guitar | background music at -6 dB | 43.4% / 14.0% | 19.1% / 5.5% | 39.7% / 8.8% |
| ukulele | clean | 96.9% / 3.7% | 97.9% / 0.1% | 96.9% / 0.0% |
| ukulele | realistic | 99.0% / 2.5% | 97.9% / 0.1% | 95.8% / 0.0% |
| ukulele | noisy (SNR 8 dB) | 94.8% / 2.3% | 95.8% / 0.1% | 93.8% / 0.0% |
| ukulele | phone mic (HP 250 Hz, SNR 15) | 94.8% / 2.1% | 94.8% / 0.1% | 95.8% / 0.0% |
| ukulele | detuned strings (20 c std) | 84.4% / 0.9% | 85.4% / 0.0% | 92.7% / 0.0% |
| ukulele | soft strum | 99.0% / 1.8% | 97.9% / 0.2% | 95.8% / 0.0% |
| ukulele | held-out timbre (additive, inharmonic) | 100.0% / 3.8% | 100.0% / 0.3% | 99.0% / 0.0% |
| ukulele | previous chord still ringing | 40.6% / 1.5% | 41.7% / 1.1% | 53.1% / 1.2% |
| ukulele | background music at -6 dB | 19.8% / 2.7% | 15.6% / 2.2% | 19.8% / 2.8% |

## Near misses (notes-nnls, 300 ms): how often the intended chord is still accepted

Lower is better: these are mistakes the player should hear about.

| Instrument | Variant | Accepted as intended chord | Worst variants (accept rate) |
|---|---|---|---|
| guitar | one finger not pressed (string rings open) | 71.3% | C x02010 (100.0%), Am x00210 (100.0%), F 033211 (100.0%), Em 002000 (100.0%) |
| guitar | one string muted (dead thud) | 91.2% | C x32010 (100.0%), F 133211 (100.0%), D xx0232 (100.0%), E 022100 (100.0%) |
| guitar | no strum (room noise only), any chord | 1.6% |  |
| ukulele | one finger not pressed (string rings open) | 12.5% | Em 0402 (100.0%), C 0000 (50.0%), F 0010 (50.0%), E7 1200 (50.0%) |
| ukulele | one string muted (dead thud) | 67.7% | C 0003 (87.5%), Em 0432 (87.5%), E7 1202 (87.5%), D 2220 (75.0%) |
| ukulele | no strum (room noise only), any chord | 0.0% |  |

## Backing track that plays the expected chord leaks into the mic (notes-nnls, 300 ms)

The practice screen may play a backing track. Here a piano-like voicing of the EXPECTED chord sounds from a speaker at the given level relative to the strum, while the player strums the expected chord (should accept) or a different library chord (should reject).

| Instrument | Backing level | Expected chord played: accepted | Different chord played: accepted (false accept) |
|---|---|---|---|
| guitar | -20 dB | 95.8% (n=48) | 1.6% (n=254) |
| guitar | -12 dB | 100.0% (n=48) | 19.8% (n=227) |
| guitar | -6 dB | 97.9% (n=48) | 85.2% (n=237) |
| ukulele | -20 dB | 100.0% (n=36) | 0.0% (n=138) |
| ukulele | -12 dB | 100.0% (n=36) | 3.3% (n=151) |
| ukulele | -6 dB | 100.0% (n=36) | 23.6% (n=123) |

## Strum onset detection

Ground truth = first string struck. Error = detected - truth. A detection counts if it falls in [-50, +150] ms of the truth; extra = further detections inside the same strum (double triggers).

| Instrument | Condition | Clips | Missed | Extra | Bias (ms) | Std (ms) | Mean abs err (ms) | P95 abs err (ms) | Err vs strum centre, mean (ms) | Decision delay median (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| guitar | clean | 64 | 0 | 0 | -6.7 | 0.0 | 6.7 | 6.7 | -31.0 | 9.3 |
| guitar | realistic | 64 | 0 | 0 | -1.3 | 0.0 | 1.3 | 1.3 | -34.9 | 14.7 |
| guitar | noisy (SNR 8 dB) | 64 | 0 | 0 | -1.0 | 1.3 | 1.5 | 4.0 | -36.3 | 14.7 |
| guitar | soft strum | 64 | 0 | 1 | -1.4 | 0.7 | 1.4 | 1.3 | -41.7 | 14.7 |
| guitar | phone mic (HP 250 Hz, SNR 15) | 64 | 0 | 0 | -1.3 | 0.0 | 1.3 | 1.3 | -36.6 | 14.7 |
| guitar | previous chord still ringing | 64 | 9 | 0 | 1.2 | 5.9 | 3.2 | 14.7 | -32.0 | 14.7 |
| guitar | background music at -6 dB | 64 | 8 | 0 | 2.2 | 9.9 | 4.5 | 30.7 | -30.7 | 14.7 |
| guitar | held-out timbre (additive, inharmonic) | 64 | 6 | 0 | 0.0 | 3.8 | 2.3 | 4.0 | -31.9 | 14.7 |
| ukulele | clean | 48 | 0 | 0 | -6.7 | 0.0 | 6.7 | 6.7 | -24.2 | 9.3 |
| ukulele | realistic | 48 | 0 | 0 | -2.1 | 1.9 | 2.1 | 6.7 | -29.0 | 14.7 |
| ukulele | noisy (SNR 8 dB) | 48 | 0 | 0 | -1.3 | 0.0 | 1.3 | 1.3 | -26.3 | 14.7 |
| ukulele | soft strum | 48 | 0 | 0 | -1.7 | 1.3 | 1.7 | 6.7 | -35.0 | 14.7 |
| ukulele | phone mic (HP 250 Hz, SNR 15) | 48 | 0 | 0 | -1.3 | 0.0 | 1.3 | 1.3 | -26.3 | 14.7 |
| ukulele | previous chord still ringing | 48 | 0 | 0 | -1.3 | 0.0 | 1.3 | 1.3 | -26.9 | 14.7 |
| ukulele | background music at -6 dB | 48 | 5 | 0 | 2.4 | 10.8 | 4.7 | 25.3 | -23.4 | 14.7 |
| ukulele | held-out timbre (additive, inharmonic) | 48 | 0 | 0 | -1.3 | 0.0 | 1.3 | 1.3 | -30.7 | 14.7 |

False onsets on room noise with no audible strum: 0.0 per minute.

## Chord changes on the beat (sequence test)

One strum per beat, chord changes every 2 beats, earlier strums keep ringing (no damping). Player: timing jitter N(0, 20 ms); on 25% of changes late by 80-250 ms; on 12% of changes the old chord is strummed again; on 5% a wrong chord. Verdicts use the detected onset and a window up to 300 ms or the next onset.

| Instrument | Tempo | Strums | Onset found | Timing verdict agrees | Late caught | Correct change accepted | Correct repeat accepted | Wrong/unchanged caught | Subtracting pre-onset energy: change accepted / wrong caught |
|---|---|---|---|---|---|---|---|---|---|
| guitar | 80 BPM | 384 | 100.0% | 100.0% | 100.0% (n=50) | 97.5% (n=162) | 96.9% | 100.0% (n=30) | 88.3% / 96.7% |
| guitar | 120 BPM | 384 | 99.2% | 99.7% | 97.8% (n=45) | 86.0% (n=157) | 95.2% | 97.1% (n=35) | 73.2% / 94.3% |
| guitar | 160 BPM | 384 | 97.7% | 99.7% | 100.0% (n=39) | 77.9% (n=163) | 88.0% | 100.0% (n=29) | 70.6% / 100.0% |
| ukulele | 80 BPM | 384 | 100.0% | 100.0% | 100.0% (n=38) | 98.8% (n=163) | 100.0% | 100.0% (n=29) | 96.9% / 100.0% |
| ukulele | 120 BPM | 384 | 100.0% | 100.0% | 100.0% (n=51) | 94.1% (n=169) | 95.8% | 100.0% (n=23) | 95.3% / 100.0% |
| ukulele | 160 BPM | 384 | 100.0% | 100.0% | 100.0% (n=39) | 81.3% (n=160) | 92.2% | 100.0% (n=32) | 86.9% / 100.0% |

## CPU cost (this machine, Node single thread, warmed up, median)

| Stage | Cost | Rate | ms per second of audio |
|---|---|---|---|
| FFT 8192 + peaks | 0.487 ms/frame | 47 frames/s | 22.8 |
| Onset flux (FFT 1024) | 0.052 ms/frame | 188 frames/s | 9.8 |
| Decision (NNLS + all templates) | 0.123 ms/strum | ~2 strums/s | 0.2 |
| **Total** | | | **32.9 ms/s = 3.3% of one core** |

## Accuracy against time after the strum (realistic, notes-nnls, test seeds)

| Instrument | 100 ms TPR / FPR | 150 ms TPR / FPR | 200 ms TPR / FPR | 300 ms TPR / FPR | 500 ms TPR / FPR |
|---|---|---|---|---|---|
| guitar | 90.4% / 27.6% | 90.4% / 8.9% | 95.6% / 6.0% | 94.9% / 2.3% | 95.6% / 1.5% |
| ukulele | 88.5% / 7.4% | 97.9% / 1.8% | 96.9% / 0.3% | 95.8% / 0.0% | 93.8% / 0.0% |
