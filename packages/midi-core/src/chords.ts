/**
 * 和弦名稱：解析、拼寫、移調、簡化，以及從一組音猜和弦。純邏輯。
 *
 * 支援的寫法（大小寫有分別，根音一定大寫）：
 *   根音   A–G，可加 # / b（也接受 ♯ / ♭）
 *   性質   見 QUALITIES 的別名，例如 C、Cm、C7、Cmaj7、CM7、Cm7、C6、Cm6、Cadd9、C9、
 *          Csus2、Csus4（Csus）、C7sus4、Cdim、Cdim7、Cm7b5（Cø）、Caug（C+）、C5
 *   低音   /X，例如 C/E、D/F#（低音不在和弦音裡也可以，例如 C/D）
 * 解析不了的字串（例如 Cmaj13、N.C.）一律回傳 null，呼叫的人自己決定怎麼處理。
 *
 * 音高類別（pitch class）是 0–11，0 = C。
 */

export type PitchClass = number;

/** 和弦性質的代號。major 用 'maj'，其他與標準寫法的後綴相同 */
export type ChordQuality =
  | 'maj'
  | 'm'
  | '7'
  | 'maj7'
  | 'm7'
  | '6'
  | 'm6'
  | 'add9'
  | '9'
  | 'sus2'
  | 'sus4'
  | '7sus4'
  | 'dim'
  | 'dim7'
  | 'm7b5'
  | 'aug'
  | '5';

export interface QualityInfo {
  id: ChordQuality;
  /** 標準寫法的後綴（major 是空字串） */
  suffix: string;
  /** 從根音算起的半音數，第一個一定是 0 */
  intervals: readonly number[];
  /** 可以省略的音（目前只有完全五度）；其餘都是定義這個和弦的音 */
  optional: readonly number[];
  /** 其他寫法 */
  aliases: readonly string[];
}

export const QUALITIES: Readonly<Record<ChordQuality, QualityInfo>> = {
  maj: { id: 'maj', suffix: '', intervals: [0, 4, 7], optional: [7], aliases: ['', 'M', 'maj', 'major'] },
  m: { id: 'm', suffix: 'm', intervals: [0, 3, 7], optional: [7], aliases: ['m', 'min', 'mi', '-'] },
  '7': { id: '7', suffix: '7', intervals: [0, 4, 7, 10], optional: [7], aliases: ['7', 'dom7'] },
  maj7: { id: 'maj7', suffix: 'maj7', intervals: [0, 4, 7, 11], optional: [7], aliases: ['maj7', 'M7', 'ma7', 'Δ', 'Δ7', 'j7'] },
  m7: { id: 'm7', suffix: 'm7', intervals: [0, 3, 7, 10], optional: [7], aliases: ['m7', 'min7', 'mi7', '-7'] },
  '6': { id: '6', suffix: '6', intervals: [0, 4, 7, 9], optional: [7], aliases: ['6', 'M6', 'maj6'] },
  m6: { id: 'm6', suffix: 'm6', intervals: [0, 3, 7, 9], optional: [7], aliases: ['m6', 'min6', '-6'] },
  add9: { id: 'add9', suffix: 'add9', intervals: [0, 4, 7, 2], optional: [7], aliases: ['add9', 'add2'] },
  '9': { id: '9', suffix: '9', intervals: [0, 4, 7, 10, 2], optional: [7], aliases: ['9'] },
  sus2: { id: 'sus2', suffix: 'sus2', intervals: [0, 2, 7], optional: [], aliases: ['sus2', '2'] },
  sus4: { id: 'sus4', suffix: 'sus4', intervals: [0, 5, 7], optional: [], aliases: ['sus4', 'sus'] },
  '7sus4': { id: '7sus4', suffix: '7sus4', intervals: [0, 5, 7, 10], optional: [7], aliases: ['7sus4', '7sus'] },
  dim: { id: 'dim', suffix: 'dim', intervals: [0, 3, 6], optional: [], aliases: ['dim', 'o', '°'] },
  dim7: { id: 'dim7', suffix: 'dim7', intervals: [0, 3, 6, 9], optional: [], aliases: ['dim7', 'o7', '°7'] },
  m7b5: { id: 'm7b5', suffix: 'm7b5', intervals: [0, 3, 6, 10], optional: [], aliases: ['m7b5', 'm7-5', 'min7b5', 'ø', 'ø7'] },
  aug: { id: 'aug', suffix: 'aug', intervals: [0, 4, 8], optional: [], aliases: ['aug', '+', '+5', '#5'] },
  '5': { id: '5', suffix: '5', intervals: [0, 7], optional: [], aliases: ['5'] },
};

/** chordFromPitches 平手時的偏好順序（越前面越常見） */
const QUALITY_ORDER: ChordQuality[] = [
  'maj', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', '6', 'm6', 'dim', 'aug', 'add9', '9', '7sus4', 'm7b5', 'dim7', '5',
];

const ALIAS_TO_QUALITY = new Map<string, ChordQuality>();
for (const q of Object.values(QUALITIES)) for (const a of q.aliases) ALIAS_TO_QUALITY.set(a, q.id);

export interface Chord {
  /** 標準寫法，例如 'C#m7'、'Bb/D'；保留原本的升降記號拼法 */
  name: string;
  root: PitchClass;
  /** 根音拼法，例如 'C#'、'Bb' */
  rootName: string;
  quality: ChordQuality;
  /** 斜線低音；沒有就是 null */
  bass: PitchClass | null;
  bassName: string | null;
  /** 和弦音（依 QUALITIES.intervals 順序，從根音開始）；斜線低音不在裡面時接在最後 */
  pitchClasses: PitchClass[];
}

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function mod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

/** 音名拼法：flats = true 用降記號（Bb），否則用升記號（A#） */
export function pitchClassName(pc: PitchClass, flats = false): string {
  return (flats ? FLAT_NAMES : SHARP_NAMES)[mod12(pc)];
}

function parseNote(letter: string, acc: string): { pc: number; name: string } {
  const a = acc === '♯' ? '#' : acc === '♭' ? 'b' : acc;
  const shift = a === '#' ? 1 : a === 'b' ? -1 : 0;
  return { pc: mod12(LETTER_PC[letter] + shift), name: letter + a };
}

const CHORD_RE = /^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/;

/** 解析和弦名稱；看不懂就回傳 null（不會丟例外） */
export function parseChord(text: string): Chord | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  const suffix = m[3].replace(/[()]/g, '');
  const quality = ALIAS_TO_QUALITY.get(suffix);
  if (!quality) return null;
  const root = parseNote(m[1], m[2]);
  const bass = m[4] ? parseNote(m[4], m[5] ?? '') : null;
  return makeChord(root.pc, root.name, quality, bass ? bass.pc : null, bass ? bass.name : null);
}

function makeChord(root: number, rootName: string, quality: ChordQuality, bass: number | null, bassName: string | null): Chord {
  const pcs = QUALITIES[quality].intervals.map((i) => mod12(root + i));
  // C/C 這種低音就是根音的寫法，當成沒有斜線
  if (bass !== null && bass === root) {
    bass = null;
    bassName = null;
  }
  if (bass !== null && !pcs.includes(bass)) pcs.push(bass);
  const name = rootName + QUALITIES[quality].suffix + (bassName ? `/${bassName}` : '');
  return { name, root, rootName, quality, bass, bassName, pitchClasses: pcs };
}

export function isChordName(text: string): boolean {
  return parseChord(text) !== null;
}

/** 標準寫法（別名統一，例如 'CM7' → 'Cmaj7'、'Csus' → 'Csus4'）；看不懂就原樣回傳 */
export function normalizeChord(text: string): string {
  return parseChord(text)?.name ?? text;
}

const FLAT_MAJOR_KEYS = new Set([5, 10, 3, 8, 1]); // F Bb Eb Ab Db

/**
 * 以這個根音當調性時，用降記號拼比較自然嗎？
 * 大調：F、Bb、Eb、Ab、Db 用降記號，其他（含 F#）用升記號；小調看關係大調（Dm → F → 降記號）。
 */
export function keyPrefersFlats(root: PitchClass, minor = false): boolean {
  return FLAT_MAJOR_KEYS.has(mod12(minor ? root + 3 : root));
}

function isMinorish(q: ChordQuality): boolean {
  return q === 'm' || q === 'm7' || q === 'm6' || q === 'dim' || q === 'm7b5' || q === 'dim7';
}

/** 一個調（或和弦）名稱用降記號比較自然嗎？看不懂回傳 null */
export function keyNamePrefersFlats(key: string): boolean | null {
  const c = parseChord(key);
  if (!c) return null;
  return keyPrefersFlats(c.root, isMinorish(c.quality));
}

export interface SpellOptions {
  /** 指定用降記號（true）或升記號（false）。沒給就看移調後的和弦自己當調性時的習慣（keyPrefersFlats） */
  flats?: boolean;
}

/** 把和弦物件寫回字串，根音與低音照 flats 重新拼 */
export function spellChord(chord: Chord, opts: SpellOptions = {}): string {
  const flats = opts.flats ?? keyPrefersFlats(chord.root, isMinorish(chord.quality));
  const bass = chord.bass === null ? '' : `/${pitchClassName(chord.bass, flats)}`;
  return pitchClassName(chord.root, flats) + QUALITIES[chord.quality].suffix + bass;
}

/**
 * 移調 semitones 個半音（可為負）。看不懂的名稱原樣回傳。
 * 整首歌移調時請用 transposeSheet，或自己用目標調決定 flats，讓整首的拼法一致。
 */
export function transposeChord(name: string, semitones: number, opts: SpellOptions = {}): string {
  const c = parseChord(name);
  if (!c) return name;
  const moved = makeChord(mod12(c.root + semitones), '', c.quality, c.bass === null ? null : mod12(c.bass + semitones), '');
  return spellChord(moved, opts);
}

/**
 * 簡化等級：
 * | level     | 結果 |
 * |-----------|------|
 * | 'full'    | 只統一寫法，不改和弦 |
 * | 'seventh' | 拿掉斜線低音；add9 / 6 → 三和弦、m6 → m、9 → 7；保留 7、maj7、m7、sus、dim、aug 等 |
 * | 'triad'   | 拿掉斜線低音，只剩 大三 / 小三 / dim / aug：7、maj7、6、add9、9、sus2、sus4、7sus4、5 → 大三；m7、m6 → m；dim7、m7b5 → dim |
 */
export type SimplifyLevel = 'full' | 'seventh' | 'triad';

const TO_SEVENTH: Partial<Record<ChordQuality, ChordQuality>> = { add9: 'maj', '6': 'maj', m6: 'm', '9': '7' };
const TO_TRIAD: Record<ChordQuality, ChordQuality> = {
  maj: 'maj', m: 'm', '7': 'maj', maj7: 'maj', m7: 'm', '6': 'maj', m6: 'm', add9: 'maj', '9': 'maj',
  sus2: 'maj', sus4: 'maj', '7sus4': 'maj', dim: 'dim', dim7: 'dim', m7b5: 'dim', aug: 'aug', '5': 'maj',
};

/** 例：simplifyChord('Cmaj7', 'triad') → 'C'、('Am7','triad') → 'Am'、('C/E','triad') → 'C'。看不懂原樣回傳 */
export function simplifyChord(name: string, level: SimplifyLevel = 'triad'): string {
  const c = parseChord(name);
  if (!c) return name;
  if (level === 'full') return c.name;
  const q = level === 'triad' ? TO_TRIAD[c.quality] : (TO_SEVENTH[c.quality] ?? c.quality);
  return c.rootName + QUALITIES[q].suffix;
}

/**
 * 從一組 MIDI 音高猜最合適的和弦名稱（例如之後從 MIDI 或音訊抓和弦）。
 * 規則：
 * - 每個音高類別都必須是和弦音；唯一的例外是最低音，可以當成斜線低音。
 * - 定義和弦的音都要在，只有完全五度可以缺。
 * - 至少要有三個和弦音（只有兩個音時只認強力和弦 C5）。
 * - 多個候選時：多出來的低音、斜線、缺五度扣分，再依常見程度（QUALITY_ORDER）排。
 * 找不到回傳 null。拼法用 keyPrefersFlats。
 */
export function chordFromPitches(pitches: readonly number[]): string | null {
  if (!pitches.length) return null;
  const pcs = new Set(pitches.map(mod12));
  const bass = mod12(Math.min(...pitches));
  let best = null as { score: number; chord: Chord } | null;
  for (const root of pcs) {
    for (let rank = 0; rank < QUALITY_ORDER.length; rank++) {
      const q = QUALITY_ORDER[rank];
      const info = QUALITIES[q];
      const tones = info.intervals.map((i) => mod12(root + i));
      const required = info.intervals.filter((i) => !info.optional.includes(i)).map((i) => mod12(root + i));
      if (!required.every((t) => pcs.has(t))) continue;
      const extra = [...pcs].filter((p) => !tones.includes(p));
      if (extra.length > 1 || (extra.length === 1 && extra[0] !== bass)) continue;
      const matched = tones.filter((t) => pcs.has(t)).length;
      if (q !== '5' && matched < 3) continue;
      const missing = tones.length - matched;
      const slash = bass !== root;
      const score = extra.length * 2 + (slash ? 1 : 0) + missing * 0.5 + rank * 0.01;
      if (!best || score < best.score) {
        const flats = keyPrefersFlats(root, isMinorish(q));
        best = { score, chord: makeChord(root, pitchClassName(root, flats), q, slash ? bass : null, slash ? pitchClassName(bass, flats) : null) };
      }
    }
  }
  return best ? best.chord.name : null;
}
