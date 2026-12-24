import { useEffect, useRef, useState } from 'react';
import { midiHub } from './midiAccess';
import { fmtTime } from './MidiPreview';
import { Recorder, type Recording } from '@arpeglow/midi-core/recording';
import { Icon } from '../components/Icon';

interface Props {
  /** 錄完（至少一個音）時呼叫 */
  onDone: (rec: Recording) => void;
  /** 開始 / 停止錄音時通知呼叫端（錄音中要顯示即時鍵盤） */
  onRecordingChange?: (recording: boolean) => void;
  /** 目前已經載入曲子：提醒錄完會取代它 */
  replaces: boolean;
}

/** 錄下實體琴的彈奏：開始 / 停止，錄完交給呼叫端預覽與下載 */
export function MidiRecorder({ onDone, onRecordingChange, replaces }: Props) {
  const [recording, setRecording] = useState(false);
  /** 從第一個音開始的錄音長度（檔案實際的長度） */
  const [elapsed, setElapsed] = useState(0);
  const [count, setCount] = useState(0);
  /** 每收到一個音就遞增，用來重播「收到了」的動畫 */
  const [pulse, setPulse] = useState(0);
  const [empty, setEmpty] = useState(false);
  const recRef = useRef<Recorder | null>(null);

  useEffect(() => {
    if (!recording) return;
    const r = new Recorder();
    recRef.current = r;
    const off = midiHub().onInput((e, t) => {
      const before = r.count;
      r.event(e, t);
      if (r.count !== before) {
        setCount(r.count);
        setPulse((n) => n + 1);
      }
    });
    const id = setInterval(() => setElapsed(r.elapsed(performance.now())), 200);
    return () => {
      off();
      clearInterval(id);
    };
  }, [recording]);

  function setRec(on: boolean) {
    setRecording(on);
    onRecordingChange?.(on);
  }

  function start() {
    setCount(0);
    setElapsed(0);
    setEmpty(false);
    setRec(true);
  }

  function stop() {
    setRec(false);
    const r = recRef.current;
    recRef.current = null;
    if (!r) return;
    const rec = r.stop(performance.now());
    if (rec.notes.length === 0) setEmpty(true);
    else onDone(rec);
  }

  const waiting = recording && count === 0;

  return (
    <div className={`midi-rec${recording ? ' is-recording' : ''}`}>
      {recording ? (
        <>
          {/* key 不同 = 換成另一顆按鈕，焦點不會留在上面，按空白鍵 / Enter 不會意外停止錄音 */}
          <button key="stop" className="btn rec-btn on" onClick={stop}>
            <Icon name="stop" size={16} /> 停止錄音
          </button>
          <span className="rec-status" role="status" aria-live="polite">
            <span className="rec-dot" aria-hidden />
            {waiting ? (
              <>
                <strong>準備錄音</strong>
                <span className="rec-wait">開始彈吧，從第一個音開始計時</span>
              </>
            ) : (
              <>
                <strong>錄音中</strong>
                <span className="rec-clock">{fmtTime(elapsed)}</span>
                <span key={pulse} className="rec-count">
                  {count} 個音
                </span>
              </>
            )}
          </span>
          <span className="muted small rec-hint">聽不到自己彈的音？確認上方「用電腦的鋼琴音色發聲」有勾選。</span>
        </>
      ) : (
        <>
          <button key="start" className="btn rec-btn" onClick={start}>
            <Icon name="record" size={16} /> 錄下我的彈奏
          </button>
          <span className="muted small">
            力度與延音踏板都會錄下來，錄完可以在這裡播放、看譜，並下載 .mid{replaces && '；會取代目前載入的曲子'}。
          </span>
        </>
      )}
      {empty && <span className="muted small">沒有錄到任何音。</span>}
    </div>
  );
}
