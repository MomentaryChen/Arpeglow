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
import { getAudioContext } from './audio';
import { detectTempo, estimatePhase, TEMPO_MIN_CONFIDENCE } from '@arpeglow/midi-core/tempo';
import { fmtTime as fmt, MidiPreview } from './MidiPreview';
import { Link } from '../router';
import { fileSongKey } from '@arpeglow/midi-core/songKey';
import { MAX_SONGS } from '@arpeglow/midi-core/songLibrary';
import { notifySongsChanged, songLibrary } from './songStore';

/** 我的曲子在 MIDI 試聽的「開啟檔案」分頁：先把記住的分頁設成它（key 同 MidiPreviewPage.tsx 的 TAB_KEY） */
function showMySongsTab() {
  try {
    localStorage.setItem('yt2midi.midiTab', 'file');
  } catch {}
}

type SaveState = { kind: 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string };

type Stage =
  | { kind: 'idle' }
  | { kind: 'working'; label: string; progress: number | null }
  | { kind: 'done'; seconds: number }
  | { kind: 'error'; message: string };

const STEPS = ['選擇音檔', 'AI 轉譜', '試聽與下載'];

/**
 * 音檔轉 MIDI（原型）。全部在瀏覽器執行：檔案不會上傳到伺服器。
 * 模型：Spotify Basic Pitch（Apache-2.0），透過 TensorFlow.js 執行。
 */
export default function TranscribePage() {
  const [file, setFile] = useState<File | null>(null);
  /** 跟彈練習記分數用：音檔內容的雜湊值（調轉譜參數不會變，紀錄不會被拆開） */
  const [practiceKey, setPracticeKey] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [backend, setBackend] = useState<string | null>(null);
  const [audio, setAudio] = useState<DecodedAudio | null>(null);
  const [raw, setRaw] = useState<RawOutput | null>(null);
  const [params, setParams] = useState<NoteParams>(DEFAULT_PARAMS);
  const [appliedParams, setAppliedParams] = useState<NoteParams>(DEFAULT_PARAMS);
  const [dragging, setDragging] = useState(false);
  /** 使用者在樂譜上改過的速度；null = 用偵測值（偵測不可信時 120） */
  const [userBpm, setUserBpm] = useState<number | null>(null);
  /** 匯出時對齊到十六分音符格線（預設關：速度估錯時量化會把節奏弄壞，未量化的檔案聽起來仍然正確） */
  const [quantize, setQuantize] = useState(false);
  /** 存到「我的曲子」的狀態；轉譜結果或匯出設定改了就重來 */
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  /** 不支援 IndexedDB 時不顯示存檔按鈕 */
  const [canSave, setCanSave] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 雜湊算好時確認還是同一個檔案 */
  const fileRef = useRef<File | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    let alive = true;
    void songLibrary().then((lib) => alive && setCanSave(!!lib));
    return () => {
      alive = false;
    };
  }, []);

  // 滑桿拖曳時不要每一格都重算，停手 250 ms 後再套用
  useEffect(() => {
    const t = setTimeout(() => setAppliedParams(params), 250);
    return () => clearTimeout(t);
  }, [params]);

  const notes = useMemo(() => (raw ? toNotes(raw, appliedParams) : []), [raw, appliedParams]);
  const tempo = useMemo(() => detectTempo(notes), [notes]);
  const autoBpm = tempo?.reliable ? tempo.bpm : null;
  /** 樂譜顯示與 MIDI 匯出共用同一個速度 */
  const bpm = userBpm ?? autoBpm ?? 120;
  /**
   * 樂譜上的速度輸入框失焦時一定會回報（顯示的是四捨五入的整數）：值沒變就忽略，
   * 否則只是點一下輸入框，偵測到的 96.4 就會被改成 96，長曲子的格線會越偏越多
   */
  const changeBpm = (v: number) => {
    if (v !== Math.round(bpm)) setUserBpm(v);
  };

  async function start(f: File) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setFile(f);
    fileRef.current = f;
    setPracticeKey(null);
    fileSongKey(f)
      .then((k) => setPracticeKey((cur) => (fileRef.current === f ? k : cur)))
      .catch(() => {});
    setRaw(null);
    setAudio(null);
    setUserBpm(null);
    try {
      setStage({ kind: 'working', label: '載入模型…', progress: null });
      const { backend } = await loadModel();
      setBackend(backend);
      if (ctrl.signal.aborted) return;

      setStage({ kind: 'working', label: '解碼音檔…', progress: null });
      const decoded = await decodeAudio(f, getAudioContext());
      if (ctrl.signal.aborted) return;
      setAudio(decoded);

      const t0 = performance.now();
      setStage({ kind: 'working', label: '轉譜中…', progress: 0 });
      const out = await runModel(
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
    fileRef.current = null;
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

  useEffect(() => setSave({ kind: 'idle' }), [notes, bpm, quantize]);

  const baseName = () => file?.name.replace(/\.[^.]+$/, '') || 'transcription';
  /** 下載與存到我的曲子用同一份檔案 */
  const midiBlob = (base: string) => toMidiFile(notes, base, { bpm, phase: estimatePhase(notes, bpm), quantize });

  async function saveToLibrary() {
    if (!file || notes.length === 0) return;
    setSave({ kind: 'saving' });
    try {
      const lib = await songLibrary();
      if (!lib) throw new Error('這個瀏覽器無法儲存');
      const base = baseName();
      const bytes = new Uint8Array(await midiBlob(base).arrayBuffer());
      const r = await lib.save({ name: `${base}.mid`, source: 'transcription', bytes, noteCount: notes.length, duration: audio?.duration ?? 0 });
      if (r.status === 'full') {
        setSave({ kind: 'error', message: `我的曲子已經存滿 ${MAX_SONGS} 首，請先到 MIDI 試聽刪掉一些` });
        return;
      }
      notifySongsChanged();
      setSave({ kind: 'saved' });
    } catch (e) {
      console.warn('[songs] save failed', e);
      setSave({ kind: 'error', message: '沒有存成功（瀏覽器的儲存空間可能不足）' });
    }
  }

  function download() {
    if (!file) return;
    const base = baseName();
    const url = URL.createObjectURL(midiBlob(base));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const busy = stage.kind === 'working';
  // 步驟：1 選檔 → 2 轉譜 → 3 試聽與下載
  const step = raw && audio ? 3 : busy ? 2 : 1;

  return (
    <div className="transcribe">
      <div className="tx-head">
        <h1>
          音檔轉 MIDI <span className="badge-beta">原型</span>
        </h1>
        <p>
          上傳你自己擁有或有權使用的音檔，在瀏覽器裡用 AI 轉成 MIDI。鋼琴獨奏效果最好；有人聲、鼓的混音轉出來會比較雜。
        </p>
        <span className="privacy-pill">🔒 轉譜在你的電腦上完成，檔案不會上傳到伺服器</span>
        <p className="cross">
          已經有 MIDI 檔？到 <Link to="/midi">MIDI 試聽</Link> 直接聽。
        </p>
      </div>

      <ol className="stepper" aria-label="步驟">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const cls = n === step ? 'active' : n < step ? 'done' : '';
          return (
            <li key={label} className={cls} aria-current={n === step ? 'step' : undefined}>
              <span className="num">{n < step ? '✓' : n}</span>
              <span className="step-label">{label}</span>
            </li>
          );
        })}
      </ol>

      <section className="tx-card">
        <div
          className={`dropzone${dragging ? ' over' : ''}${busy ? ' busy' : ''}${file ? ' has-file' : ''}`}
          onDragOver={(e) => (e.preventDefault(), setDragging(true))}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          onClick={() => !busy && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-disabled={busy}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && inputRef.current?.click()}
        >
          <input ref={inputRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" hidden onChange={pick} />
          {file ? (
            <div>
              <div className="main">
                🎵 {file.name}
                {audio && <span className="muted"> · {fmt(audio.duration)}</span>}
              </div>
              {!busy && <div className="muted small">點這裡或拖曳換一個檔案</div>}
            </div>
          ) : (
            <div>
              <div className="big" aria-hidden>
                🎧
              </div>
              <div className="main">
                拖曳音檔到這裡，或<u>點此選擇檔案</u>
              </div>
              <div className="muted small">支援 mp3 / wav / m4a / ogg / flac，最長 {MAX_DURATION_SEC / 60} 分鐘</div>
            </div>
          )}
        </div>

        {busy && (
          <div className="progress-row" role="status">
            <span>{stage.label}</span>
            <div className="progress">
              <div
                className={stage.progress === null ? 'indeterminate' : ''}
                style={stage.progress === null ? undefined : { width: `${Math.round(stage.progress * 100)}%` }}
              />
            </div>
            <span className="muted small">{stage.progress === null ? '' : `${Math.round(stage.progress * 100)}%`}</span>
            <button className="ghost" onClick={cancel}>
              取消
            </button>
          </div>
        )}
        {stage.kind === 'error' && <div className="error">⚠️ {stage.message}</div>}
        {backend && backend !== 'webgl' && (
          <div className="warn">
            這個瀏覽器無法使用 GPU 加速（目前用 {backend}），轉譜會很慢。建議改用桌機版 Chrome、Edge 或 Firefox。
          </div>
        )}
      </section>

      {raw && audio && (
        <section className="tx-card">
          <div className="result-bar">
            <div>
              <div className="count">
                {notes.length > 0 ? `✓ 轉出 ${notes.length.toLocaleString()} 個音符` : '沒有偵測到音符'}
              </div>
              {notes.length === 0 && (
                <div className="muted small">可以打開下方「進階設定」調低門檻，或換一個樂器聲比較清楚的音檔。</div>
              )}
              {stage.kind === 'done' && (
                <div className="muted small">
                  轉譜耗時 {stage.seconds.toFixed(1)} 秒（{backend}）
                </div>
              )}
              {notes.length > 0 && (
                <div className="muted small">
                  ♩ = {Math.round(bpm)}
                  {userBpm !== null
                    ? '（手動設定）'
                    : autoBpm !== null
                      ? '（自動偵測，可在五線譜或全譜上修改）'
                      : '（偵測不到穩定的速度，先用預設值；可在五線譜或全譜上修改）'}
                  {userBpm !== null && autoBpm !== null && (
                    <button className="ghost" onClick={() => setUserBpm(null)}>
                      改回自動偵測（♩ = {Math.round(autoBpm)}）
                    </button>
                  )}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              <button className="btn primary lg" onClick={download} disabled={notes.length === 0}>
                ⬇ 下載 MIDI
              </button>
              {canSave && (
                <button className="btn" onClick={() => void saveToLibrary()} disabled={notes.length === 0 || save.kind === 'saving' || save.kind === 'saved'} title="存在這個瀏覽器裡，之後在 MIDI 試聽的「我的曲子」直接點開彈奏、練習">
                  {save.kind === 'saved' ? '✓ 已存到我的曲子' : save.kind === 'saving' ? '儲存中…' : '🎼 存到我的曲子'}
                </button>
              )}
              {save.kind === 'saved' && (
                <div className="muted small">
                  到{' '}
                  <Link to="/midi" onClick={showMySongsTab}>
                    MIDI 試聽
                  </Link>{' '}
                  的「我的曲子」開啟練習
                </div>
              )}
              {save.kind === 'error' && <div className="muted small">⚠ {save.message}</div>}
              <label className="check small" title="把每個音的開始與結束對齊到十六分音符（以上面的速度為準）。速度不對時節奏會被弄亂">
                <input type="checkbox" checked={quantize} onChange={(e) => setQuantize(e.target.checked)} />
                對齊節拍（量化）
              </label>
              {quantize && userBpm === null && tempo?.reliable && tempo.globalConfidence < TEMPO_MIN_CONFIDENCE && (
                <div className="muted small">⚠ 這首的速度有些漂移，量化後越到後面可能越對不準</div>
              )}
              <div className="muted small">分左右手兩軌：中央 C 以上為右手</div>
            </div>
          </div>

          <MidiPreview
            key={file?.name + String(audio.duration)}
            notes={notes}
            duration={audio.duration}
            original={audio.original}
            title={file?.name.replace(/\.[^.]+$/, '')}
            bpm={bpm}
            onBpm={changeBpm}
            bpmEstimated={userBpm === null && autoBpm !== null}
            practiceKey={practiceKey}
          />

          <details className="params">
            <summary>
              ⚙ 進階設定 <span className="muted small">— 音符太多或漏音時再調整，即時重算不用重跑模型</span>
            </summary>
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
            <label className="check">
              <input
                type="checkbox"
                checked={params.suppressHarmonics}
                onChange={(e) => setParams({ ...params, suppressHarmonics: e.target.checked })}
              />
              移除疑似泛音
              <span className="muted small"> 同時響起、高八度或十二度且明顯較弱的音當成泛音移除；真的八度也可能被拿掉</span>
            </label>
            <button className="ghost" onClick={() => setParams(DEFAULT_PARAMS)}>
              恢復預設
            </button>
          </details>
        </section>
      )}

      <p className="muted small credits">
        轉譜模型：
        <a href="https://github.com/spotify/basic-pitch-ts" target="_blank" rel="noreferrer">
          Spotify Basic Pitch
        </a>
        （Apache-2.0）；鋼琴音色：Salamander Grand Piano（Alexander Holm，CC BY 3.0）。轉出的 MIDI 是聽寫草稿，通常還需要在 MuseScore 或 DAW 裡整理。請只轉換你有權使用的音訊。
      </p>
    </div>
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
