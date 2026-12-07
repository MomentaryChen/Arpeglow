/**
 * 開發用的假 MIDI 裝置（只在 `npm run dev` 且網址帶 `?midimock` 時載入，正式 build 不會用到）。
 * 沒有實體琴也能測連線、即時顯示、練習與錄音的流程：
 * - 輸入「模擬鋼琴」：電腦鍵盤 A W S E D F T G Y H U J K = C4…C5，空白鍵 = 延音踏板，Z / X 降 / 升八度。
 *   也可以在 console 呼叫 window.midiMock.send([0x90, 60, 100])。
 * - 輸出「模擬音源」：送出的訊息記在 window.midiMock.sent，並印在 console（window.midiMock.log = false 可關掉）。
 * - window.midiMock.unplug() / plug()：模擬熱插拔。
 */
import type { AccessLike, InputLike, OutputLike } from './midiDevice';

const KEYMAP = 'awsedftgyhujk';

export function requestMockMidiAccess(): Promise<AccessLike> {
  const input: InputLike = { id: 'mock-in', name: '模擬鋼琴（開發用）', state: 'connected', type: 'input', onmidimessage: null };
  const sent: { data: number[]; timestamp?: number }[] = [];
  const mock = {
    sent,
    log: true,
    send(data: number[]) {
      input.onmidimessage?.({ data: new Uint8Array(data), timeStamp: performance.now() });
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

  let octave = 0;
  const down = new Map<string, number>();
  const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
  addEventListener('keydown', (e) => {
    if (e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z') octave = Math.max(-3, octave - 1);
    else if (k === 'x') octave = Math.min(3, octave + 1);
    else if (k === ' ') {
      e.preventDefault();
      mock.send([0xb0, 64, 127]);
    } else if (KEYMAP.includes(k) && !down.has(k)) {
      const pitch = 60 + 12 * octave + KEYMAP.indexOf(k);
      down.set(k, pitch);
      mock.send([0x90, pitch, 96]);
    }
  });
  addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === ' ') {
      // 按鈕是在放開空白鍵時觸發的：這裡也要擋，焦點在按鈕上時踩踏板才不會按到它
      if (!typing(e)) e.preventDefault();
      mock.send([0xb0, 64, 0]);
    }
    else if (down.has(k)) {
      mock.send([0x90, down.get(k)!, 0]);
      down.delete(k);
    }
  });
  return Promise.resolve(access);
}
