import type { Note } from '../note.ts';

/**
 * 測試用的合成曲（只給 midi-core 與 web 的測試用，不是產品資料）：每首都知道真正的格線，
 * 用來檢查樂譜的第一拍（web analysis.ts placeBars）和 MIDI 匯出的格線（tempo.ts estimatePhase）有沒有對到格線上、兩邊是否一致。
 *
 * 前四首的起音點在一拍裡不是平均分布（附點八分 + 十六分、十六分 + 十六分 + 八分這類節奏），
 * 拍層的加權平均落在兩條十六分音符格線中間附近，舊的相位估計就差了將近半個十六分音符。
 * 第五首是三連音：十六分音符層不集中，格線微調不能動它。
 */

/** 可重現的亂數（mulberry32） */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GridSong {
  name: string;
  bpm: number;
  num: number;
  /** 第一小節第一拍的時間（秒）；拍點落在 origin + k × 一拍 */
  origin: number;
  /** 一拍分成幾格（十六分音符 = 4，三連音八分音符 = 3） */
  subdiv: number;
  notes: Note[];
  /** 同時按下的音（±25 ms 內）；q 是第幾格（從第一小節第一拍算，可以是負的弱起） */
  chords: { q: number; notes: Note[] }[];
}

export function gridSong(
  name: string,
  bpm: number,
  num: number,
  origin: number,
  seed: number,
  /** 在第 q 格放一組音，長 len 格 */
  write: (put: (q: number, pitches: number[], len: number, velocity: number) => void, bars: number) => void,
  bars: number,
  subdiv = 4,
): GridSong {
  const r = rng(seed);
  const unit = 60 / bpm / subdiv;
  const notes: Note[] = [];
  const chords: GridSong['chords'] = [];
  write((q, pitches, len, velocity) => {
    const t = origin + q * unit;
    const group = pitches.map((pitch) => ({ pitch, start: t + (r() * 2 - 1) * 0.025, duration: len * unit * 0.9, velocity: velocity + r() * 0.1 }));
    notes.push(...group);
    if (group.length > 1) chords.push({ q, notes: group });
  }, bars);
  return { name, bpm, num, origin, subdiv, notes: notes.sort((a, b) => a.start - b.start), chords };
}

/** seedShift 換一組隨機誤差（同樣的譜），用來看結果是不是只在某一組亂數下成立 */
export function makeGridSongs(seedShift = 0): GridSong[] {
  return [
    // 十六分音符的分解和弦（每拍「十六、十六、八分」），每小節第一拍和左手持續的低音一起按
    gridSong('分解和弦 + 持續低音、4/4 ♩=78', 78, 4, 0.5, 31 + seedShift, (put, bars) => {
      for (let bar = 0; bar < bars; bar++) {
        const root = [0, 5, 7, 0][bar % 4];
        for (let b = 0; b < 4; b++) {
          put(bar * 16 + b * 4, b ? [60 + root + [0, 4, 7, 12][b]] : [36 + root, 60 + root], b ? 1 : 16, 0.55);
          put(bar * 16 + b * 4 + 1, [64 + root + [0, 3, 5, 0][b]], 1, 0.5);
        }
      }
    }, 32),
    // 第 1、3 拍是左右手的柱式和弦，旋律是附點八分 + 十六分
    gridSong('柱式和弦 + 附點節奏、4/4 ♩=92', 92, 4, 1.1, 47 + seedShift, (put, bars) => {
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
    gridSong('圓舞曲、弱起、3/4 ♩=84', 84, 3, 1.2, 59 + seedShift, (put, bars) => {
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
    // 拍層的平均被那些十六分音符拉偏將近半格，要先對半拍層（實測的那種曲子）
    gridSong('平穩八分音符 + 零星十六分、4/4 ♩=78', 78, 4, 0.5, 71 + seedShift, (put, bars) => {
      const r = rng(72 + seedShift);
      for (let bar = 0; bar < bars; bar++) {
        for (let b = 0; b < 4; b++) {
          const q = bar * 16 + b * 4;
          put(q, b === 0 ? [36, 60] : [60 + b], 2, 0.55);
          put(q + 2, [64], 2, 0.45);
          if (r() < 0.3) put(q + 3, [67], 1, 0.45);
        }
      }
    }, 48),
    // 三連音：每拍三個八分音符的分解和弦，第 1、3 拍有低音。十六分音符層不集中，微調不動
    gridSong('三連音分解和弦、4/4 ♩=72', 72, 4, 0.8, 83 + seedShift, (put, bars) => {
      for (let bar = 0; bar < bars; bar++) {
        const root = [0, 5, 7, 0][bar % 4];
        for (let b = 0; b < 4; b++) {
          const q = bar * 12 + b * 3;
          put(q, b % 2 ? [60 + root] : [36 + root, 60 + root], b % 2 ? 1 : 6, 0.6);
          put(q + 1, [64 + root], 1, 0.5);
          put(q + 2, [67 + root], 1, 0.5);
        }
      }
    }, 32, 3),
  ];
}

export const gridSongs: GridSong[] = makeGridSongs();
