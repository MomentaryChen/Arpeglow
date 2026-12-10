/**
 * 音名：MIDI 音高 → 「C♯4」「Do♯」這類給人看的名字。全站共用（鍵盤、瀑布、調音器、指板）。
 *
 * 寫法（style）
 * - letter：C D E F G A B
 * - solfege：固定唱名 Do Re Mi Fa Sol La Si（Do 永遠是 C，台灣鋼琴課的習慣；不是首調唱名）
 *
 * 升降記號（spelling）：黑鍵要叫 C♯ 還是 D♭
 * - sharp：一律升記號（C♯ D♯ F♯ G♯ A♯）
 * - flat：一律降記號（D♭ E♭ G♭ A♭ B♭）
 * - common：各取最常見的寫法（C♯ E♭ F♯ A♭ B♭），不知道調性時看起來最自然
 * 曲子有調性時用 spellingForKey(fifths)：降記號調（F、B♭、E♭…）用降記號，其餘用升記號，跟樂譜一致。
 *
 * 白鍵一律用本位音名（不會出現 E♯、C♭、B♯）。八度數字跟 MIDI 慣例一樣，60 = C4。
 */

export type NoteNameStyle = 'letter' | 'solfege';
export type Spelling = 'sharp' | 'flat' | 'common';

export interface NoteNameOptions {
  style?: NoteNameStyle;
  spelling?: Spelling;
  /** 用 # / b 代替 ♯ / ♭（字型不支援、或要跟舊的字串一致時） */
  ascii?: boolean;
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const SOLFEGE = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'] as const;

/** 音級 → [第幾個音名, 升降（+1 升、-1 降）] */
type Step = readonly [number, -1 | 0 | 1];
const SHARP: readonly Step[] = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
const FLAT: readonly Step[] = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const COMMON: readonly Step[] = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const STEPS: Record<Spelling, readonly Step[]> = { sharp: SHARP, flat: FLAT, common: COMMON };

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** 音級（0 = C … 11 = B）的名字，不含八度 */
export function pitchClassLabel(pc: number, opts: NoteNameOptions = {}): string {
  const [step, acc] = STEPS[opts.spelling ?? 'sharp'][mod12(pc)];
  const base = (opts.style === 'solfege' ? SOLFEGE : LETTERS)[step];
  if (acc === 0) return base;
  if (opts.ascii) return base + (acc > 0 ? '#' : 'b');
  return base + (acc > 0 ? '♯' : '♭');
}

/** 12 個音級的名字（C 開始），畫鍵盤、瀑布時先算好一次 */
export function pitchClassLabels(opts: NoteNameOptions = {}): string[] {
  return Array.from({ length: 12 }, (_, pc) => pitchClassLabel(pc, opts));
}

/** MIDI 音高的八度數字（60 → 4） */
export function octaveOf(pitch: number): number {
  return Math.floor(pitch / 12) - 1;
}

/** 音名加八度，例如 60 → C4、61 → C♯4（spelling: 'flat' → D♭4）、solfege → Do4 */
export function noteLabel(pitch: number, opts: NoteNameOptions = {}): string {
  return `${pitchClassLabel(pitch, opts)}${octaveOf(pitch)}`;
}

/** 調號（升記號數，負數是降記號）→ 黑鍵用哪種寫法：降記號調用降記號，C 大調 / A 小調與升記號調用升記號 */
export function spellingForKey(fifths: number): 'sharp' | 'flat' {
  return fifths < 0 ? 'flat' : 'sharp';
}

/** 大調主音的音級 → 調號，同音異名選記號少的（F♯ / G♭ 取 F♯，六個升記號） */
const FIFTHS_OF_MAJOR = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/**
 * 移調後的調號：例如 C 大調（0）升 3 個半音 → E♭ 大調（-3）。小調用關係大調的調號表示，算法一樣。
 * 結果在 -5…6（同音異名取記號少的）。
 */
export function transposeFifths(fifths: number, semitones: number): number {
  const tonic = mod12(fifths * 7); // 每個升記號往上五度（7 個半音）
  return FIFTHS_OF_MAJOR[mod12(tonic + semitones)];
}
