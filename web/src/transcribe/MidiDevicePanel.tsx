import { useSyncExternalStore } from 'react';
import { connectMidi, midiHub, type HubSnapshot } from './midiDevice';

/** 訂閱全站共用的 MIDI 連線狀態 */
export function useMidiHub(): HubSnapshot {
  const hub = midiHub();
  return useSyncExternalStore(hub.subscribe, hub.getSnapshot, hub.getSnapshot);
}

/**
 * 「連接鋼琴」面板：要求權限、選擇輸入（從琴彈進來）與輸出（播放到琴）裝置。
 * 不支援 Web MIDI 的瀏覽器只顯示說明，頁面其他功能照常。
 */
export function MidiDevicePanel() {
  const s = useMidiHub();
  const hub = midiHub();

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
            <button className="btn primary" onClick={() => void connectMidi()} disabled={s.status === 'requesting'}>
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
              <span className="midi-live small" aria-live="polite">
                <span className={`midi-dot${s.sounding.size > 0 ? ' on' : ''}`} aria-hidden />
                {s.sounding.size > 0 ? `按著 ${s.sounding.size} 個鍵` : '等你彈'}
                {s.pedal && ' · 踩著延音踏板'}
              </span>
            )}
          </div>
          {s.inputs.length === 0 && s.outputs.length === 0 && (
            <p className="muted small">沒有偵測到 MIDI 裝置。接上琴之後會自動出現在清單裡，不用重新整理。</p>
          )}
        </>
      );
      break;
  }

  return (
    <section className="tx-card midi-device" aria-label="連接鋼琴">
      <h2 className="midi-device-title">🎹 連接鋼琴</h2>
      {body}
      <p className="muted small">琴鍵資料只在你的瀏覽器裡處理，不會上傳到伺服器。</p>
    </section>
  );
}
