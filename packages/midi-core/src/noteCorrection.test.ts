import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  applyCorrections,
  buildCorrectionPrompt,
  buildRepairPrompt,
  correctionParts,
  correctionSongId,
  editKey,
  parseCorrectionReply,
  type CorrectionInput,
  type ScoredNote,
} from './noteCorrection.ts';
import { setLocale } from './i18n.ts';

const n = (pitch: number, start: number, duration = 0.4): ScoredNote => ({ pitch, start, duration, velocity: 0.5, onset: 0.8 });
const INPUT: CorrectionInput = { notes: [n(60, 0, 2), n(72, 0), n(64, 0.5), n(67, 1)], candidates: [n(60, 1), n(71, 1.5)], bpm: 120, source: 'piano' };
const PARTS = correctionParts(INPUT);
const song = correctionSongId(INPUT);
const reply = (edits: unknown, over: object = {}) => JSON.stringify({ version: 1, song, part: 1, edits, ...over });
const parse = (text: string, expected?: number) => parseCorrectionReply(text, INPUT, PARTS, expected);
const okEdits = (text: string) => {
  const r = parse(text);
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r;
};

describe('correctionParts / prompt', () => {
  test('每個音剛好落在一段，和弦不拆開', () => {
    const notes = Array.from({ length: 100 }, (_, i) => n(60 + (i % 4), Math.floor(i / 4) * 0.5 + (i % 4) * 0.01));
    const input = { notes, candidates: [n(80, 3.2), n(81, 9.7)] };
    const parts = correctionParts(input, 30);
    assert.ok(parts.length > 3);
    let at = [0, 0];
    for (const p of parts) {
      assert.deepEqual([p.notes[0], p.candidates[0]], at);
      at = [p.notes[1], p.candidates[1]];
      assert.equal(p.notes[1] % 4, 0);
      assert.ok(p.notes[1] - p.notes[0] + p.candidates[1] - p.candidates[0] <= 30);
    }
    assert.deepEqual(at, [100, 2]);
  });
  test('整段同時開始也會結束', () => assert.equal(correctionParts({ notes: Array.from({ length: 10 }, (_, i) => n(40 + i, 0)), candidates: [] }, 3).length, 4));
  test('空的轉譜沒有段落', () => assert.deepEqual(correctionParts({ notes: [], candidates: [] }), []));
  test('prompt 有識別碼、每個音與候選音各一列', () => {
    const text = buildCorrectionPrompt(INPUT, PARTS[0], 1);
    assert.ok(text.includes(`"song":"${song}"`));
    assert.match(text, /^0,0,C4,60,2,0\.8,0\.5$/m);
    assert.match(text, /^c1,1\.5,B4,71,0\.4,0\.8,0\.5$/m);
    assert.equal(text.split('\n').filter((l) => /^c?\d+,/.test(l)).length, 6);
  });
  test('理由用介面的語言寫', async () => {
    assert.ok(buildCorrectionPrompt(INPUT, PARTS[0], 1).includes('- reason: a few words, in Traditional Chinese.\n'));
    await setLocale('en');
    try {
      assert.ok(buildCorrectionPrompt(INPUT, PARTS[0], 1).includes('- reason: a few words, in British English.\n'));
      assert.ok(buildRepairPrompt(INPUT, PARTS[0]).includes('British English'));
    } finally {
      await setLocale('zh-TW');
    }
  });
  test('音符或候選音改了，識別碼就不同', () => {
    assert.notEqual(correctionSongId({ ...INPUT, candidates: [] }), song);
    assert.notEqual(correctionSongId({ ...INPUT, notes: [n(61, 0, 2), ...INPUT.notes.slice(1)] }), song);
  });
});

describe('parseCorrectionReply', () => {
  test('兩種操作', () => {
    const r = okEdits(reply([{ op: 'delete', id: 1, reason: '泛音' }, { op: 'add', candidate: 'c1' }]));
    assert.deepEqual(r.edits, [
      { op: 'delete', id: 1, reason: '泛音' },
      { op: 'add', candidate: 1, reason: '' },
    ]);
    assert.equal(r.skipped.length, 0);
  });
  test('前後有說明文字、程式碼框、字串裡有括號', () => {
    const r = okEdits(`好的，{以下}是結果：\n\`\`\`json\n${reply([{ op: 'delete', id: 1, reason: '像 } 這樣 "x"' }])}\n\`\`\`\n希望有幫助 {}`);
    assert.equal(r.edits.length, 1);
  });
  test('有草稿和定稿時用最後一份', () => {
    assert.deepEqual(okEdits(`${reply([{ op: 'delete', id: 0 }])}\n更正：\n${reply([])}`).edits, []);
  });
  test('整份拒收', () => {
    const cases: [string, string][] = [
      ['我覺得這首不用改', 'no-json'],
      [reply([{ op: 'delete', id: 1 }]).slice(0, -8), 'bad-json'],
      [`${reply([])}\n${reply([{ op: 'delete', id: 1 }]).slice(0, -8)}`, 'bad-json'],
      [reply([]).replace('"edits":', '"edits",'), 'bad-json'],
      ['{"changes":[]}', 'bad-shape'],
      [reply({}), 'bad-shape'],
      [reply([], { version: 2 }), 'wrong-version'],
      [reply([], { song: 'deadbeef' }), 'wrong-song'],
      [reply([], { part: 9 }), 'wrong-part'],
      ['x'.repeat(1_000_001), 'too-long'],
    ];
    for (const [text, error] of cases) assert.deepEqual(parse(text), { ok: false, error }, error);
  });
  test('貼到別段的格子裡', () => {
    const input = { notes: [n(60, 0), n(62, 1)], candidates: [] };
    const parts = correctionParts(input, 1);
    const text = JSON.stringify({ version: 1, song: correctionSongId(input), part: 1, edits: [] });
    assert.deepEqual(parseCorrectionReply(text, input, parts, 2), { ok: false, error: 'wrong-part' });
    // 別段的編號不能改
    const other = JSON.stringify({ version: 1, song: correctionSongId(input), part: 1, edits: [{ op: 'delete', id: 1 }] });
    const r = parseCorrectionReply(other, input, parts, 1);
    assert.ok(r.ok && r.edits.length === 0 && r.skipped[0].reason === 'unknown-id');
  });
  test('有問題的修改只略過那幾項', () => {
    const r = okEdits(
      reply([
        { op: 'delete', id: '1' }, // 字串編號照收
        { op: 'delete', id: 99 },
        { op: 'delete', id: 1.5 },
        { op: 'add', candidate: 'c9' },
        { op: 'add', candidate: 7, pitch: 60 },
        { op: 'move', id: 2 },
        null,
      ]),
    );
    assert.deepEqual(r.edits, [{ op: 'delete', id: 1, reason: '' }]);
    assert.deepEqual(r.skipped.map((s) => s.reason), ['unknown-id', 'bad-value', 'unknown-id', 'bad-value', 'unknown-op', 'bad-value']);
  });
  test('重複的只留一個', () => {
    const r = okEdits(reply([{ op: 'delete', id: 1 }, { op: 'delete', id: 1 }, { op: 'add', candidate: 'c1' }]));
    assert.deepEqual(r.edits.map(editKey), ['1', 'c1']);
    assert.deepEqual(r.skipped.map((s) => s.reason), ['duplicate']);
  });
  test('reason 去掉控制字元並限制長度', () => {
    const r = okEdits(reply([{ op: 'delete', id: 1, reason: `a\n\u0007b${'x'.repeat(500)}` }]));
    assert.ok(r.edits[0].reason.startsWith('a b') && r.edits[0].reason.length === 120);
  });
});

describe('applyCorrections', () => {
  test('沒有修改就原樣，而且不帶 onset', () => {
    const out = applyCorrections(INPUT, []);
    assert.deepEqual(out, INPUT.notes.map(({ onset: _o, ...x }) => x).sort((a, b) => a.start - b.start || a.pitch - b.pitch));
  });
  test('刪、補；同音重彈時收短前一個音；不改輸入', () => {
    const before = structuredClone(INPUT);
    const out = applyCorrections(INPUT, [
      { op: 'delete', id: 1, reason: '' },
      { op: 'add', candidate: 0, reason: '' },
    ]);
    assert.deepEqual(out.map((x) => [x.pitch, x.start, x.duration]), [
      [60, 0, 1],
      [64, 0.5, 0.4],
      [60, 1, 0.4],
      [67, 1, 0.4],
    ]);
    assert.deepEqual(INPUT, before);
  });
  test('補的音不蓋過後面同音高的音', () => {
    const out = applyCorrections({ notes: [n(60, 1)], candidates: [n(60, 0.8, 2)] }, [{ op: 'add', candidate: 0, reason: '' }]);
    assert.ok(Math.abs(out[0].duration - 0.2) < 1e-9);
    assert.equal(out[1].duration, 0.4);
  });
});
