/**
 * Full evaluation on TEST seeds. Thresholds are fitted on TRAIN seeds (realistic condition) and frozen.
 *   node --experimental-strip-types src/eval.ts            -> prints Markdown tables, writes results/results.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { GUITAR, GUITAR_ALT_VOICINGS, type Instrument, UKULELE, voicingNotes } from './instruments.ts';
import { FS, mulberry32, gauss, uniform, strum, channel, backgroundChord, rms as rmsOf, type Timbre } from './synth.ts';
import { CONDITIONS, PRE_SEC, renderClip } from './render.ts';
import { DEFAULT_ONSET, detectOnsets, frameAnalyser, nnls, type Peak } from './dsp.ts';
import { type AnalysisConfig, type Method, METHODS, makeVerifier, margin, similarities, windowFeatures } from './chords.ts';
import { type Scored, auc, bestThreshold, collect, combined, pairs, postFrames, rate, scoreOf, simFloor, thresholdAtFpr } from './experiment.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'results');
mkdirSync(OUT, { recursive: true });

/** Chosen by grid.ts on train seeds */
const CFG: AnalysisConfig = { fftSize: 8192, hop: 1024, fMax: 1600, peakPow: 0.5, dictHarmonics: 16, dictDecay: 0.85 };
const LAT = [100, 150, 200, 300, 500];
const TRAIN_SEED = 1000;
const TEST_SEED = 5000;
const RENDERS = Number(process.env.RENDERS ?? 8);
const results: Record<string, unknown> = { config: CFG, latenciesMs: LAT, renders: RENDERS };
const pct = (v: number) => (Number.isFinite(v) ? `${(100 * v).toFixed(1)}%` : 'n/a');
const f3 = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : 'n/a');
const log = (s = '') => console.log(s);
const INSTS: Instrument[] = [GUITAR, UKULELE];
const altOf = (inst: Instrument) => (inst === GUITAR ? GUITAR_ALT_VOICINGS : []);

const CONFUSABLE: Record<Instrument['id'], [string, string][]> = {
  guitar: [['C', 'Am'], ['G', 'Em'], ['F', 'Dm'], ['Am', 'F'], ['C', 'Fmaj7'], ['Am', 'Fmaj7'], ['E', 'E7'], ['A', 'A7'], ['G', 'G7'], ['C', 'C7'], ['D', 'D7'], ['D', 'Dm'], ['E', 'Em']],
  ukulele: [['C', 'Am'], ['Am', 'F'], ['F', 'Dm'], ['G', 'Em'], ['C', 'C7'], ['A', 'A7'], ['G', 'G7'], ['D', 'Dm'], ['A', 'Am']],
};

// ---------- 1. thresholds from train ----------
const thresholds: Record<string, { j: number; fpr5: number; floor: number }> = {};
for (const inst of INSTS) {
  const ver = makeVerifier(inst, altOf(inst), CFG);
  const rows = collect({ inst, library: inst.voicings, alt: altOf(inst), cond: CONDITIONS.realistic, seed: TRAIN_SEED + (inst === GUITAR ? 0 : 1), renders: 6, latenciesMs: LAT, kinds: ['chord'], ver, cfg: CFG, subtractPre: false });
  for (const m of METHODS)
    LAT.forEach((L, li) => {
      const floor = simFloor(rows, m, li);
      const p = pairs(rows, m, li, floor);
      thresholds[`${inst.id}/${m}/${L}`] = { j: bestThreshold(p).thr, fpr5: thresholdAtFpr(p, 0.05), floor };
    });
}
results.thresholds = thresholds;

// ---------- 2. test sets ----------
const test: Record<string, Scored[]> = {};
for (const inst of INSTS) {
  const ver = makeVerifier(inst, altOf(inst), CFG);
  for (const [key, cond] of Object.entries(CONDITIONS)) {
    if (key === 'nylon' && inst === UKULELE) continue;
    const kinds = key === 'realistic' ? (['chord', 'missing', 'muted', 'noise'] as const) : (['chord'] as const);
    test[`${inst.id}/${key}`] = collect({ inst, library: inst.voicings, alt: altOf(inst), cond, seed: TEST_SEED + Object.keys(CONDITIONS).indexOf(key) * 10 + (inst === GUITAR ? 0 : 1), renders: RENDERS, latenciesMs: LAT, kinds: [...kinds], ver, cfg: CFG, subtractPre: false });
  }
}

const thr = (inst: string, m: Method, L: number, kind: 'j' | 'fpr5' = 'j') => thresholds[`${inst}/${m}/${L}`][kind];
const flo = (inst: string, m: Method, L: number) => thresholds[`${inst}/${m}/${L}`].floor;

// ---------- 3. main table: method x latency (realistic, test) ----------
log('## Verification accuracy, realistic condition (test seeds)\n');
log('TPR = expected chord played and accepted. FPR = a different library chord played and accepted. Threshold fitted on train seeds (Youden J); "TPR @ FPR 5%" uses the train threshold that allowed 5% FPR.\n');
log('| Instrument | Method | Latency | AUC | TPR | FPR (all wrong chords) | FPR (confusable pairs) | TPR @ FPR 5% (test FPR) |');
log('|---|---|---|---|---|---|---|---|');
const main: unknown[] = [];
for (const inst of INSTS) {
  const rows = test[`${inst.id}/realistic`];
  const conf = new Set(CONFUSABLE[inst.id].flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
  for (const m of METHODS)
    LAT.forEach((L, li) => {
      const p = pairs(rows, m, li, flo(inst.id, m, L));
      const pc = pairs(rows, m, li, flo(inst.id, m, L), (e, pl) => e === pl || conf.has(`${e}|${pl}`));
      const t = thr(inst.id, m, L);
      const t5 = thr(inst.id, m, L, 'fpr5');
      const r = { inst: inst.id, method: m, latencyMs: L, auc: auc(p), tpr: rate(p.pos, t), fpr: rate(p.neg, t), fprConfusable: rate(pc.neg, t), tpr5: rate(p.pos, t5), fpr5: rate(p.neg, t5) };
      main.push(r);
      log(`| ${inst.id} | ${m} | ${L} ms | ${f3(r.auc)} | ${pct(r.tpr)} | ${pct(r.fpr)} | ${pct(r.fprConfusable)} | ${pct(r.tpr5)} (${pct(r.fpr5)}) |`);
    });
}
results.main = main;

// ---------- 4. confusable pairs ----------
const BEST: Method = 'notes-nnls';
const PAIR_L = 300;
const PLI = LAT.indexOf(PAIR_L);
const PAIR_RENDERS = Number(process.env.PAIR_RENDERS ?? 40);
log(`\n## Confusable pairs (${BEST}, ${PAIR_L} ms, realistic, ${PAIR_RENDERS} fresh test renders per chord)\n`);
log('"Accept X when Y played" is the false-positive rate for that direction, with counts; 95% upper bound by the rule of three when the count is 0. AUC separates X-played from Y-played clips scored as X.\n');
log('| Instrument | X | Y | TPR(X) | accept X when Y played | AUC X vs Y | TPR(Y) | accept Y when X played | AUC Y vs X |');
log('|---|---|---|---|---|---|---|---|---|');
const pairRows: unknown[] = [];
const frac = (xs: number[], t: number) => { const k = xs.filter((v) => v >= t).length; return k === 0 ? `0/${xs.length} (<${(300 / xs.length).toFixed(0)}%)` : `${k}/${xs.length} (${((100 * k) / xs.length).toFixed(0)}%)`; };
for (const inst of INSTS) {
  const ver = makeVerifier(inst, altOf(inst), CFG);
  const rows = collect({ inst, library: inst.voicings, alt: altOf(inst), cond: CONDITIONS.realistic, seed: 7700 + (inst === GUITAR ? 0 : 1), renders: PAIR_RENDERS, latenciesMs: [PAIR_L], kinds: ['chord'], ver, cfg: CFG, subtractPre: false });
  const t = thr(inst.id, BEST, PAIR_L);
  for (const [a, b] of CONFUSABLE[inst.id]) {
    const sc = (exp: string, played: string) => rows.filter((r) => r.played === played).map((r) => scoreOf(r, BEST, 0, exp, flo(inst.id, BEST, PAIR_L)));
    const aa = sc(a, a), ab = sc(a, b), bb = sc(b, b), ba = sc(b, a);
    const r = { inst: inst.id, x: a, y: b, n: aa.length, tprX: rate(aa, t), fpXwhenY: rate(ab, t), aucX: auc({ pos: aa, neg: ab }), tprY: rate(bb, t), fpYwhenX: rate(ba, t), aucY: auc({ pos: bb, neg: ba }) };
    pairRows.push(r);
    log(`| ${inst.id} | ${a} | ${b} | ${pct(r.tprX)} | ${frac(ab, t)} | ${f3(r.aucX)} | ${pct(r.tprY)} | ${frac(ba, t)} | ${f3(r.aucY)} |`);
  }
}
results.pairs = pairRows;

// ---------- 5. robustness by condition ----------
log(`\n## Robustness by condition (${PAIR_L} ms, Youden threshold from realistic train seeds)\n`);
log('| Instrument | Condition | ' + METHODS.map((m) => `${m} TPR / FPR`).join(' | ') + ' |');
log('|---|---|' + METHODS.map(() => '---').join('|') + '|');
const robust: unknown[] = [];
for (const inst of INSTS)
  for (const key of Object.keys(CONDITIONS)) {
    const rows = test[`${inst.id}/${key}`];
    if (!rows) continue;
    const cells = METHODS.map((m) => {
      const p = pairs(rows, m, PLI, flo(inst.id, m, PAIR_L));
      const t = thr(inst.id, m, PAIR_L);
      robust.push({ inst: inst.id, cond: key, method: m, tpr: rate(p.pos, t), fpr: rate(p.neg, t), auc: auc(p) });
      return `${pct(rate(p.pos, t))} / ${pct(rate(p.neg, t))}`;
    });
    log(`| ${inst.id} | ${CONDITIONS[key].name} | ${cells.join(' | ')} |`);
  }
results.robustness = robust;

// ---------- 6. near misses and noise ----------
log(`\n## Near misses (${BEST}, ${PAIR_L} ms): how often the intended chord is still accepted\n`);
log('Lower is better: these are mistakes the player should hear about.\n');
log('| Instrument | Variant | Accepted as intended chord | Worst variants (accept rate) |');
log('|---|---|---|---|');
const near: unknown[] = [];
for (const inst of INSTS) {
  const rows = test[`${inst.id}/realistic`];
  const t = thr(inst.id, BEST, PAIR_L);
  const fl = flo(inst.id, BEST, PAIR_L);
  const sc = (r: Scored, exp: string) => scoreOf(r, BEST, PLI, exp, fl);
  for (const kind of ['missing', 'muted', 'noise'] as const) {
    const rs = rows.filter((r) => r.kind === kind);
    let acc: number;
    let worst = '';
    if (kind === 'noise') {
      const all = rs.flatMap((r) => Object.keys(r.scores[BEST][PLI]).map((e) => sc(r, e)));
      acc = rate(all, t);
    } else {
      const vals = rs.map((r) => sc(r, r.played));
      acc = rate(vals, t);
      const by = new Map<string, number[]>();
      for (const r of rs) {
        const k = `${r.played} ${r.frets}`;
        by.set(k, [...(by.get(k) ?? []), sc(r, r.played)]);
      }
      worst = [...by].map(([k, v]) => [k, rate(v, t)] as const).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} (${pct(v)})`).join(', ');
    }
    near.push({ inst: inst.id, kind, accept: acc, worst });
    const label = kind === 'missing' ? 'one finger not pressed (string rings open)' : kind === 'muted' ? 'one string muted (dead thud)' : 'no strum (room noise only), any chord';
    log(`| ${inst.id} | ${label} | ${pct(acc)} | ${worst} |`);
  }
}
results.nearMisses = near;

// ---------- 6b. backing track leaking into the mic ----------
log(`\n## Backing track that plays the expected chord leaks into the mic (${BEST}, ${PAIR_L} ms)\n`);
log('The practice screen may play a backing track. Here a piano-like voicing of the EXPECTED chord sounds from a speaker at the given level relative to the strum, while the player strums the expected chord (should accept) or a different library chord (should reject).\n');
log('| Instrument | Backing level | Expected chord played: accepted | Different chord played: accepted (false accept) |');
log('|---|---|---|---|');
const backing: unknown[] = [];
for (const inst of INSTS) {
  const ver = makeVerifier(inst, altOf(inst), CFG);
  const an = frameAnalyser(CFG.fftSize, CFG.hop, 60, CFG.fMax);
  const t = thr(inst.id, BEST, PAIR_L);
  const fl = flo(inst.id, BEST, PAIR_L);
  for (const db of [-20, -12, -6]) {
    const rng = mulberry32(6100 + db * -1 + (inst === GUITAR ? 0 : 1));
    const ok: number[] = [], bad: number[] = [];
    for (let r = 0; r < 3; r++)
      for (const exp of inst.voicings)
        for (const pl of inst.voicings) {
          if (pl.name !== exp.name && rng() > 0.35) continue; // subsample the wrong-chord pairs
          const c = renderClip(inst, { frets: pl.frets }, CONDITIONS.realistic, rng, inst.voicings);
          const bg = new Float32Array(c.x.length);
          const notes = voicingNotes(inst, exp.frets).filter((m): m is number => m !== null).map((m) => (m < 52 ? m + 12 : m));
          backgroundChord(bg, notes, Math.round(rng() * 0.2 * FS), 1, rng);
          const at = c.truth.first;
          const k = (rmsOf(c.x, at, at + FS / 2) / Math.max(1e-9, rmsOf(bg, at, at + FS / 2))) * Math.pow(10, db / 20);
          const x = Float32Array.from(c.x, (v, i) => v + k * bg[i]);
          const f = windowFeatures(ver, postFrames(x, at, PAIR_L, an, new Map()), null);
          const sims = similarities(ver, f, BEST);
          const sc = combined(margin(sims, exp.name), sims.get(exp.name)!, fl);
          (pl.name === exp.name ? ok : bad).push(sc);
        }
    const row = { inst: inst.id, db, accept: rate(ok, t), falseAccept: rate(bad, t), nOk: ok.length, nBad: bad.length };
    backing.push(row);
    log(`| ${inst.id} | ${db} dB | ${pct(row.accept)} (n=${ok.length}) | ${pct(row.falseAccept)} (n=${bad.length}) |`);
  }
}
results.backingTrack = backing;

// ---------- 7. onsets ----------
log('\n## Strum onset detection\n');
log('Ground truth = first string struck. Error = detected - truth. A detection counts if it falls in [-50, +150] ms of the truth; extra = further detections inside the same strum (double triggers).\n');
log('| Instrument | Condition | Clips | Missed | Extra | Bias (ms) | Std (ms) | Mean abs err (ms) | P95 abs err (ms) | Err vs strum centre, mean (ms) | Decision delay median (ms) |');
log('|---|---|---|---|---|---|---|---|---|---|---|');
const onsetRows: unknown[] = [];
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const pctl = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };
for (const inst of INSTS)
  for (const key of ['clean', 'realistic', 'noisy', 'soft', 'phone', 'ringing', 'background', 'heldout']) {
    const rng = mulberry32(9000 + key.length * 31 + (inst === GUITAR ? 0 : 7));
    const errs: number[] = [], errC: number[] = [], delays: number[] = [];
    let missed = 0, extra = 0, n = 0;
    for (let r = 0; r < 4; r++)
      for (const v of inst.voicings) {
        const c = renderClip(inst, { frets: v.frets }, CONDITIONS[key], rng, inst.voicings);
        n++;
        const det = detectOnsets(c.x);
        const ms = (s: number) => (s / FS) * 1000;
        const hit = det.find((d) => ms(d.at - c.truth.first) >= -50 && ms(d.at - c.truth.first) <= 150);
        if (!hit) { missed++; continue; }
        errs.push(ms(hit.at - c.truth.first));
        errC.push(ms(hit.at - c.truth.centre));
        delays.push(ms(hit.decidedAt - c.truth.first));
        extra += det.filter((d) => d !== hit && d.at > hit.at && ms(d.at - c.truth.first) <= 250).length;
      }
    const mean = errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length);
    const std = Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, errs.length));
    const row = { inst: inst.id, cond: key, n, missed, extra, bias: mean, std, mae: errs.reduce((a, b) => a + Math.abs(b), 0) / Math.max(1, errs.length), p95: pctl(errs.map(Math.abs), 0.95), centre: errC.reduce((a, b) => a + b, 0) / Math.max(1, errC.length), delay: median(delays) };
    onsetRows.push(row);
    log(`| ${inst.id} | ${CONDITIONS[key].name} | ${n} | ${missed} | ${extra} | ${row.bias.toFixed(1)} | ${row.std.toFixed(1)} | ${row.mae.toFixed(1)} | ${row.p95.toFixed(1)} | ${row.centre.toFixed(1)} | ${row.delay.toFixed(1)} |`);
  }
// false onsets on room noise only
{
  const rng = mulberry32(777);
  let fo = 0;
  let secs = 0;
  for (let r = 0; r < 30; r++) {
    const c = renderClip(GUITAR, { frets: 'x32010' }, { ...CONDITIONS.realistic, snrDb: [-30, -30] }, rng, GUITAR.voicings);
    fo += detectOnsets(c.x).length;
    secs += c.x.length / FS;
  }
  results.falseOnsetsPerMinuteNoise = (fo / secs) * 60;
  log(`\nFalse onsets on room noise with no audible strum: ${((fo / secs) * 60).toFixed(1)} per minute.`);
}
results.onsets = onsetRows;

// ---------- 8. chord sequences: change on the beat ----------
log('\n## Chord changes on the beat (sequence test)\n');
log('One strum per beat, chord changes every 2 beats, earlier strums keep ringing (no damping). Player: timing jitter N(0, 20 ms); on 25% of changes late by 80-250 ms; on 12% of changes the old chord is strummed again; on 5% a wrong chord. Verdicts use the detected onset and a window up to 300 ms or the next onset.\n');
log('| Instrument | Tempo | Strums | Onset found | Timing verdict agrees | Late caught | Correct change accepted | Correct repeat accepted | Wrong/unchanged caught | Subtracting pre-onset energy: change accepted / wrong caught |');
log('|---|---|---|---|---|---|---|---|---|---|');
const seqRows: unknown[] = [];
const PROGS: Record<Instrument['id'], string[][]> = { guitar: [['C', 'G', 'Am', 'F'], ['G', 'Em', 'C', 'D'], ['Am', 'F', 'C', 'G']], ukulele: [['C', 'G', 'Am', 'F'], ['F', 'Dm', 'C', 'G'], ['C', 'Am', 'F', 'G']] };
const ONSET_BIAS_MS = Number.NaN; // filled from realistic onset bias below
const realisticBias = (inst: string) => (onsetRows as { inst: string; cond: string; bias: number }[]).find((r) => r.inst === inst && r.cond === 'realistic')!.bias;
void ONSET_BIAS_MS;
for (const inst of INSTS) {
  const ver = makeVerifier(inst, altOf(inst), CFG);
  const an = frameAnalyser(CFG.fftSize, CFG.hop, 60, CFG.fMax);
  const byName = new Map(inst.voicings.map((v) => [v.name, v.frets]));
  const bias = realisticBias(inst.id);
  for (const bpm of [80, 120, 160]) {
    const rng = mulberry32(4242 + bpm + (inst === GUITAR ? 0 : 1));
    let strums = 0, found = 0, timingAgree = 0, lateTotal = 0, lateCaught = 0;
    const okScores: number[][] = [[], []], badScores: number[][] = [[], []], repScores: number[] = [];
    const okThr: number[] = [], badThr: number[] = [], repThr: number[] = [];
    for (const prog of PROGS[inst.id]) {
      for (let rep = 0; rep < 8; rep++) {
        const beat = 60 / bpm;
        const nBeats = 16;
        const total = Math.round((0.5 + nBeats * beat + 1) * FS);
        const dry = new Float32Array(total);
        const timbre: Timbre = inst.id === 'ukulele' ? 'uke' : 'steel';
        const globalCents = uniform(rng, -15, 15);
        const truth: { beatAt: number; first: number; expected: string; played: string; isChange: boolean }[] = [];
        let prevPlayed = prog[prog.length - 1];
        for (let b = 0; b < nBeats; b++) {
          const expected = prog[Math.floor(b / 2) % prog.length];
          const isChange = b % 2 === 0;
          let played = expected;
          let offMs = 20 * gauss(rng);
          if (isChange && b > 0) {
            const u = rng();
            if (u < 0.12) played = prevPlayed;
            else if (u < 0.17) { const o = inst.voicings.filter((v) => v.name !== expected && v.name !== prevPlayed); played = o[Math.floor(rng() * o.length)].name; }
            if (rng() < 0.25) offMs = uniform(rng, 80, 250);
          }
          const beatAt = Math.round((0.5 + b * beat) * FS);
          const at = beatAt + Math.round((offMs / 1000) * FS);
          const up = b % 2 === 1 && rng() < 0.5;
          const nStr = inst.open.length;
          const tr = strum(dry, { inst, frets: byName.get(played)!, at, timbre, direction: up ? 'up' : 'down', gapMs: uniform(rng, 5, 25), velocity: uniform(rng, 0.4, 1), globalCents, stringCents: 10, only: up ? Array.from({ length: Math.min(4, nStr) }, (_, k) => nStr - 1 - k) : undefined }, rng);
          truth.push({ beatAt, first: tr.first, expected, played, isChange });
          prevPlayed = played;
        }
        const x = channel(dry, { timbre, reverbWet: uniform(rng, 0, 0.3), snrDb: uniform(rng, 15, 30), hpHz: 120, refStart: Math.round(0.5 * FS) }, rng);
        const det = detectOnsets(x);
        const ms = (s: number) => (s / FS) * 1000;
        truth.forEach((t, i) => {
          strums++;
          const cand = det.filter((d) => ms(d.at - t.beatAt) >= -150 && ms(d.at - t.beatAt) <= 350);
          const truthLate = ms(t.first - t.beatAt) > 80;
          if (truthLate) lateTotal++;
          if (!cand.length) return;
          found++;
          const d = cand[0];
          const estLate = ms(d.at - t.beatAt) - bias > 80;
          if (estLate === truthLate) timingAgree++;
          if (truthLate && estLate) lateCaught++;
          if (process.env.DEBUG_LATE && truthLate && !estLate) console.error(`late miss: truth ${ms(t.first - t.beatAt).toFixed(0)} det ${ms(d.at - t.beatAt).toFixed(0)} cands ${cand.map((c) => ms(c.at - t.beatAt).toFixed(0)).join(',')}`);
          const next = det.find((e) => e.at > d.at + (0.05 * FS));
          const nextBeat = i + 1 < truth.length ? truth[i + 1].beatAt : Infinity;
          const limit = Math.min(d.at + 0.3 * FS, next ? next.at : Infinity, nextBeat + 0.05 * FS);
          const Lms = Math.max(100, ms(limit - d.at));
          const Lk = [...LAT].reverse().find((l) => l <= Lms) ?? LAT[0];
          const onset = d.at - Math.round((bias / 1000) * FS);
          for (const [si, sub] of [false, true].entries()) {
            const cache = new Map<number, Peak[]>();
            const pre = sub ? [an.peaks(x, onset - an.fftSize)] : null;
            const f = windowFeatures(ver, postFrames(x, onset, Lk, an, cache), pre);
            const sims = similarities(ver, f, BEST);
            const s = combined(margin(sims, t.expected), sims.get(t.expected)!, flo(inst.id, BEST, Lk));
            if (t.played !== t.expected) badScores[si].push(s);
            else if (t.isChange) okScores[si].push(s);
            else if (si === 0) repScores.push(s);
          }
          if (t.played !== t.expected) badThr.push(thr(inst.id, BEST, Lk));
          else if (t.isChange) okThr.push(thr(inst.id, BEST, Lk));
          else repThr.push(thr(inst.id, BEST, Lk));
        });
      }
    }
    const accOk = (si: number) => okScores[si].filter((s, k) => s >= okThr[k]).length / Math.max(1, okScores[si].length);
    const catchBad = (si: number) => badScores[si].filter((s, k) => s < badThr[k]).length / Math.max(1, badScores[si].length);
    const repOk = repScores.filter((s, k) => s >= repThr[k]).length / Math.max(1, repScores.length);
    const row = { inst: inst.id, bpm, strums, found: found / strums, timingAgree: timingAgree / Math.max(1, found), lateCaught: lateCaught / Math.max(1, lateTotal), nLate: lateTotal, changeAccepted: accOk(0), repeatAccepted: repOk, wrongCaught: catchBad(0), changeAcceptedSub: accOk(1), wrongCaughtSub: catchBad(1), nWrong: badScores[0].length, nChange: okScores[0].length };
    seqRows.push(row);
    log(`| ${inst.id} | ${bpm} BPM | ${strums} | ${pct(row.found)} | ${pct(row.timingAgree)} | ${pct(row.lateCaught)} (n=${lateTotal}) | ${pct(row.changeAccepted)} (n=${row.nChange}) | ${pct(repOk)} | ${pct(row.wrongCaught)} (n=${row.nWrong}) | ${pct(row.changeAcceptedSub)} / ${pct(row.wrongCaughtSub)} |`);
  }
}
results.sequences = seqRows;

// ---------- 9. CPU ----------
log('\n## CPU cost (this machine, Node single thread, warmed up, median)\n');
{
  const rng = mulberry32(1);
  const c = renderClip(GUITAR, { frets: 'x32010' }, CONDITIONS.realistic, rng, GUITAR.voicings);
  const time = (fn: () => void, n: number) => { for (let i = 0; i < 20; i++) fn(); const t: number[] = []; for (let i = 0; i < n; i++) { const s = performance.now(); fn(); t.push(performance.now() - s); } return median(t); };
  const an = frameAnalyser(CFG.fftSize, CFG.hop, 60, CFG.fMax);
  const ver = makeVerifier(GUITAR, GUITAR_ALT_VOICINGS, CFG);
  const peaksMs = time(() => an.peaks(c.x, 10000), 300);
  const frames = [an.peaks(c.x, 10000), an.peaks(c.x, 11024), an.peaks(c.x, 12048)];
  const decideMs = time(() => { const f = windowFeatures(ver, frames, null); for (const m of METHODS) similarities(ver, f, m); }, 300);
  const onsetClipMs = time(() => detectOnsets(c.x), 30);
  const onsetFrames = Math.floor((c.x.length - DEFAULT_ONSET.fftSize) / DEFAULT_ONSET.hop) + 1;
  const onsetFrameMs = onsetClipMs / onsetFrames;
  const perSecond = peaksMs * (FS / CFG.hop) + onsetFrameMs * (FS / DEFAULT_ONSET.hop) + decideMs * 2;
  const cpu = { peaksMsPerFrame: peaksMs, framesPerSecond: FS / CFG.hop, decisionMs: decideMs, onsetMsPerFrame: onsetFrameMs, onsetFramesPerSecond: FS / DEFAULT_ONSET.hop, msPerSecondOfAudio: perSecond, nnlsOnlyMs: time(() => nnls(ver.dict, new Float64Array(93).fill(1)), 300) };
  results.cpu = cpu;
  log('| Stage | Cost | Rate | ms per second of audio |');
  log('|---|---|---|---|');
  log(`| FFT ${CFG.fftSize} + peaks | ${peaksMs.toFixed(3)} ms/frame | ${(FS / CFG.hop).toFixed(0)} frames/s | ${(peaksMs * FS / CFG.hop).toFixed(1)} |`);
  log(`| Onset flux (FFT ${DEFAULT_ONSET.fftSize}) | ${onsetFrameMs.toFixed(3)} ms/frame | ${(FS / DEFAULT_ONSET.hop).toFixed(0)} frames/s | ${(onsetFrameMs * FS / DEFAULT_ONSET.hop).toFixed(1)} |`);
  log(`| Decision (NNLS + all templates) | ${decideMs.toFixed(3)} ms/strum | ~2 strums/s | ${(decideMs * 2).toFixed(1)} |`);
  log(`| **Total** | | | **${perSecond.toFixed(1)} ms/s = ${(perSecond / 10).toFixed(1)}% of one core** |`);
}

// ---------- 10. accuracy vs latency summary ----------
log('\n## Accuracy against time after the strum (realistic, notes-nnls, test seeds)\n');
log('| Instrument | ' + LAT.map((l) => `${l} ms TPR / FPR`).join(' | ') + ' |');
log('|---|' + LAT.map(() => '---').join('|') + '|');
for (const inst of INSTS) {
  const rows = test[`${inst.id}/realistic`];
  log(`| ${inst.id} | ` + LAT.map((L, li) => { const p = pairs(rows, BEST, li, flo(inst.id, BEST, L)); const t = thr(inst.id, BEST, L); return `${pct(rate(p.pos, t))} / ${pct(rate(p.neg, t))}`; }).join(' | ') + ' |');
}

writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, (_, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v), 2));
void voicingNotes;
