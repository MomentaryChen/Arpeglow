/**
 * 左手手指編號：1 食指、2 中指、3 無名指、4 小指，空弦是 0（不用姆指）。純邏輯。
 *
 * 弦與品照 fingerSequence 已經找好的結果，這裡只決定用哪根手指按，不改位置。
 * - 把位（食指所在的品）：整首一起用一個小 Viterbi 找，能不換就不換；換的地方標 shiftTo。
 *   一個把位是 p..p+3 四格，一格一根手指；小指多伸一格（p+4）算「伸展」（stretch），比換把位便宜一點。
 * - 同時按的音（3 個以上）：弦與品跟和弦按法庫（CHORD_LIBRARY 與它往上移的封閉按法）某個按法對得上，就用那個按法的手指；
 *   對不上就在把位裡依品排手指，最低那格有好幾根相鄰的弦就用食指封閉。
 * - 只看弦號與品，所以烏克麗麗高音 G 與低音 G 一樣（低音 G 只是 4 弦低八度，按法相同）。
 */
import { chordShapes, CHORD_LIBRARY, type ShapeInstrument, type StringFret } from './chordShapes';
import { parseChord, QUALITIES } from './chords';
import { stringInstrument } from './instrument';

/** 一個按弦位置：弦（index 同 instrument.ts 的 open）與品，0 = 空弦 */
export interface Fretting {
  string: number;
  fret: number;
}

export interface Barre {
  fret: number;
  fromString: number;
  toString: number;
}

export interface GroupFingers {
  /** 跟輸入的 spots 同順序；空弦是 0 */
  fingers: number[];
  /** 把位：食指在第幾品（全部空弦時沿用前一組） */
  position: number;
  /** 這一組要換把位：移到第幾把位。第一組不在第 1 把位也會標 */
  shiftTo?: number;
  /** 小指要多伸一格（按到 position + 4） */
  stretch: boolean;
  /** 一根手指壓兩根以上的弦 */
  barre?: Barre;
  /** 對上和弦按法庫的哪個和弦 */
  shape?: string;
}

/** 換把位本身的成本 */
const SHIFT_COST = 1;
/** 每移一品再加一點：同樣要換時，換近一點 */
const MOVE_COST = 0.02;
/** 小指伸一格：比換過去再換回來便宜 */
const STRETCH_COST = 0.8;
/** 同樣按得到時，偏好食指在最低的那格（第 1 把位例外：開放把位本來就是一格一指） */
const LOW_INDEX_COST = 0.02;
/** 不在第 1 把位的一點點成本，讓第 1 把位在平手時勝出 */
const OFF_FIRST_COST = 0.005;

const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

interface IndexedShape {
  chord: string;
  frets: StringFret[];
  fingers: (number | null)[];
}

const shapeCache = new Map<ShapeInstrument, IndexedShape[]>();

/**
 * 按法庫裡的按法（手工的 library 與往上移的 shifted，不含搜尋出來的），每種弦與品只留第一個。
 * 順序：手工確認的在前，再來是移位的；同一類照和弦庫的順序、根音 C 到 B。
 */
function libraryShapes(instrument: ShapeInstrument): IndexedShape[] {
  const hit = shapeCache.get(instrument);
  if (hit) return hit;
  const suffixes: string[] = [];
  for (const { name } of CHORD_LIBRARY[instrument]) {
    const c = parseChord(name);
    if (!c) continue;
    const suffix = QUALITIES[c.quality].suffix;
    if (!suffixes.includes(suffix)) suffixes.push(suffix);
  }
  const library: IndexedShape[] = [];
  const shifted: IndexedShape[] = [];
  const seen = new Set<string>();
  for (const suffix of suffixes) {
    for (const root of ROOTS) {
      for (const s of chordShapes(root + suffix, instrument)) {
        if (s.source === 'search') continue;
        const key = s.frets.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        (s.source === 'library' ? library : shifted).push({ chord: s.chord, frets: s.frets, fingers: s.fingers });
      }
    }
  }
  const out = [...library, ...shifted];
  shapeCache.set(instrument, out);
  return out;
}

/**
 * 跟這組弦與品對得上的按法：每個音都在按法裡同一根弦同一格。
 * 完全一樣的優先，再來是多出來的弦最少的，同樣多照按法庫的順序。
 */
function matchShape(spots: readonly Fretting[], instrument: ShapeInstrument): IndexedShape | null {
  let best: IndexedShape | null = null;
  let bestExtra = Infinity;
  for (const shape of libraryShapes(instrument)) {
    if (shape.frets.length <= Math.max(...spots.map((s) => s.string))) continue;
    if (!spots.every((s) => shape.frets[s.string] === s.fret)) continue;
    const sounding = shape.frets.filter((f) => f !== 'x').length;
    const extra = sounding - spots.length;
    if (extra < bestExtra) {
      best = shape;
      bestExtra = extra;
      if (extra === 0) break;
    }
  }
  return best;
}

/** 這組按弦的音在把位 p 的成本；按不到是 Infinity。stretch：要不要小指伸一格 */
function localCost(fretted: number[], p: number): { cost: number; stretch: boolean } {
  if (!fretted.length) return { cost: 0, stretch: false };
  const lo = Math.min(...fretted);
  const hi = Math.max(...fretted);
  if (p > lo) return { cost: Infinity, stretch: false };
  const pref = p === 1 ? 0 : LOW_INDEX_COST * (lo - p) + OFF_FIRST_COST;
  if (hi <= p + 3) return { cost: pref, stretch: false };
  if (hi === p + 4) return { cost: pref + STRETCH_COST, stretch: true };
  return { cost: Infinity, stretch: false };
}

/** 一組在把位 p 的手指（依弦與品，沒對上按法庫時用） */
function fingersInPosition(spots: readonly Fretting[], p: number): number[] {
  const out = spots.map(() => 0);
  const fretted = spots
    .map((s, i) => ({ ...s, i }))
    .filter((s) => s.fret > 0)
    .sort((a, b) => a.fret - b.fret || a.string - b.string);
  if (!fretted.length) return out;
  const lo = fretted[0].fret;
  const atLow = fretted.filter((s) => s.fret === lo);
  const strings = atLow.map((s) => s.string).sort((a, b) => a - b);
  const from = strings[0];
  const to = strings[strings.length - 1];
  const consecutive = to - from + 1 === strings.length;
  const openBetween = spots.some((s) => s.fret === 0 && s.string > from && s.string < to);
  // 封閉：食指剛好在最低那格，最低那格有好幾根相鄰的弦；或手指不夠用
  const barre = atLow.length >= 2 && !openBetween && ((consecutive && p === lo) || fretted.length > 4);
  const assign = (notes: typeof fretted, base: number, first: number) => {
    // 一格一指：理想是 fret - base + first；同一組要嚴格遞增，最多到 4
    const f = notes.map((s) => Math.max(first, s.fret - base + first));
    for (let k = 1; k < f.length; k++) f[k] = Math.max(f[k], f[k - 1] + 1);
    for (let k = f.length - 1; k >= 0; k--) {
      const cap = k === f.length - 1 ? 4 : f[k + 1] - 1;
      f[k] = Math.max(first, Math.min(f[k], cap, 4 - (f.length - 1 - k)));
    }
    notes.forEach((s, k) => (out[s.i] = Math.min(4, f[k])));
  };
  if (barre) {
    for (const s of atLow) out[s.i] = 1;
    assign(
      fretted.filter((s) => s.fret > lo),
      lo,
      2,
    );
  } else {
    assign(fretted, p, 1);
  }
  return out;
}

/** 同一根手指在同一格壓了兩根以上的弦：封閉（取壓最多弦的那一根） */
function barreOf(spots: readonly Fretting[], fingers: number[]): Barre | undefined {
  let best: Barre | undefined;
  for (let f = 1; f <= 4; f++) {
    const at = spots.filter((s, i) => fingers[i] === f && s.fret > 0);
    if (at.length < 2 || at.some((s) => s.fret !== at[0].fret)) continue;
    const ss = at.map((s) => s.string);
    const barre = { fret: at[0].fret, fromString: Math.min(...ss), toString: Math.max(...ss) };
    if (!best || barre.toString - barre.fromString > best.toString - best.fromString) best = barre;
  }
  return best;
}

/**
 * 整首（依時間排好的每一組弦與品）的手指編號。同一組裡同一根弦只會有一個音（fingerSequence 的結果就是這樣）。
 * 回傳跟 groups 一樣長；每組的 fingers 跟那組的 spots 同順序。
 */
export function fingerNumbers(groups: readonly (readonly Fretting[])[], instrument: 'guitar' | 'ukulele'): GroupFingers[] {
  const inst = stringInstrument(instrument);
  const P = inst?.frets ?? 15;
  const n = groups.length;
  if (!n) return [];
  const frettedOf = groups.map((g) => g.filter((s) => s.fret > 0).map((s) => s.fret));
  // 先對按法庫：對上的組用按法的手指
  const matches = groups.map((spots, i) => (spots.length >= 3 && frettedOf[i].length ? matchShape(spots, instrument) : null));
  /**
   * 對上按法、而且沒有空弦（封閉或可移動的按法）：把位就是食指那格，不然「第 1 把位」會配上按在第 2 格的食指。
   * 有空弦的開放按法（例如 G 320003）照一般的範圍，C → G 之間才不會多出換把位。
   */
  const pinned = groups.map((spots, i) => {
    const m = matches[i];
    if (!m || spots.some((s) => s.fret === 0)) return null;
    const index = spots.find((s) => m.fingers[s.string] === 1);
    return index ? index.fret : null;
  });
  const local = frettedOf.map((fretted, i) => {
    const row: { cost: number; stretch: boolean }[] = [];
    const pin = pinned[i];
    for (let p = 1; p <= P; p++) row[p] = pin === null ? localCost(fretted, p) : { cost: p === pin ? 0 : Infinity, stretch: false };
    // 跨距太大（不該發生）：食指放最低那格
    if (row.slice(1).every((c) => c.cost === Infinity)) row[Math.min(P, Math.min(...fretted))] = { cost: 0, stretch: true };
    return row;
  });
  const move = (a: number, b: number) => (a === b ? 0 : SHIFT_COST + MOVE_COST * Math.abs(a - b));

  // Viterbi：每組每個把位的最低總成本
  let prev = new Float64Array(P + 1).fill(Infinity);
  for (let p = 1; p <= P; p++) prev[p] = local[0][p].cost;
  const back: Int16Array[] = [new Int16Array(P + 1)];
  for (let i = 1; i < n; i++) {
    const cur = new Float64Array(P + 1).fill(Infinity);
    const from = new Int16Array(P + 1);
    for (let p = 1; p <= P; p++) {
      const here = local[i][p].cost;
      if (here === Infinity) continue;
      let best = Infinity;
      let bestFrom = 1;
      for (let q = 1; q <= P; q++) {
        if (prev[q] === Infinity) continue;
        const c = prev[q] + move(q, p);
        if (c < best - 1e-9) {
          best = c;
          bestFrom = q;
        }
      }
      cur[p] = best + here;
      from[p] = bestFrom;
    }
    back.push(from);
    prev = cur;
  }
  let p = 1;
  for (let q = 2; q <= P; q++) if (prev[q] < prev[p] - 1e-9) p = q;
  const positions = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) {
    positions[i] = p;
    p = back[i][p];
  }

  const out: GroupFingers[] = [];
  let lastFretted = 1;
  for (let i = 0; i < n; i++) {
    const spots = groups[i];
    const pos = positions[i];
    const hasFretted = frettedOf[i].length > 0;
    let fingers: number[];
    let shape: string | undefined;
    const matched = matches[i];
    if (matched) {
      fingers = spots.map((s) => (s.fret === 0 ? 0 : (matched.fingers[s.string] ?? 0)));
      shape = matched.chord;
    } else {
      fingers = fingersInPosition(spots, pos);
    }
    const g: GroupFingers = { fingers, position: pos, stretch: local[i][pos].stretch };
    if (hasFretted && pos !== lastFretted) g.shiftTo = pos;
    if (hasFretted) lastFretted = pos;
    const barre = barreOf(spots, fingers);
    if (barre) g.barre = barre;
    if (shape) g.shape = shape;
    out.push(g);
  }
  return out;
}

/** 手指的中文名稱：0 空弦 */
export function fingerName(finger: number): string {
  return ['空弦', '食指', '中指', '無名指', '小指'][finger] ?? '';
}
