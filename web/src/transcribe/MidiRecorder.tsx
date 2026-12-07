import { useEffect, useRef, useState } from 'react';
import { midiHub } from './midiDevice';
import { fmtTime } from './MidiPreview';
import { Recorder, type Recording } from './recording';

interface Props {
  /** 錄完（至少一個音）時呼叫 */
  onDone: (rec: Recording) => void;
  /** 目前已經載入曲子：提醒錄完會取代它 */
  replaces: boolean;
}

/** 錄下實體琴的彈奏：開始 / 停止，錄完交給呼叫端預覽與下載 */
export function MidiRecorder({ onDone, replaces }: Props) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [count, setCount] = useState(0);
  const [empty, setEmpty] = useState(false);
  const recRef = useRef<Recorder | null>(null);

  useEffect(() => {
    if (!recording) return;
    const r = new Recorder();
    recRef.current = r;
    const off = midiHub().onInput((e, t) => {
      r.event(e, t);
      setCount(r.count);
    });
    const id = setInterval(() => setElapsed(r.elapsed(performance.now())), 250);
    return () => {
      off();
      clearInterval(id);
    };
  }, [recording]);

  function start() {
    setCount(0);
    setElapsed(0);
    setEmpty(false);
    setRecording(true);
  }

  function stop() {
    setRecording(false);
    const r = recRef.current;
    recRef.current = null;
    if (!r) return;
    const rec = r.stop(performance.now());
    if (rec.notes.length === 0) setEmpty(true);
    else onDone(rec);
  }

  return (
    <div className="midi-rec">
      {recording ? (
        <>
          <button className="btn rec-btn on" onClick={stop}>
            ■ 停止錄音
          </button>
          <span className="rec-status small">
            <span className="rec-dot" aria-hidden /> 錄音中 {fmtTime(elapsed)} · {count} 個音
            {count === 0 && '（從第一個音開始計時）'}
          </span>
        </>
      ) : (
        <>
          <button className="btn rec-btn" onClick={start}>
            ● 錄下我的彈奏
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
