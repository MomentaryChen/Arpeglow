import { INSTRUMENT_PROFILES, type InstrumentProfile, type PracticeMode } from '@arpeglow/midi-core/instrumentProfiles';
import type { InstrumentState } from './instrumentMode';

/**
 * 直接打開「另一個練習模式」的頁面時（分享的連結、書籤），頁面照常顯示，不自動轉走，
 * 只在上方提示這是哪個模式的功能，讓使用者自己決定要不要切換樂器或回自己的首頁。
 *
 * 哪些頁面屬於哪個模式由 App.tsx 傳進來（NOTES_ONLY_PATHS / CHORDS_ONLY_PATHS），
 * 新增的模式頁面只要加進那兩份清單就會有提示。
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

export interface ModeGateInfo {
  /** 這一頁屬於哪個練習模式 */
  pageMode: PracticeMode;
  /** 「這是鋼琴模式的功能」「這是吉他、烏克麗麗模式的功能」 */
  title: string;
  /** 補充說明 */
  detail: string;
  /** 可以切換過去的樂器（這個模式的所有樂器） */
  targets: InstrumentProfile[];
  /** 「回吉他首頁」；沒選過樂器的人是「回首頁」 */
  homeLabel: string;
}

const under = (path: string, roots: readonly string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

/** 這個路徑屬於哪個模式；兩邊都不是（首頁、介紹、條款…）回傳 null */
export function pageModeOf(path: string, paths: ModePaths): PracticeMode | null {
  if (under(path, GATE_EXEMPT_PATHS)) return null;
  if (under(path, paths.notes)) return 'notes';
  if (under(path, paths.chords)) return 'chords';
  return null;
}

/** 目前的樂器與這一頁的模式不同時，回傳提示要顯示的內容；相同或不屬於任何模式回傳 null */
export function modeGateFor(path: string, state: InstrumentState, paths: ModePaths): ModeGateInfo | null {
  const pageMode = pageModeOf(path, paths);
  if (!pageMode || pageMode === state.profile.mode) return null;
  const targets = INSTRUMENT_PROFILES.filter((p) => p.mode === pageMode) as InstrumentProfile[];
  if (targets.length === 0) return null;
  const owners = targets.map((p) => p.label).join('、');
  const current = state.profile.label;
  return {
    pageMode,
    title: `這是${owners}模式的功能`,
    detail: state.chosen
      ? `你現在是${current}模式，這一頁還是可以直接使用；切換後導覽列和首頁會換成${owners}的練法。`
      : `這一頁可以直接使用。你彈${owners.replace('、', '或')}的話，切換後整個網站都會換成適合的練法。`,
    targets,
    homeLabel: state.chosen ? `回${current}首頁` : '回首頁',
  };
}
