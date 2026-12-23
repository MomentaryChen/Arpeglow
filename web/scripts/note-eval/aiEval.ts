// AI 校正的效果評估。說明與結果見 README.md 的「AI correction」。
//
//   cd web
//   pnpm exec tsx scripts/note-eval/aiEval.ts headroom <dir>   # 完美校正最多能進步多少（不需要 AI）
//   pnpm exec tsx scripts/note-eval/aiEval.ts prompt <dir> <work>    # 每段一個 prompt 檔（檔名不透露曲名）
//   pnpm exec tsx scripts/note-eval/aiEval.ts apply <dir> <work>     # 讀 <work>/replies/<同檔名>，檢查、套用、計分
//
// CONDS=yt,dry、SCORES=pop_ballad,… 可以只跑一部分。正解在 <dir>，給 AI 的只有 prompt 檔的內容，不要讓它看到 <dir>。
// <dir> 要先用 noteEval.ts render、infer 產生 activations。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Note } from '@arpeglow/midi-core/note';
import { applyCorrections, buildCorrectionPrompt, correctionParts, parseCorrectionReply, type CorrectionInput, type Edit } from '@arpeglow/midi-core/noteCorrection';
import { detectTempo } from '@arpeglow/midi-core/tempo';
import { findCandidates, onsetStrength, SAME_ONSET_SEC, type Candidate } from '../../src/transcribe/correctionCandidates';
import { toNotes, type Activations } from '../../src/transcribe/postprocess';
import { paramsForSource, type NoteParams } from '../../src/transcribe/sourcePresets';
import { matchedEst, scoreNotes, type TimedNote } from './metrics';
import { readF32, type TruthNote } from './render';

const [cmd = 'headroom', dirArg, workArg] = process.argv.slice(2);
if (!dirArg) throw new Error('usage: aiEval.ts headroom|prompt|apply <dir> [work]');
const dir = path.resolve(dirArg);

interface Clip {
  name: string;
  cond: string;
  act: Activations;
  truth: TruthNote[];
  /** App 在這種聲音上實際用的參數：模擬 YouTube 的用錄影片門檻，其他用上傳檔案的 */
  params: NoteParams;
}

const only = (key: string) => process.env[key]?.split(',');

function loadClips(): Clip[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.act.bin'))
    .filter((f) => {
      const [score, cond] = f.replace(/\.act\.bin$/, '').split('__');
      return (only('SCORES')?.includes(score) ?? true) && (only('CONDS')?.includes(cond) ?? true);
    })
    .sort()
    .map((f) => {
      const name = f.replace(/\.act\.bin$/, '');
      const all = readF32(path.join(dir, f));
      const n = all.length / 176;
      const cond = name.split('__')[1];
      return {
        name,
        cond,
        act: { frames: all.subarray(0, n * 88), onsets: all.subarray(n * 88), nFrames: n },
        truth: JSON.parse(readFileSync(path.join(dir, `${name}.truth.json`), 'utf8')),
        params: paramsForSource('piano', cond.startsWith('yt') ? 'capture' : 'file'),
      };
    });
}

const timed = (ns: Note[]): TimedNote[] => ns.map((n) => ({ pitch: n.pitch, onset: n.start, offset: n.start + n.duration }));

interface PRF { p: number; r: number; f: number }
function prf(truth: TruthNote[], notes: Note[]): PRF {
  const c = scoreNotes(truth, timed(notes));
  const p = c.est ? c.onset / c.est : 0;
  const r = c.ref ? c.onset / c.ref : 0;
  return { p, r, f: p + r ? (2 * p * r) / (p + r) : 0 };
}
const mean = (xs: PRF[]): PRF => {
  const avg = (k: keyof PRF) => xs.reduce((s, x) => s + x[k], 0) / xs.length;
  return { p: avg('p'), r: avg('r'), f: avg('f') };
};
const fmt = (m: PRF) => `${m.f.toFixed(3)} (${m.p.toFixed(3)} / ${m.r.toFixed(3)})`;

/** 完美的校正：base＋候選裡對得到正解的全留、其他全刪 */
function oracle(truth: TruthNote[], base: Note[], cands: Candidate[], ops: { del: boolean; add: boolean }): Note[] {
  const pool = ops.add ? [...base, ...cands] : base;
  const hit = matchedEst(truth, timed(pool));
  return pool.filter((_, i) => hit.has(i) || (!ops.del && i < base.length));
}

function headroom() {
  const clips = loadClips();
  if (!clips.length) throw new Error(`no activations in ${dir}`);
  const conds = [...new Set(clips.map((c) => c.cond))];
  const row = (label: string, fn: (c: Clip) => Note[]) => {
    const cells = conds.map((k) => fmt(mean(clips.filter((c) => c.cond === k).map((c) => prf(c.truth, fn(c))))));
    console.log(`| ${label} | ${cells.join(' | ')} |`);
  };
  const base = (c: Clip) => toNotes(c.act, c.params);
  console.log(`clips: ${clips.length}; onset F1 (P / R), same-onset window ${SAME_ONSET_SEC * 1000} ms`);
  console.log(`| variant | ${conds.join(' | ')} |\n|---|${conds.map(() => '---|').join('')}`);
  row('shipped', base);
  row('shipped + harmonic filter', (c) => toNotes(c.act, { ...c.params, suppressHarmonics: true }));
  row('onset 0.65 / 40 ms', (c) => toNotes(c.act, { ...c.params, onsetThreshold: 0.65, minNoteMs: 40 }));
  row('onset 0.60 / 60 ms', (c) => toNotes(c.act, { ...c.params, onsetThreshold: 0.6, minNoteMs: 60 }));
  row('oracle: deletes only', (c) => oracle(c.truth, base(c), [], { del: true, add: false }));
  for (const onsetThreshold of [0.55, 0.5, 0.45, 0.4, 0.35, 0.3]) {
    const cand = (c: Clip) => findCandidates(c.act, base(c), c.params, { onsetThreshold, frameThreshold: 0.3, minNoteMs: 60 });
    const nb = clips.reduce((s, c) => s + base(c).length, 0);
    const nc = clips.reduce((s, c) => s + cand(c).length, 0);
    const good = clips.reduce((s, c) => s + matchedEst(c.truth, timed([...base(c), ...cand(c)])).size - matchedEst(c.truth, timed(base(c))).size, 0);
    const tag = `candidates ${onsetThreshold.toFixed(2)}, pool +${((nc / nb) * 100).toFixed(0)}%, ${((good / nc) * 100).toFixed(0)}% true`;
    row(`oracle: adds only (${tag})`, (c) => oracle(c.truth, base(c), cand(c), { del: false, add: true }));
    row(`oracle: both (${onsetThreshold.toFixed(2)})`, (c) => oracle(c.truth, base(c), cand(c), { del: true, add: true }));
  }
}

function correctionInput(c: Clip): CorrectionInput {
  const base = toNotes(c.act, c.params);
  const tempo = detectTempo(base);
  return {
    notes: base.map((n) => ({ ...n, onset: onsetStrength(c.act, n) })),
    candidates: findCandidates(c.act, base, c.params),
    bpm: tempo?.reliable ? tempo.bpm : undefined,
    source: 'piano',
  };
}

/** prompt 檔名：只有曲子的識別碼與段落，不含曲名 */
function jobs(c: Clip) {
  const input = correctionInput(c);
  const parts = correctionParts(input);
  return { input, parts, files: parts.map((p) => `${createHash('sha1').update(c.name).digest('hex').slice(0, 8)}-${p.part}.txt`) };
}

function writePrompts(work: string) {
  mkdirSync(path.join(work, 'prompts'), { recursive: true });
  mkdirSync(path.join(work, 'replies'), { recursive: true });
  for (const c of loadClips()) {
    const { input, parts, files } = jobs(c);
    parts.forEach((p, i) => {
      const text = buildCorrectionPrompt(input, p, parts.length);
      writeFileSync(path.join(work, 'prompts', files[i]), text);
      console.log(`${files[i]}  ${c.name}  ${input.notes.length} notes, ${input.candidates.length} candidates, ${text.length} chars`);
    });
  }
}

function applyReplies(work: string) {
  const before: PRF[] = [];
  const after: PRF[] = [];
  const sum = { del: 0, delWrong: 0, add: 0, addRight: 0, skipped: 0, hands: 0 };
  console.log('| clip | before F1 (P / R) | after F1 (P / R) | deletes (true notes lost) | adds (correct) | skipped |\n|---|---|---|---|---|---|');
  for (const c of loadClips()) {
    const { input, parts, files } = jobs(c);
    const edits: Edit[] = [];
    let skipped = 0;
    const problems: string[] = [];
    parts.forEach((p, i) => {
      const file = path.join(work, 'replies', files[i]);
      const r = existsSync(file) ? parseCorrectionReply(readFileSync(file, 'utf8'), input, parts, p.part) : null;
      if (!r) problems.push(`part ${p.part} missing`);
      else if (!r.ok) problems.push(`part ${p.part} ${r.error}`);
      else {
        edits.push(...r.edits);
        skipped += r.skipped.length;
      }
    });
    if (problems.length) {
      console.log(`| ${c.name} | not scored: ${problems.join(', ')} | | | | |`);
      continue;
    }
    const b = prf(c.truth, [...input.notes]);
    const a = prf(c.truth, applyCorrections(input, edits));
    before.push(b);
    after.push(a);
    // 刪掉的音在原本的結果裡對得到正解＝誤刪；補的音在「全部音＋候選」裡對得到正解＝補對
    const hitBase = matchedEst(c.truth, timed([...input.notes]));
    const hitPool = matchedEst(c.truth, timed([...input.notes, ...input.candidates]));
    const dels = edits.filter((e) => e.op === 'delete');
    const adds = edits.filter((e) => e.op === 'add');
    const wrong = dels.filter((e) => hitBase.has(e.id)).length;
    const right = adds.filter((e) => hitPool.has(input.notes.length + e.candidate)).length;
    sum.del += dels.length;
    sum.delWrong += wrong;
    sum.add += adds.length;
    sum.addRight += right;
    sum.skipped += skipped;
    sum.hands += edits.length - dels.length - adds.length;
    console.log(`| ${c.name} | ${fmt(b)} | ${fmt(a)} | ${dels.length} (${wrong}) | ${adds.length} (${right}) | ${skipped} |`);
  }
  if (before.length) {
    console.log(`| **macro (${before.length})** | ${fmt(mean(before))} | ${fmt(mean(after))} | ${sum.del} (${sum.delWrong}) | ${sum.add} (${sum.addRight}) | ${sum.skipped} |`);
    console.log(`hand edits (not scored, the truth has no hands): ${sum.hands}`);
  }
}

if (cmd === 'headroom') headroom();
else if (!workArg) throw new Error('prompt and apply need a work folder');
else if (cmd === 'prompt') writePrompts(path.resolve(workArg));
else if (cmd === 'apply') applyReplies(path.resolve(workArg));
