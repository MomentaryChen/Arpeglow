import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  decodeAudio,
  DEFAULT_PARAMS,
  loadModel,
  MAX_DURATION_SEC,
  runModel,
  toMidiFile,
  toNotes,
  type DecodedAudio,
  type NoteParams,
  type RawOutput,
} from './engine';
import { Player } from './player';
import { PianoRoll } from './PianoRoll';

type Stage =
  | { kind: 'idle' }
  | { kind: 'working'; label: string; progress: number | null }
  | { kind: 'done'; seconds: number }
  | { kind: 'error'; message: string };

function fmt(sec: number) {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * 音檔轉 MIDI（原型）。全部在瀏覽器執行：檔案不會上傳到伺服器。
 * 模型：Spotify Basic Pitch（Apache-2.0），透過 TensorFlow.js 執行。
 */
export default function TranscribePage() {
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [backend, setBackend] = useState<string | null>(null);
  const [audio, setAudio] = useState<DecodedAudio | null>(null);
  const [raw, setRaw] = useState<RawOutput | null>(null);
  const [params, setParams] = useState<NoteParams>(DEFAULT_PARAMS);
  const [appliedParams, setAppliedParams] = useState<NoteParams>(DEFAULT_PARAMS);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mixSynth, setMixSynth] = useState(true);
  const [mixOrig, setMixOrig] = useState(false);
  const [dragging, setDragging] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const playerRef = useRef<Player | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function ctx() {
    ctxRef.current ??= new AudioContext();
    return ctxRef.current;
  }
  function player() {
    if (!playerRef.current) {
      playerRef.current = new Player(ctx());
      playerRef.current.onEnded = () => setPlaying(false);
    }
    return playerRef.current;
  }

  useEffect(
    () => () => {
      abortRef.current?.abort();
      playerRef.current?.dispose();
      void ctxRef.current?.close();
    },
    [],
  );

  // 滑桿拖曳時不要每一格都重算，停手 250 ms 後再套用
  useEffect(() => {
    const t = setTimeout(() => setAppliedParams(params), 250);
    return () => clearTimeout(t);
  }, [params]);

  const notes = useMemo(() => (raw ? toNotes(raw, appliedParams) : []), [raw, appliedParams]);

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

  // 參數改了，正在播的排程就過時了：從目前位置重播
  useEffect(() => {
    if (playerRef.current?.playing && audio) void playerRef.current.play(notes, audio.original, playerRef.current.position);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  async function start(f: File) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    playerRef.current?.stop(0);
    setPlaying(false);
    setPosition(0);
    setFile(f);
    setRaw(null);
    setAudio(null);
    try {
      setStage({ kind: 'working', label: '載入模型…', progress: null });
      const { model, backend } = await loadModel();
      setBackend(backend);
      if (ctrl.signal.aborted) return;

      setStage({ kind: 'working', label: '解碼音檔…', progress: null });
      const decoded = await decodeAudio(f, ctx());
      if (ctrl.signal.aborted) return;
      setAudio(decoded);

      const t0 = performance.now();
      setStage({ kind: 'working', label: '轉譜中…', progress: 0 });
      const out = await runModel(
        model,
        decoded.resampled,
        (p) => !ctrl.signal.aborted && setStage({ kind: 'working', label: '轉譜中…', progress: p }),
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      setRaw(out);
      setStage({ kind: 'done', seconds: (performance.now() - t0) / 1000 });
    } catch (e) {
      if ((e as Error).name === 'AbortError' || ctrl.signal.aborted) return;
      console.error(e);
      setStage({ kind: 'error', message: (e as Error).message || '轉譜失敗' });
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setStage({ kind: 'idle' });
    setFile(null);
    setAudio(null);
  }

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ''; // 同一個檔案可以再選一次
    if (f) void start(f);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void start(f);
  }

  async function togglePlay() {
    if (!audio) return;
    const p = player();
    if (p.playing) {
      p.stop();
      setPlaying(false);
      setPosition(p.position);
    } else {
      p.setMix(mixSynth, mixOrig);
      await p.play(notes, audio.original, position >= audio.duration - 0.1 ? 0 : position);
      setPlaying(true);
    }
  }

  function seek(sec: number) {
    setPosition(sec);
    const p = playerRef.current;
    if (p?.playing && audio) void p.play(notes, audio.original, sec);
    else p?.stop(sec);
  }

  function download() {
    if (!file) return;
    const base = file.name.replace(/\.[^.]+$/, '') || 'transcription';
    const url = URL.createObjectURL(toMidiFile(notes, base));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const busy = stage.kind === 'working';

  return (
    <main className="transcribe">
      <h2>音檔轉 MIDI <span className="badge-beta">原型</span></h2>
      <p className="muted">
        上傳你自己擁有或有權使用的音檔，在瀏覽器裡用 AI 轉成 MIDI。轉譜在你的電腦上完成，
        <strong>檔案不會上傳到伺服器</strong>。鋼琴獨奏效果最好；有人聲、鼓的混音轉出來會比較雜。
      </p>

      <div
        className={`dropzone${dragging ? ' over' : ''}${busy ? ' busy' : ''}`}
        onDragOver={(e) => (e.preventDefault(), setDragging(true))}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        onClick={() => !busy && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && inputRef.current?.click()}
      >
        <input ref={inputRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" hidden onChange={pick} />
        {file ? (
          <div>
            🎵 <strong>{file.name}</strong>
            {audio && <span className="muted"> · {fmt(audio.duration)}</span>}
            {!busy && <div className="muted small">點這裡或拖曳換一個檔案</div>}
          </div>
        ) : (
          <div>
            <div>拖曳音檔到這裡，或<u>點此選擇檔案</u></div>
            <div className="muted small">mp3 / wav / m4a，最長 {MAX_DURATION_SEC / 60} 分鐘</div>
          </div>
        )}
      </div>

      {busy && (
        <div className="progress-row">
          <span>{stage.label}</span>
          <div className="progress">
            <div
              className={stage.progress === null ? 'indeterminate' : ''}
              style={stage.progress === null ? undefined : { width: `${Math.round(stage.progress * 100)}%` }}
            />
          </div>
          <span className="muted small">{stage.progress === null ? '' : `${Math.round(stage.progress * 100)}%`}</span>
          <button className="ghost" onClick={cancel}>取消</button>
        </div>
      )}
      {stage.kind === 'error' && <div className="error">⚠️ {stage.message}</div>}
      {backend && backend !== 'webgl' && (
        <div className="warn">
          這個瀏覽器無法使用 GPU 加速（目前用 {backend}），轉譜會很慢。建議改用桌機版 Chrome、Edge 或 Firefox。
        </div>
      )}

      {raw && audio && (
        <>
          <div className="result-bar">
            <span>
              {notes.length.toLocaleString()} 個音符
              {stage.kind === 'done' && (
                <span className="muted"> · 轉譜耗時 {stage.seconds.toFixed(1)} 秒（{backend}）</span>
              )}
            </span>
            <button className="primary" onClick={download} disabled={notes.length === 0}>
              ⬇ 下載 MIDI
            </button>
          </div>

          <div className="player-bar">
            <button className="play" onClick={togglePlay} aria-label={playing ? '暫停' : '播放'}>
              {playing ? '⏸' : '▶'}
            </button>
            <span className="time">
              {fmt(position)} / {fmt(audio.duration)}
            </span>
            <label>
              <input type="checkbox" checked={mixSynth} onChange={(e) => setMixSynth(e.target.checked)} /> 轉譜結果
            </label>
            <label>
              <input type="checkbox" checked={mixOrig} onChange={(e) => setMixOrig(e.target.checked)} /> 原音
            </label>
            <span className="muted small">兩個都勾可以疊在一起比對</span>
          </div>

          <PianoRoll notes={notes} duration={audio.duration} position={position} follow={playing} onSeek={seek} />

          <details className="params" open>
            <summary>轉譜參數（調整後即時重算，不用重跑模型）</summary>
            <Slider
              label="音符起始門檻"
              hint="越高越保守：漏音變多、雜音變少"
              min={0.1}
              max={0.9}
              step={0.05}
              value={params.onsetThreshold}
              onChange={(v) => setParams({ ...params, onsetThreshold: v })}
            />
            <Slider
              label="音符持續門檻"
              hint="越高音符越短、越乾淨"
              min={0.1}
              max={0.9}
              step={0.05}
              value={params.frameThreshold}
              onChange={(v) => setParams({ ...params, frameThreshold: v })}
            />
            <Slider
              label="最短音長"
              hint="過濾掉比這更短的音符（毫秒）"
              min={20}
              max={400}
              step={10}
              value={params.minNoteMs}
              onChange={(v) => setParams({ ...params, minNoteMs: v })}
              format={(v) => `${v} ms`}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={params.melodiaTrick}
                onChange={(e) => setParams({ ...params, melodiaTrick: e.target.checked })}
              />
              補抓沒有明顯起音的音
              <span className="muted small"> 關掉可減少多餘的泛音，但可能漏掉輕柔的音</span>
            </label>
            <button className="ghost" onClick={() => setParams(DEFAULT_PARAMS)}>
              恢復預設
            </button>
          </details>
        </>
      )}

      <p className="muted small credits">
        轉譜模型：
        <a href="https://github.com/spotify/basic-pitch-ts" target="_blank" rel="noreferrer">
          Spotify Basic Pitch
        </a>
        （Apache-2.0）。轉出的 MIDI 是聽寫草稿，通常還需要在 MuseScore 或 DAW 裡整理。請只轉換你有權使用的音訊。
      </p>
    </main>
  );
}

function Slider(props: {
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="slider">
      <span className="slider-label">
        {props.label}
        <span className="muted small"> {props.hint}</span>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <span className="slider-value">{props.format ? props.format(props.value) : props.value.toFixed(2)}</span>
    </label>
  );
}
