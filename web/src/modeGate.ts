import { INSTRUMENT_PROFILES, type InstrumentProfile, type PracticeMode } from '@arpeglow/midi-core/instrumentProfiles';
import type { InstrumentState } from './instrumentMode';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { getMessages } from './i18n';
import { modeGateMessages } from './components/modeGate.messages';
import { pageModeOf, type ModePaths } from './modePaths';

/**
 * 直接打開「另一個練習模式」的頁面時（分享的連結、書籤），頁面照常顯示，不自動轉走，
 * 只在上方提示這是哪個模式的功能，讓使用者自己決定要不要切換樂器或回自己的首頁。
 * 哪些頁面屬於哪個模式見 modePaths.ts。
 */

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

/** 目前的樂器與這一頁的模式不同時，回傳提示要顯示的內容；相同或不屬於任何模式回傳 null */
export function modeGateFor(path: string, state: InstrumentState, paths: ModePaths): ModeGateInfo | null {
  const pageMode = pageModeOf(path, paths);
  if (!pageMode || pageMode === state.profile.mode) return null;
  const targets = INSTRUMENT_PROFILES.filter((p) => p.mode === pageMode) as InstrumentProfile[];
  if (targets.length === 0) return null;
  const t = getMessages(modeGateMessages);
  const owners = targets.map((p) => instrumentName(p.id));
  const current = instrumentName(state.profile.id);
  return {
    pageMode,
    title: t.title(owners),
    detail: state.chosen ? t.otherMode(current, owners) : t.notChosen(owners),
    targets,
    homeLabel: state.chosen ? t.backHome(current) : t.backToHome,
  };
}
