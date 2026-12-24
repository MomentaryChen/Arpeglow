/**
 * 鋼琴練習頁（/midi）的輸入：第一次按「學」或「考」時問一次用什麼彈，之後縮成練習區上面的一顆狀態燈，點了再打開換。
 * - 接上的琴（Web MIDI）：連上之後「已連線：裝置名稱，按一個鍵確認」，在琴上按任一個鍵就確認。
 * - 麥克風：先說明、按按鈕才開（瀏覽器詢問權限），彈一個音聽到了就確認。不會自己開麥克風。
 * - 螢幕鍵盤／電腦鍵盤：可以練，但不算分（試玩）。
 * Safari、iPhone／iPad（沒有 navigator.requestMIDIAccess）或不是 HTTPS：先說這個瀏覽器不能連接 MIDI，建議 Chrome／Firefox 或麥克風。
 * 選擇記在 pianoInput.ts（yt2midi.pianoInput）。
 */
import { useEffect, useRef, useState } from 'react';
import { getAudioContext } from './audio';
import { pitchName } from './computerKeys';
import { connectMidi, midiHub } from './midiAccess';
import { useMidiDevices } from './MidiDevicePanel';
import { setMidiMonitor, useMidiMonitor } from './midiMonitor';
import { micMockEnabled, startMic, stopMic, useMicPitch } from './micPitch';
import { pianoInputLabel, webMidiAvailable, type PianoInput } from './pianoInput';
import { Icon } from '../components/Icon';

/** 狀態燈：目前的輸入與它通不通；點了打開輸入選擇 */
export function InputLight({ choice, open, onToggle }: { choice: PianoInput | null; open: boolean; onToggle: () => void }) {
  const hub = useMidiDevices();
  const mic = useMicPitch();
  const deviceName = hub.inputs.find((p) => p.id === hub.inputId)?.name ?? null;
  let live = false;
  let detail = '';
  if (choice === 'midi') {
    live = hub.status === 'ready' && hub.inputId !== null;
    if (!live) detail = hub.status === 'ready' ? '（沒有偵測到琴）' : '（按學或考時連線）';
  } else if (choice === 'mic') {
    live = mic.status === 'on';
    const heard = mic.held != null ? pitchName(mic.held) : null;
    detail = live ? (heard ? ` · ${heard}` : ' · 在聽') : mic.status === 'denied' ? '（沒有權限）' : '（按學或考時開啟）';
  } else if (choice === 'screen') {
    live = true;
  }
  const label = choice === null ? '選擇用什麼彈' : `${pianoInputLabel(choice, deviceName)}${detail}`;
  return (
    <button
      type="button"
      className={`input-light${live ? ' on' : ''}${choice === 'screen' ? ' trial' : ''}`}
      aria-expanded={open}
      aria-controls="piano-input-chooser"
      onClick={onToggle}
      title="點一下換輸入：接上的琴、麥克風，或螢幕鍵盤（試玩）"
    >
      <span className={`midi-dot${live ? ' on' : ''}`} aria-hidden />
      <span className="input-light-label">輸入：{label}</span>
    </button>
  );
}

/**
 * 選擇用什麼彈。onChoose 在確認之後呼叫（琴按了一個鍵、麥克風聽到一個音、按了試玩）。
 * 打開時如果麥克風是在這裡開的、最後沒選麥克風，關掉它（不留著一直聽）
 */
export function PianoInputChooser({ current, onChoose, onCancel }: { current: PianoInput | null; onChoose: (c: PianoInput) => void; onCancel: () => void }) {
  const hub = useMidiDevices();
  const mic = useMicPitch();
  const monitor = useMidiMonitor();
  const webMidi = webMidiAvailable(hub.status);
  const deviceName = hub.inputs.find((p) => p.id === hub.inputId)?.name ?? null;
  /** 使用者在這裡按了「開啟麥克風」：聽到的第一個音就確認 */
  const [micArmed, setMicArmed] = useState(false);
  const micArmedRef = useRef(false);
  micArmedRef.current = micArmed;
  /** 這裡開的麥克風：沒選麥克風就關掉 */
  const openedMic = useRef(false);
  const chosen = useRef(false);
  const onChooseRef = useRef(onChoose);
  onChooseRef.current = onChoose;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => headingRef.current?.focus(), []);

  function choose(c: PianoInput) {
    if (chosen.current) return;
    chosen.current = true;
    if (c !== 'mic' && openedMic.current) stopMic();
    onChooseRef.current(c);
  }

  // 琴按一個鍵就確認接上的琴；麥克風按了開啟之後聽到一個音就確認麥克風。螢幕鍵盤不自動確認（要按試玩）
  useEffect(
    () =>
      midiHub().onInput((e, _t, source) => {
        if (e.type !== 'noteon') return;
        if (source === 'device') choose('midi');
        else if (source === 'mic' && micArmedRef.current) choose('mic');
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // 關掉選擇（取消）時，這裡開的麥克風也關掉
  useEffect(
    () => () => {
      if (!chosen.current && openedMic.current) stopMic();
    },
    [],
  );

  function armMic() {
    setMicArmed(true);
    if (mic.status !== 'on') {
      openedMic.current = true;
      // 開發用的 micMock（?micmock）自己餵音高，不另外開麥克風
      if (!micMockEnabled()) void startMic();
    }
  }

  let midiBody;
  if (!webMidi) midiBody = null;
  else if (hub.status === 'ready' && hub.inputId) {
    midiBody = (
      <>
        {/* 按一個鍵就會確認並開始，所以先問聲音；不回答也可以，照目前的設定 */}
        <div className="input-sound small" role="radiogroup" aria-label="這台琴自己會出聲嗎？">
          <span>這台琴自己會出聲嗎？</span>
          <label>
            <input type="radio" name="piano-own-sound" checked={!monitor} onChange={() => setMidiMonitor(false)} /> 會（數位鋼琴），電腦不發聲，才不會聽到兩次
          </label>
          <label>
            <input type="radio" name="piano-own-sound" checked={monitor} onChange={() => setMidiMonitor(true)} /> 不會，用電腦的鋼琴音色發聲
          </label>
        </div>
        <p className="input-confirm" role="status">
          <span className="midi-dot on" aria-hidden /> 已連線：<strong>{deviceName}</strong>，按一個鍵確認
        </p>
        {hub.inputs.length > 1 && (
          <label className="small">
            換一台：{' '}
            <select value={hub.inputId ?? ''} onChange={(e) => midiHub().selectInput(e.target.value || null)}>
              {hub.inputs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </>
    );
  } else if (hub.status === 'ready') {
    midiBody = (
      <>
        <p className="muted small" role="status">
          沒有偵測到 MIDI 琴。用 USB 或藍牙 MIDI 把琴接上電腦，接好會自動出現，不用重新整理。
        </p>
        {hub.inputs.length > 0 && (
          <label className="small">
            選一台：{' '}
            <select value="" onChange={(e) => midiHub().selectInput(e.target.value || null)}>
              <option value="">不使用</option>
              {hub.inputs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </>
    );
  } else {
    midiBody = (
      <>
        <p className="muted small">先用 USB 或藍牙 MIDI 把琴接上電腦，再按連接。瀏覽器會詢問是否允許存取 MIDI 裝置（Firefox 會請你安裝一個網站權限附加元件）。</p>
        <button
          type="button"
          className="btn primary"
          disabled={hub.status === 'requesting'}
          onClick={() => {
            void getAudioContext().resume();
            void connectMidi();
          }}
        >
          {hub.status === 'requesting' ? '等待瀏覽器授權…' : hub.status === 'denied' ? '再試一次' : '連接鋼琴 / 電子琴'}
        </button>
        {hub.error && <div className="error small"><Icon name="warn" size={18} /> {hub.error}</div>}
      </>
    );
  }

  const heard = mic.held != null ? pitchName(mic.held) : mic.pitch != null ? pitchName(mic.pitch) : null;
  const level = Math.min(100, Math.round((mic.rms / 0.15) * 100));

  return (
    <section id="piano-input-chooser" className="input-chooser" role="region" aria-label="用什麼彈">
      <div className="input-chooser-head">
        <h2 ref={headingRef} tabIndex={-1}>
          用什麼彈？
        </h2>
        <button type="button" className="btn small" onClick={onCancel}>
          {current ? '不換' : '取消'}
        </button>
      </div>
      <p className="muted small">選一次就記在這台裝置；之後點練習區上面的「輸入」可以換。琴鍵與麥克風的聲音只在你的瀏覽器裡處理，不會上傳。</p>
      {!webMidi && (
        <p className="input-nomidi small" role="note">
          {hub.status === 'insecure'
            ? '這個網址不是 HTTPS，瀏覽器不讓網頁連接 MIDI 鋼琴。'
            : '這個瀏覽器不能連接 MIDI 鋼琴（不支援 Web MIDI）：Safari，以及 iPhone、iPad 上的所有瀏覽器都不支援。'}
          要接琴請改用電腦上的 Chrome 或 Firefox；也可以用下面的麥克風，或螢幕鍵盤試玩。
        </p>
      )}
      <div className="input-options">
        {webMidi && (
          <div className={`input-option${current === 'midi' ? ' current' : ''}`}>
            <h3><Icon name="piano" /> 接上的鋼琴／電子琴</h3>
            {midiBody}
          </div>
        )}
        <div className={`input-option${current === 'mic' ? ' current' : ''}`}>
          <h3><Icon name="mic" /> 麥克風</h3>
          <p className="muted small">
            對著琴開麥克風，一次聽一個音：和弦要一個一個彈，只能「學（等待）」，不能考節奏。按下按鈕瀏覽器才會詢問權限；聲音只在這台裝置上即時分析，不錄音、不上傳。
          </p>
          {mic.status === 'unsupported' ? (
            <p className="muted small">這個瀏覽器沒有麥克風輸入。</p>
          ) : micArmed && mic.status === 'on' ? (
            <p className="input-confirm small" role="status">
              <span className={`midi-dot${mic.held != null ? ' on' : ''}`} aria-hidden /> 在聽，彈一個音試試：<strong>{heard ?? '…'}</strong>
              <span className="mic-meter" aria-hidden>
                <span style={{ width: `${level}%` }} />
              </span>
            </p>
          ) : (
            <button type="button" className="btn" onClick={armMic} disabled={mic.status === 'requesting'}>
              {mic.status === 'requesting' ? '等待瀏覽器授權…' : mic.status === 'denied' ? '再試一次' : '開啟麥克風並試音'}
            </button>
          )}
          {mic.error && <div className="error small"><Icon name="warn" size={18} /> {mic.error}</div>}
        </div>
        <div className={`input-option${current === 'screen' ? ' current' : ''}`}>
          <h3><Icon name="keyboard" /> 螢幕鍵盤／電腦鍵盤</h3>
          <p className="muted small">用滑鼠點下方的鍵盤，或用電腦鍵盤（A S D F…）。可以練，但這是<strong>試玩</strong>：不記分數、段落熟練度與練習紀錄。</p>
          <button type="button" className="btn" onClick={() => choose('screen')}>
            用螢幕鍵盤試玩
          </button>
        </div>
      </div>
    </section>
  );
}
