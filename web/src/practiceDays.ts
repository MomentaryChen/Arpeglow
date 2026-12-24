/**
 * 每天練了多久、每日目標、練習時的弱點：存在這台裝置的 localStorage（隱私權政策會列出這三個 key）。
 * 這一版只留在這台裝置，登入也不會同步。計算在 @arpeglow/midi-core/practiceDays、practiceFocus。
 *
 * 練習頁透過 practiceLog.ts 用到這裡（開始練才載入），練習紀錄頁直接用。
 *
 * 什麼算練習時間：
 * - 鋼琴與 TAB 跟彈：正在跟彈、沒有暫停的時間；超過 30 秒沒彈的部分不算（等待模式會一直等）。
 *   螢幕鍵盤的試玩不計分，但有在練，時間照算。試聽、TAB 的「只看不判定」只是播放，不算。
 * - 和弦跟彈：「練習」播放中的時間（有沒有開麥克風都算），「試聽」不算。
 */
import { useSyncExternalStore } from 'react';
import {
  addPractice,
  parseGoals,
  parsePracticeDays,
  regoalToday,
  type PracticeInstrument,
} from '@arpeglow/midi-core/practiceDays';
import { changeSpots, chordSpotKey, parseWeakSpots, tabSpotKey, withChordRun, withTabRun, type StringInstrument, type WeakSpots } from '@arpeglow/midi-core/practiceFocus';
import { hashBytes } from '@arpeglow/midi-core/songKey';

export const PRACTICE_DAYS_KEY = 'yt2midi.practiceDays';
export const PRACTICE_GOAL_KEY = 'yt2midi.practiceGoal';
export const WEAK_SPOTS_KEY = 'yt2midi.weakSpots';

const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 無痕模式或配額滿了：這次不記 */
  }
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  addEventListener('storage', fn); // 別的分頁練的
  return () => {
    listeners.delete(fn);
    removeEventListener('storage', fn);
  };
}

/** 這個 key 現在存的原文；改了就重畫 */
export const useStored = (key: string) => useSyncExternalStore(subscribe, () => read(key));

/** 記下剛練的一段（秒）或練完一輪 */
export function recordPractice(instrument: PracticeInstrument, add: { sec?: number; runs?: number }) {
  const days = parsePracticeDays(read(PRACTICE_DAYS_KEY));
  const next = addPractice(days, instrument, add, parseGoals(read(PRACTICE_GOAL_KEY))[instrument], Date.now());
  if (next !== days) write(PRACTICE_DAYS_KEY, next);
}

export function saveGoal(instrument: PracticeInstrument, minutes: number) {
  write(PRACTICE_GOAL_KEY, { ...parseGoals(read(PRACTICE_GOAL_KEY)), [instrument]: minutes });
  const days = parsePracticeDays(read(PRACTICE_DAYS_KEY));
  const next = regoalToday(days, instrument, minutes, Date.now());
  if (next !== days) write(PRACTICE_DAYS_KEY, next);
}

function updateWeakSpots(change: (w: WeakSpots) => WeakSpots) {
  const old = parseWeakSpots(read(WEAK_SPOTS_KEY));
  const next = change(old);
  if (next !== old) write(WEAK_SPOTS_KEY, next);
}

/** 和弦跟彈一輪的弱點。chords：每個和弦事件的名稱，results：這一輪的判定；source：sheet:<id> 或 demo:<id> */
export function saveChordSpots(instrument: StringInstrument, source: string, chords: readonly string[], results: Parameters<typeof changeSpots>[1]) {
  const sig = hashBytes(new TextEncoder().encode(chords.join('\n')));
  updateWeakSpots((w) => withChordRun(w, chordSpotKey(instrument, source), sig, changeSpots(chords, results), Date.now()));
}

/** TAB 一輪裡每一段的成績 */
export function saveTabSpots(
  instrument: StringInstrument,
  run: { songKey: string; method: string; mode: 'wait' | 'rhythm'; sig: string; count: number; scores: Parameters<typeof withTabRun>[4] },
) {
  updateWeakSpots((w) => withTabRun(w, tabSpotKey(instrument, run.songKey, run.method, run.mode), run.sig, run.count, run.scores, Date.now()));
}
