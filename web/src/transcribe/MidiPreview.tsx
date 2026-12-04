import { useCallback, useEffect, useRef, useState } from 'react';
import { getAudioContext } from './audio';
import type { Note } from './engine';
import { loadPiano } from './piano';
import { PianoKeyboard } from './PianoKeyboard';
import { PianoRoll } from './PianoRoll';
import { Player } from './player';

export function fmtTime(sec: number) {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface Props {
  /** 依開始時間排序 */
  notes: Note[];
  duration: number;
  /** 原音（轉譜結果才有），有的話可以疊在一起比對 */
  original?: AudioBuffer | null;
}

type PianoState = 'loading' | 'ready' | 'failed';

/**
 * MIDI 試聽：播放列 + 鋼琴卷簾 + 88 鍵鍵盤。轉譜結果和使用者上傳的 MIDI 共用。
 * 換一首曲子請用 key 讓元件重新掛載；notes 在播放中改變（例如調轉譜參數）會從目前位置接著播。
 */
export function MidiPreview({ notes, duration, original = null }: Props) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mixSynth, setMixSynth] = useState(true);
  const [mixOrig, setMixOrig] = useState(false);
  const [piano, setPiano] = useState<PianoState>('loading');
  const playerRef = useRef<Player | null>(null);

  function player() {
    if (!playerRef.current) {
      playerRef.current = new Player(getAudioContext());
      playerRef.current.onEnded = () => {
        setPlaying(false);
        setPosition(playerRef.current!.position);
      };
    }
    return playerRef.current;
  }

  useEffect(() => {
    let alive = true;
    loadPiano(getAudioContext()).then(
      (p) => {
        if (!alive) return;
        player().setPiano(p);
        setPiano('ready');
      },
      (e) => {
        console.warn('piano samples failed to load', e);
        if (alive) setPiano('failed');
      },
    );
    return () => {
      alive = false;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => playerRef.current?.setMix(mixSynth, mixOrig), [mixSynth, mixOrig]);

  // 播放中用 rAF 更新播放線
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const loop = () => {
      setPosition(player().position);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // notes 改了，正在播的排程就過時了：從目前位置重播
  useEffect(() => {
    const p = playerRef.current;
    if (p?.playing) void p.play(notes, duration, original, p.position);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  async function togglePlay() {
    const p = player();
    if (p.playing) {
      p.stop();
      setPlaying(false);
      setPosition(p.position);
    } else {
      p.setMix(mixSynth, mixOrig);
      await p.play(notes, duration, original, position >= duration - 0.1 ? 0 : position);
      setPlaying(true);
    }
  }

  function seek(sec: number) {
    setPosition(sec);
    const p = player();
    if (p.playing) void p.play(notes, duration, original, sec);
    else p.stop(sec);
  }

  const onKey = useCallback((pitch: number) => void player().noteOn(pitch), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="preview">
      <div className="player-bar">
        <button className="play" onClick={togglePlay} aria-label={playing ? '暫停' : '播放'}>
          {playing ? '⏸' : '▶'}
        </button>
        <span className="time">
          {fmtTime(position)} / {fmtTime(duration)}
        </span>
        {original && (
          <>
            <span className="toggle-group" role="group" aria-label="播放內容">
              <label>
                <input type="checkbox" checked={mixSynth} onChange={(e) => setMixSynth(e.target.checked)} /> 轉譜結果
              </label>
              <label>
                <input type="checkbox" checked={mixOrig} onChange={(e) => setMixOrig(e.target.checked)} /> 原音
              </label>
            </span>
            <span className="muted small">兩個都勾可以疊在一起比對</span>
          </>
        )}
        {piano === 'loading' && <span className="muted small">鋼琴音色載入中，先用簡易音色…</span>}
        {piano === 'failed' && <span className="muted small">鋼琴音色載入失敗，改用簡易音色</span>}
      </div>

      <PianoRoll notes={notes} duration={duration} position={position} follow={playing} onSeek={seek} />
      <PianoKeyboard notes={notes} position={position} onKey={onKey} />
    </div>
  );
}
