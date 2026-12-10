import { useEffect, useState, useSyncExternalStore } from 'react';
import { getAudioContext } from './audio';
import { KeyState, liveTransitions, type HubSnapshot } from '@arpeglow/midi-core/midiDevice';
import { connectMidi, midiHub } from './midiAccess';
import { MicPitchPanel } from './MicPitchPanel';
import { loadPiano } from './piano';
import { Player } from './player';

const MONITOR_KEY = 'yt2midi.midiMonitor';

/** 訂閱全站共用的 MIDI 連線狀態 */
export function useMidiHub(): HubSnapshot {
  const hub = midiHub();
  return useSyncExternalStore(hub.subscribe, hub.getSnapshot, hub.getSnapshot);
}

/** 實體琴沒有聲音（MIDI 控制器）時，用內建鋼琴音色替它發聲 */
function useLiveMonitor(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const hub = midiHub();
    const player = new Player(getAudioContext());
    let alive = true;
    loadPiano(getAudioContext()).then(
      (p) => alive && player.setPiano(p),
      () => {}, // 載入失敗就用簡易音色
    );
    const keys = new KeyState();
    const offInput = hub.onInput((e, _t, source) => {
      if (source === 'screen' || source === 'mic') return; // 螢幕鍵盤、麥克風自己會發聲
      const { on, off } = liveTransitions(keys, e);
      if (on) player.liveOn(on.pitch, on.velocity);
      for (const p of off) player.liveOff(p);
    });
    // 換裝置或拔掉時 hub 會清空按鍵，這裡也跟著停掉所有聲音
    const offSnap = hub.subscribe(() => {
      if (hub.getSnapshot().sounding.size === 0 && keys.reset()) player.liveAllOff();
    });
    return () => {
      alive = false;
      offInput();
      offSnap();
      player.dispose();
    };
  }, [enabled]);
}

/**
 * 「連接鋼琴」面板：要求權限、選擇輸入（從琴彈進來）與輸出（播放到琴）裝置。
 * 不支援 Web MIDI 的瀏覽器只顯示說明，頁面其他功能照常。
 */
export function MidiDevicePanel({ embedded = false }: { embedded?: boolean } = {}) {
  const s = useMidiHub();
  const hub = midiHub();
  const [monitor, setMonitor] = useState(() => {
    try {
      // 預設開啟：沒有喇叭的控制器也立刻聽得到；只有使用者自己關掉（存成 '0'）才不發聲
      return localStorage.getItem(MONITOR_KEY) !== '0';
    } catch {
      return true;
    }
  });
  useLiveMonitor(monitor && s.status === 'ready' && s.inputId !== null);

  function toggleMonitor(on: boolean) {
    setMonitor(on);
    if (on) void getAudioContext().resume(); // 要在使用者點擊時解除瀏覽器的自動播放限制
    try {
      localStorage.setItem(MONITOR_KEY, on ? '1' : '0');
    } catch {}
  }

  let body;
  switch (s.status) {
    case 'unsupported':
      body = (
        <p className="muted small">
          這個瀏覽器不支援 Web MIDI，無法連接鋼琴。請改用電腦上的 Chrome 或 Firefox；Safari 與 iPhone／iPad 上的所有瀏覽器都不支援。
          匯入 MIDI、播放與看譜照常可以使用。
        </p>
      );
      break;
    case 'insecure':
      body = <p className="muted small">連接 MIDI 裝置需要 HTTPS（或在本機 localhost）開啟本站。其他功能照常可以使用。</p>;
      break;
    case 'idle':
    case 'requesting':
    case 'denied':
      body = (
        <>
          <div className="midi-connect">
            <button className="btn primary" onClick={() => {
                void getAudioContext().resume(); // 預設會用電腦音色發聲：趁這次點擊解除瀏覽器的自動播放限制
                void connectMidi();
              }} disabled={s.status === 'requesting'}>
              {s.status === 'requesting' ? '等待瀏覽器授權…' : s.status === 'denied' ? '再試一次' : '連接鋼琴 / 電子琴'}
            </button>
            <span className="muted small">先用 USB 或藍牙 MIDI 把琴接上電腦，再按這裡。</span>
          </div>
          {s.error && <div className="error">⚠️ {s.error}</div>}
          <p className="muted small">
            第一次連接時瀏覽器會詢問是否允許存取 MIDI 裝置；Firefox 會請你安裝一個「網站權限附加元件」來開放這個網站使用 MIDI。
          </p>
        </>
      );
      break;
    case 'ready':
      body = (
        <>
          <div className="midi-ports">
            <label>
              <span className="muted small">從琴彈進來（輸入）</span>
              <select value={s.inputId ?? ''} onChange={(e) => hub.selectInput(e.target.value || null)}>
                <option value="">不使用</option>
                {s.inputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="muted small">播放到琴（輸出）</span>
              <select value={s.outputId ?? ''} onChange={(e) => hub.selectOutput(e.target.value || null)}>
                <option value="">不使用</option>
                {s.outputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {s.inputId && (
              <span className="midi-live small">
                <span className={`midi-dot${s.sounding.size > 0 ? ' on' : ''}`} aria-hidden />
                {s.sounding.size > 0 ? `按著 ${s.sounding.size} 個鍵` : '等你彈'}
                {s.pedal && ' · 踩著延音踏板'}
              </span>
            )}
          </div>
          {s.inputId && (
            <label className="midi-monitor small">
              <input type="checkbox" checked={monitor} onChange={(e) => toggleMonitor(e.target.checked)} /> 用電腦的鋼琴音色發聲（數位鋼琴本身會發聲時可以關掉，避免聽到兩次）
            </label>
          )}
          {s.inputs.length === 0 && s.outputs.length === 0 && (
            <p className="muted small">沒有偵測到 MIDI 裝置。接上琴之後會自動出現在清單裡，不用重新整理。</p>
          )}
        </>
      );
      break;
  }

  return (
    <section className={embedded ? 'midi-device embedded' : 'tx-card midi-device'} aria-label="連接鋼琴">
      <h2 className="midi-device-title">🎹 連接鋼琴</h2>
      {body}
      <MicPitchPanel />
      <p className="muted small">琴鍵和麥克風的聲音只在你的瀏覽器裡處理，不會上傳到伺服器。</p>
    </section>
  );
}
