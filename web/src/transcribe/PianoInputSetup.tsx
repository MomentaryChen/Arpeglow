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
import { connectMidi, midiErrorText, midiHub } from './midiAccess';
import { useMidiDevices } from './MidiDevicePanel';
import { setMidiMonitor, useMidiMonitor } from './midiMonitor';
import { micErrorText, micMockEnabled, startMic, stopMic, useMicPitch } from './micPitch';
import { webMidiAvailable, type PianoInput } from './pianoInput';
import { Icon } from '../components/Icon';
import { rich, useMessages } from '../i18n';
import { midiDevicePanelMessages } from './midiDevicePanel.messages';
import { pianoInputSetupMessages } from './pianoInputSetup.messages';

/** 狀態燈：目前的輸入與它通不通；點了打開輸入選擇 */
export function InputLight({ choice, open, onToggle }: { choice: PianoInput | null; open: boolean; onToggle: () => void }) {
  const t = useMessages(pianoInputSetupMessages);
  const hub = useMidiDevices();
  const mic = useMicPitch();
  const deviceName = hub.inputs.find((p) => p.id === hub.inputId)?.name ?? null;
  let live = false;
  let label = t.lightNone;
  if (choice === 'midi') {
    live = hub.status === 'ready' && hub.inputId !== null;
    label = t.lightMidi(deviceName, live, hub.status === 'ready');
  } else if (choice === 'mic') {
    live = mic.status === 'on';
    label = live ? t.lightMicOn(mic.held != null ? pitchName(mic.held) : null) : t.lightMicOff(mic.status === 'denied');
  } else if (choice === 'screen') {
    live = true;
    label = t.lightScreen;
  }
  return (
    <button
      type="button"
      className={`input-light${live ? ' on' : ''}${choice === 'screen' ? ' trial' : ''}`}
      aria-expanded={open}
      aria-controls="piano-input-chooser"
      onClick={onToggle}
      title={t.lightHint}
    >
      <span className={`midi-dot${live ? ' on' : ''}`} aria-hidden />
      <span className="input-light-label">{label}</span>
    </button>
  );
}

/**
 * 選擇用什麼彈。onChoose 在確認之後呼叫（琴按了一個鍵、麥克風聽到一個音、按了試玩）。
 * 打開時如果麥克風是在這裡開的、最後沒選麥克風，關掉它（不留著一直聽）
 */
export function PianoInputChooser({ current, onChoose, onCancel }: { current: PianoInput | null; onChoose: (c: PianoInput) => void; onCancel: () => void }) {
  const t = useMessages(pianoInputSetupMessages);
  const d = useMessages(midiDevicePanelMessages);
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
        <div className="input-sound small" role="radiogroup" aria-label={t.ownSound}>
          <span>{t.ownSound}</span>
          <label>
            <input type="radio" name="piano-own-sound" checked={!monitor} onChange={() => setMidiMonitor(false)} /> {t.ownSoundYes}
          </label>
          <label>
            <input type="radio" name="piano-own-sound" checked={monitor} onChange={() => setMidiMonitor(true)} /> {t.ownSoundNo}
          </label>
        </div>
        <p className="input-confirm" role="status">
          <span className="midi-dot on" aria-hidden /> {rich(t.midiConnected((device) => <strong>{device}</strong>, deviceName ?? ''))}
        </p>
        {hub.inputs.length > 1 && (
          <label className="small">
            {t.midiChange}{' '}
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
          {t.midiMissing}
        </p>
        {hub.inputs.length > 0 && (
          <label className="small">
            {t.midiPick}{' '}
            <select value="" onChange={(e) => midiHub().selectInput(e.target.value || null)}>
              <option value="">{d.none}</option>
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
        <p className="muted small">{t.midiPlugIn}</p>
        <button
          type="button"
          className="btn primary"
          disabled={hub.status === 'requesting'}
          onClick={() => {
            void getAudioContext().resume();
            void connectMidi();
          }}
        >
          {hub.status === 'requesting' ? d.waitingPermission : hub.status === 'denied' ? d.retry : d.connect}
        </button>
        {hub.error && <div className="error small"><Icon name="warn" size={18} /> {midiErrorText() ?? hub.error}</div>}
      </>
    );
  }

  const heard = mic.held != null ? pitchName(mic.held) : mic.pitch != null ? pitchName(mic.pitch) : null;
  const level = Math.min(100, Math.round((mic.rms / 0.15) * 100));

  return (
    <section id="piano-input-chooser" className="input-chooser" role="region" aria-label={t.region}>
      <div className="input-chooser-head">
        <h2 ref={headingRef} tabIndex={-1}>
          {t.title}
        </h2>
        <button type="button" className="btn small" onClick={onCancel}>
          {current ? t.keep : t.cancel}
        </button>
      </div>
      <p className="muted small">{t.lead}</p>
      {!webMidi && (
        <p className="input-nomidi small" role="note">
          {t.noMidi(hub.status === 'insecure')}
        </p>
      )}
      <div className="input-options">
        {webMidi && (
          <div className={`input-option${current === 'midi' ? ' current' : ''}`}>
            <h3><Icon name="piano" /> {t.midiTitle}</h3>
            {midiBody}
          </div>
        )}
        <div className={`input-option${current === 'mic' ? ' current' : ''}`}>
          <h3><Icon name="mic" /> {t.micTitle}</h3>
          <p className="muted small">
            {t.micLead}
          </p>
          {mic.status === 'unsupported' ? (
            <p className="muted small">{d.micErrors.unsupported}</p>
          ) : micArmed && mic.status === 'on' ? (
            <p className="input-confirm small" role="status">
              <span className={`midi-dot${mic.held != null ? ' on' : ''}`} aria-hidden /> {rich(t.micHeard((note) => <strong>{note}</strong>, heard ?? '…'))}
              <span className="mic-meter" aria-hidden>
                <span style={{ width: `${level}%` }} />
              </span>
            </p>
          ) : (
            <button type="button" className="btn" onClick={armMic} disabled={mic.status === 'requesting'}>
              {mic.status === 'requesting' ? d.waitingPermission : mic.status === 'denied' ? d.retry : t.micTest}
            </button>
          )}
          {mic.errorKind && <div className="error small"><Icon name="warn" size={18} /> {micErrorText(mic.errorKind)}</div>}
        </div>
        <div className={`input-option${current === 'screen' ? ' current' : ''}`}>
          <h3><Icon name="keyboard" /> {t.screenTitle}</h3>
          <p className="muted small">{rich(t.screenLead((text) => <strong>{text}</strong>))}</p>
          <button type="button" className="btn" onClick={() => choose('screen')}>
            {t.screenTry}
          </button>
        </div>
      </div>
    </section>
  );
}
