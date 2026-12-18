// 轉譜後處理參數的準確度評估（正解來自已知樂譜）。說明與結果見同資料夾的 README.md。
//
//   cd web
//   pnpm exec tsx scripts/note-eval/noteEval.ts render [輸出資料夾]   # 合成聲音與正解（約 1 分鐘）
//   pnpm exec tsx scripts/note-eval/noteEval.ts infer  [輸出資料夾]   # 每段跑一次模型，存 activations（CPU，50 秒的聲音約 3 分鐘；SHARD=k/n 可開多個行程平行跑）
//   pnpm exec tsx scripts/note-eval/noteEval.ts sweep  [輸出資料夾]   # 用 app 的 toNotes 掃參數、算 F1
//
// 輸出資料夾預設是系統暫存資料夾下的 arpeglow-note-eval；聲音檔不要 commit。
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { toNotes } from '../../src/transcribe/postprocess';
import { DEFAULT_PARAMS, type NoteParams } from '../../src/transcribe/sourcePresets';
import { CONDITIONS, readF32, renderAll, type TruthNote } from './render';
import { scoreNotes, type Counts } from './metrics';

const [cmd = 'all', dirArg] = process.argv.slice(2);
const outDir = path.resolve(dirArg ?? path.join(tmpdir(), 'arpeglow-note-eval'));
const WEB = fileURLToPath(new URL('../../', import.meta.url));

async function infer() {
  const req = createRequire(path.join(WEB, 'package.json'));
  const u = (p: string) => pathToFileURL(p).href;
  const tf = await import(u(req.resolve('@tensorflow/tfjs-core')));
  await import(u(req.resolve('@tensorflow/tfjs-backend-cpu')));
  const conv = await import(u(req.resolve('@tensorflow/tfjs-converter')));
  const bpDir = path.dirname(req.resolve('@spotify/basic-pitch/package.json'));
  const { BasicPitch } = await import(u(path.join(bpDir, 'esm/inference.js')));
  await tf.setBackend('cpu');
  await tf.ready();
  // 與網站用的是同一個模型檔（public/models/basic-pitch）
  const md = path.join(WEB, 'public/models/basic-pitch');
  const json = JSON.parse(readFileSync(path.join(md, 'model.json'), 'utf8'));
  const bin = readFileSync(path.join(md, 'group1-shard1of1.bin'));
  const model = conv.loadGraphModel({
    load: async () => ({
      modelTopology: json.modelTopology,
      weightSpecs: json.weightsManifest[0].weights,
      weightData: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength),
      format: json.format,
      generatedBy: json.generatedBy,
      convertedBy: json.convertedBy,
    }),
  });
  const bp = new BasicPitch(model);
  // SHARD=k/n：只跑第 k 份（0 起算），可以開 n 個行程平行跑
  const [k, n] = (process.env.SHARD ?? '0/1').split('/').map(Number);
  const files = readdirSync(outDir).filter((x) => x.endsWith('.f32')).sort();
  for (const f of files.filter((_, i) => i % n === k)) {
    const actFile = path.join(outDir, f.replace(/\.f32$/, '.act.bin'));
    if (existsSync(actFile)) continue;
    const audio = readF32(path.join(outDir, f));
    const frames: number[][] = [];
    const onsets: number[][] = [];
    const t0 = performance.now();
    await bp.evaluateModel(
      audio,
      (fr: number[][], on: number[][]) => {
        frames.push(...fr);
        onsets.push(...on);
      },
      () => {},
    );
    const n = frames.length;
    const buf = new Float32Array(n * 88 * 2);
    for (let i = 0; i < n; i++) {
      buf.set(frames[i], i * 88);
      buf.set(onsets[i], (n + i) * 88);
    }
    writeFileSync(actFile, Buffer.from(buf.buffer));
    console.log(`${f}  ${(audio.length / 22050).toFixed(0)} s audio, ${((performance.now() - t0) / 1000).toFixed(0)} s inference`);
  }
}

interface Clip {
  score: string;
  cond: string;
  act: { frames: Float32Array; onsets: Float32Array; nFrames: number };
  truth: TruthNote[];
}

function loadClips(): Clip[] {
  const clips: Clip[] = [];
  for (const f of readdirSync(outDir).filter((x) => x.endsWith('.act.bin')).sort()) {
    const base = path.join(outDir, f.replace(/\.act\.bin$/, ''));
    const all = readF32(base + '.act.bin');
    const n = all.length / 176;
    const [score, cond] = path.basename(base).split('__');
    clips.push({
      score,
      cond,
      act: { frames: all.subarray(0, n * 88), onsets: all.subarray(n * 88), nFrames: n },
      truth: JSON.parse(readFileSync(base + '.truth.json', 'utf8')),
    });
  }
  return clips;
}

const f1 = (c: Counts, key: 'onset' | 'offset') => {
  const tp = c[key];
  const p = c.est ? tp / c.est : 0;
  const r = c.ref ? tp / c.ref : 0;
  return { p, r, f: p + r ? (2 * p * r) / (p + r) : 0 };
};

/** 掃描的參數格點 */
function grid(): NoteParams[] {
  const out: NoteParams[] = [];
  for (const onsetThreshold of [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7])
    for (const frameThreshold of [0.2, 0.25, 0.3, 0.35, 0.4])
      for (const minNoteMs of [40, 60, 80, 100, 120]) out.push({ ...DEFAULT_PARAMS, onsetThreshold, frameThreshold, minNoteMs });
  return out;
}

const label = (p: NoteParams) => `onset ${p.onsetThreshold.toFixed(2)} frame ${p.frameThreshold.toFixed(2)} min ${p.minNoteMs}`;

function sweep() {
  const clips = loadClips();
  if (!clips.length) throw new Error(`no activations in ${outDir}; run render and infer first`);
  // 每段 × 每組參數的計數
  const results = grid().map((p) => ({
    p,
    per: clips.map((c) => {
      const est = toNotes(c.act, p).map((n) => ({ pitch: n.pitch, onset: n.start, offset: n.start + n.duration }));
      return scoreNotes(c.truth, est);
    }),
  }));
  const macro = (per: Counts[], conds: string[], key: 'onset' | 'offset') => {
    const idx = clips.map((c, i) => (conds.includes(c.cond) ? i : -1)).filter((i) => i >= 0);
    const fs = idx.map((i) => f1(per[i], key));
    const avg = (k: 'p' | 'r' | 'f') => fs.reduce((s, x) => s + x[k], 0) / fs.length;
    return { p: avg('p'), r: avg('r'), f: avg('f') };
  };
  const capture = ['yt', 'yt_hard'];
  const ranked = results.map((x) => ({ ...x, cap: macro(x.per, capture, 'onset') })).sort((a, b) => b.cap.f - a.cap.f);
  const isDefault = (p: NoteParams) =>
    p.onsetThreshold === DEFAULT_PARAMS.onsetThreshold && p.frameThreshold === DEFAULT_PARAMS.frameThreshold && p.minNoteMs === DEFAULT_PARAMS.minNoteMs;
  const def = ranked.find((x) => isDefault(x.p))!;
  const fmt = (m: { p: number; r: number; f: number }) => `${m.f.toFixed(3)} (P ${m.p.toFixed(3)} R ${m.r.toFixed(3)})`;

  console.log(`clips: ${clips.length}, grid points: ${results.length}`);
  console.log('\n## Top 15 by macro onset F1 over capture-like conditions (yt, yt_hard)\n');
  console.log('| params | capture onset F1 | capture onset+offset F1 | dry onset F1 |');
  console.log('|---|---|---|---|');
  for (const x of [...ranked.slice(0, 15), def]) {
    console.log(`| ${label(x.p)}${x === def ? ' (current default)' : ''} | ${fmt(x.cap)} | ${fmt(macro(x.per, capture, 'offset'))} | ${fmt(macro(x.per, ['dry'], 'onset'))} |`);
  }

  // 每個條件的最佳值與目前預設
  console.log('\n## Per condition: current default vs best grid point (macro over pieces)\n');
  console.log('| condition | default onset F1 | best params | best onset F1 |');
  console.log('|---|---|---|---|');
  for (const cond of CONDITIONS.map((c) => c.name)) {
    const best = results.map((x) => ({ x, m: macro(x.per, [cond], 'onset') })).sort((a, b) => b.m.f - a.m.f)[0];
    console.log(`| ${cond} | ${fmt(macro(def.per, [cond], 'onset'))} | ${label(best.x.p)} | ${fmt(best.m)} |`);
  }

  // 每段的細節：目前預設與指定（或排名第一）的參數
  const pick = process.env.PICK ? ranked.find((x) => label(x.p) === process.env.PICK) ?? ranked[0] : ranked[0];
  console.log(`\n## Per clip: current default vs ${label(pick.p)}\n`);
  console.log('| clip | ref notes | default est | default onset F1 (P/R) | chosen est | chosen onset F1 (P/R) | default on+off F1 | chosen on+off F1 |');
  console.log('|---|---|---|---|---|---|---|---|');
  clips.forEach((c, i) => {
    const d = def.per[i];
    const k = pick.per[i];
    console.log(
      `| ${c.score} / ${c.cond} | ${d.ref} | ${d.est} | ${fmt(f1(d, 'onset'))} | ${k.est} | ${fmt(f1(k, 'onset'))} | ${f1(d, 'offset').f.toFixed(3)} | ${f1(k, 'offset').f.toFixed(3)} |`,
    );
  });
  for (const cond of CONDITIONS.map((c) => c.name)) {
    console.log(`macro ${cond}: default ${fmt(macro(def.per, [cond], 'onset'))} -> chosen ${fmt(macro(pick.per, [cond], 'onset'))}; on+off ${macro(def.per, [cond], 'offset').f.toFixed(3)} -> ${macro(pick.per, [cond], 'offset').f.toFixed(3)}`);
  }
  // 時間對齊檢查：正確偵測到的音，起始／結束時間誤差（偵測 − 正解）的中位數。起始應接近 0
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1] ?? NaN;
  console.log('\nmedian onset / offset error of onset-matched notes (ms), current default:');
  for (const cond of CONDITIONS.map((c) => c.name)) {
    const on = clips.flatMap((c, i) => (c.cond === cond ? def.per[i].onsetErrors : []));
    const off = clips.flatMap((c, i) => (c.cond === cond ? def.per[i].offsetErrors : []));
    console.log(`  ${cond}: onset ${(median(on) * 1000).toFixed(1)}, offset ${(median(off) * 1000).toFixed(0)}`);
  }
  // 參數變寬時音符數的增幅（和真實錄音的觀察比較：真實錄音 0.7 → 0.5 多 45%、0.5 + 60 ms 多 66%、0.4 + 60 ms 多 137%）
  const total = (p: Partial<NoteParams>, cond: string) => {
    const x = results.find((r) => (Object.keys(p) as (keyof NoteParams)[]).every((k) => r.p[k] === p[k]) && r.p.frameThreshold === 0.3)!;
    return clips.reduce((s, c, i) => s + (c.cond === cond ? x.per[i].est : 0), 0);
  };
  console.log('\nnote count growth vs the current default (frame 0.3): onset 0.5 / onset 0.5 + 60 ms / onset 0.4 + 60 ms');
  for (const cond of CONDITIONS.map((c) => c.name)) {
    const base = total({ onsetThreshold: 0.7, minNoteMs: 120 }, cond);
    const g = (p: Partial<NoteParams>) => `${(((total(p, cond) - base) / base) * 100).toFixed(0)}%`;
    console.log(`  ${cond}: ${g({ onsetThreshold: 0.5, minNoteMs: 120 })} / ${g({ onsetThreshold: 0.5, minNoteMs: 60 })} / ${g({ onsetThreshold: 0.4, minNoteMs: 60 })}`);
  }
}

if (cmd === 'render' || cmd === 'all') renderAll(outDir);
if (cmd === 'infer' || cmd === 'all') await infer();
if (cmd === 'sweep' || cmd === 'all') sweep();
