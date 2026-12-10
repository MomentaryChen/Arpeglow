/**
 * 移調夾建議：給一首歌的和弦與樂器，找出夾在哪一格、改用哪個調的按法最好彈。純邏輯。
 *
 * 夾在第 c 格時，要聽起來是 X，手按的是 X 往下移 c 個半音的和弦（「按法調」）。
 * 每個和弦取最簡單的按法（chordShape 的 easy），難度分數乘上出現次數加總，總分越低越好。
 *
 * 和弦譜本身的 {capo: n}：譜上寫的和弦就是按法，實際聽到的是往上移 n 個半音。
 * 所以傳 ChordSheet 進來時，先把和弦換回實際音高再算。
 */
import { keyNamePrefersFlats, parseChord, transposeChord } from './chords';
import { chordShape, difficultyScore, type ChordShape, type ShapeInstrument } from './chordShapes';
import { sheetChords, type ChordSheet } from './chordSheet';

export interface CapoChord {
  /** 實際聽到的和弦（譜上寫的） */
  chord: string;
  /** 夾了移調夾之後手按的和弦 */
  shape: string;
  fingering: ChordShape;
  /** 這個和弦在歌裡出現幾次 */
  count: number;
  difficulty: number;
}

export interface CapoOption {
  capo: number;
  /** 按法的調（例如原曲 Bb、夾 3 → 'G'）。沒有給調時以第一個和弦當調 */
  shapeKey: string;
  /** 難度總分（每個和弦的難度 × 出現次數） */
  difficulty: number;
  /** 不重複的和弦，依第一次出現的順序 */
  chords: CapoChord[];
}

export interface CapoOptions {
  /** 最高夾到第幾格，預設 7 */
  maxCapo?: number;
  /** 回傳幾個選項，預設 3 */
  limit?: number;
  /** 實際聽到的調。沒給就用 sheet.meta.key，再沒有就用第一個和弦 */
  key?: string;
  /** 用最簡單的按法算難度（預設 true）；false 時用標準按法 */
  easy?: boolean;
}

/**
 * 回傳難度最低的幾個夾法（總分相同時夾得越低越前面）。
 * chords 是實際聽到的和弦（可重複，重複代表彈比較多次）；看不懂的和弦略過。
 */
export function suggestCapo(input: ChordSheet | readonly string[], instrument: ShapeInstrument, opts: CapoOptions = {}): CapoOption[] {
  let chords: string[];
  let key = opts.key;
  if (Array.isArray(input)) {
    chords = (input as readonly string[]).filter((c) => parseChord(c));
  } else {
    const sheet = input as ChordSheet;
    const capo = sheet.meta.capo ?? 0;
    chords = sheetChords(sheet).map((c) => transposeChord(c, capo));
    if (!key && sheet.meta.key && parseChord(sheet.meta.key)) key = transposeChord(sheet.meta.key, capo);
  }
  if (!chords.length) return [];
  if (!key || !parseChord(key)) key = chords[0];
  const maxCapo = Math.max(0, Math.min(opts.maxCapo ?? 7, 11));
  const counts = new Map<string, number>();
  for (const c of chords) counts.set(c, (counts.get(c) ?? 0) + 1);
  const options: CapoOption[] = [];
  for (let capo = 0; capo <= maxCapo; capo++) {
    const shapeKey = transposeChord(key, -capo);
    const flats = keyNamePrefersFlats(shapeKey) ?? false;
    const list: CapoChord[] = [];
    let total = 0;
    let ok = true;
    for (const [chord, count] of counts) {
      const shape = transposeChord(chord, -capo, { flats });
      const fingering = chordShape(shape, instrument, { easy: opts.easy ?? true });
      if (!fingering) {
        ok = false;
        break;
      }
      const difficulty = difficultyScore(fingering);
      total += difficulty * count;
      list.push({ chord, shape, fingering, count, difficulty });
    }
    if (ok) options.push({ capo, shapeKey: transposeChord(key, -capo, { flats }), difficulty: total, chords: list });
  }
  options.sort((a, b) => a.difficulty - b.difficulty || a.capo - b.capo);
  return options.slice(0, Math.max(1, opts.limit ?? 3));
}
