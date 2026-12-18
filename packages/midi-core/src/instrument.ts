/**
 * 練習的樂器。鋼琴沿用左右手；吉他與烏克麗麗可以用旋律或和弦，
 * 把同時響起的音收成這把琴一個把位按得下去的音；原本就是這把琴的譜可以照原譜彈。純邏輯。
 */
import type { Note } from './note';
import { CHORD_WINDOW_SEC, type Hand } from './practice';
import { GUITAR_OPEN, UKULELE_OPEN } from './openStrings';

export type InstrumentId = 'piano' | 'guitar' | 'ukulele';
/** 鋼琴是雙手／右手／左手；吉他與烏克麗麗是旋律／和弦／照原譜 */
export type PracticeMethod = 'both' | 'right' | 'left' | 'melody' | 'chords' | 'original';

export interface MethodInfo {
  id: PracticeMethod;
  label: string;
  hint: string;
}

export interface InstrumentInfo {
  id: InstrumentId;
  label: string;
  methods: MethodInfo[];
}

const PIANO_METHODS: MethodInfo[] = [
  { id: 'both', label: '雙手', hint: '左右手都要彈' },
  { id: 'right', label: '右手', hint: '只彈高音那一手' },
  { id: 'left', label: '左手', hint: '只彈低音那一手' },
];

const STRING_METHODS: MethodInfo[] = [
  { id: 'melody', label: '旋律', hint: '每個時間點只彈最高的那個音' },
  { id: 'chords', label: '和弦', hint: '收成這把琴一個把位按得下去的音' },
  { id: 'original', label: '照原譜', hint: '音照檔案彈，只把超出音域的音移八度。原本就是這把琴的譜用這個' },
];

export const INSTRUMENTS: readonly InstrumentInfo[] = [
  { id: 'piano', label: '鋼琴', methods: PIANO_METHODS },
  { id: 'guitar', label: '吉他', methods: STRING_METHODS },
  { id: 'ukulele', label: '烏克麗麗', methods: STRING_METHODS },
];

export function instrumentInfo(id: InstrumentId): InstrumentInfo {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
}

export function defaultMethod(id: InstrumentId): PracticeMethod {
  return id === 'piano' ? 'both' : 'melody';
}

export function isMethodFor(id: InstrumentId, method: PracticeMethod): boolean {
  return instrumentInfo(id).methods.some((m) => m.id === method);
}

/** 跟彈引擎的手：弦樂器用雙手（不切左右手），鋼琴用原本的練法 */
export function practiceHand(instrument: InstrumentId, method: PracticeMethod): Hand {
  if (instrument === 'piano' && (method === 'both' || method === 'right' || method === 'left')) return method;
  return 'both';
}

export interface StringInstrument {
  id: 'guitar' | 'ukulele';
  /**
   * 空弦 MIDI 音高。index 0 是指板圖最上面那一列（朝向自己的那根）：
   * 吉他 6 弦 E2、烏克麗麗 4 弦高音 G。
   */
  open: readonly number[];
  frets: number;
}

export const GUITAR: StringInstrument = {
  id: 'guitar',
  open: GUITAR_OPEN,
  frets: 15,
};

/** 標準高音 G（re-entrant）。4 弦 G4 比 3 弦 C4 高。 */
export const UKULELE: StringInstrument = {
  id: 'ukulele',
  open: UKULELE_OPEN,
  frets: 12,
};

/** 按弦跨距：空弦不計，按下去的品格最大減最小不超過這個 */
export const FRET_SPAN = 4;

/**
 * 這把琴。open 是另一組空弦音高（例如烏克麗麗低音 G），弦數要一樣才換，品數不變；
 * 不給（或弦數不對）就是標準定弦。純邏輯：要用哪一組由呼叫的人決定（網頁讀調音器的選擇）。
 */
export function stringInstrument(id: InstrumentId, open?: readonly number[] | null): StringInstrument | null {
  const base = id === 'guitar' ? GUITAR : id === 'ukulele' ? UKULELE : null;
  if (!base) return null;
  if (!open || open.length !== base.open.length || open.every((p, i) => p === base.open[i])) return base;
  return { ...base, open };
}

export interface FretSpot {
  string: number;
  fret: number;
  pitch: number;
}

export function pitchAt(id: 'guitar' | 'ukulele', stringIndex: number, fret: number, open?: readonly number[] | null): number | null {
  const inst = stringInstrument(id, open);
  if (!inst) return null;
  if (stringIndex < 0 || stringIndex >= inst.open.length) return null;
  if (fret < 0 || fret > inst.frets) return null;
  return inst.open[stringIndex] + fret;
}

export function soundingRange(inst: StringInstrument): { low: number; high: number } {
  let low = Infinity;
  let high = -Infinity;
  for (const open of inst.open) {
    low = Math.min(low, open);
    high = Math.max(high, open + inst.frets);
  }
  return { low, high };
}

/** 移八度，直到音高落在 low–high。音域比一個八度寬。 */
export function foldIntoRange(pitch: number, low: number, high: number): number {
  let p = pitch;
  let guard = 0;
  while (p < low && guard++ < 12) p += 12;
  guard = 0;
  while (p > high && guard++ < 12) p -= 12;
  if (p < low) return low;
  if (p > high) return high;
  return p;
}

interface Candidate {
  string: number;
  fret: number;
  pitch: number;
  key: number;
}

function windowCandidates(inst: StringInstrument, w: number, accept: (pitch: number) => number | null): Candidate[] {
  const hi = Math.min(inst.frets, w + FRET_SPAN);
  const out: Candidate[] = [];
  inst.open.forEach((open, stringIndex) => {
    for (let fret = 0; fret <= inst.frets; fret++) {
      const inWindow = fret === 0 || (fret >= w && fret <= hi);
      if (!inWindow) continue;
      const pitch = open + fret;
      const key = accept(pitch);
      if (key === null) continue;
      out.push({ string: stringIndex, fret, pitch, key });
    }
  });
  return out;
}

/** 在每個把位視窗裡，優先撿最低的品，盡量覆蓋更多 key。空弦隨時可用。 */
function bestAssignment(inst: StringInstrument, accept: (pitch: number) => number | null, targetCount: number): FretSpot[] {
  let best: FretSpot[] = [];
  let bestSpan = Infinity;
  let bestSum = Infinity;
  const consider = (spots: FretSpot[]) => {
    if (!spots.length) return;
    if (spots.length < best.length) return;
    const fretted = spots.filter((s) => s.fret > 0).map((s) => s.fret);
    const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
    if (span > FRET_SPAN) return;
    const sum = spots.reduce((a, s) => a + s.fret, 0);
    const better =
      spots.length > best.length ||
      (spots.length === best.length && (span < bestSpan || (span === bestSpan && sum < bestSum)));
    if (better) {
      best = spots;
      bestSpan = span;
      bestSum = sum;
    }
  };
  for (let w = 0; w <= inst.frets; w++) {
    const opts = windowCandidates(inst, w, accept);
    opts.sort((a, b) => a.fret - b.fret || a.string - b.string || a.pitch - b.pitch);
    const usedString = new Set<number>();
    const usedKey = new Set<number>();
    const spots: FretSpot[] = [];
    for (const opt of opts) {
      if (usedString.has(opt.string) || usedKey.has(opt.key)) continue;
      usedString.add(opt.string);
      usedKey.add(opt.key);
      spots.push({ string: opt.string, fret: opt.fret, pitch: opt.pitch });
      if (spots.length === targetCount) break;
    }
    consider(spots);
    if (best.length === targetCount && bestSpan === 0 && bestSum === 0) break;
  }
  return best.sort((a, b) => a.string - b.string);
}

function classesOf(group: Note[]): number[] {
  const out: number[] = [];
  for (const n of group) {
    const cls = ((n.pitch % 12) + 12) % 12;
    if (!out.includes(cls)) out.push(cls);
  }
  return out;
}

function melodyPitch(group: Note[], inst: StringInstrument): number {
  const { low, high } = soundingRange(inst);
  const top = Math.max(...group.map((n) => n.pitch));
  return foldIntoRange(top, low, high);
}

function chordPitches(group: Note[], inst: StringInstrument): number[] {
  if (group.length === 1) return [melodyPitch(group, inst)];
  const classes = classesOf(group);
  const spots = bestAssignment(
    inst,
    (pitch) => {
      const cls = ((pitch % 12) + 12) % 12;
      return classes.includes(cls) ? cls : null;
    },
    classes.length,
  );
  if (!spots.length) return [melodyPitch(group, inst)];
  return spots.map((s) => s.pitch).sort((a, b) => a - b);
}

function groupNotes(notes: Note[]): Note[][] {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const groups: Note[][] = [];
  let cur: Note[] | null = null;
  let t0 = 0;
  for (const n of sorted) {
    if (cur && n.start - t0 <= CHORD_WINDOW_SEC) {
      cur.push(n);
      continue;
    }
    cur = [n];
    t0 = n.start;
    groups.push(cur);
  }
  return groups;
}

function toNotes(group: Note[], pitches: number[]): Note[] {
  const start = Math.min(...group.map((n) => n.start));
  const end = Math.max(...group.map((n) => n.start + n.duration));
  const velocity = Math.max(...group.map((n) => n.velocity));
  const duration = Math.max(0.05, end - start);
  return pitches.map((pitch) => ({ pitch, start, duration, velocity }));
}

/**
 * 照原譜：每個音的開始、長度、力度都照檔案，只把超出音域的音移八度。
 * 移完跟同一組撞成同一個音高的只留一個（留比較長的）。同時按不下去的音不丟，指法那邊再標出來。
 */
function originalNotes(group: Note[], inst: StringInstrument): Note[] {
  const { low, high } = soundingRange(inst);
  const byPitch = new Map<number, Note>();
  for (const n of group) {
    const pitch = foldIntoRange(n.pitch, low, high);
    const prev = byPitch.get(pitch);
    if (!prev || n.duration > prev.duration) byPitch.set(pitch, { ...n, pitch });
  }
  return [...byPitch.values()].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** open：這把琴的空弦音高（例如烏克麗麗低音 G 的 4 弦 G3，G3–B3 就不用移八度）；不給是標準定弦 */
export function arrangeForPractice(notes: Note[], instrument: InstrumentId, method: PracticeMethod, open?: readonly number[] | null): Note[] {
  if (instrument === 'piano') return notes;
  const inst = stringInstrument(instrument, open);
  if (!inst) return notes;
  const use = isMethodFor(instrument, method) ? method : defaultMethod(instrument);
  return groupNotes(notes).flatMap((group) => {
    if (use === 'original') return originalNotes(group, inst);
    const pitches = use === 'chords' ? chordPitches(group, inst) : [melodyPitch(group, inst)];
    return toNotes(group, pitches);
  });
}

export function placeOnFretboard(pitches: number[], id: 'guitar' | 'ukulele', open?: readonly number[] | null): FretSpot[] {
  const inst = stringInstrument(id, open);
  if (!inst) return [];
  const unique: number[] = [];
  for (const pitch of pitches) if (!unique.includes(pitch)) unique.push(pitch);
  if (!unique.length) return [];
  return bestAssignment(inst, (pitch) => (unique.includes(pitch) ? pitch : null), unique.length);
}

/*
 * 整首曲子一起找指法：每一組在每個把位（食指所在的品）各找一個最好的按法，
 * 再用 Viterbi 沿著時間挑一條總成本最低的路。成本 = 換把位的距離 + 按法本身（跨距、按弦比空弦貴一點）+ 一點點偏好低把位。
 * 一組一組各自找最低的品，手會在指板上跳來跳去；一起找，手會盡量待在同一個把位。
 */

/** 換把位本身的成本（不管移多遠） */
const SHIFT_COST = 0.5;
/** 手每移一品 */
const MOVE_COST = 1;
/** 把位每高一品：同樣好按時，偏好低把位 */
const POSITION_COST = 0.06;
/** 按弦比空弦多一點：同樣在把位裡，空弦比較輕鬆 */
const FRETTED_COST = 0.3;
/** 按下去的品格跨距每一品 */
const SPAN_COST = 0.4;
/** 品格越高越貴一點點（同一個把位裡挑低的） */
const FRET_COST = 0.02;

/** 一組音在某個把位的按法 */
interface WindowPlan {
  spots: FretSpot[];
  /** 不含把位高低的成本 */
  cost: number;
  /** 有沒有按弦（全部空弦的話，手放在哪裡都一樣） */
  fretted: boolean;
}

/**
 * 把位 h：按弦的品要在 h..h+FRET_SPAN，空弦隨時可以用。
 * 先求按得下去的音最多，再求成本最低。一根弦只能一個音。
 */
function planInWindow(inst: StringInstrument, pitches: number[], h: number): WindowPlan {
  const hi = Math.min(inst.frets, h + FRET_SPAN);
  const options = pitches.map((pitch) => {
    const out: { string: number; fret: number }[] = [];
    inst.open.forEach((open, stringIndex) => {
      const fret = pitch - open;
      if (fret === 0 || (fret >= h && fret <= hi)) out.push({ string: stringIndex, fret });
    });
    return { pitch, out };
  });
  // 選擇少的先排，剪枝比較快
  options.sort((a, b) => a.out.length - b.out.length || a.pitch - b.pitch);
  const strings = inst.open.length;
  let best: FretSpot[] = [];
  let bestCost = Infinity;
  const chosen: FretSpot[] = [];
  const used = new Array<boolean>(strings).fill(false);
  const costOf = (spots: FretSpot[]) => {
    let lo = Infinity;
    let top = -Infinity;
    let fretted = 0;
    let sum = 0;
    for (const s of spots) {
      if (s.fret === 0) continue;
      fretted++;
      sum += s.fret;
      lo = Math.min(lo, s.fret);
      top = Math.max(top, s.fret);
    }
    return fretted * FRETTED_COST + (fretted ? top - lo : 0) * SPAN_COST + sum * FRET_COST;
  };
  const walk = (i: number) => {
    const bound = chosen.length + Math.min(options.length - i, strings - chosen.length);
    if (bound < best.length) return;
    if (i === options.length || chosen.length === strings) {
      if (chosen.length < best.length) return;
      const cost = costOf(chosen);
      if (chosen.length > best.length || cost < bestCost) {
        best = [...chosen];
        bestCost = cost;
      }
      return;
    }
    const { pitch, out } = options[i];
    for (const o of out) {
      if (used[o.string]) continue;
      used[o.string] = true;
      chosen.push({ string: o.string, fret: o.fret, pitch });
      walk(i + 1);
      chosen.pop();
      used[o.string] = false;
    }
    walk(i + 1);
  };
  walk(0);
  return {
    spots: best.sort((a, b) => a.string - b.string),
    cost: best.length ? bestCost : 0,
    fretted: best.some((s) => s.fret > 0),
  };
}

export interface GroupFingering {
  /** 這一組按得下去的音，依弦排序 */
  spots: FretSpot[];
  /** 跟同一組其他音同時按不下去（或超出音域）的音高 */
  missing: number[];
}

/**
 * 一整串依時間排好的組（每組是同時按下的音高），一起找指法：手盡量待在同一個把位。
 * 每一組按得下去的音數跟單獨找（placeOnFretboard）一樣多，只是挑的位置會顧到前後。
 * 每組最多 inst.frets 個把位，總共 O(組數 × 品數²)，幾千個音也很快；同樣的組只算一次。
 */
export function fingerSequence(groups: number[][], id: 'guitar' | 'ukulele', open?: readonly number[] | null): GroupFingering[] {
  const inst = stringInstrument(id, open);
  if (!inst || !groups.length) return groups.map((g) => ({ spots: [], missing: [...new Set(g)] }));
  const H = inst.frets;
  // 把位 1..H，索引 0 不用
  const cache = new Map<string, WindowPlan[]>();
  const plans = groups.map((g) => {
    const unique = [...new Set(g)].sort((a, b) => a - b);
    const key = unique.join(',');
    let perWindow = cache.get(key);
    if (!perWindow) {
      perWindow = [];
      for (let h = 1; h <= H; h++) perWindow[h] = planInWindow(inst, unique, h);
      cache.set(key, perWindow);
    }
    return { unique, perWindow };
  });
  /** 這一組在把位 h 的成本；按得下去的音比最多的少，就不能選 */
  const local = (perWindow: WindowPlan[], most: number, h: number) => {
    const p = perWindow[h];
    if (p.spots.length < most) return Infinity;
    return p.cost + (p.fretted ? h * POSITION_COST : 0);
  };
  const move = (a: number, b: number) => (a === b ? 0 : SHIFT_COST + MOVE_COST * Math.abs(a - b));

  const n = plans.length;
  const back: Int8Array[] = [];
  let prev = new Float64Array(H + 1).fill(Infinity);
  {
    const { perWindow } = plans[0];
    const most = Math.max(...perWindow.slice(1).map((p) => p.spots.length));
    for (let h = 1; h <= H; h++) prev[h] = local(perWindow, most, h);
  }
  back.push(new Int8Array(H + 1));
  for (let i = 1; i < n; i++) {
    const { perWindow } = plans[i];
    const most = Math.max(...perWindow.slice(1).map((p) => p.spots.length));
    const cur = new Float64Array(H + 1).fill(Infinity);
    const from = new Int8Array(H + 1);
    for (let h = 1; h <= H; h++) {
      const here = local(perWindow, most, h);
      if (here === Infinity) continue;
      let bestCost = Infinity;
      let bestFrom = 1;
      for (let g = 1; g <= H; g++) {
        if (prev[g] === Infinity) continue;
        const c = prev[g] + move(g, h);
        if (c < bestCost) {
          bestCost = c;
          bestFrom = g;
        }
      }
      cur[h] = bestCost + here;
      from[h] = bestFrom;
    }
    back.push(from);
    prev = cur;
  }
  let h = 1;
  for (let g = 2; g <= H; g++) if (prev[g] < prev[h]) h = g;
  const out: GroupFingering[] = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const { unique, perWindow } = plans[i];
    const spots = perWindow[h].spots;
    const placed = new Set(spots.map((s) => s.pitch));
    out[i] = { spots, missing: unique.filter((p) => !placed.has(p)) };
    h = back[i][h];
  }
  return out;
}
