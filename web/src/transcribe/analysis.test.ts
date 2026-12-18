import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { estimateKey, placeBars } from './analysis.ts';
import { detectTempo, estimatePhase } from '@arpeglow/midi-core/tempo';
import { buildScore, quantizeNote } from '@arpeglow/midi-core/score';
import { assumedTiming } from '@arpeglow/midi-core/timing';
import { buildSteps } from '@arpeglow/midi-core/practice';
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

/**
 * 拍層相位會偏的合成曲：起音點在一拍裡不是平均分布（附點八分 + 十六分、十六分 + 十六分 + 八分這類節奏），
 * 拍層的加權平均落在兩條十六分音符格線中間附近，舊的第一拍就差了將近半個十六分音符。
 * 每首都知道格線（origin + k × 十六分音符），chords 是同時按下的音（±25 ms 內）。
 */
interface GridSong {
  name: string;
  bpm: number;
  num: number;
  origin: number;
  notes: Note[];
  chords: { q: number; notes: Note[] }[];
}

function gridSong(name: string, bpm: number, num: number, origin: number, seed: number,
  /** 每小節的內容：在第 q 個十六分音符（從曲首第一拍算，可以是負的弱起）放一組音 */
  write: (put: (q: number, pitches: number[], len16: number, velocity: number) => void, bars: number) => void,
  bars: number): GridSong {
  const r = rng(seed);
  const s16 = 60 / bpm / 4;
  const notes: Note[] = [];
  const chords: GridSong['chords'] = [];
  write((q, pitches, len16, velocity) => {
    const t = origin + q * s16;
    const group = pitches.map((pitch) => ({ pitch, start: t + (r() * 2 - 1) * 0.025, duration: len16 * s16 * 0.9, velocity: velocity + r() * 0.1 }));
    notes.push(...group);
    if (group.length > 1) chords.push({ q, notes: group });
  }, bars);
  return { name, bpm, num, origin, notes: notes.sort((a, b) => a.start - b.start), chords };
}

const gridSongs: GridSong[] = [
  // 十六分音符的分解和弦（每拍「十六、十六、八分」），每小節第一拍和左手持續的低音一起按
  gridSong('分解和弦 + 持續低音、4/4 ♩=78', 78, 4, 0.5, 31, (put, bars) => {
    for (let bar = 0; bar < bars; bar++) {
      const root = [0, 5, 7, 0][bar % 4];
      for (let b = 0; b < 4; b++) {
        put(bar * 16 + b * 4, b ? [60 + root + [0, 4, 7, 12][b]] : [36 + root, 60 + root], b ? 1 : 16, 0.55);
        put(bar * 16 + b * 4 + 1, [64 + root + [0, 3, 5, 0][b]], 1, 0.5);
      }
    }
  }, 32),
  // 第 1、3 拍是左右手的柱式和弦，旋律是附點八分 + 十六分
  gridSong('柱式和弦 + 附點節奏、4/4 ♩=92', 92, 4, 1.1, 47, (put, bars) => {
    for (let bar = 0; bar < bars; bar++) {
      const root = [0, 9, 5, 7][bar % 4];
      for (const b of [0, 2]) put(bar * 16 + b * 4, [36 + root, 48 + root, 64 + root, 67 + root], 8, 0.75);
      for (let b = 0; b < 4; b++) {
        if (b % 2) put(bar * 16 + b * 4, [72 + root], 3, 0.6);
        put(bar * 16 + b * 4 + 3, [74 + root, 79 + root], 1, 0.6);
      }
    }
  }, 24),
  // 3/4 圓舞曲，弱起一拍（兩個十六分音符 + 八分音符），第一拍低音、第二三拍和弦，旋律「十六、十六、八分」
  gridSong('圓舞曲、弱起、3/4 ♩=84', 84, 3, 1.2, 59, (put, bars) => {
    put(-4, [67], 1, 0.6);
    put(-3, [69], 1, 0.6);
    put(-2, [71], 2, 0.6);
    for (let bar = 0; bar < bars; bar++) {
      const root = [0, 7, 5, 0][bar % 4];
      put(bar * 12, [36 + root, 72 + root], 4, 0.8);
      for (const b of [1, 2]) put(bar * 12 + b * 4, [52 + root, 55 + root], 2, 0.45);
      put(bar * 12 + 1, [74 + root, 79 + root, 83 + root], 1, 0.6);
      put(bar * 12 + 9, [76 + root, 79 + root, 84 + root], 1, 0.6);
    }
  }, 32),
  // 平穩的八分音符（正拍只比反拍稍重），偶爾在拍子最後一個十六分音符多一個音：拍層的集中度弱，
  // estimatePhase 改用半拍層、落在格線上，舊的 placeBars 只看拍層，被那些十六分音符拉偏將近半格（實測的那種曲子）
  gridSong('平穩八分音符 + 零星十六分、4/4 ♩=78', 78, 4, 0.5, 71, (put, bars) => {
    const r = rng(72);
    for (let bar = 0; bar < bars; bar++) {
      for (let b = 0; b < 4; b++) {
        const q = bar * 16 + b * 4;
        put(q, b === 0 ? [36, 60] : [60 + b], 2, 0.55);
        put(q + 2, [64], 2, 0.45);
        if (r() < 0.3) put(q + 3, [67], 1, 0.45);
      }
    }
  }, 48),
];

describe('placeBars：第一拍對到十六分音符格線的正中間', () => {
  for (const song of gridSongs) {
    const s16 = 60 / song.bpm / 4;
    const g = placeBars(song.notes, song.bpm);
    const timing = () => assumedTiming(song.bpm, true, g!.origin, g!.num);
    test(`${song.name}：拍號、第一拍不變，只挪不到半個十六分音符`, () => {
      assert.ok(g);
      assert.equal(g.num, song.num, '拍號');
      // 第一小節的開頭要在真正的第一拍（差整數小節沒關係），誤差不到半個十六分音符
      const bar = s16 * 4 * song.num;
      let off = (g.origin - song.origin) % bar;
      if (off > bar / 2) off -= bar;
      if (off < -bar / 2) off += bar;
      assert.ok(Math.abs(off) < s16 / 2, `第一拍偏了 ${(off * 1000).toFixed(1)} ms`);
    });
    test(`${song.name}：音離格線的誤差以 0 為中心`, () => {
      const res = song.notes.map((n) => {
        const x = (n.start - g!.origin) / s16;
        return (x - Math.round(x)) * s16;
      });
      const mean = res.reduce((a, b) => a + b, 0) / res.length;
      assert.ok(Math.abs(mean) < 0.008, `平均偏 ${(mean * 1000).toFixed(1)} ms`);
      const near = res.filter((d) => Math.abs(d) <= 0.025).length / res.length;
      assert.ok(near > 0.95, `只有 ${(near * 100).toFixed(0)}% 的音在格線 ±25 ms 內`);
    });
    test(`${song.name}：同時按的音在樂譜上是同一格、同一個練習步驟也是同一格`, () => {
      const t = timing();
      for (const c of song.chords) {
        const qs = new Set(c.notes.map((n) => quantizeNote(n, t).start));
        assert.equal(qs.size, 1, `第 ${c.q} 個十六分音符的和弦被拆成 ${[...qs].join('、')}`);
      }
      // buildScore 畫出來的：每個和弦的音都在同一個開始位置（左右手的 x 一樣）
      const at = new Map<number, Set<number>>();
      for (const m of buildScore(song.notes, t)) {
        for (const e of [...m.treble, ...m.bass]) {
          if (!at.has(e.start)) at.set(e.start, new Set());
          for (const p of e.pitches) at.get(e.start)!.add(p);
        }
      }
      for (const c of song.chords) {
        const q = quantizeNote(c.notes[0], t).start;
        for (const n of c.notes) assert.ok(at.get(q)?.has(n.pitch), `和弦（第 ${c.q} 格）的 ${n.pitch} 不在 q=${q} 那一欄`);
      }
      for (const step of buildSteps(song.notes, 'both')) {
        const members = song.notes.filter((n) => n.start >= step.time && n.start <= step.waitAt);
        const qs = new Set(members.map((n) => quantizeNote(n, t).start));
        assert.equal(qs.size, 1, `${step.time.toFixed(3)} 秒的練習步驟在譜上分成 ${qs.size} 欄`);
      }
    });
  }
});

test('拍層集中度弱的曲子：速度可信，第一拍和 estimatePhase（MIDI 匯出用的）落在同一條十六分音符格線', () => {
  const song = gridSongs[3];
  const s16 = 60 / song.bpm / 4;
  const d = detectTempo(song.notes);
  assert.ok(d?.reliable && Math.abs(d.bpm - song.bpm) < 0.5, `速度 ${d?.bpm}`);
  const g = placeBars(song.notes, song.bpm)!;
  let diff = (g.origin - estimatePhase(song.notes, song.bpm)) % s16;
  if (diff > s16 / 2) diff -= s16;
  if (diff < -s16 / 2) diff += s16;
  assert.ok(Math.abs(diff) < 0.01, `差了 ${(diff * 1000).toFixed(1)} ms`);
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
