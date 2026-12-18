/**
 * 鋼琴練習頁（/midi）用什麼彈：接上的琴（Web MIDI）、麥克風，或螢幕鍵盤／電腦鍵盤（試玩）。
 * 第一次按「學」或「考」時選一次，記在這台裝置的瀏覽器（隱私權政策會列出 PIANO_INPUT_KEY），之後點輸入狀態燈可以換。
 *
 * 計分規則（2026-12-18 決定）：螢幕鍵盤、電腦鍵盤可以練，但不算分。
 * 選了「試玩」，或這一輪裡有任何一個音是用螢幕／電腦鍵盤按的，這一輪就不存分數、段落熟練度與練習紀錄。
 * 只管鋼琴：吉他、烏克麗麗點指板也是螢幕輸入，照舊算（它們的計分規則另外決定）。
 */
import type { InstrumentId } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret

/** 'screen' = 螢幕鍵盤或電腦鍵盤（試玩，不算分） */
export type PianoInput = 'midi' | 'mic' | 'screen';

export const PIANO_INPUT_KEY = 'yt2midi.pianoInput';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function parsePianoInput(v: string | null | undefined): PianoInput | null {
  return v === 'midi' || v === 'mic' || v === 'screen' ? v : null;
}

/** 選過的輸入；沒選過（或讀不到）是 null：第一次按開始時要先選 */
export function loadPianoInput(s: StorageLike | null = storage()): PianoInput | null {
  try {
    return parsePianoInput(s?.getItem(PIANO_INPUT_KEY));
  } catch {
    return null;
  }
}

export function savePianoInput(v: PianoInput, s: StorageLike | null = storage()): void {
  try {
    s?.setItem(PIANO_INPUT_KEY, v);
  } catch {
    /* 無痕模式或配額滿了：這次開網頁還是用記憶體裡的選擇 */
  }
}

/**
 * 這一輪算不算分（伺服器的跟彈分數、節奏成績、段落熟練度都看這個）。
 * trialChosen：頁面上選的是「螢幕鍵盤／電腦鍵盤（試玩）」；screenUsed：這一輪有音是用螢幕或電腦鍵盤按的。
 */
export function countsTowardScore(instrument: InstrumentId, trialChosen: boolean, screenUsed: boolean): boolean {
  if (instrument !== 'piano') return true;
  return !trialChosen && !screenUsed;
}

/** 狀態燈與選擇畫面上的名字 */
export function pianoInputLabel(v: PianoInput | null, deviceName: string | null): string {
  if (v === 'midi') return deviceName ? `鋼琴：${deviceName}` : '鋼琴（未連線）';
  if (v === 'mic') return '麥克風';
  if (v === 'screen') return '螢幕鍵盤（試玩）';
  return '還沒選輸入';
}

/** 瀏覽器能不能用 Web MIDI。不能（Safari、iPhone／iPad，或不是 HTTPS）時選擇畫面直接說明，不顯示連接按鈕 */
export function webMidiAvailable(status: string): boolean {
  return status !== 'unsupported' && status !== 'insecure';
}
