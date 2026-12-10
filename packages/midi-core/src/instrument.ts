/**
 * 練習的樂器。鋼琴沿用左右手；吉他與烏克麗麗各自用旋律或和弦，
 * 把同時響起的音收成這把琴一個把位按得下去的音。純邏輯。
 */
import type { Note } from './note';
import { CHORD_WINDOW_SEC, type Hand } from './practice';

export type InstrumentId = 'piano' | 'guitar' | 'ukulele';
/** 鋼琴是雙手／右手／左手；吉他與烏克麗麗是旋律／和弦 */
export type PracticeMethod = 'both' | 'right' | 'left' | 'melody' | 'chords';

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
  open: [40, 45, 50, 55, 59, 64],
  frets: 15,
};

/** 標準高音 G（re-entrant）。4 弦 G4 比 3 弦 C4 高。 */
export const UKULELE: StringInstrument = {
  id: 'ukulele',
  open: [67, 60, 64, 69],
  frets: 12,
};

/** 按弦跨距：空弦不計，按下去的品格最大減最小不超過這個 */
export const FRET_SPAN = 4;

export function stringInstrument(id: InstrumentId): StringInstrument | null {
  if (id === 'guitar') return GUITAR;
  if (id === 'ukulele') return UKULELE;
  return null;
}

export interface FretSpot {
  string: number;
  fret: number;
  pitch: number;
}

export function pitchAt(id: 'guitar' | 'ukulele', stringIndex: number, fret: number): number | null {
  const inst = stringInstrument(id);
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

export function arrangeForPractice(notes: Note[], instrument: InstrumentId, method: PracticeMethod): Note[] {
  if (instrument === 'piano') return notes;
  const inst = stringInstrument(instrument);
  if (!inst) return notes;
  const use = isMethodFor(instrument, method) ? method : defaultMethod(instrument);
  return groupNotes(notes).flatMap((group) => {
    const pitches = use === 'chords' ? chordPitches(group, inst) : [melodyPitch(group, inst)];
    return toNotes(group, pitches);
  });
}

export function placeOnFretboard(pitches: number[], id: 'guitar' | 'ukulele'): FretSpot[] {
  const inst = stringInstrument(id);
  if (!inst) return [];
  const unique: number[] = [];
  for (const pitch of pitches) if (!unique.includes(pitch)) unique.push(pitch);
  if (!unique.length) return [];
  return bestAssignment(inst, (pitch) => (unique.includes(pitch) ? pitch : null), unique.length);
}
