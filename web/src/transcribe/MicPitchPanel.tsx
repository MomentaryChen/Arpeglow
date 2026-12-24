import { pitchName } from './computerKeys';
import { micMockEnabled, setMicMonitor, startMic, stopMic, useMicPitch } from './micPitch';
import { Icon } from '../components/Icon';

function centsText(cents: number): string {
  if (cents === 0) return '準';
  return cents > 0 ? `高 ${cents} 音分` : `低 ${-cents} 音分`;
}

/** 麥克風開關與音高顯示（接琴面板、TAB 練習頁用）。鋼琴練習頁卸下時由 MidiPreviewPage 關掉 */
export function MicPitchPanel() {
  const s = useMicPitch();

  const level = Math.min(100, Math.round((s.rms / 0.15) * 100));
  const name = s.held != null ? pitchName(s.held) : s.pitch != null ? pitchName(s.pitch) : null;

  return (
    <div className="mic-pitch">
      <h3 className="mic-pitch-title"><Icon name="mic" size={18} /> 用聲音或樂器彈</h3>
      <p className="muted small">
        哼唱、口哨，或吹奏直笛、長笛這類一次一個音的樂器。音高穩定後才算按鍵，會亮鍵，也算進錄音和跟彈。和弦要一個一個彈；同一個音要再彈一次，中間停一下。音域大約 C2–C7。
      </p>
      {s.status === 'unsupported' ? (
        <p className="muted small">這個瀏覽器沒有麥克風輸入。</p>
      ) : (
        <div className="mic-connect">
          {s.status === 'on' ? (
            <button className="btn" onClick={stopMic}>
              關閉麥克風
            </button>
          ) : (
            <button className="btn primary" onClick={() => void startMic()} disabled={s.status === 'requesting'}>
              {s.status === 'requesting' ? '等待瀏覽器授權…' : s.status === 'denied' ? '再試一次' : '開啟麥克風'}
            </button>
          )}
          {s.status === 'on' && (
            <span className="mic-readout small" role="status">
              <span className={`midi-dot${s.held != null ? ' on' : ''}`} aria-hidden />
              <strong className="mic-note">{name ?? '在聽'}</strong>
              {s.pitch != null && <span className="muted">{centsText(s.cents)}</span>}
              {s.pitch != null && s.held == null && <span className="muted">確認中</span>}
              <span className="mic-meter" aria-hidden>
                <span style={{ width: `${level}%` }} />
              </span>
            </span>
          )}
        </div>
      )}
      {s.error && <div className="error"><Icon name="warn" size={18} /> {s.error}</div>}
      <label className="midi-monitor small">
        <input type="checkbox" checked={s.monitor} onChange={(e) => setMicMonitor(e.target.checked)} />
        用鋼琴音色發聲（請戴耳機，否則麥克風會聽到鋼琴，再算成你彈的音）
      </label>
      {micMockEnabled() && (
        <p className="muted small">開發用：在 console 呼叫 micMock.tone(440) 餵一個音，不開啟麥克風。</p>
      )}
    </div>
  );
}
