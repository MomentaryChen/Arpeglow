import { useEffect, useMemo, useRef, useState } from 'react';
import { noteLabel } from '@arpeglow/midi-core/noteNames';
import {
  applyCorrections,
  buildCorrectionPrompt,
  buildRepairPrompt,
  correctionParts,
  editKey,
  parseCorrectionReply,
  type CorrectionInput,
  type CorrectionPart,
  type Edit,
  type ReplyError,
} from '@arpeglow/midi-core/noteCorrection';
import { useMessages } from '../i18n';
import { aiCorrectionMessages } from './aiCorrection.messages';
import { AiError, askAi, placeName, type AiErrorKind } from './aiProviders';
import { aiProvidersMessages } from './aiProviders.messages';
import AiServiceFields, { useAiService } from './AiServiceFields';
import { findCandidates, onsetStrength } from './correctionCandidates';
import type { Note, NoteParams, RawOutput } from './engine';
import { fmtTime } from './fmtTime';
import type { SourceInstrument } from './sourcePresets';
import './aiCorrection.css';

/** 刪掉的音超過這個比例就先不勾選刪除（試跑時最多刪 7%） */
const MANY_DELETES = 0.2;
/** 同時送出幾段 */
const PARALLEL = 2;

/** 請 AI 重回一次就可能好的錯誤 */
const REPAIRABLE: ReadonlySet<ReplyError> = new Set(['no-json', 'bad-json', 'bad-shape', 'wrong-version']);

interface PartResult {
  edits: Edit[];
  skipped: number;
}

interface Props {
  /** 「AI 校正」這一頁現在打開著 */
  open: boolean;
  raw: RawOutput;
  params: NoteParams;
  /** 這次轉譜的結果，與目前（可能手動改過）的音符 */
  transcribed: Note[];
  notes: Note[];
  /** 偵測得到或使用者設定的速度；不可信時不給 */
  bpm?: number;
  source: SourceInstrument;
  /** 試聽校正後的音符；null = 回到目前的音符 */
  onPreview: (notes: Note[] | null) => void;
  onApply: (notes: Note[]) => void;
}

/** 修正畫面的「AI 校正」：用使用者自己的 AI 找出多餘與漏掉的音，看過、試聽過才套用 */
export default function AiCorrection({ open, ...props }: Props) {
  /** 打開過就一直掛著：換到別頁時不丟掉已經拿到的結果，也不中斷進行中的請求 */
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return <div className="ai-fix">{opened && <Panel {...props} />}</div>;
}

function Panel({ raw, params, transcribed, notes, bpm, source, onPreview, onApply }: Omit<Props, 'open'>) {
  const t = useMessages(aiCorrectionMessages);
  const input = useMemo<CorrectionInput>(() => {
    // 使用者自己刪掉的音不再當候選音提出來
    const known = notes === transcribed ? notes : [...notes, ...transcribed];
    return {
      notes: notes.map((n) => ({ ...n, onset: onsetStrength(raw, n) })),
      candidates: findCandidates(raw, known, params),
      source,
    };
  }, [raw, params, transcribed, notes, source]);
  const parts = useMemo(() => correctionParts(input), [input]);

  const [mode, setMode] = useState<'key' | 'paste'>('key');
  /** 結果屬於哪一份 input；轉譜設定或音符改了就全部作廢 */
  const [session, setSession] = useState<{ input: CorrectionInput; results: ReadonlyMap<number, PartResult> }>({ input, results: new Map() });
  const results = session.input === input ? session.results : EMPTY;
  /** 使用者改過勾選的項目（沒改過的照預設） */
  const [picks, setPicks] = useState<{ input: CorrectionInput; map: ReadonlyMap<string, boolean> }>({ input, map: new Map() });
  const picked = picks.input === input ? picks.map : NO_PICKS;
  const [listen, setListen] = useState<'before' | 'after'>('after');
  const [undo, setUndo] = useState<{ before: Note[]; after: Note[]; count: number } | null>(null);

  const addResult = (part: number, r: PartResult) =>
    setSession((s) => ({ input, results: new Map(s.input === input ? s.results : []).set(part, r) }));
  const promptOf = (p: CorrectionPart) => buildCorrectionPrompt({ ...input, bpm }, p, parts.length);

  const edits = useMemo(() => parts.flatMap((p) => results.get(p.part)?.edits ?? []), [parts, results]);
  const deletes = edits.filter((e) => e.op === 'delete').length;
  const manyDeletes = deletes > notes.length * MANY_DELETES;
  const isOn = (e: Edit) => picked.get(editKey(e)) ?? !(manyDeletes && e.op === 'delete');
  const chosen = edits.filter(isOn);
  const chosenKey = chosen.map(editKey).join();
  // chosen 每次 render 都是新陣列，用內容當依賴
  const corrected = useMemo(() => (chosen.length ? applyCorrections(input, chosen) : null), [input, chosenKey]);

  // 試聽：把校正後的音符交給頁面的播放器；作廢或離開時回到目前的音符
  const preview = listen === 'after' ? corrected : null;
  const onPreviewRef = useRef(onPreview);
  onPreviewRef.current = onPreview;
  useEffect(() => {
    onPreviewRef.current(preview);
    return () => onPreviewRef.current(null);
  }, [preview]);

  const setOn = (list: Edit[], on: boolean) => setPicks({ input, map: new Map([...picked, ...list.map((e) => [editKey(e), on] as const)]) });

  if (parts.length === 0) return <p className="muted small">{t.nothing}</p>;

  const done = parts.filter((p) => results.has(p.part)).length;
  const skipped = [...results.values()].reduce((s, r) => s + r.skipped, 0);

  return (
    <>
      <p className="ai-fix-intro">{t.intro}</p>
      {undo && undo.after === notes && (
        <div className="ai-fix-applied" role="status">
          {t.applied(undo.count)}
          <button type="button" className="btn small" onClick={() => (onApply(undo.before), setUndo(null))}>
            {t.undo}
          </button>
        </div>
      )}
      <div className="toggle-group ai-fix-mode" role="radiogroup" aria-label={t.mode}>
        <label>
          <input type="radio" name="ai-fix-mode" checked={mode === 'key'} onChange={() => setMode('key')} /> {t.modeKey}
        </label>
        <label>
          <input type="radio" name="ai-fix-mode" checked={mode === 'paste'} onChange={() => setMode('paste')} /> {t.modePaste}
        </label>
      </div>
      {/* 換另一份音符就重新掛載：進行中的請求取消，不會把舊結果放進來 */}
      {mode === 'key' ? (
        <KeyMode key={`key:${idOf(input)}`} input={input} parts={parts} promptOf={promptOf} results={results} onResult={addResult} />
      ) : (
        <PasteMode key={`paste:${idOf(input)}`} input={input} parts={parts} promptOf={promptOf} results={results} onResult={addResult} />
      )}

      {done > 0 && (
        <section className="ai-fix-review" aria-label={t.review}>
          <div className="ai-fix-head">
            <strong>{t.suggestion(deletes, edits.length - deletes, done, parts.length)}</strong>
            {skipped > 0 && <span className="muted small">{t.skipped(skipped)}</span>}
          </div>
          {manyDeletes && <div className="warn">{t.manyDeletes(Math.round((deletes / notes.length) * 100))}</div>}
          {edits.length > 0 && (
            <>
              <div className="ai-fix-actions">
                <span className="toggle-group" role="radiogroup" aria-label={t.listen}>
                  <label>
                    <input type="radio" name="ai-fix-listen" checked={listen === 'before'} onChange={() => setListen('before')} /> {t.listenBefore}
                  </label>
                  <label>
                    <input type="radio" name="ai-fix-listen" checked={listen === 'after'} onChange={() => setListen('after')} /> {t.listenAfter}
                  </label>
                </span>
                <button
                  type="button"
                  className="btn primary"
                  disabled={!corrected}
                  onClick={() => {
                    if (!corrected) return;
                    setUndo({ before: notes, after: corrected, count: chosen.length });
                    onApply(corrected);
                  }}
                >
                  {t.apply(chosen.length)}
                </button>
                <button type="button" className="btn" onClick={() => setSession({ input, results: new Map() })}>
                  {t.discard}
                </button>
              </div>
              <p className="muted small">{t.listenHint}</p>
              <EditList title={t.deletes(deletes)} list={edits.filter((e) => e.op === 'delete')} input={input} isOn={isOn} setOn={setOn} />
              <EditList title={t.adds(edits.length - deletes)} list={edits.filter((e) => e.op === 'add')} input={input} isOn={isOn} setOn={setOn} />
            </>
          )}
        </section>
      )}
    </>
  );
}

const EMPTY: ReadonlyMap<number, PartResult> = new Map();
const NO_PICKS: ReadonlyMap<string, boolean> = new Map();

/** 每份 input 一個編號，當 React key 用 */
const inputIds = new WeakMap<CorrectionInput, number>();
let nextInputId = 0;
function idOf(input: CorrectionInput): number {
  let id = inputIds.get(input);
  if (id === undefined) inputIds.set(input, (id = nextInputId++));
  return id;
}

function EditList({ title, list, input, isOn, setOn }: { title: string; list: Edit[]; input: CorrectionInput; isOn: (e: Edit) => boolean; setOn: (list: Edit[], on: boolean) => void }) {
  const t = useMessages(aiCorrectionMessages);
  if (!list.length) return null;
  const all = list.every(isOn);
  return (
    <fieldset className="ai-fix-list">
      <legend>
        {title}
        <button type="button" className="ghost" onClick={() => setOn(list, !all)}>
          {all ? t.selectNone : t.selectAll}
        </button>
      </legend>
      <ul>
        {list.map((e) => {
          const n = e.op === 'add' ? input.candidates[e.candidate] : input.notes[e.id];
          return (
            <li key={editKey(e)}>
              <label>
                <input type="checkbox" checked={isOn(e)} onChange={(ev) => setOn([e], ev.target.checked)} />
                <span className="ai-fix-time">{fmtTime(n.start)}</span>
                <strong>{noteLabel(n.pitch)}</strong>
                <span className="muted">{e.reason}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

interface ModeProps {
  input: CorrectionInput;
  parts: CorrectionPart[];
  promptOf: (p: CorrectionPart) => string;
  results: ReadonlyMap<number, PartResult>;
  onResult: (part: number, r: PartResult) => void;
}

function KeyMode({ input, parts, promptOf, results, onResult }: ModeProps) {
  const t = useMessages(aiCorrectionMessages);
  const errors = useMessages(aiProvidersMessages).errors;
  const service = useAiService();
  const { provider } = service;
  const [running, setRunning] = useState(false);
  /** 呼叫失敗的原因，或哪一段沒照格式回覆 */
  const [error, setError] = useState<AiErrorKind | { part: number } | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const todo = parts.filter((p) => !results.has(p.part));
  const chars = todo.reduce((s, p) => s + promptOf(p).length, 0);

  async function run() {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const ai = service.save();
    setError(null);
    setRunning(true);
    const queue = [...todo];
    let failed: typeof error = null;
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const text = await askAi({ ...ai, prompt: promptOf(p), signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        const r = parseCorrectionReply(text, input, parts, p.part);
        if (r.ok) onResult(p.part, { edits: r.edits, skipped: r.skipped.length });
        else failed = { part: p.part };
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker));
    } catch (e) {
      // 一段失敗（key 錯、額度用完）其他段多半也會：停下來，做好的留著
      if (ctrl.signal.aborted) return;
      failed = e instanceof AiError ? e.kind : 'other';
      ctrl.abort();
    }
    setError(failed);
    setRunning(false);
  }

  function cancel() {
    ctrlRef.current?.abort();
    setRunning(false);
  }

  return (
    <form
      className="ai-fix-key"
      aria-label={t.keyForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!running && service.ready && todo.length) void run();
      }}
    >
      <AiServiceFields service={service} disabled={running} onSwitch={() => setError(null)} />
      <p className="muted small ai-fix-wide">
        {t.privacy(provider.label, placeName(provider), provider.company, todo.length, Math.max(1, Math.round(chars / 1000)))}
      </p>
      <div className="ai-fix-actions ai-fix-wide">
        {running ? (
          <>
            <span role="status">{t.running(parts.length - todo.length, parts.length)}</span>
            <button type="button" className="btn" onClick={cancel}>
              {t.cancel}
            </button>
          </>
        ) : (
          <button type="submit" className="btn primary" disabled={!service.ready || todo.length === 0}>
            {todo.length === 0 ? t.finished : todo.length < parts.length ? t.resume : t.start}
          </button>
        )}
      </div>
      {error && (
        <div className="error ai-fix-wide" role="alert">
          {typeof error === 'string' ? errors[error] : t.partFailed(error.part)}
        </div>
      )}
    </form>
  );
}

function PasteMode({ input, parts, promptOf, results, onResult }: ModeProps) {
  const t = useMessages(aiCorrectionMessages);
  const [text, setText] = useState('');
  const [message, setMessage] = useState<{ error: ReplyError } | { read: number } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  /** 瀏覽器不讓複製時，改顯示文字讓使用者自己選取 */
  const [manual, setManual] = useState<string | null>(null);

  async function copy(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(id);
      setManual(null);
    } catch {
      setCopied(null);
      setManual(value);
    }
  }

  function read() {
    const r = parseCorrectionReply(text, input, parts);
    if (!r.ok) return setMessage({ error: r.error });
    onResult(r.part, { edits: r.edits, skipped: r.skipped.length });
    setText('');
    setMessage({ read: r.part });
  }

  const next = parts.find((p) => !results.has(p.part)) ?? parts[0];

  return (
    <div className="ai-fix-paste">
      <p className="muted small">{t.pasteIntro(parts.length)}</p>
      <ol>
        <li>
          <span>{t.pasteCopy}</span>
          <div className="ai-fix-actions">
            {parts.map((p) => (
              <button key={p.part} type="button" className="btn" onClick={() => void copy(`p${p.part}`, promptOf(p))}>
                {t.copyPrompt(parts.length > 1 ? p.part : null, results.has(p.part) ? 'done' : copied === `p${p.part}` ? 'copied' : null)}
              </button>
            ))}
          </div>
          {manual !== null && (
            <label>
              {t.copyManually}
              <textarea readOnly rows={4} value={manual} onFocus={(e) => e.target.select()} />
            </label>
          )}
        </li>
        <li>
          <label>
            {t.pasteReply}
            <textarea rows={4} value={text} onChange={(e) => (setText(e.target.value), setMessage(null))} spellCheck={false} />
          </label>
          <div className="ai-fix-actions">
            <button type="button" className="btn primary" disabled={!text.trim()} onClick={read}>
              {t.readReply}
            </button>
            {message && 'read' in message && <span role="status">{t.replyRead(parts.length > 1 ? message.read : null)}</span>}
          </div>
          {message && 'error' in message && (
            <div className="error" role="alert">
              {t.replyErrors[message.error]}
              {REPAIRABLE.has(message.error) && (
                <div className="ai-fix-actions">
                  <button type="button" className="btn" onClick={() => void copy('repair', buildRepairPrompt(input, next))}>
                    {t.copyRepair(copied === 'repair')}
                  </button>
                  <span className="small">{t.repairHint}</span>
                </div>
              )}
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}
