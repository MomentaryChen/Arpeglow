import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  decodeAudio,
  decodeOriginal,
  loadModel,
  MAX_DURATION_SEC,
  resampleForModel,
  runModel,
  toMidiFile,
  toNotes,
  type DecodedAudio,
  type Note,
  type NoteParams,
  type RawOutput,
} from './engine';
import { getAudioContext } from './audio';
import { detectTempo, estimatePhase, TEMPO_MIN_CONFIDENCE } from '@arpeglow/midi-core/tempo';
import { fmtTime as fmt, MidiPreview } from './MidiPreview';
import { transposeNotes } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret
import { loadTranspose } from './transportPrefs';
import { Link, navigate } from '../router';
import { useInstrument } from '../instrumentMode';
import { fileSongKey } from '@arpeglow/midi-core/songKey';
import { MAX_SONGS } from '@arpeglow/midi-core/songLibrary';
import { notifySongsChanged, songLibrary } from './songStore';
import { applyDelete, applyNotes, applyPitch, currentNotes, editIsDirty, restoreEdit, type NoteEditState } from './noteEdit';
import { NoteEditContext, type NoteEditActions } from './noteEditContext';
import {
  loadSourceInstrument,
  paramsForSource,
  saveSourceInstrument,
  SOURCE_LABELS,
  type AudioOrigin,
  type SourceInstrument,
} from './sourcePresets';
import { practiceInstrumentForSource, SOURCE_INSTRUMENTS } from '@arpeglow/midi-core/songLibrary';
import { captureGate, parseYouTubeInput, parseYtTranscribe, ytTranscribeHref, type YtTranscribeTarget } from './ytLink';
import { Icon } from '../components/Icon';
import { ConsentTerms, useConsent } from '../components/ConsentTerms';
import { initialSource, remembersSource, stringKindOf, tabSongHref, type StringKind } from './stringTranscribe';
import { ytPracticeKey } from './ytCapture';
import AiCorrection from './AiCorrection';
import YouTubeCapture from './YouTubeCapture';
import type { LiveTranscription } from './liveTranscribe';

/**
 * MidiPreview 的檢視開關存在這裡，而且只在掛載時讀一次。
 * 「編輯」要把預設關掉的卷簾打開，所以先寫進這份設定，必要時重掛試聽元件。
 */
const PREVIEW_VIEWS_KEY = 'yt2midi.previewViews';

function ensureRollInSavedViews(): boolean {
  let views: string[] | null = null;
  try {
    const raw = localStorage.getItem(PREVIEW_VIEWS_KEY);
    if (raw != null) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) views = parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    return false;
  }
  const next = views ?? ['fall'];
  if (next.includes('roll')) return false;
  next.push('roll');
  try {
    localStorage.setItem(PREVIEW_VIEWS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

type SaveState = { kind: 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string };

type Stage =
  | { kind: 'idle' }
  | { kind: 'working'; label: string; progress: number | null }
  | { kind: 'done'; seconds: number }
  | { kind: 'error'; message: string };

const STEPS = ['選擇音檔', 'AI 轉譜', '試聽與下載'];
/** 吉他、烏克麗麗模式：轉完存到我的曲子，到 TAB 指彈練 */
const STRING_STEPS = ['選擇音檔', 'AI 轉譜', '試聽與練習'];
const STRING_NAMES = { guitar: '吉他', ukulele: '烏克麗麗' } as const;

/** 網址的查詢字串（?yt=...）：同一頁換連結時也要跟著更新 */
function useSearch(): string {
  const [search, setSearch] = useState(location.search);
  useEffect(() => {
    const onPop = () => setSearch(location.search);
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  return search;
}

/** start 的選項：錄下的 YouTube 聲音 */
/** 「用範例試試」的音檔（scripts/example-audio.ts 合成），一種樂器一段；按了才下載 */
const EXAMPLES: Record<'piano' | StringKind, { title: string; seconds: number; source: SourceInstrument }> = {
  piano: { title: '歡樂頌', seconds: 17, source: 'piano' },
  guitar: { title: '歡樂頌', seconds: 9, source: 'guitar' },
  ukulele: { title: '小星星', seconds: 9, source: 'guitar' },
};

interface StartOptions {
  /** 換成這個來源樂器（範例用）；沒給就用畫面上選的 */
  source?: SourceInstrument;
  /** 聲音從哪來：錄影片聲音（capture）用錄音的門檻預設，沒給就是上傳的檔案 */
  origin?: AudioOrigin;
  /** 練習紀錄用的曲子識別碼（用影片 ID 算，不用錄音內容算） */
  practiceKey?: string;
  /** 解碼後就不再持有原始錄音（只放記憶體、用完即丟） */
  dropAfterDecode?: boolean;
  /** 錄音中已經邊錄邊轉的部分：錄完只要補跑最後幾個窗口；用不了時改走整段轉譜 */
  live?: LiveTranscription | null;
}

/**
 * 音檔轉 MIDI（原型）。全部在瀏覽器執行：檔案不會上傳到伺服器。
 * 模型：Spotify Basic Pitch（Apache-2.0），透過 TensorFlow.js 執行。
 */
export default function TranscribePage() {
  const search = useSearch();
  /** 網站目前的樂器：吉他、烏克麗麗模式也能轉譜（不用先換到鋼琴），轉完到 TAB 指彈練 */
  const { profile } = useInstrument();
  const stringKind = stringKindOf(profile.id);
  const exampleKind = stringKind ?? 'piano';
  const instName = stringKind ? STRING_NAMES[stringKind] : '';
  /** 從搜尋結果「錄下影片聲音轉 MIDI」過來的影片 */
  const ytTarget = useMemo(() => parseYtTranscribe(search), [search]);
  /** 嵌入 YouTube 之前要先同意（跟首頁搜尋同一份）：貼上的網址、分享的連結都一樣 */
  const consent = useConsent();
  const ytGate = captureGate(ytTarget, consent.consented);
  const [file, setFile] = useState<File | null>(null);
  /** 跟彈練習記分數用：音檔內容的雜湊值（調轉譜參數不會變，紀錄不會被拆開） */
  const [practiceKey, setPracticeKey] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [backend, setBackend] = useState<string | null>(null);
  const [audio, setAudio] = useState<DecodedAudio | null>(null);
  const [raw, setRaw] = useState<RawOutput | null>(null);
  /** 影片裡的樂器：決定後處理預設（sourcePresets.ts），存進我的曲子後也決定練習時預設的樂器 */
  const [source, setSource] = useState<SourceInstrument>(() => initialSource(profile.id, loadSourceInstrument));
  /** 目前這份轉譜的聲音來源：錄影片聲音與上傳檔案的門檻預設不同（sourcePresets.ts 的 CAPTURE_THRESHOLDS） */
  const [origin, setOrigin] = useState<AudioOrigin>(() => (ytTarget ? 'capture' : 'file'));
  const [params, setParams] = useState<NoteParams>(() => paramsForSource(source, origin));
  const [appliedParams, setAppliedParams] = useState<NoteParams>(() => paramsForSource(source, origin));
  // 停在這一頁換了樂器（鋼琴 ↔ 吉他、烏克麗麗）：來源樂器換成新模式的預設
  const [sourceMode, setSourceMode] = useState(!!stringKind);
  if (sourceMode !== !!stringKind) {
    setSourceMode(!!stringKind);
    const s = initialSource(profile.id, loadSourceInstrument);
    setSource(s);
    setParams(paramsForSource(s, origin));
  }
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

  /** 這次轉譜的結果。調整門檻會換成新陣列，編輯基準跟著重置。 */
  const transcribed = useMemo(() => (raw ? toNotes(raw, appliedParams) : []), [raw, appliedParams]);
  const [editState, setEditState] = useState<NoteEditState<Note> | null>(null);
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState<{ source: Note[]; index: number } | null>(null);
  /** 卷簾原本沒開時，寫入檢視設定後用這個重掛試聽，MidiPreview 才會讀到「卷簾」 */
  const [rollMount, setRollMount] = useState(0);
  if (editState && editState.source !== transcribed) setEditState(null);
  if (selection && selection.source !== transcribed) setSelection(null);
  const notes = currentNotes(transcribed, editState);
  /** AI 校正的試聽：只給播放器，下載、存檔、編輯都還是 notes。base 對不上（音符改了）就不用 */
  const [aiPreview, setAiPreview] = useState<{ base: Note[]; notes: Note[] } | null>(null);
  const previewing = aiPreview?.base === notes ? aiPreview.notes : null;
  const dirty = editIsDirty(transcribed, editState);
  const selected = selection && selection.index >= 0 && selection.index < notes.length ? selection.index : null;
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

  /** 換來源樂器：後處理參數換成該樂器的預設（手動調過的進階設定會被蓋掉），不用重跑模型 */
  function chooseSource(s: SourceInstrument) {
    setSource(s);
    // 吉他、烏克麗麗模式不記：每次都從吉他開始，也不改到鋼琴模式記住的選擇
    if (remembersSource(profile.id)) saveSourceInstrument(s);
    setParams(paramsForSource(s, origin));
  }

  /** 錄下的聲音：只留檔名（下載、存檔的檔名用得到），內容不再持有 */
  function dropFileContent(f: File) {
    if (fileRef.current !== f) return;
    const name = new File([], f.name, { type: f.type });
    setFile(name);
    fileRef.current = name;
  }

  async function start(f: File, opts: StartOptions = {}) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setFile(f);
    fileRef.current = f;
    if (opts.practiceKey) {
      setPracticeKey(opts.practiceKey);
    } else {
      setPracticeKey(null);
      fileSongKey(f)
        .then((k) => setPracticeKey((cur) => (fileRef.current === f ? k : cur)))
        .catch(() => {});
    }
    setRaw(null);
    setAudio(null);
    // 聲音來源換了（上傳檔案 ↔ 錄影片聲音）才換成該來源的預設；同一種來源再轉一次，保留使用者調過的設定。
    // params 與 appliedParams 一起換，第一次算出的音符就用新預設（不等滑桿的 250 ms 延遲）
    const nextOrigin = opts.origin ?? 'file';
    const nextSource = opts.source ?? source;
    if (nextOrigin !== origin || nextSource !== source) {
      const p = paramsForSource(nextSource, nextOrigin);
      setSource(nextSource);
      setOrigin(nextOrigin);
      setParams(p);
      setAppliedParams(p);
    }
    setUserBpm(null);
    setEditState(null);
    setSelection(null);
    setEditing(false);
    const { live } = opts;
    try {
      setStage({ kind: 'working', label: '載入模型…', progress: null });
      const { backend } = await loadModel();
      setBackend(backend);
      if (ctrl.signal.aborted) return;

      setStage({ kind: 'working', label: '解碼音檔…', progress: null });
      // 邊錄邊轉時模型的輸入已經在錄音中準備好，只解碼給「原音」試聽，22050 Hz 的版本等需要時才做
      const decoded: DecodedAudio = live
        ? await decodeOriginal(f, getAudioContext()).then((original) => ({
            original,
            resampled: new Float32Array(0),
            duration: original.duration,
          }))
        : await decodeAudio(f, getAudioContext());
      if (ctrl.signal.aborted) return;
      setAudio(decoded);
      if (opts.dropAfterDecode) dropFileContent(f);

      const t0 = performance.now();
      const onProgress = (label: string) => (p: number) => !ctrl.signal.aborted && setStage({ kind: 'working', label, progress: p });
      let out: RawOutput | null = null;
      if (live) {
        setStage({ kind: 'working', label: '轉譜剩下的部分…', progress: null });
        out = await live.finish(decoded.original, ctrl.signal, onProgress('轉譜剩下的部分…'));
        if (ctrl.signal.aborted) return;
      }
      if (!out) {
        // 一般上傳，或邊錄邊轉用不了：整段一次轉
        setStage({ kind: 'working', label: '轉譜中…', progress: 0 });
        const resampled = live ? await resampleForModel(decoded.original) : decoded.resampled;
        if (ctrl.signal.aborted) return;
        out = await runModel(resampled, onProgress('轉譜中…'), ctrl.signal);
      }
      if (ctrl.signal.aborted) return;
      setRaw(out);
      setStage({ kind: 'done', seconds: (performance.now() - t0) / 1000 });
    } catch (e) {
      if ((e as Error).name === 'AbortError' || ctrl.signal.aborted) return;
      if (opts.dropAfterDecode) dropFileContent(f);
      console.error(e);
      setStage({ kind: 'error', message: (e as Error).message || '轉譜失敗' });
    } finally {
      // 用完（或取消、出錯）就釋放邊錄邊轉留在 worker 裡的東西
      live?.discard();
    }
  }

  /** 下載這個樂器的範例音檔，跟自己選檔一樣開始轉。樂器設定只換這一次，不記住 */
  async function startExample() {
    const { title, source: exampleSource } = EXAMPLES[exampleKind];
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStage({ kind: 'working', label: '下載範例…', progress: null });
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}samples/examples/${exampleKind}.mp3`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.blob();
      if (ctrl.signal.aborted) return;
      await start(new File([body], `${title}（範例）.mp3`, { type: 'audio/mpeg' }), { source: exampleSource });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      console.warn('[transcribe] example failed', e);
      setStage({ kind: 'error', message: '範例下載失敗，請檢查網路後再試一次。' });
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

  useEffect(() => setSave({ kind: 'idle' }), [notes, bpm, quantize, source]);

  // 編輯中按 Delete / Backspace 刪掉選取的音。輸入框（速度等）裡不攔截。
  useEffect(() => {
    if (!editing || previewing) return;
    function onKey(e: KeyboardEvent) {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.repeat) return;
      const el = e.target;
      if (el instanceof HTMLElement && el.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (selected == null) return;
      e.preventDefault();
      const index = selected;
      setEditState((cur) => applyDelete(transcribed, cur, index));
      setSelection(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, previewing, selected, transcribed]);

  function toggleEditing() {
    if (!editing) {
      if (ensureRollInSavedViews()) setRollMount((n) => n + 1);
      setEditing(true);
      return;
    }
    setEditing(false);
  }

  function selectNote(index: number | null) {
    setSelection(index == null ? null : { source: transcribed, index });
  }

  function setPitch(index: number, pitch: number) {
    setEditState((cur) => applyPitch(transcribed, cur, index, pitch));
  }

  function removeSelected() {
    if (selected == null) return;
    const index = selected;
    setEditState((cur) => applyDelete(transcribed, cur, index));
    setSelection(null);
  }

  function restoreNotes() {
    setEditState((cur) => restoreEdit(transcribed, cur));
    setSelection(null);
  }

  const noteEdit: NoteEditActions = {
    // 試聽 AI 校正時畫面上的音和 notes 的編號對不上，不能改
    editing: editing && !previewing,
    dirty,
    selected,
    toggleEditing,
    select: selectNote,
    setPitch,
    removeSelected,
    restore: restoreNotes,
  };

  const baseName = () => file?.name.replace(/\.[^.]+$/, '') || 'transcription';
  /** 下載與存到我的曲子用同一份檔案 */
  const midiBlob = (base: string) => {
    const semi = loadTranspose();
    const src = semi ? transposeNotes(notes, semi) : notes;
    return toMidiFile(src, base, { bpm, phase: estimatePhase(src, bpm), quantize });
  };

  async function saveToLibrary() {
    if (!file || notes.length === 0) return;
    setSave({ kind: 'saving' });
    try {
      const lib = await songLibrary();
      if (!lib) throw new Error('這個瀏覽器無法儲存');
      const base = baseName();
      const bytes = new Uint8Array(await midiBlob(base).arrayBuffer());
      const r = await lib.save({
        name: `${base}.mid`,
        source: 'transcription',
        bytes,
        noteCount: notes.length,
        duration: audio?.duration ?? 0,
        sourceInstrument: source,
      });
      if (r.status === 'full') {
        setSave({
          kind: 'error',
          message: `我的曲子已經存滿 ${MAX_SONGS} 首，請先到${stringKind ? '「TAB 指彈」' : '練習頁'}的「我的曲子」刪掉一些`,
        });
        return;
      }
      notifySongsChanged();
      setSave({ kind: 'saved' });
      // 吉他、烏克麗麗：直接到 TAB 指彈打開這一首
      if (stringKind) navigate(tabSongHref(r.meta.key));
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
  const steps = stringKind ? STRING_STEPS : STEPS;

  return (
    <div className="transcribe">
      <div className="tx-head">
        <h1>
          {stringKind ? '音檔轉譜' : '音檔轉 MIDI'} <span className="badge-beta">原型</span>
        </h1>
        {stringKind ? (
          <p>
            上傳你自己擁有或有權使用的音檔，或貼上 YouTube 影片網址錄下它的聲音，在瀏覽器裡用 AI 轉譜；存到我的曲子後，在「TAB 指彈」用{instName}練。
            {instName}等單一樂器的獨奏效果最好；有人聲、鼓的混音轉出來會比較雜。
          </p>
        ) : (
          <p>
            上傳你自己擁有或有權使用的音檔，在瀏覽器裡用 AI 轉成 MIDI。鋼琴獨奏效果最好；有人聲、鼓的混音轉出來會比較雜。
          </p>
        )}
        <span className="privacy-pill"><Icon name="lock" size={16} /> 轉譜在你的電腦上完成，檔案不會上傳到伺服器</span>
        <p className="muted small">
          <Icon name="scales" size={16} /> 轉出的 MIDI 會重現原曲的旋律與和聲。如果原曲受著作權保護，轉出的 MIDI 請只用於個人練習，不要公開分享、上傳或販售。詳見
          <Link to="/terms">服務條款</Link>。
        </p>
        {stringKind ? (
          <p className="cross">
            已經有 TAB 或 MIDI 檔？到 <Link to="/tab">TAB 指彈</Link> 直接開。
          </p>
        ) : (
          <p className="cross">
            已經有 MIDI 檔？到 <Link to="/midi">練習</Link> 直接聽。
          </p>
        )}
      </div>

      <ol className="stepper" aria-label="步驟">
        {steps.map((label, i) => {
          const n = i + 1;
          const cls = n === step ? 'active' : n < step ? 'done' : '';
          return (
            <li key={label} className={cls} aria-current={n === step ? 'step' : undefined}>
              <span className="num">{n < step ? <Icon name="check" size={14} /> : n}
                {n < step && <span className="sr-only">完成</span>}</span>
              <span className="step-label">{label}</span>
            </li>
          );
        })}
      </ol>

      {ytTarget && ytGate === 'consent' && <YtConsent target={ytTarget} onAgree={consent.agree} />}
      {ytTarget && ytGate === 'capture' && (
        <YouTubeCapture
          key={ytTarget.videoId}
          target={ytTarget}
          busy={busy}
          onCaptured={(f, live) => void start(f, { practiceKey: ytPracticeKey(ytTarget.videoId), origin: 'capture', dropAfterDecode: true, live })}
        />
      )}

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
                <Icon name="score" size={18} /> {file.name}
                {audio && <span className="muted"> · {fmt(audio.duration)}</span>}
              </div>
              {!busy && <div className="muted small">點這裡或拖曳換一個檔案</div>}
            </div>
          ) : (
            <div>
              <div className="big" aria-hidden>
                <Icon name="headphones" size={36} />
              </div>
              <div className="main">
                拖曳音檔到這裡，或<u>點此選擇檔案</u>
              </div>
              <div className="muted small">支援 mp3 / wav / m4a / ogg / flac，最長 {MAX_DURATION_SEC / 60} 分鐘</div>
            </div>
          )}
        </div>

        {!file && !busy && (
          <div className="tx-example">
            <button type="button" className="btn" onClick={() => void startExample()}>
              <Icon name="play" /> 用範例試試
            </button>
            <span className="muted small">
              {EXAMPLES[exampleKind].seconds} 秒的〈{EXAMPLES[exampleKind].title}〉，由本站的{profile.label}音色合成
            </span>
          </div>
        )}

        <div className="tx-source">
          <span className="tool-label">影片裡的樂器</span>
          <span className="toggle-group" role="radiogroup" aria-label="影片裡的樂器">
            {SOURCE_INSTRUMENTS.map((s) => (
              <label key={s}>
                <input type="radio" name="tx-source" checked={source === s} onChange={() => chooseSource(s)} />{' '}
                {/* 烏克麗麗模式：烏克麗麗也用吉他的設定 */}
                {s === 'guitar' && stringKind === 'ukulele' ? '吉他、烏克麗麗' : SOURCE_LABELS[s]}
              </label>
            ))}
          </span>
          <span className="muted small">
            {source === 'guitar'
              ? stringKind
                ? '會移除較弱的八度、十二度泛音；轉完也能切換，不用重跑'
                : '會移除較弱的八度、十二度泛音；存到我的曲子後，在吉他模式的 TAB 指彈打開會照原譜彈'
              : '依樂器調整轉譜的後處理，轉完也能切換，不用重跑'}
          </span>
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
        {stage.kind === 'error' && <div className="error"><Icon name="warn" size={18} /> {stage.message}</div>}
        {backend && backend !== 'webgl' && (
          <div className="warn">
            這個瀏覽器無法使用 GPU 加速（目前用 {backend}），轉譜會很慢。建議改用桌機版 Chrome、Edge 或 Firefox。
          </div>
        )}
      </section>

      {/* 吉他、烏克麗麗模式沒有找 MIDI 的搜尋：貼上影片網址，開同一個錄影片聲音的卡片。轉完之後就不擋在結果前面 */}
      {stringKind && !ytTarget && !(raw && audio) && <YouTubeLinkForm />}

      {raw && audio && (
        <section className="tx-card">
          <div className="result-bar">
            <div>
              <div className="count">
                {notes.length > 0 && <Icon name="check" />}{' '}
                {notes.length > 0
                  ? `${dirty ? '' : '轉出 '}${notes.length.toLocaleString()} 個音符${dirty ? '（已修改）' : ''}`
                  : transcribed.length === 0
                    ? '沒有偵測到音符'
                    : '音符都刪掉了，可以按「還原」'}
              </div>
              {transcribed.length === 0 && (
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
                <Icon name="download" /> 下載 MIDI
              </button>
              {canSave &&
                (stringKind ? (
                  <button
                    className="btn"
                    onClick={() => void saveToLibrary()}
                    disabled={notes.length === 0 || save.kind === 'saving' || save.kind === 'saved'}
                    title={`存在這個瀏覽器裡，然後到「TAB 指彈」用${instName}練；之後也能在那裡的「我的曲子」再打開`}
                  >
                    <Icon name={save.kind === 'saved' ? 'check' : 'neck'} size={18} /> {save.kind === 'saved' ? '已存到我的曲子' : save.kind === 'saving' ? '儲存中…' : '存到我的曲子，用 TAB 練'}
                  </button>
                ) : (
                  <button className="btn" onClick={() => void saveToLibrary()} disabled={notes.length === 0 || save.kind === 'saving' || save.kind === 'saved'} title="存在這個瀏覽器裡，之後在練習頁的「我的曲子」直接點開彈奏、練習">
                    <Icon name={save.kind === 'saved' ? 'check' : 'score'} size={18} /> {save.kind === 'saved' ? '已存到我的曲子' : save.kind === 'saving' ? '儲存中…' : '存到我的曲子'}
                  </button>
                ))}
              {save.kind === 'saved' && !stringKind && (
                <div className="muted small">
                  到{' '}
                  <Link to="/midi">
                    練習
                  </Link>{' '}
                  的「我的曲子」開啟練習
                  {source === 'guitar' && '；要用吉他練，換到吉他模式後在「TAB 指彈」的我的曲子打開'}
                </div>
              )}
              {save.kind === 'error' && <div className="muted small"><Icon name="warn" size={16} /> {save.message}</div>}
              <label className="check small" title="把每個音的開始與結束對齊到十六分音符（以上面的速度為準）。速度不對時節奏會被弄亂">
                <input type="checkbox" checked={quantize} onChange={(e) => setQuantize(e.target.checked)} />
                對齊節拍（量化）
              </label>
              {quantize && userBpm === null && tempo?.reliable && tempo.globalConfidence < TEMPO_MIN_CONFIDENCE && (
                <div className="muted small"><Icon name="warn" size={16} /> 這首的速度有些漂移，量化後越到後面可能越對不準</div>
              )}
              {!stringKind && <div className="muted small">分左右手兩軌：中央 C 以上為右手</div>}
              <div className="muted small">受著作權保護的曲子，轉出的 MIDI 僅限個人練習，請勿公開散布</div>
            </div>
          </div>

          {transcribed.length > 0 && (
            <AiCorrection
              raw={raw}
              params={appliedParams}
              transcribed={transcribed}
              notes={notes}
              bpm={userBpm ?? autoBpm ?? undefined}
              source={source}
              onPreview={(ns) => setAiPreview(ns && { base: notes, notes: ns })}
              onApply={(ns) => {
                setEditState((cur) => applyNotes(transcribed, cur, ns));
                setSelection(null);
              }}
            />
          )}
          {previewing && (
            <div className="ai-fix-preview" role="status">
              下面播放的是 AI 校正後的音，還沒套用
            </div>
          )}

          {stringKind ? (
            /*
             * 吉他、烏克麗麗：試聽用指板與 TAB 捲軸（跟 TAB 指彈同一套），不顯示鋼琴的編輯。
             * 卷簾畫的是編成這把琴的音（旋律、和弦），跟轉譜結果的順序對不上，所以不能在這裡改音
             */
            <MidiPreview
              key={`${file?.name ?? ''}:${audio.duration}:${stringKind}`}
              notes={previewing ?? notes}
              duration={audio.duration}
              original={audio.original}
              title={file?.name.replace(/\.[^.]+$/, '')}
              bpm={bpm}
              onBpm={changeBpm}
              bpmEstimated={userBpm === null && autoBpm !== null}
              practiceKey={practiceKey}
              instrument={stringKind}
              sourceInstrument={practiceInstrumentForSource(source)}
            />
          ) : (
          <NoteEditContext.Provider value={noteEdit}>
            <div className="note-edit-bar">
              <button
                type="button"
                className={`btn${editing ? ' primary' : ''}`}
                aria-pressed={editing}
                onClick={toggleEditing}
                disabled={!!previewing}
                title="打開鋼琴卷簾，點一個音可以改音高或刪除"
              >
                編輯
              </button>
              <button type="button" className="btn" onClick={removeSelected} disabled={!editing || !!previewing || selected == null}>
                刪除
              </button>
              <button type="button" className="btn" onClick={restoreNotes} disabled={!dirty || !!previewing}>
                還原
              </button>
              <span className="muted small">點一個音可以改音高或刪除，再下載或存進我的曲子</span>
            </div>
            <MidiPreview
              key={`${file?.name ?? ''}:${audio.duration}:${rollMount}`}
              notes={previewing ?? notes}
              duration={audio.duration}
              original={audio.original}
              title={file?.name.replace(/\.[^.]+$/, '')}
              bpm={bpm}
              onBpm={changeBpm}
              bpmEstimated={userBpm === null && autoBpm !== null}
              practiceKey={practiceKey}
            />
          </NoteEditContext.Provider>
          )}

          <details className="params">
            <summary>
              <Icon name="settings" size={18} /> 進階設定 <span className="muted small">— 音符太多或漏音時再調整，即時重算不用重跑模型</span>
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
            <button className="ghost" onClick={() => setParams(paramsForSource(source, origin))}>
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

/** 還沒同意就開了 /transcribe?yt=：先同意才嵌入影片（同意前不載入 YouTube 的任何東西） */
function YtConsent({ target, onAgree }: { target: YtTranscribeTarget; onAgree: () => void }) {
  // 取消：拿掉 ?yt=，留在轉譜頁（navigate 只比路徑，同一頁換查詢字串要自己通知）
  const cancel = () => {
    history.pushState(null, '', '/transcribe');
    dispatchEvent(new PopStateEvent('popstate'));
  };
  return (
    <section className="tx-card yt-consent" role="region" aria-label="使用前請先同意">
      <h2>開啟影片前，請先同意</h2>
      <p>
        即將開啟：<strong>{target.title || `YouTube 影片（${target.videoId}）`}</strong>
      </p>
      <p>這一頁會用 YouTube API 服務嵌入播放影片，再錄下聲音轉譜。開始使用前，請閱讀並同意：</p>
      <ConsentTerms />
      <div className="yt-consent-actions">
        <button type="button" className="btn" onClick={cancel}>
          取消
        </button>
        <button type="button" className="btn primary" onClick={onAgree}>
          我同意，開啟影片
        </button>
      </div>
    </section>
  );
}

/** 吉他、烏克麗麗模式：貼上 YouTube 影片網址，開「錄下影片的聲音」卡片（/transcribe?yt=<影片 ID>） */
function YouTubeLinkForm() {
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="tx-card yt-link-form"
      aria-label="從 YouTube 影片轉譜"
      // 沒寫 https:// 的網址（youtu.be/…）、只有影片 ID 也要收：不用瀏覽器的網址格式檢查
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const id = parseYouTubeInput(value);
        setInvalid(!id);
        if (id) navigate(ytTranscribeHref(id, ''));
      }}
    >
      <label className="tool-label" htmlFor="yt-link-input">
        或錄下 YouTube 影片的聲音轉譜 <span className="badge-beta">Beta</span>
      </label>
      <div className="yt-link-row">
        <input
          id="yt-link-input"
          type="url"
          inputMode="url"
          placeholder="貼上 YouTube 影片網址"
          value={value}
          onChange={(e) => (setValue(e.target.value), setInvalid(false))}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'yt-link-error' : undefined}
        />
        <button type="submit" className="btn" disabled={!value.trim()}>
          開啟影片
        </button>
      </div>
      {invalid && (
        <div id="yt-link-error" className="muted small" role="alert">
          <Icon name="warn" size={16} /> 認不出這個網址，請貼上 YouTube 影片的網址（例如 https://www.youtube.com/watch?v=…）
        </div>
      )}
      <div className="muted small">影片會嵌入在這一頁，按下錄音後邊播邊錄，聲音只留在這個分頁的記憶體裡。請只轉換你有權使用的音訊。</div>
    </form>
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
