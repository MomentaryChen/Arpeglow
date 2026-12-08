import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { estimateKey, placeBars } from './analysis.ts';
import { detectTempo } from '@arpeglow/midi-core/tempo';
import type { Note } from './engine.ts';

/** 可重現的亂數（mulberry32） */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Piece {
  bpm: number;
  num: number;
  /** 第一小節第一拍的時間（秒） */
  origin: number;
  /** 起音的隨機誤差（秒，±） */
  jitter: number;
  bars: number;
  /** 弱起：第一小節前面多幾拍 */
  pickup?: number;
  seed?: number;
  /** 音級（大調音階的組成音），預設 C 大調 */
  scale?: number[];
}

/**
 * 像鋼琴曲的合成音樂：左手每小節第一拍一個低音、其餘拍子是和弦（或八分音符分解和弦），
 * 右手旋律以四分、八分、二分音符為主。起音加上隨機誤差，模擬轉譜結果。
 */
function synth(p: Piece): Note[] {
  const r = rng(p.seed ?? 1);
  const beat = 60 / p.bpm;
  const scale = p.scale ?? [0, 2, 4, 5, 7, 9, 11];
  const out: Note[] = [];
  const add = (pitch: number, beats: number, len: number, v: number) =>
    out.push({ pitch, start: Math.max(0, p.origin + beats * beat + (r() * 2 - 1) * p.jitter), duration: len * beat * 0.9, velocity: v });
  const deg = (d: number, base: number) => base + 12 * Math.floor(d / 7) + scale[((d % 7) + 7) % 7];

  // 弱起：最後一拍前面的幾個八分音符
  for (let i = 0; i < (p.pickup ?? 0) * 2; i++) add(deg(4 + i, 60), -(p.pickup ?? 0) + i / 2, 0.5, 0.6);

  for (let bar = 0; bar < p.bars; bar++) {
    const b0 = bar * p.num;
    const root = [0, 3, 4, 0, 5, 3, 4, 0][bar % 8];
    add(deg(root, 36), b0, 1, 0.85);
    for (let k = 1; k < p.num; k++) {
      if (bar % 2) {
        add(deg(root + 2, 48), b0 + k, 0.5, 0.45);
        add(deg(root + 4, 48), b0 + k + 0.5, 0.5, 0.4);
      } else for (const x of [2, 4]) add(deg(root + x, 48), b0 + k, 1, 0.45);
    }
    let pos = 0;
    while (pos < p.num) {
      const len = pos + 2 <= p.num && r() < 0.2 ? 2 : r() < 0.4 && pos + 1 <= p.num - 0.5 ? 0.5 : 1;
      // 旋律以和弦音為主，偶爾經過音
      const d = root + 7 + [0, 2, 4, 0, 2, 4, 1, 3][Math.floor(r() * 8)];
      add(deg(d, 60), b0 + pos, len, pos === 0 ? 0.85 : 0.65);
      pos += len;
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** 已知速度時，小節第一拍與拍號要對：差整數小節沒關係，其他的誤差不能超過十六分音符 */
function assertBars(p: Piece, notes = synth(p), bpm = p.bpm) {
  const g = placeBars(notes, bpm);
  assert.ok(g, '要算得出來');
  assert.equal(g.num, p.num, '拍號');
  const bar = (60 / p.bpm) * p.num;
  const off = ((((g.origin - p.origin) / bar) % 1) + 1) % 1;
  assert.ok(Math.min(off, 1 - off) * p.num < 0.25, `小節第一拍偏了 ${(off * p.num).toFixed(2)} 拍`);
  return g;
}

describe('placeBars', () => {
  test('4/4、♩=132、開頭有 0.73 秒空白', () => {
    const g = assertBars({ bpm: 132, num: 4, origin: 0.73, jitter: 0.025, bars: 16 });
    assert.ok(Math.abs(g.origin - 0.73) < 0.06, `第一拍 ${g.origin}`);
  });
  test('3/4 圓舞曲、♩=84', () => assertBars({ bpm: 84, num: 3, origin: 1.2, jitter: 0.02, bars: 24, seed: 7 }));
  test('慢板 4/4、♩=66', () => assertBars({ bpm: 66, num: 4, origin: 0.4, jitter: 0.03, bars: 12, seed: 3 }));
  test('快板 4/4、♩=168', () => assertBars({ bpm: 168, num: 4, origin: 0.2, jitter: 0.015, bars: 24, seed: 5 }));
  test('弱起：第一個音在第一小節之前一拍', () => {
    // 第一個音在 0.9 秒（弱起），第一小節的第一拍在 1.5 秒；譜的第一小節從 1.5 − 2.4 = −0.9 秒開始，前三拍是休止
    const g = assertBars({ bpm: 100, num: 4, origin: 1.5, jitter: 0.02, bars: 16, pickup: 1, seed: 11 });
    assert.ok(g.origin <= 0.9 + 0.06, `第一個音（0.9 秒）不能在第一小節之前，第一小節卻從 ${g.origin} 開始`);
  });
  test('3/4 的弱起', () => assertBars({ bpm: 120, num: 3, origin: 2, jitter: 0.02, bars: 24, pickup: 1, seed: 21 }));
  test('3/4 弱起、♩=84', () => assertBars({ bpm: 84, num: 3, origin: 1.2, jitter: 0.02, bars: 24, pickup: 1, seed: 7 }));
  test('非整數速度的長曲子：曲尾的音仍對得上格線', () => {
    const p: Piece = { bpm: 97.36, num: 4, origin: 0.6, jitter: 0.01, bars: 120, seed: 13 };
    const notes = synth(p);
    const g = assertBars(p, notes);
    const beat = 60 / p.bpm;
    // 最後 20 個音：離最近的八分音符格線不超過 1/8 拍（十六分音符的一半）
    for (const n of notes.slice(-20)) {
      const pos = (n.start - g.origin) / beat;
      const off = Math.abs(pos * 2 - Math.round(pos * 2)) / 2;
      assert.ok(off < 0.125, `${n.start.toFixed(2)} 秒的音偏離格線 ${off.toFixed(3)} 拍`);
    }
  });
  test('音太少就不算', () => assert.equal(placeBars(synth({ bpm: 100, num: 4, origin: 0, jitter: 0, bars: 1 }).slice(0, 5), 100), null));
});

describe('detectTempo + placeBars（樂譜實際的流程）', () => {
  for (const p of [
    { bpm: 132, num: 4, origin: 0.73, jitter: 0.025, bars: 16 },
    { bpm: 84, num: 3, origin: 1.2, jitter: 0.02, bars: 24, seed: 7 },
    { bpm: 100, num: 4, origin: 1.5, jitter: 0.02, bars: 16, pickup: 1, seed: 11 },
    { bpm: 120, num: 3, origin: 2, jitter: 0.02, bars: 24, pickup: 1, seed: 21 },
  ] as Piece[]) {
    test(`${p.num}/4、♩=${p.bpm}${p.pickup ? '、弱起' : ''}`, () => {
      const notes = synth(p);
      const d = detectTempo(notes);
      assert.ok(d?.reliable, '速度要偵測得出來');
      assert.ok(Math.abs(d.bpm / p.bpm - 1) < 0.03, `速度 ${d.bpm}，應該是 ${p.bpm}`);
      assertBars(p, notes, d.bpm);
    });
  }
});

describe('estimateKey', () => {
  const inKey = (scale: number[], tonic: number) => synth({ bpm: 100, num: 4, origin: 0, jitter: 0, bars: 16, scale: scale.map((x) => (x + tonic) % 12) });
  const major = [0, 2, 4, 5, 7, 9, 11];
  const harmonicMinor = [0, 2, 3, 5, 7, 8, 11];
  test('C 大調 → 沒有調號', () => assert.equal(estimateKey(inKey(major, 0)), 0));
  test('D 大調 → 2 個升記號', () => assert.equal(estimateKey(inKey(major, 2)), 2));
  test('降 E 大調 → 3 個降記號', () => assert.equal(estimateKey(inKey(major, 3)), -3));
  test('E 小調（和聲小調）→ 關係大調 G 的 1 個升記號', () => assert.equal(estimateKey(inKey(harmonicMinor, 4)), 1));
  test('音太少 → 0', () => assert.equal(estimateKey(inKey(major, 2).slice(0, 5)), 0));
});
