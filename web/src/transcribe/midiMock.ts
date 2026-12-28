/**
 * 開發用的假 MIDI 裝置（只在 `pnpm dev` 且網址帶 `?midimock` 時載入，正式 build 不會用到）。
 * 沒有實體琴也能測連線、即時顯示、練習與錄音的流程：
 * - 輸入「模擬鋼琴」：在 console 呼叫 window.midiMock.send([0x90, 60, 100])（note on）、send([0x80, 60, 0])、
 *   send([0xb0, 64, 127])（踩延音踏板）。第二個參數可以指定事件的 timeStamp（performance.now() 毫秒）。電腦鍵盤彈奏是正式功能（computerKeys.ts），走螢幕鍵盤，不經過這個假裝置。
 * - 輸出「模擬音源」：送出的訊息記在 window.midiMock.sent，並印在 console（window.midiMock.log = false 可關掉）。
 * - window.midiMock.unplug() / plug()：模擬熱插拔。
 */
import type { AccessLike, InputLike, OutputLike } from '@arpeglow/midi-core/midiDevice';

export function requestMockMidiAccess(): Promise<AccessLike> {
  // eslint-disable-next-line arpeglow/han-text -- 開發用假裝置的名稱（資料）
  const input: InputLike = { id: 'mock-in', name: '模擬鋼琴（開發用）', state: 'connected', type: 'input', onmidimessage: null };
  const sent: { data: number[]; timestamp?: number }[] = [];
  const mock = {
    sent,
    log: true,
    /** timeStamp：事件發生的 performance.now() 毫秒（不給就是現在）。測節奏模式時可以指定剛好在拍子上或晚一點 */
    send(data: number[], timeStamp?: number) {
      input.onmidimessage?.({ data: new Uint8Array(data), timeStamp: timeStamp ?? performance.now() });
    },
    unplug() {
      input.state = 'disconnected';
      output.state = 'disconnected';
      access.onstatechange?.({});
    },
    plug() {
      input.state = 'connected';
      output.state = 'connected';
      access.onstatechange?.({});
    },
  };
  const output: OutputLike = {
    id: 'mock-out',
    // eslint-disable-next-line arpeglow/han-text -- 開發用假裝置的名稱（資料）
    name: '模擬音源（開發用）',
    state: 'connected',
    type: 'output',
    send(data, timestamp) {
      sent.push({ data: [...data], timestamp });
      if (mock.log) console.debug('[midimock out]', [...data].map((b) => b.toString(16)).join(' '), timestamp?.toFixed(1));
    },
  };
  const access: AccessLike = {
    inputs: new Map([[input.id, input]]),
    outputs: new Map([[output.id, output]]),
    onstatechange: null,
  };
  (window as unknown as { midiMock: typeof mock }).midiMock = mock;

  return Promise.resolve(access);
}
