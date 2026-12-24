/**
 * 連接實體鋼琴 / 電子琴：瀏覽器這一層（Web MIDI API、localStorage、開發用的模擬琴）。
 * 純邏輯（訊息解析、按鍵狀態、MidiHub）在 @arpeglow/midi-core/midiDevice。
 *
 * MIDI 訊息全部在瀏覽器裡處理，不會送到伺服器。
 */
import { getMessages } from '../i18n';
import { midiAccessMessages } from './midiAccess.messages';
import { MidiHub, type AccessLike, type HubStatus, type StorageLike } from '@arpeglow/midi-core/midiDevice';

// ---------- 瀏覽器 ----------

/** 開發模式且網址帶 ?midimock：用 midiMock.ts 的假裝置（正式 build 時 import.meta.env.DEV 是 false，整段會被拿掉） */
function mockEnabled(): boolean {
  return import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('midimock');
}

function initialStatus(): HubStatus {
  if (mockEnabled()) return 'idle';
  if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
    // 不是安全環境時有些瀏覽器根本不提供這個函式，要先判斷
    if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure';
    return 'unsupported';
  }
  if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure';
  return 'idle';
}

let shared: MidiHub | null = null;

/** 全站共用的 MidiHub */
export function midiHub(): MidiHub {
  if (!shared) {
    let storage: StorageLike | null = null;
    try {
      storage = typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      /* 隱私模式等情況拿不到 localStorage */
    }
    shared = new MidiHub(storage, initialStatus());
  }
  return shared;
}

/** 上一次連線失敗的原因；detail 是瀏覽器給的訊息 */
let failure: { blocked: boolean; detail: string } | null = null;

/** 連線失敗的說明，用目前的語言：在 render 時呼叫（hub 裡的 error 是失敗當下的語言） */
export function midiErrorText(): string | null {
  if (!failure) return null;
  const t = getMessages(midiAccessMessages);
  return failure.blocked ? t.blocked : t.failed(failure.detail);
}

/** 要求 MIDI 權限並連線。只在使用者按下按鈕時呼叫（第一次會跳出瀏覽器的權限詢問） */
export async function connectMidi(hub = midiHub()): Promise<void> {
  const s = hub.getSnapshot().status;
  if (s === 'unsupported' || s === 'insecure' || s === 'ready' || s === 'requesting') return;
  hub.setStatus('requesting');
  try {
    const access = import.meta.env.DEV && mockEnabled()
      ? await (await import('./midiMock')).requestMockMidiAccess()
      : ((await navigator.requestMIDIAccess({ sysex: false })) as unknown as AccessLike);
    hub.attach(access);
  } catch (e) {
    const name = (e as DOMException)?.name;
    failure = { blocked: name === 'SecurityError' || name === 'NotAllowedError', detail: `${(e as Error)?.message ?? e}` };
    hub.setStatus('denied', midiErrorText());
  }
}
