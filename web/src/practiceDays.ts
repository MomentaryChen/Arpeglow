/**
 * 每天練了多久、每日目標、練習時的弱點：存在這台裝置的 localStorage（隱私權政策會列出這三個 key）。
 * 這一版只留在這台裝置，登入也不會同步。計算在 @arpeglow/midi-core/practiceDays、practiceFocus。
 *
 * 什麼算練習時間：
 * - 鋼琴與 TAB 跟彈：正在跟彈、沒有暫停的時間；超過 30 秒沒彈的部分不算（等待模式會一直等）。
 *   螢幕鍵盤的試玩不計分，但有在練，時間照算。試聽、TAB 的「只看不判定」只是播放，不算。
 * - 和弦跟彈：「練習」播放中的時間（有沒有開麥克風都算），「試聽」不算。
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import {
  ActiveTimer,
  addPractice,
  parseGoals,
  parsePracticeDays,
  regoalToday,
  type PracticeInstrument,
} from '@arpeglow/midi-core/practiceDays';
import { parseWeakSpots, type WeakSpots } from '@arpeglow/midi-core/practiceFocus';
import { midiHub } from './transcribe/midiAccess';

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

export function updateWeakSpots(change: (w: WeakSpots) => WeakSpots) {
  const old = parseWeakSpots(read(WEAK_SPOTS_KEY));
  const next = change(old);
  if (next !== old) write(WEAK_SPOTS_KEY, next);
}

const activity = new Set<() => void>();
/** 聽到使用者在彈，但不是走 midiHub 的（節奏模式的起音偵測聽到刷和弦） */
export function notePracticeActivity() {
  for (const fn of activity) fn();
}

/** 跟彈的碼表：active 時開始，暫停、結束、離開頁面時把練到的時間記進今天 */
export function usePracticeTimer(active: boolean, instrument: PracticeInstrument) {
  const timer = useRef<ActiveTimer>(null);
  timer.current ??= new ActiveTimer();
  useEffect(() => {
    if (!active) return;
    const t = timer.current!;
    const touch = () => t.touch(performance.now());
    const save = (stop: boolean) => {
      const sec = t.take(performance.now(), stop);
      if (sec >= 1) recordPractice(instrument, { sec });
    };
    t.start(performance.now());
    const off = midiHub().onInput((e) => {
      if (e.type === 'noteon') touch();
    });
    activity.add(touch);
    const onHide = () => save(false);
    addEventListener('pagehide', onHide);
    return () => {
      off();
      activity.delete(touch);
      removeEventListener('pagehide', onHide);
      save(true);
    };
  }, [active, instrument]);
}
