/**
 * 「用電腦的鋼琴音色發聲」：接上的琴（Web MIDI）彈的音，要不要用內建音色替它發聲。
 * 沒有喇叭的 MIDI 控制器要開；數位鋼琴自己會出聲，開著每個音會聽到兩次（電腦的那次比較晚）。
 * 記在這台裝置（隱私權政策會列出 yt2midi.midiMonitor）：沒設定過就是開著，只有使用者自己關掉（'0'）才不發聲。
 * 「接琴與錄音」、輸入選擇、練習列三個地方都改同一份，所以放在這裡共用。
 */
import { useSyncExternalStore } from 'react';
import { getAudioContext } from './audio';

export const MIDI_MONITOR_KEY = 'yt2midi.midiMonitor';

export function parseMidiMonitor(v: string | null | undefined): boolean {
  return v !== '0';
}

function load(): boolean {
  try {
    return parseMidiMonitor(localStorage.getItem(MIDI_MONITOR_KEY));
  } catch {
    return true;
  }
}

let on: boolean | null = null;
const listeners = new Set<() => void>();
const get = () => (on ??= load());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function useMidiMonitor(): boolean {
  return useSyncExternalStore(subscribe, get, get);
}

/** 使用者改了設定（要在點擊裡呼叫：打開時順便解除瀏覽器的自動播放限制） */
export function setMidiMonitor(next: boolean) {
  on = next;
  if (next) void getAudioContext().resume();
  try {
    localStorage.setItem(MIDI_MONITOR_KEY, next ? '1' : '0');
  } catch {
    /* 無痕模式或配額滿了：這次開網頁還是照這次的選擇 */
  }
  for (const fn of listeners) fn();
}
