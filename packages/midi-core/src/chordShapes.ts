/**
 * 吉他（標準 EADGBE）與烏克麗麗（標準 re-entrant GCEA）的和弦按法圖。純邏輯。
 *
 * 弦的順序跟 instrument.ts 的 open 陣列一樣：index 0 是指板圖最左邊那根
 * （吉他 6 弦低音 E；烏克麗麗 4 弦高音 G），所以吉他 C 是 'x32010'、烏克麗麗 C 是 '0003'。
 *
 * 來源依序：
 * 1. library：手工確認過的常用按法（開放和弦、常見 7 / maj7 / m7 / sus，與「簡單版」）。
 * 2. shifted：把 library 的按法整個往上移 n 格，空弦變成第 n 格的封閉（例如 E → F 的 133211）。
 * 3. search：上面都沒有時，在四格範圍內搜尋按得到、而且音都對的按法。
 * 所以每個 parseChord 看得懂的和弦都會有按法（吉他斜線和弦極少數會退回原本和弦的按法，不彈低音）。
 *
 * 「音都對」的定義（測試也照這個檢查）：
 * - 發出的每個音都是和弦音（斜線低音也算）；
 * - 根音與定義和弦的音都在，只有完全五度可以省略；
 * - 吉他最低的音是根音（斜線和弦則是斜線低音）；easy 版本也可以是五度（只彈高音四弦的省略按法常常如此）；
 *   烏克麗麗是 re-entrant，不管最低音。
 * 烏克麗麗沒有斜線低音可言，斜線和弦用原本和弦的按法。
 */
import { mod12, parseChord, QUALITIES, type Chord, type ChordQuality } from './chords';
import { GUITAR, UKULELE, type StringInstrument } from './instrument';

export type ShapeInstrument = 'guitar' | 'ukulele';

/** 'x' = 不彈（悶掉），0 = 空弦，n = 第 n 格（絕對格數，不是相對 baseFret） */
export type StringFret = number | 'x';

/**
 * 難度：
 * - open：沒有封閉、不超過第 3 格、至少一根空弦（或全部空弦）
 * - partial：小封閉（2–3 根弦），或沒有空弦 / 超過第 3 格的按法
 * - barre：一根手指壓 4 根弦以上，或有封閉又按了 5 根以上的弦（例如 C 型封閉 x43121）
 */
export type ShapeDifficulty = 'open' | 'partial' | 'barre';

export interface Barre {
  fret: number;
  /** 壓住的弦（含），index 同 frets */
  fromString: number;
  toString: number;
}

export interface ChordShape {
  /** 這個按法彈出的和弦（標準寫法） */
  chord: string;
  instrument: ShapeInstrument;
  frets: StringFret[];
  /** 手指 1–4（食指 = 1）；空弦與不彈是 null */
  fingers: (number | null)[];
  /** 圖從第幾格開始畫：最高格 ≤ 4 時是 1，否則是最低的按壓格 */
  baseFret: number;
  barre?: Barre;
  difficulty: ShapeDifficulty;
  /** 「簡單版」：常見的省略按法（例如吉他 F 的 xx3211），音比較少 */
  easy?: boolean;
  source: 'library' | 'shifted' | 'search';
}

function tuning(instrument: ShapeInstrument): StringInstrument {
  return instrument === 'guitar' ? GUITAR : UKULELE;
}

// ───────────────────────── 常用按法 ─────────────────────────

/** [和弦, 格數, 手指, easy?]。格數與手指都是一弦一字元；手指 0 / x 代表不用手指 */
type Entry = [string, string, string, 'easy'?];

const GUITAR_LIBRARY: Entry[] = [
  // 大三和弦
  ['C', 'x32010', 'x32010'],
  ['D', 'xx0232', 'xx0132'],
  ['E', '022100', '023100'],
  ['F', '133211', '134211'],
  ['F', 'xx3211', 'xx3211', 'easy'],
  ['G', '320003', '210003'],
  ['A', 'x02220', 'x01230'],
  ['Bb', 'x13331', 'x12341'],
  ['Bb', 'xx3331', 'xx2341', 'easy'],
  ['B', 'x24442', 'x12341'],
  ['B', 'xx4442', 'xx2341', 'easy'],
  ['Eb', 'xx1343', 'xx1243', 'easy'],
  ['F#', 'xx4322', 'xx3211', 'easy'],
  ['Ab', 'xx1114', 'xx1114', 'easy'],
  // 小三和弦
  ['Am', 'x02210', 'x02310'],
  ['Em', '022000', '023000'],
  ['Dm', 'xx0231', 'xx0231'],
  ['Bm', 'x24432', 'x13421'],
  ['Bm', 'xx4432', 'xx3421', 'easy'],
  ['F#m', '244222', '134111'],
  ['F#m', 'xx4222', 'xx3111', 'easy'],
  ['Fm', '133111', '134111'],
  ['Fm', 'xx3111', 'xx3111', 'easy'],
  ['Gm', '355333', '134111'],
  ['Gm', 'xx5333', 'xx3111', 'easy'],
  ['Cm', 'x35543', 'x13421'],
  ['C#m', 'x46654', 'x13421'],
  ['Bbm', 'x13321', 'x13421'],
  ['Bbm', 'xx3321', 'xx3421', 'easy'],
  // 屬七
  ['C7', 'x32310', 'x32410'],
  ['D7', 'xx0212', 'xx0213'],
  ['E7', '020100', '020100'],
  ['G7', '320001', '320001'],
  ['A7', 'x02020', 'x02030'],
  ['B7', 'x21202', 'x21304'],
  ['F7', '131211', '131211'],
  // 大七
  ['Cmaj7', 'x32000', 'x32000'],
  ['Dmaj7', 'xx0222', 'xx0123'],
  ['Emaj7', '021100', '031200'],
  ['Fmaj7', 'xx3210', 'xx3210'],
  ['Gmaj7', '320002', '320001'],
  ['Amaj7', 'x02120', 'x02130'],
  // 小七
  ['Am7', 'x02010', 'x02010'],
  ['Em7', '022030', '012040'],
  ['Dm7', 'xx0211', 'xx0211'],
  ['Bm7', 'x20202', 'x10203'],
  // 掛留、加音
  ['Asus2', 'x02200', 'x01200'],
  ['Asus4', 'x02230', 'x01230'],
  ['Dsus2', 'xx0230', 'xx0130'],
  ['Dsus4', 'xx0233', 'xx0134'],
  ['Esus4', '022200', '023400'],
  ['Csus2', 'x30033', 'x10034'],
  ['Csus4', 'x33011', 'x34011'],
  ['Gsus4', '330013', '230014'],
  ['Cadd9', 'x32030', 'x21030'],
];

const UKULELE_LIBRARY: Entry[] = [
  // 大三和弦
  ['C', '0003', '0003'],
  ['C#', '1114', '1114'],
  ['D', '2220', '1230'],
  ['Eb', '0331', '0231'],
  ['E', '4442', '2341'],
  ['F', '2010', '2010'],
  ['F#', '3121', '3121'],
  ['G', '0232', '0132'],
  ['Ab', '5343', '3121'],
  ['A', '2100', '2100'],
  ['Bb', '3211', '3211'],
  ['B', '4322', '3211'],
  // 小三和弦
  ['Cm', '0333', '0111'],
  ['C#m', '1104', '1204'],
  ['Dm', '2210', '2310'],
  ['Ebm', '3321', '3421'],
  ['Em', '0432', '0321'],
  ['Fm', '1013', '1024'],
  ['F#m', '2120', '2130'],
  ['Gm', '0231', '0231'],
  ['G#m', '4342', '3241'],
  ['Am', '2000', '2000'],
  ['Bbm', '3111', '3111'],
  ['Bm', '4222', '3111'],
  // 屬七
  ['C7', '0001', '0001'],
  ['C#7', '1112', '1112'],
  ['D7', '2223', '1112'],
  ['Eb7', '3334', '1112'],
  ['E7', '1202', '1203'],
  ['F7', '2313', '2314'],
  ['F#7', '3424', '2314'],
  ['G7', '0212', '0213'],
  ['Ab7', '1323', '1324'],
  ['A7', '0100', '0100'],
  ['Bb7', '1211', '1211'],
  ['B7', '2322', '1211'],
  // 大七
  ['Cmaj7', '0002', '0001'],
  ['Dmaj7', '2224', '1113'],
  ['Fmaj7', '2413', '2413'],
  ['Gmaj7', '0222', '0123'],
  ['Amaj7', '1100', '1200'],
  // 小七
  ['Am7', '0000', '0000'],
  ['Dm7', '2213', '2314'],
  ['Em7', '0202', '0102'],
  ['Gm7', '0211', '0211'],
  ['Bm7', '2222', '1111'],
  ['Cm7', '3333', '1111'],
  // 掛留
  ['Csus2', '0233', '0134'],
  ['Csus4', '0013', '0013'],
  ['Dsus2', '2200', '1200'],
  ['Dsus4', '0230', '0120'],
  ['Gsus2', '0230', '0120'],
  ['Gsus4', '0233', '0134'],
  ['Asus4', '2200', '1200'],
  ['Esus4', '4400', '3400'],
];

function parseFrets(s: string): StringFret[] {
  return [...s].map((ch) => (ch === 'x' ? 'x' : Number(ch)));
}

function parseFingers(s: string): (number | null)[] {
  return [...s].map((ch) => (ch === 'x' || ch === '0' ? null : Number(ch)));
}

/** 同一根手指在同一格壓兩根以上的弦 → 封閉 */
function detectBarre(frets: StringFret[], fingers: (number | null)[]): Barre | undefined {
  let best: Barre | undefined;
  for (let f = 1; f <= 4; f++) {
    const strings = fingers.map((x, i) => (x === f ? i : -1)).filter((i) => i >= 0);
    if (strings.length < 2) continue;
    const fret = frets[strings[0]] as number;
    const barre = { fret, fromString: strings[0], toString: strings[strings.length - 1] };
    if (!best || barre.toString - barre.fromString > best.toString - best.fromString) best = barre;
  }
  return best;
}

function classify(frets: StringFret[], barre: Barre | undefined): ShapeDifficulty {
  const fretted = frets.filter((f): f is number => f !== 'x' && f > 0);
  if (barre) return barre.toString - barre.fromString + 1 >= 4 || fretted.length >= 5 ? 'barre' : 'partial';
  const hasOpen = frets.some((f) => f === 0);
  if ((hasOpen || !fretted.length) && Math.max(0, ...fretted) <= 3) return 'open';
  return 'partial';
}

function baseFretOf(frets: StringFret[]): number {
  const fretted = frets.filter((f): f is number => f !== 'x' && f > 0);
  if (!fretted.length || Math.max(...fretted) <= 4) return 1;
  return Math.min(...fretted);
}

function makeShape(
  chord: string,
  instrument: ShapeInstrument,
  frets: StringFret[],
  fingers: (number | null)[],
  source: ChordShape['source'],
  easy?: boolean,
): ChordShape {
  const barre = detectBarre(frets, fingers);
  const shape: ChordShape = { chord, instrument, frets, fingers, baseFret: baseFretOf(frets), difficulty: classify(frets, barre), source };
  if (barre) shape.barre = barre;
  if (easy) shape.easy = true;
  return shape;
}

interface LibShape {
  root: number;
  quality: ChordQuality;
  frets: StringFret[];
  fingers: (number | null)[];
  easy: boolean;
}

function buildLibrary(entries: Entry[]): LibShape[] {
  return entries.map(([name, frets, fingers, easy]) => {
    const c = parseChord(name);
    if (!c) throw new Error(`chord library: bad name ${name}`);
    return { root: c.root, quality: c.quality, frets: parseFrets(frets), fingers: parseFingers(fingers), easy: easy === 'easy' };
  });
}

/** 手工確認過的按法原始資料（唯讀；測試用來直接檢查每一列） */
export const CHORD_LIBRARY: Readonly<Record<ShapeInstrument, readonly { name: string; frets: string; fingers: string; easy: boolean }[]>> = {
  guitar: GUITAR_LIBRARY.map(([name, frets, fingers, easy]) => ({ name, frets, fingers, easy: easy === 'easy' })),
  ukulele: UKULELE_LIBRARY.map(([name, frets, fingers, easy]) => ({ name, frets, fingers, easy: easy === 'easy' })),
};

const LIBRARY: Record<ShapeInstrument, LibShape[]> = {
  guitar: buildLibrary(GUITAR_LIBRARY),
  ukulele: buildLibrary(UKULELE_LIBRARY),
};

// ───────────────────────── 驗證 ─────────────────────────

/** 按法實際發出的 MIDI 音高（依弦的順序，不含悶掉的弦） */
export function shapePitches(shape: Pick<ChordShape, 'instrument' | 'frets'>): number[] {
  const open = tuning(shape.instrument).open;
  const out: number[] = [];
  shape.frets.forEach((f, i) => {
    if (f !== 'x') out.push(open[i] + f);
  });
  return out;
}

/** 發出的音是不是正確拼出這個和弦（定義見檔案開頭）。fifthInBass：吉他最低音可以是五度（easy 版本用） */
export function shapeSpellsChord(instrument: ShapeInstrument, frets: readonly StringFret[], chord: Chord, fifthInBass = false): boolean {
  const open = tuning(instrument).open;
  const sounding: number[] = [];
  frets.forEach((f, i) => {
    if (f !== 'x') sounding.push(open[i] + f);
  });
  if (!sounding.length) return false;
  const info = QUALITIES[chord.quality];
  const tones = info.intervals.map((i) => mod12(chord.root + i));
  const allowed = new Set(tones);
  const useBass = instrument === 'guitar' && chord.bass !== null;
  if (useBass) allowed.add(chord.bass!);
  const pcs = new Set(sounding.map(mod12));
  for (const p of pcs) if (!allowed.has(p)) return false;
  for (const i of info.intervals) if (!info.optional.includes(i) && !pcs.has(mod12(chord.root + i))) return false;
  if (instrument === 'guitar') {
    const lowest = mod12(Math.min(...sounding));
    const fifth = info.intervals.find((i) => i === 6 || i === 7 || i === 8);
    const fifthOk = fifthInBass && !useBass && fifth !== undefined && lowest === mod12(chord.root + fifth);
    if (lowest !== (useBass ? chord.bass : chord.root) && !fifthOk) return false;
  }
  return true;
}

// ───────────────────────── 移位與搜尋 ─────────────────────────

/** 把按法往上移 n 格：空弦變成第 n 格的食指封閉，其他手指順延一號；需要第 5 根手指就放棄 */
function shiftShape(lib: LibShape, n: number, maxFret: number): { frets: StringFret[]; fingers: (number | null)[] } | null {
  if (n <= 0) return null;
  const hasOpen = lib.frets.some((f) => f === 0);
  const frets = lib.frets.map((f) => (f === 'x' ? 'x' : f + n));
  if (frets.some((f) => f !== 'x' && f > maxFret)) return null;
  if (!hasOpen) return { frets, fingers: [...lib.fingers] };
  const fingers = lib.frets.map((f, i) => (f === 'x' ? null : f === 0 ? 1 : (lib.fingers[i] ?? 0) + 1));
  if (fingers.some((f) => f !== null && f > 4)) return null;
  // 原本的封閉手指順延後，要確定食指封閉的弦之間沒有悶掉的弦
  const barreStrings = fingers.map((f, i) => (f === 1 ? i : -1)).filter((i) => i >= 0);
  if (barreStrings.length >= 2) {
    for (let i = barreStrings[0]; i <= barreStrings[barreStrings.length - 1]; i++) if (frets[i] === 'x') return null;
  }
  return { frets, fingers };
}

/** 依格數分配手指：最低格若有好幾根弦而且手指不夠就封閉 */
function assignFingers(frets: StringFret[]): (number | null)[] | null {
  const fretted = frets.map((f, i) => ({ f, i })).filter((x): x is { f: number; i: number } => x.f !== 'x' && x.f > 0);
  const fingers: (number | null)[] = frets.map(() => null);
  if (!fretted.length) return fingers;
  if (fretted.length <= 4) {
    fretted.sort((a, b) => a.f - b.f || a.i - b.i).forEach((x, k) => (fingers[x.i] = k + 1));
    return fingers;
  }
  const min = Math.min(...fretted.map((x) => x.f));
  const atMin = fretted.filter((x) => x.f === min).map((x) => x.i);
  const from = atMin[0];
  const to = atMin[atMin.length - 1];
  for (let i = from; i <= to; i++) if (frets[i] === 'x' || frets[i] === 0) return null;
  const above = fretted.filter((x) => x.f > min).sort((a, b) => a.f - b.f || a.i - b.i);
  if (above.length > 3) return null;
  for (const i of atMin) fingers[i] = 1;
  above.forEach((x, k) => (fingers[x.i] = k + 2));
  return fingers;
}

function searchShapes(chord: Chord, instrument: ShapeInstrument): { frets: StringFret[]; fingers: (number | null)[]; score: number }[] {
  const inst = tuning(instrument);
  const strings = inst.open.length;
  const info = QUALITIES[chord.quality];
  const allowed = new Set(info.intervals.map((i) => mod12(chord.root + i)));
  if (instrument === 'guitar' && chord.bass !== null) allowed.add(chord.bass);
  // 低音側最多悶 2 根（吉他）；高音側也可以悶（強力和弦、減和弦），但扣分。烏克麗麗最多悶 1 根
  const maxMutes = instrument === 'guitar' ? 3 : 1;
  const results = new Map<string, { frets: StringFret[]; fingers: (number | null)[]; score: number }>();
  for (let base = 1; base <= inst.frets - 3; base++) {
    const options: StringFret[][] = inst.open.map((open, s) => {
      const opts: StringFret[] = ['x'];
      if (allowed.has(mod12(open))) opts.push(0);
      for (let f = base; f <= base + 3; f++) if (allowed.has(mod12(open + f))) opts.push(f);
      return opts;
    });
    const current: StringFret[] = [];
    const walk = (s: number) => {
      if (s === strings) {
        // 悶掉的弦只能在兩側連續（中間不能悶）
        const mutes = current.filter((f) => f === 'x').length;
        if (mutes > maxMutes) return;
        const low = current.findIndex((f) => f !== 'x');
        let high = 0;
        while (current[strings - 1 - high] === 'x') high++;
        if (low < 0 || low + high !== mutes) return;
        if (instrument === 'guitar' && low > 2) return;
        if (!shapeSpellsChord(instrument, current, chord)) return;
        const fingers = assignFingers(current);
        if (!fingers) return;
        const frets = [...current];
        const key = frets.join(',');
        if (results.has(key)) return;
        const shape = makeShape('', instrument, frets, fingers, 'search');
        const level = shape.difficulty === 'open' ? 0 : shape.difficulty === 'partial' ? 1 : 2;
        const fretted = frets.filter((f): f is number => f !== 'x' && f > 0);
        const pcs = new Set(shapePitches({ instrument, frets }).map(mod12)).size;
        const score = level * 10 + Math.min(...fretted, 12) * 0.5 + low * 0.5 + high * (instrument === 'guitar' ? 1 : 3) - pcs * 0.8 + fretted.length * 0.2;
        results.set(key, { frets, fingers, score });
        return;
      }
      for (const o of options[s]) {
        current.push(o);
        walk(s + 1);
        current.pop();
      }
    };
    walk(0);
  }
  return [...results.values()].sort((a, b) => a.score - b.score);
}

// ───────────────────────── 對外 ─────────────────────────

const LEVEL: Record<ShapeDifficulty, number> = { open: 1, partial: 2, barre: 3 };

/**
 * 難度分數（越小越好）：open 1、partial 2、barre 3；
 * 高把位（最高格超過第 9 格）加 1，搜尋出來的（不常見）按法加 0.5。
 */
export function difficultyScore(shape: ChordShape): number {
  return LEVEL[shape.difficulty] + (maxFret(shape) > 9 ? 1 : 0) + (shape.source === 'search' ? 0.5 : 0);
}

const cache = new Map<string, ChordShape[]>();

/**
 * 這個和弦所有的按法，最推薦的在前面：library 標準按法、移位的標準按法、library easy、移位的 easy、搜尋。
 * 移位的按法依跨距、位置排序。吉他斜線和弦若找不到低音對的按法，退回原本和弦的按法（不彈低音）。看不懂的名稱回傳空陣列。結果有快取，請不要修改回傳的物件。
 */
export function chordShapes(name: string, instrument: ShapeInstrument): ChordShape[] {
  const key = `${instrument}:${name}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const parsed = parseChord(name);
  if (!parsed) return [];
  // 烏克麗麗沒有斜線低音：用原本和弦的按法
  const chord = instrument === 'ukulele' && parsed.bass !== null ? parseChord(parsed.rootName + QUALITIES[parsed.quality].suffix)! : parsed;
  const label = parsed.name;
  const inst = tuning(instrument);
  const out: ChordShape[] = [];
  const seen = new Set<string>();
  const add = (frets: StringFret[], fingers: (number | null)[], source: ChordShape['source'], easy: boolean) => {
    const k = frets.join(',');
    if (seen.has(k) || !shapeSpellsChord(instrument, frets, chord, easy)) return;
    seen.add(k);
    out.push(makeShape(label, instrument, frets, fingers, source, easy));
  };
  const lib = LIBRARY[instrument].filter((l) => l.quality === chord.quality);
  if (chord.bass === null) {
    for (const l of lib) if (l.root === chord.root) add(l.frets, l.fingers, 'library', l.easy);
    const shifted: ChordShape[] = [];
    for (const l of lib) {
      const n = mod12(chord.root - l.root);
      for (const shift of [n, n + 12]) {
        const moved = shiftShape(l, shift, inst.frets);
        if (moved && shapeSpellsChord(instrument, moved.frets, chord, l.easy) && !seen.has(moved.frets.join(','))) {
          seen.add(moved.frets.join(','));
          shifted.push(makeShape(label, instrument, moved.frets, moved.fingers, 'shifted', l.easy));
        }
      }
    }
    // 跨距小（E 型、A 型封閉比 C 型、D 型、G 型好按）、位置低的在前
    shifted.sort((a, b) => span(a) - span(b) || maxFret(a) - maxFret(b));
    out.push(...shifted);
  }
  if (out.length < 2) for (const r of searchShapes(chord, instrument).slice(0, 3)) add(r.frets, r.fingers, 'search', false);
  // 吉他斜線和弦找不到低音對的按法：退回原本和弦的按法（低音不會彈到），chord 仍標成斜線和弦
  if (!out.length && chord.bass !== null) {
    for (const s of chordShapes(chord.rootName + QUALITIES[chord.quality].suffix, instrument)) out.push({ ...s, chord: label });
  }
  out.sort((a, b) => sourceRank(a) - sourceRank(b));
  cache.set(key, out);
  return out;
}

/** 預設順序：標準按法（library、移位）都在 easy 前面，搜尋出來的最後 */
function sourceRank(s: ChordShape): number {
  if (s.source === 'search') return 4;
  return (s.easy ? 2 : 0) + (s.source === 'library' ? 0 : 1);
}

function span(s: ChordShape): number {
  const fretted = s.frets.filter((f): f is number => f !== 'x' && f > 0);
  return fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
}

function maxFret(s: ChordShape): number {
  return Math.max(0, ...s.frets.map((f) => (f === 'x' ? 0 : f)));
}

/**
 * 推薦的一個按法。easy = true 時挑 difficultyScore 最低的，同分時 easy 版本、library、低把位優先（例如吉他 F → xx3211）；
 * 否則用第一個（標準按法）。看不懂的名稱回傳 null。
 */
export function chordShape(name: string, instrument: ShapeInstrument, opts: { easy?: boolean } = {}): ChordShape | null {
  const all = chordShapes(name, instrument);
  if (!all.length) return null;
  if (!opts.easy) return all[0];
  // 同分時：標成 easy 的、手工確認的（library）、位置低的優先
  return [...all].sort(
    (a, b) =>
      difficultyScore(a) - difficultyScore(b) ||
      Number(!a.easy) - Number(!b.easy) ||
      Number(a.source !== 'library') - Number(b.source !== 'library') ||
      maxFret(a) - maxFret(b),
  )[0];
}
