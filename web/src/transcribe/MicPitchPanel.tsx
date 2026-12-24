import { pitchName } from './computerKeys';
import { micErrorText, micMockEnabled, setMicMonitor, startMic, stopMic, useMicPitch } from './micPitch';
import { Icon } from '../components/Icon';
import { useMessages } from '../i18n';
import { midiDevicePanelMessages } from './midiDevicePanel.messages';

/** 麥克風開關與音高顯示（接琴面板、TAB 練習頁用）。鋼琴練習頁卸下時由 MidiPreviewPage 關掉 */
export function MicPitchPanel() {
  const t = useMessages(midiDevicePanelMessages);
  const s = useMicPitch();

  const level = Math.min(100, Math.round((s.rms / 0.15) * 100));
  const name = s.held != null ? pitchName(s.held) : s.pitch != null ? pitchName(s.pitch) : null;

  return (
    <div className="mic-pitch">
      <h3 className="mic-pitch-title"><Icon name="mic" size={18} /> {t.micTitle}</h3>
      <p className="muted small">
        {t.micLead}
      </p>
      {s.status === 'unsupported' ? (
        <p className="muted small">{t.micErrors.unsupported}</p>
      ) : (
        <div className="mic-connect">
          {s.status === 'on' ? (
            <button className="btn" onClick={stopMic}>
              {t.micOff}
            </button>
          ) : (
            <button className="btn primary" onClick={() => void startMic()} disabled={s.status === 'requesting'}>
              {s.status === 'requesting' ? t.waitingPermission : s.status === 'denied' ? t.retry : t.micOn}
            </button>
          )}
          {s.status === 'on' && (
            <span className="mic-readout small" role="status">
              <span className={`midi-dot${s.held != null ? ' on' : ''}`} aria-hidden />
              <strong className="mic-note">{name ?? t.micListening}</strong>
              {s.pitch != null && <span className="muted">{t.cents(s.cents)}</span>}
              {s.pitch != null && s.held == null && <span className="muted">{t.micSettling}</span>}
              <span className="mic-meter" aria-hidden>
                <span style={{ width: `${level}%` }} />
              </span>
            </span>
          )}
        </div>
      )}
      {s.errorKind && <div className="error"><Icon name="warn" size={18} /> {micErrorText(s.errorKind)}</div>}
      <label className="midi-monitor small">
        <input type="checkbox" checked={s.monitor} onChange={(e) => setMicMonitor(e.target.checked)} />
        {t.micMonitor}
      </label>
      {micMockEnabled() && (
        <p className="muted small" data-i18n-skip>Development: call micMock.tone(440) in the console to feed a note without opening the microphone.</p>
      )}
    </div>
  );
}
