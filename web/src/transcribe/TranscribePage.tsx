import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { detectTempo, estimatePhase, TEMPO_MIN_CONFIDENCE } from '@arpeglow/midi-core/tempo';
import {
  decodeAudio,
  decodeOriginal,
  loadModel,
  MAX_DURATION_SEC,
  resampleForModel,
  runModel,
  toNotes,
  type DecodedAudio,
  type Note,
  type NoteParams,
  type RawOutput,
} from './engine';
import { useConsent } from '../components/ConsentTerms';
import { useMessages, withMessages } from '../i18n';
import { useInstrument } from '../instrumentMode';
import { navigate } from '../router';
import { getAudioContext } from './audio';
import { ChooseStep, YtConsent } from './ChooseStep';
import { EditPanel, FixHead, FixTabPanel, SettingsPanel, TempoPanel, type FixTab } from './FixPanel';
import type { LiveTranscription } from './liveTranscribe';
import { fmtTime } from './fmtTime';
import { applyDelete, applyNotes, applyPitch, currentNotes, editIsDirty, restoreEdit, type NoteEditState } from './noteEdit';
import { NoteEditContext, type NoteEditActions } from './noteEditContext';
import { playedNotes } from './playedNotes';
import { ResultSheet, type SaveState } from './ResultSheet';
import { notifySongsChanged, songLibrary } from './songStore';
import { loadSourceInstrument, paramsForSource, saveSourceInstrument, type AudioOrigin, type SourceInstrument } from './sourcePresets';
import { initialSource, remembersSource, songHref, stringKindOf, type StringKind } from './stringTranscribe';
import { problemOf, type TranscribeProblem } from './transcribeError';
import { backTo, onStepChange, pushStep, resetStep, type TranscribeStep } from './transcribeFlow';
import { problemText, transcribePageMessages } from './transcribePage.messages';
import YouTubeCapture from './YouTubeCapture';
import { fmtElapsed } from './ytCapture';
import { captureGate, parseYtTranscribe } from './ytLink';
import './pianoFlow.css';
import './pianoLibrary.css';
import './transcribe.css';

// 按了「修正」才下載（連同各家 AI 服務的設定）
const AiCorrection = lazy(withMessages(() => import('./AiCorrection'), 'transcribe/aiCorrection'));

// 有轉譜結果之後才用得到的東西：開始轉譜時才下載
const loadTools = withMessages(() => import('./resultTools'), 'transcribe/listenPlayer');

type Phase = 'model' | 'decode' | 'rest' | 'transcribe' | 'example';
type Stage =
  | { kind: 'idle' }
  | { kind: 'working'; phase: Phase; progress: number | null }
  | { kind: 'error'; problem: TranscribeProblem | { code: 'example' } };

const STEPS = ['choose', 'result', 'fix'] as const;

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

/** 「用範例試試」的音檔（scripts/example-audio.ts 合成），一種樂器一段；按了才下載。曲名在 t.exampleTitles */
const EXAMPLES: Record<'piano' | StringKind, { seconds: number; source: SourceInstrument }> = {
  piano: { seconds: 17, source: 'piano' },
  guitar: { seconds: 9, source: 'guitar' },
  ukulele: { seconds: 9, source: 'guitar' },
};

interface StartOptions {
  /** 換成這個來源樂器（範例用）；沒給就用畫面上選的 */
  source?: SourceInstrument;
  /** 聲音從哪來：錄影片聲音（capture）用錄音的門檻預設，沒給就是上傳的檔案 */
  origin?: AudioOrigin;
  /** 解碼後就不再持有原始錄音（只放記憶體、用完即丟） */
  dropAfterDecode?: boolean;
  /** 錄音中已經邊錄邊轉的部分：錄完只要補跑最後幾個窗口；用不了時改走整段轉譜 */
  live?: LiveTranscription | null;
  /** 錄音到了上限，只轉前面這麼多秒：轉譜中與結果上要提醒 */
  limitSec?: number | null;
}

/**
 * 音檔轉 MIDI（原型）。全部在瀏覽器執行：檔案不會上傳到伺服器。
 * 模型：Spotify Basic Pitch（Apache-2.0），透過 TensorFlow.js 執行。
 *
 * 三個畫面：選音檔 → 結果 → 修正（transcribeFlow.ts）。轉譜結果和改過的音都放在這個元件，換畫面不會不見。
 * 練習不在這裡：存到我的曲子之後直接到練習頁（鋼琴 /midi，吉他、烏克麗麗 /tab）打開。
 */
export default function TranscribePage() {
  const t = useMessages(transcribePageMessages);
  const search = useSearch();
  /** 網站目前的樂器：吉他、烏克麗麗模式也能轉譜（不用先換到鋼琴），轉完到 TAB 指彈練 */
  const { profile } = useInstrument();
  const stringKind = stringKindOf(profile.id);
  const example = { ...EXAMPLES[stringKind ?? 'piano'], title: t.exampleTitles[stringKind ?? 'piano'] };
  /** 從搜尋結果「錄下影片聲音轉 MIDI」過來的影片 */
  const ytTarget = useMemo(() => parseYtTranscribe(search), [search]);
  /** 嵌入 YouTube 之前要先同意（跟首頁搜尋同一份）：貼上的網址、分享的連結都一樣 */
  const consent = useConsent();
  const ytGate = captureGate(ytTarget, consent.consented);

  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [backend, setBackend] = useState<string | null>(null);
  const [audio, setAudio] = useState<DecodedAudio | null>(null);
  const [raw, setRaw] = useState<RawOutput | null>(null);
  /** 試聽播放器與寫檔（resultTools.ts）：開始轉譜時和模型一起下載，有結果時一定已經載好 */
  const [tools, setTools] = useState<typeof import('./resultTools') | null>(null);
  /** 第幾次轉譜：換一份就把 AI 校正、試聽重新掛載 */
  const [resultId, setResultId] = useState(0);
  const [seconds, setSeconds] = useState(0);
  /** 錄音到了上限，只轉前面這麼多秒 */
  const [limitSec, setLimitSec] = useState<number | null>(null);
  const notice = limitSec === null ? null : t.recordLimit(MAX_DURATION_SEC / 60, fmtElapsed(limitSec));

  /** 選音檔畫面上選的「影片裡的樂器」：給下一次轉譜用，不會動到還留著的結果 */
  const [nextSource, setNextSource] = useState<SourceInstrument>(() => initialSource(profile.id, loadSourceInstrument));
  /** 目前這份轉譜的來源樂器：決定後處理預設（sourcePresets.ts），存進我的曲子後也決定練習時預設的樂器 */
  const [source, setSource] = useState(nextSource);
  /** 目前這份轉譜的聲音來源：錄影片聲音與上傳檔案的門檻預設不同（sourcePresets.ts 的 CAPTURE_THRESHOLDS） */
  const [origin, setOrigin] = useState<AudioOrigin>(() => (ytTarget ? 'capture' : 'file'));
  const [params, setParams] = useState<NoteParams>(() => paramsForSource(source, origin));
  const [appliedParams, setAppliedParams] = useState<NoteParams>(params);
  // 停在這一頁換了樂器（鋼琴 ↔ 吉他、烏克麗麗）：下一次轉譜用新模式的預設，已經轉好的不動
  const [sourceMode, setSourceMode] = useState(!!stringKind);
  if (sourceMode !== !!stringKind) {
    setSourceMode(!!stringKind);
    setNextSource(initialSource(profile.id, loadSourceInstrument));
  }
  /** 使用者改過的速度；null = 用偵測值（偵測不可信時 120） */
  const [userBpm, setUserBpm] = useState<number | null>(null);
  /** 對齊到十六分音符格線（預設關：速度估錯時量化會把節奏弄壞，未量化的檔案聽起來仍然正確） */
  const [quantize, setQuantize] = useState(false);
  /** 存到「我的曲子」的狀態；音符或匯出設定改了就重來 */
  const [save, setSave] = useState<SaveState>('idle');
  /** 瀏覽器能不能存到我的曲子（IndexedDB）；null = 還在確認 */
  const [canSave, setCanSave] = useState<boolean | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<File | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    let alive = true;
    songLibrary().then(
      (lib) => alive && setCanSave(!!lib),
      () => alive && setCanSave(false),
    );
    return () => {
      alive = false;
    };
  }, []);

  // ── 畫面 ──
  const hasResult = !!raw && !!audio;
  const [step, setStep] = useState<TranscribeStep | null>(null);
  const hasResultRef = useRef(hasResult);
  hasResultRef.current = hasResult;
  useEffect(() => {
    resetStep();
    return onStepChange((s) => {
      // 按「下一頁」回到結果，但結果已經不在了（選了新的音檔）：這一筆改回選音檔
      if (s && !hasResultRef.current) {
        resetStep();
        s = null;
      }
      setStep(s);
    });
  }, []);
  const shown = hasResult ? step : null;
  function go(s: TranscribeStep) {
    pushStep(s);
    setStep(s);
  }
  // 換了畫面：從頭看起，焦點移到新畫面的標題（第一次載入時不動）
  const headings = { choose: useRef<HTMLHeadingElement>(null), result: useRef<HTMLHeadingElement>(null), fix: useRef<HTMLHeadingElement>(null) };
  const shownBefore = useRef(shown);
  useLayoutEffect(() => {
    if (shownBefore.current === shown) return;
    shownBefore.current = shown;
    window.scrollTo(0, 0);
    headings[shown ?? 'choose'].current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  /** 修正打開過就一直掛著：回結果再進來，AI 校正的結果和進行中的請求都還在 */
  const [fixOpened, setFixOpened] = useState(false);
  const [tabWanted, setTab] = useState<FixTab>('edit');
  const tab: FixTab = stringKind && tabWanted === 'edit' ? 'settings' : tabWanted;

  // ── 音符 ──
  // 滑桿拖曳時不要每一格都重算，停手 250 ms 後再套用
  useEffect(() => {
    const t = setTimeout(() => setAppliedParams(params), 250);
    return () => clearTimeout(t);
  }, [params]);

  /** 這次轉譜的結果。調整門檻會換成新陣列，編輯基準跟著重置。 */
  const transcribed = useMemo(() => (raw ? toNotes(raw, appliedParams) : []), [raw, appliedParams]);
  const [editState, setEditState] = useState<NoteEditState<Note> | null>(null);
  const [selection, setSelection] = useState<{ source: Note[]; index: number } | null>(null);
  if (editState && editState.source !== transcribed) setEditState(null);
  if (selection && selection.source !== transcribed) setSelection(null);
  const notes = currentNotes(transcribed, editState);
  const dirty = editIsDirty(transcribed, editState);
  const selected = selection && selection.index >= 0 && selection.index < notes.length ? selection.index : null;
  const tempo = useMemo(() => detectTempo(notes), [notes]);
  const autoBpm = tempo?.reliable ? tempo.bpm : null;
  /** 樂譜顯示與 MIDI 匯出共用同一個速度 */
  const bpm = userBpm ?? autoBpm ?? 120;
  /**
   * 速度輸入框失焦時一定會回報（顯示的是四捨五入的整數）：值沒變就忽略，
   * 否則只是點一下輸入框，偵測到的 96.4 就會被改成 96，長曲子的格線會越偏越多
   */
  const changeBpm = (v: number) => {
    if (v !== Math.round(bpm)) setUserBpm(v);
  };

  /** AI 校正的試聽：只有打開「AI 校正」時給播放器，下載、存檔、編輯都還是 notes。base 對不上（音符改了）就不用 */
  const [aiPreview, setAiPreview] = useState<{ base: Note[]; notes: Note[] } | null>(null);
  const previewing = shown === 'fix' && tab === 'ai' && aiPreview?.base === notes ? aiPreview.notes : null;
  /** 試聽的音跟檔案一樣：量化也聽得到、看得到 */
  const heard = previewing ?? notes;
  const played = useMemo(() => playedNotes(heard, { bpm, phase: quantize ? estimatePhase(heard, bpm) : 0, quantize }), [heard, bpm, quantize]);

  /** 換來源樂器：後處理參數換成該樂器的預設（手動調過的設定會被蓋掉），不用重跑模型 */
  function rememberSource(s: SourceInstrument) {
    setNextSource(s);
    // 吉他、烏克麗麗模式不記：每次都從吉他開始，也不改到鋼琴模式記住的選擇
    if (remembersSource(profile.id)) saveSourceInstrument(s);
  }
  function chooseSource(s: SourceInstrument) {
    rememberSource(s);
    setSource(s);
    setParams(paramsForSource(s, origin));
  }

  // ── 轉譜 ──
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
    // 選了新的音檔：上一個結果到這裡才丟掉
    setFile(f);
    fileRef.current = f;
    setRaw(null);
    setAudio(null);
    // 聲音來源或樂器換了才換成那一組的預設；同一種來源再轉一次，保留使用者調過的設定。
    // params 與 appliedParams 一起換，第一次算出的音符就用新預設（不等滑桿的 250 ms 延遲）
    const nextOrigin = opts.origin ?? 'file';
    const wanted = opts.source ?? nextSource;
    if (nextOrigin !== origin || wanted !== source) {
      const p = paramsForSource(wanted, nextOrigin);
      setSource(wanted);
      setOrigin(nextOrigin);
      setParams(p);
      setAppliedParams(p);
    }
    setUserBpm(null);
    setQuantize(false);
    setEditState(null);
    setSelection(null);
    setLimitSec(opts.limitSec ?? null);
    setFixOpened(false);
    setTab('edit');
    const { live } = opts;
    try {
      setStage({ kind: 'working', phase: 'model', progress: null });
      const [{ backend }, loadedTools] = await Promise.all([loadModel(), loadTools()]);
      setBackend(backend);
      setTools(loadedTools);
      if (ctrl.signal.aborted) return;

      setStage({ kind: 'working', phase: 'decode', progress: null });
      // 邊錄邊轉時模型的輸入已經在錄音中準備好，只解碼給「原音」試聽，22050 Hz 的版本等需要時才做
      const decoded: DecodedAudio = live
        ? await decodeOriginal(f, getAudioContext()).then((original) => ({
            original,
            resampled: new Float32Array(0),
            duration: original.duration,
          }))
        : await decodeAudio(f, getAudioContext());
      if (ctrl.signal.aborted) return;
      if (opts.dropAfterDecode) dropFileContent(f);

      const t0 = performance.now();
      const onProgress = (phase: Phase) => (p: number) => !ctrl.signal.aborted && setStage({ kind: 'working', phase, progress: p });
      let out: RawOutput | null = null;
      if (live) {
        setStage({ kind: 'working', phase: 'rest', progress: null });
        out = await live.finish(decoded.original, ctrl.signal, onProgress('rest'));
        if (ctrl.signal.aborted) return;
      }
      if (!out) {
        // 一般上傳，或邊錄邊轉用不了：整段一次轉
        setStage({ kind: 'working', phase: 'transcribe', progress: 0 });
        const resampled = live ? await resampleForModel(decoded.original) : decoded.resampled;
        if (ctrl.signal.aborted) return;
        out = await runModel(resampled, onProgress('transcribe'), ctrl.signal);
      }
      if (ctrl.signal.aborted) return;
      setAudio(decoded);
      setRaw(out);
      setResultId((n) => n + 1);
      setSeconds((performance.now() - t0) / 1000);
      setStage({ kind: 'idle' });
      go('result');
    } catch (e) {
      if ((e as Error).name === 'AbortError' || ctrl.signal.aborted) return;
      if (opts.dropAfterDecode) dropFileContent(f);
      console.error(e);
      setStage({ kind: 'error', problem: problemOf(e) });
    } finally {
      // 用完（或取消、出錯）就釋放邊錄邊轉留在 worker 裡的東西
      live?.discard();
    }
  }

  /** 下載這個樂器的範例音檔，跟自己選檔一樣開始轉。樂器設定只換這一次，不記住 */
  async function startExample() {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStage({ kind: 'working', phase: 'example', progress: null });
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}samples/examples/${stringKind ?? 'piano'}.mp3`, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.blob();
      if (ctrl.signal.aborted) return;
      await start(new File([body], `${t.exampleFile(example.title)}.mp3`, { type: 'audio/mpeg' }), { source: example.source });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      console.warn('[transcribe] example failed', e);
      setStage({ kind: 'error', problem: { code: 'example' } });
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setStage({ kind: 'idle' });
    // 只是取消下載範例時，上一個結果還在
    if (hasResult) return;
    setFile(null);
    fileRef.current = null;
  }

  // ── 改音符 ──
  const editing = shown === 'fix' && tab === 'edit' && !stringKind;
  function removeSelected() {
    if (selected == null) return;
    setEditState((cur) => applyDelete(transcribed, cur, selected));
    setSelection(null);
  }
  const removeRef = useRef(removeSelected);
  removeRef.current = removeSelected;
  // 編輯中按 Delete / Backspace 刪掉選取的音。輸入框（速度等）裡不攔截。
  useEffect(() => {
    if (!editing || selected == null) return;
    function onKey(e: KeyboardEvent) {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.repeat) return;
      const el = e.target;
      if (el instanceof HTMLElement && el.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      removeRef.current();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, selected]);

  const noteEdit: NoteEditActions = {
    editing,
    dirty,
    selected,
    select: (index) => setSelection(index == null ? null : { source: transcribed, index }),
    setPitch: (index, pitch) => setEditState((cur) => applyPitch(transcribed, cur, index, pitch)),
    removeSelected,
    restore: () => {
      setEditState((cur) => restoreEdit(transcribed, cur));
      setSelection(null);
    },
  };

  // ── 存檔與下載：同一份檔案，跟試聽聽到的一樣（練習頁記住的移調不套用，存下來再打開時練習頁自己會套） ──
  const title = file?.name.replace(/\.[^.]+$/, '') || 'transcription';
  const midiBlob = (t: NonNullable<typeof tools>) => t.toMidiFile(notes, title, { bpm, phase: estimatePhase(notes, bpm), quantize });

  useEffect(() => setSave('idle'), [notes, bpm, quantize, source]);

  async function saveToLibrary() {
    if (notes.length === 0 || !tools) return;
    setSave('saving');
    try {
      const lib = await songLibrary();
      if (!lib) {
        setCanSave(false);
        setSave('idle');
        return;
      }
      const r = await lib.save({
        name: `${title}.mid`,
        source: 'transcription',
        bytes: new Uint8Array(await midiBlob(tools).arrayBuffer()),
        noteCount: notes.length,
        duration: audio?.duration ?? 0,
        sourceInstrument: source,
      });
      if (r.status === 'full') return setSave('full');
      notifySongsChanged();
      setSave('saved');
      navigate(songHref(stringKind, r.meta.key));
    } catch (e) {
      console.warn('[songs] save failed', e);
      setSave('failed');
    }
  }

  function download() {
    if (!tools) return;
    const url = URL.createObjectURL(midiBlob(tools));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const count =
    notes.length > 0 ? t.noteCount(notes.length, dirty) : transcribed.length === 0 ? t.noNotes : t.allDeleted;
  const tempoText = notes.length > 0 ? t.tempo(Math.round(bpm), userBpm !== null ? 'manual' : autoBpm !== null ? 'detected' : 'default') : '';
  const working = stage.kind === 'working' ? { label: t.progress[stage.phase], progress: stage.progress } : null;
  const error = stage.kind !== 'error' ? null : stage.problem.code === 'example' ? t.exampleFailed : problemText(t, stage.problem);
  const instrument = instrumentName(profile.id);
  const youtube =
    ytTarget && ytGate === 'consent' ? (
      <YtConsent target={ytTarget} onAgree={consent.agree} />
    ) : ytTarget && ytGate === 'capture' ? (
      <YouTubeCapture
        key={ytTarget.videoId}
        target={ytTarget}
        busy={!!working}
        onCaptured={(f, live, limitSec) => void start(f, { origin: 'capture', dropAfterDecode: true, live, limitSec })}
      />
    ) : null;

  return (
    <div className="transcribe pf-page on-desk tx-page" data-step={shown ?? 'choose'}>
      <ol className="tx-steps" aria-label={t.stepsLabel}>
        {STEPS.map((s, i) => (
          <li key={s} aria-current={s === (shown ?? 'choose') ? 'step' : undefined}>
            <span aria-hidden="true">{i + 1}</span> {t.steps[s]}
          </li>
        ))}
      </ol>

      {!shown && (
        <>
          <header className="tx-head">
            <h1 ref={headings.choose} tabIndex={-1}>
              {stringKind ? t.titleStrings : t.title} <span className="badge-beta">{t.prototype}</span>
            </h1>
            <p>{stringKind ? t.leadStrings(instrument) : t.lead}</p>
          </header>
          <ChooseStep
            stringKind={stringKind}
            kept={hasResult ? { name: title, info: count, open: () => go('result') } : null}
            youtube={youtube}
            fileName={hasResult ? null : (file?.name ?? null)}
            working={working}
            notice={working ? notice : null}
            error={error}
            backend={backend}
            source={nextSource}
            onSource={rememberSource}
            onFile={(f) => void start(f)}
            onCancel={cancel}
            example={{ ...example, label: instrument, start: () => void startExample() }}
          />
        </>
      )}

      {raw && audio && (
        <NoteEditContext.Provider value={noteEdit}>
          <div className="pf-song tx-work" key={resultId} hidden={!shown}>
            <ResultSheet
              headingRef={headings.result}
              hidden={shown !== 'result'}
              title={title}
              count={count}
              duration={fmtTime(audio.duration)}
              tempo={tempoText}
              empty={notes.length > 0 ? null : transcribed.length === 0 ? 'none-found' : 'all-deleted'}
              notice={notice}
              took={t.took(seconds.toFixed(1), backend ?? '')}
              strings={!!stringKind}
              canSave={canSave}
              save={save}
              onSave={() => void saveToLibrary()}
              onDownload={download}
              onFix={() => {
                if (transcribed.length === 0) setTab('settings');
                setFixOpened(true);
                go('fix');
              }}
              onBack={() => backTo(null)}
            />
            {fixOpened && (
              <FixHead headingRef={headings.fix} hidden={shown !== 'fix'} title={title} count={count} strings={!!stringKind} tab={tab} onTab={setTab} onDone={() => backTo('result')} />
            )}
            {shown && tools && (
              <tools.ListenPlayer
                notes={played}
                duration={audio.duration}
                original={audio.original}
                title={title}
                bpm={bpm}
                bpmEstimated={userBpm === null && autoBpm !== null}
                strings={stringKind}
                notice={
                  previewing && (
                    <p className="tx-preview" role="status">
                      {t.previewing}
                    </p>
                  )
                }
              />
            )}
            {fixOpened && (
              <div className="pf-sheet tx-fix-body" hidden={shown !== 'fix'}>
                {!stringKind && (
                  <FixTabPanel id="edit" tab={tab}>
                    <EditPanel empty={notes.length === 0} />
                  </FixTabPanel>
                )}
                <FixTabPanel id="settings" tab={tab}>
                  <SettingsPanel source={source} stringKind={stringKind} onSource={chooseSource} params={params} onParams={setParams} onReset={() => setParams(paramsForSource(source, origin))} dirty={dirty} />
                </FixTabPanel>
                <FixTabPanel id="tempo" tab={tab}>
                  <TempoPanel
                    bpm={bpm}
                    autoBpm={autoBpm}
                    manual={userBpm !== null}
                    onBpm={changeBpm}
                    onAuto={() => setUserBpm(null)}
                    quantize={quantize}
                    onQuantize={setQuantize}
                    drifting={quantize && userBpm === null && !!tempo?.reliable && tempo.globalConfidence < TEMPO_MIN_CONFIDENCE}
                  />
                </FixTabPanel>
                <FixTabPanel id="ai" tab={tab}>
                  <Suspense fallback={<p>{t.loadingAi}</p>}>
                    <AiCorrection
                      open={tab === 'ai'}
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
                  </Suspense>
                </FixTabPanel>
              </div>
            )}
          </div>
        </NoteEditContext.Provider>
      )}
    </div>
  );
}
