/**
 * 小練習「指板找音」（吉他、烏克麗麗）：說一根弦和一個音名，在指板上按出那一格。
 *
 * 兩把琴的等級不一樣，因為要記的東西不一樣：
 * - 吉他先記 6、5 弦：封閉和弦的根音都在這兩根弦上；再來是開放把位、第 5 格以上、升降音。
 * - 烏克麗麗先記 1、2 弦：旋律多半在這兩根弦；再來是四根弦、升降音。4 弦照使用者的高音 G 或低音 G。
 * 只用 12 格以內的範圍，所以一根弦上一個音名只有一格。
 */
import type { QuizItem } from './drillQuiz';
import { noteLabel, pitchClassLabel, type NoteNameStyle } from './noteNames';
import { GUITAR_OPEN, UKULELE_OPEN } from './openStrings';

export type FretInstrument = 'guitar' | 'ukulele';

export interface FretItem extends QuizItem {
  /** 弦的 index（跟 openStrings.ts 一樣，0 = 吉他 6 弦、烏克麗麗 4 弦） */
  string: number;
  fret: number;
  pitch: number;
  spelling: 'sharp' | 'flat';
}

export interface FretLevel {
  id: string;
  label: string;
  detail: string;
  /** 考哪幾根弦（index） */
  strings: readonly number[];
  from: number;
  to: number;
  accidentals: boolean;
}

export const FRET_LEVELS: Readonly<Record<FretInstrument, readonly FretLevel[]>> = {
  guitar: [
    { id: 'roots', label: '6、5 弦的根音', detail: '封閉和弦的根音，0 到 5 格', strings: [0, 1], from: 0, to: 5, accidentals: false },
    { id: 'open', label: '開放把位', detail: '六根弦，0 到 4 格', strings: [0, 1, 2, 3, 4, 5], from: 0, to: 4, accidentals: false },
    { id: 'middle', label: '第 5 到 9 格', detail: '六根弦的中段把位', strings: [0, 1, 2, 3, 4, 5], from: 5, to: 9, accidentals: false },
    { id: 'accidentals', label: '升降音', detail: '六根弦，0 到 5 格，加上升降記號', strings: [0, 1, 2, 3, 4, 5], from: 0, to: 5, accidentals: true },
  ],
  ukulele: [
    { id: 'melody', label: '1、2 弦的旋律音', detail: '彈旋律最常用，0 到 5 格', strings: [2, 3], from: 0, to: 5, accidentals: false },
    { id: 'all', label: '四根弦', detail: '0 到 5 格', strings: [0, 1, 2, 3], from: 0, to: 5, accidentals: false },
    { id: 'accidentals', label: '升降音', detail: '四根弦，0 到 5 格，加上升降記號', strings: [0, 1, 2, 3], from: 0, to: 5, accidentals: true },
  ],
};

export function fretItems(level: FretLevel, open: readonly number[]): FretItem[] {
  const out: FretItem[] = [];
  for (const s of level.strings) {
    for (let fret = level.from; fret <= level.to; fret++) {
      const pitch = open[s] + fret;
      const black = [1, 3, 6, 8, 10].includes(pitch % 12);
      if (black && !level.accidentals) continue;
      // 升降音那一級：同一格兩種寫法都會問；白鍵的機會少一點
      for (const spelling of black ? (['sharp', 'flat'] as const) : (['sharp'] as const)) {
        out.push({ id: `${s}:${fret}${black ? (spelling === 'sharp' ? '#' : 'b') : ''}`, string: s, fret, pitch, spelling, weight: level.accidentals && !black ? 0.6 : 1 });
      }
    }
  }
  return out;
}

export function defaultOpen(instrument: FretInstrument): readonly number[] {
  return instrument === 'guitar' ? GUITAR_OPEN : UKULELE_OPEN;
}

/** 弦號：最細的是 1 弦 */
export const stringNumberOf = (index: number, strings: number) => strings - index;

/** 題目的音名，不含八度：D、F♯、Fa♯ */
export function fretItemName(i: Pick<FretItem, 'pitch' | 'spelling'>, style: NoteNameStyle = 'letter'): string {
  return pitchClassLabel(i.pitch, { style, spelling: i.spelling });
}

/** 某一格的音名，升降取常見的寫法（告訴使用者按到了什麼） */
export function cellName(pitch: number, style: NoteNameStyle = 'letter'): string {
  return noteLabel(pitch, { style, spelling: 'common' }).replace(/-?\d+$/, '');
}
