/**
 * 小練習「認音」（鋼琴）：譜上一次一個音，在琴上按出來。這裡只有等級與每一級會出的音，不碰 DOM。
 */
import type { QuizItem } from './drillQuiz';
import { noteLabel, octaveOf, pitchClassLabel, type NoteNameStyle, type Spelling } from './noteNames';

export type DrillStaff = 'treble' | 'bass';

export interface NoteItem extends QuizItem {
  staff: DrillStaff;
  pitch: number;
  /** 黑鍵寫成升記號還是降記號 */
  spelling: Exclude<Spelling, 'common'>;
  /** VexFlow 的寫法，例如 'c/4'、'f#/4'、'bb/3' */
  key: string;
}

export type NoteLevelId = 'treble' | 'bass' | 'both' | 'ledger' | 'accidentals';

export interface NoteLevel {
  id: NoteLevelId;
  label: string;
  detail: string;
  /** 畫哪些譜表 */
  staves: readonly DrillStaff[];
}

export const NOTE_LEVELS: readonly NoteLevel[] = [
  { id: 'treble', label: '高音譜，中央 C 附近', detail: 'C4 到 C5 的白鍵', staves: ['treble'] },
  { id: 'bass', label: '低音譜', detail: 'C3 到 C4 的白鍵', staves: ['bass'] },
  { id: 'both', label: '高音譜＋低音譜', detail: '兩行譜裡的所有白鍵', staves: ['treble', 'bass'] },
  { id: 'ledger', label: '加線', detail: '譜表上面、下面加線的音', staves: ['treble', 'bass'] },
  { id: 'accidentals', label: '升降記號', detail: '黑鍵與容易看錯的白鍵', staves: ['treble', 'bass'] },
];

const isBlack = (p: number) => [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);

function item(staff: DrillStaff, pitch: number, spelling: NoteItem['spelling'] = 'sharp', weight = 1): NoteItem {
  const key = `${pitchClassLabel(pitch, { spelling, ascii: true }).toLowerCase()}/${octaveOf(pitch)}`;
  return { id: `${staff}:${key}`, staff, pitch, spelling, key, weight };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const whites = (staff: DrillStaff, from: number, to: number, weight = 1) =>
  range(from, to)
    .filter((p) => !isBlack(p))
    .map((p) => item(staff, p, 'sharp', weight));
const blacks = (staff: DrillStaff, from: number, to: number) =>
  range(from, to)
    .filter(isBlack)
    .flatMap((p) => [item(staff, p, 'sharp'), item(staff, p, 'flat')]);

/** 這一級會出的音 */
export function noteItems(level: NoteLevelId): NoteItem[] {
  switch (level) {
    case 'treble':
      return whites('treble', 60, 72);
    case 'bass':
      return whites('bass', 48, 60);
    case 'both':
      // 高音譜 C4–G5、低音譜 F2–C4：譜表裡和緊貼譜表的音，中央 C 兩邊都有
      return [...whites('treble', 60, 79), ...whites('bass', 41, 60)];
    case 'ledger':
      // 高音譜上 A5–C6、下 A3–C4；低音譜上 C4–E4、下 C2–E2
      return [...whites('treble', 57, 60), ...whites('treble', 81, 84), ...whites('bass', 36, 40), ...whites('bass', 60, 64)];
    case 'accidentals':
      // 白鍵混進來（機會少一點），才需要真的看有沒有升降記號
      return [...blacks('treble', 60, 77), ...blacks('bass', 43, 59), ...whites('treble', 60, 77, 0.8), ...whites('bass', 43, 59, 0.8)];
  }
}

/** 給人看的音名，照譜上的寫法：F♯4、G♭4、Fa♯4 */
export function noteItemName(i: Pick<NoteItem, 'pitch' | 'spelling'>, style: NoteNameStyle = 'letter'): string {
  return noteLabel(i.pitch, { style, spelling: i.spelling });
}

/**
 * 電腦鍵盤一次只彈得到 18 個半音（從某個 C 起到上面的 F）。
 * 這個音現在彈不到時，八度要移到哪裡（0 = A 鍵是中央 C）；彈得到就不動，才不會每題都換位置。
 */
export function octaveToReach(pitch: number, octave: number, span = 17): number {
  const base = 60 + 12 * octave;
  if (pitch >= base && pitch <= base + span) return octave;
  return Math.floor((pitch - 60) / 12);
}
