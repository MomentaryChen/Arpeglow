/**
 * 內建鋼琴的音色設定：觸鍵音色、殘響。記在這個瀏覽器，全站的內建鋼琴共用。
 * 值留在記憶體裡，發聲時（Player.voice）直接讀，不碰 localStorage。
 */
import type { RoomSize } from '@arpeglow/midi-core/pianoTone';

export const TOUCH_TONE_KEY = 'yt2midi.pianoTouchTone';
export const REVERB_KEY = 'yt2midi.pianoReverb';

export type Reverb = 'off' | RoomSize;
export const REVERBS: [Reverb, string][] = [
  ['off', '關'],
  ['small', '小房間'],
  ['large', '大廳'],
];

export interface PianoSound {
  /** 輕彈暗、重彈亮；關掉是以前的聲音（只有大小聲） */
  touch: boolean;
  reverb: Reverb;
}

export function parsePianoSound(touch: string | null, reverb: string | null): PianoSound {
  return { touch: touch !== '0', reverb: reverb === 'small' || reverb === 'large' ? reverb : 'off' };
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let current = parsePianoSound(read(TOUCH_TONE_KEY), read(REVERB_KEY));
const listeners = new Set<() => void>();

/** 沒改就回傳同一個物件（給 useSyncExternalStore） */
export const pianoSound = () => current;

export function onPianoSound(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function setPianoSound(patch: Partial<PianoSound>) {
  current = { ...current, ...patch };
  try {
    if (patch.touch !== undefined) localStorage.setItem(TOUCH_TONE_KEY, patch.touch ? '1' : '0');
    if (patch.reverb !== undefined) localStorage.setItem(REVERB_KEY, patch.reverb);
  } catch {
    /* 無痕模式或配額滿了：這次還是用記憶體裡的值 */
  }
  for (const cb of [...listeners]) cb();
}
