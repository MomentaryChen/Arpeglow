import type { PracticeMode } from '@arpeglow/midi-core/instrumentProfiles';

/**
 * 哪些頁面屬於哪個練習模式。清單由 App.tsx 傳進來（NOTES_ONLY_PATHS / CHORDS_ONLY_PATHS），
 * 新增的模式頁面只要加進那兩份清單就會有提示（modeGate.ts）。
 */

/**
 * 不提示的頁面。
 * /tuner：調音器有半音階模式，不依賴網站的樂器模式，也沒有鋼琴模式用不了的東西；
 * 彈鋼琴的人拿來調別的樂器也很正常，提示只是多餘的雜訊。
 */
export const GATE_EXEMPT_PATHS: readonly string[] = ['/tuner'];

export interface ModePaths {
  notes: readonly string[];
  chords: readonly string[];
}

const under = (path: string, roots: readonly string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

/** 這個路徑屬於哪個模式；兩邊都不是（首頁、介紹、條款…）回傳 null */
export function pageModeOf(path: string, paths: ModePaths): PracticeMode | null {
  if (under(path, GATE_EXEMPT_PATHS)) return null;
  if (under(path, paths.notes)) return 'notes';
  if (under(path, paths.chords)) return 'chords';
  return null;
}
