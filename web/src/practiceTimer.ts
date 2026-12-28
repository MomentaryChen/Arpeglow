/** 鋼琴與 TAB 跟彈的練習碼表。什麼算練習時間見 practiceDays.ts */
import { useEffect, useRef } from 'react';
import { ActiveTimer } from '@arpeglow/midi-core/activeTimer';
import type { PracticeInstrument } from '@arpeglow/midi-core/practiceDays';
import { loadPracticeLog, logPractice } from './practiceLog';
import { midiHub } from './transcribe/midiAccess';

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
      if (sec >= 1) logPractice((s) => s.recordPractice(instrument, { sec }));
    };
    void loadPracticeLog();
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
