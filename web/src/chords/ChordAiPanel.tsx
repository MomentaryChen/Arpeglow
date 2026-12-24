import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyChordEdits,
  buildChordPrompt,
  buildChordRepairPrompt,
  CHORD_REPLY_SCHEMA,
  chordCorrectionInput,
  MAX_CHORDS,
  parseChordReply,
  type ChordCorrectionInput,
  type ChordEdit,
  type ChordReplyError,
} from '@arpeglow/midi-core/chordCorrection';
import type { SheetInstrument } from '@arpeglow/midi-core/chordSheetStore';
import { AI_ERROR_TEXT, AiError, askAi, type AiErrorKind } from '../transcribe/aiProviders';
import AiServiceFields, { useAiService } from '../transcribe/AiServiceFields';
import { rich, useMessages } from '../i18n';
import { chordAiPanelMessages } from './chordAiPanel.messages';

/** 想換掉的和弦（不算只改拍數的）超過這個比例，就先不勾選 */
const MANY = 0.2;

const strong = (text: string) => <strong>{text}</strong>;

/** 請 AI 重回一次就可能好的錯誤 */
const REPAIRABLE: ReadonlySet<ChordReplyError> = new Set(['no-json', 'bad-json', 'bad-shape', 'wrong-version']);

interface Result {
  /** 屬於哪一份和弦；和弦改了就不顯示（還原後又會出現） */
  id: string;
  edits: ChordEdit[];
  skipped: number;
}

/** 編輯頁的 AI 校正：AI 只能建議「第幾個和弦改成什麼」，看過、勾選、按套用才會改 */
export default function ChordAiPanel({ text, instrument, onApply }: { text: string; instrument?: SheetInstrument; onApply: (next: string, applied: number) => void }) {
  const t = useMessages(chordAiPanelMessages);
  const input = useMemo(() => chordCorrectionInput(text, instrument), [text, instrument]);
  const [mode, setMode] = useState<'key' | 'paste'>('key');
  const [result, setResult] = useState<Result | null>(null);
  /** 使用者改過勾選的項目（沒改過的照預設） */
  const [picks, setPicks] = useState<ReadonlyMap<number, boolean>>(new Map());

  const onResult = (r: Result) => {
    setResult(r);
    setPicks(new Map());
  };

  return (
    <section className="chk-ai" aria-label={t.title}>
      <h3>{t.title}</h3>
      <p>{t.intro}</p>
      {!input ? (
        <p role="status">{t.noChords}</p>
      ) : input.tokens.length > MAX_CHORDS ? (
        <p role="status">{t.tooMany(input.tokens.length, MAX_CHORDS)}</p>
      ) : (
        <>
          <p>{rich(t.whatIsSent(strong))}</p>
          <details className="chk-sent">
            <summary>{t.showSent}</summary>
            <pre data-testid="chord-ai-payload">{input.payload}</pre>
          </details>
          <div className="chk-modes" role="radiogroup" aria-label={t.mode}>
            <label>
              <input type="radio" name="chk-mode" checked={mode === 'key'} onChange={() => setMode('key')} />
              {t.modeKey}
            </label>
            <label>
              <input type="radio" name="chk-mode" checked={mode === 'paste'} onChange={() => setMode('paste')} />
              {t.modePaste}
            </label>
          </div>
          {mode === 'key' ? (
            <div className="ai-fix">
              <KeyMode input={input} onResult={onResult} />
            </div>
          ) : (
            <PasteMode input={input} onResult={onResult} />
          )}
          {result?.id === input.id && (
            <Review
              input={input}
              result={result}
              picks={picks}
              setPicks={setPicks}
              onApply={(edits) => onApply(applyChordEdits(text, edits), edits.length)}
              onDiscard={() => setResult(null)}
            />
          )}
        </>
      )}
    </section>
  );
}

interface ReviewProps {
  input: ChordCorrectionInput;
  result: Result;
  picks: ReadonlyMap<number, boolean>;
  setPicks: (m: ReadonlyMap<number, boolean>) => void;
  onApply: (edits: ChordEdit[]) => void;
  onDiscard: () => void;
}

function Review({ input, result, picks, setPicks, onApply, onDiscard }: ReviewProps) {
  const t = useMessages(chordAiPanelMessages);
  const { edits, skipped } = result;
  const ref = useRef<HTMLElement>(null);
  // 結果在表單下面，手機上按完開始看不到
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center' });
  }, [result]);
  const swaps = edits.filter((e) => e.to !== e.from).length;
  const many = swaps > 3 && swaps > input.tokens.length * MANY;
  const isOn = (e: ChordEdit) => picks.get(e.index) ?? !many;
  const chosen = edits.filter(isOn);
  return (
    <section ref={ref} className="chk-review" aria-label={t.review}>
      <p role="status">
        <strong>{t.suggested(edits.length)}</strong>
        {skipped > 0 && t.skipped(skipped)}
      </p>
      {many && <p className="chk-many">{t.manyChanges}</p>}
      {edits.length > 0 && (
        <>
          <ul className="chk-list">
            {edits.map((e) => (
              <li key={e.index}>
                <label className="chk-tick">
                  <input type="checkbox" checked={isOn(e)} onChange={(ev) => setPicks(new Map([...picks, [e.index, ev.target.checked]]))} />
                  <span>
                    <span className="chk-change">
                      {rich(t.edit(input.tokens[e.index].lineNo, e.from, e.to !== e.from ? e.to : null, e.beats ?? null, strong))}
                    </span>
                    {e.reason && <span className="chk-reason">{e.reason}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="chk-actions">
            <button type="button" className="btn primary" disabled={!chosen.length} onClick={() => onApply(chosen)}>
              {t.apply(chosen.length)}
            </button>
            <button type="button" className="btn" onClick={onDiscard}>
              {t.discard}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

interface ModeProps {
  input: ChordCorrectionInput;
  onResult: (r: Result) => void;
}

function KeyMode({ input, onResult }: ModeProps) {
  const t = useMessages(chordAiPanelMessages);
  const service = useAiService();
  const { provider } = service;
  // eslint-disable-next-line arpeglow/han-text -- aiProviders 的資料，不是介面文字
  const inChina = provider.place === '中國大陸';
  const [running, setRunning] = useState(false);
  /** format：重回一次還是沒照格式 */
  const [error, setError] = useState<AiErrorKind | 'format' | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  // 和弦改了：進行中的請求已經對不上，取消
  useEffect(
    () => () => {
      if (!ctrlRef.current) return;
      ctrlRef.current.abort();
      ctrlRef.current = null;
      setRunning(false);
    },
    [input.id],
  );

  async function run() {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const saved = service.save();
    setError(null);
    setRunning(true);
    try {
      const ask = (prompt: string) => askAi({ ...saved, prompt, schema: CHORD_REPLY_SCHEMA, signal: ctrl.signal });
      const prompt = buildChordPrompt(input);
      let r = parseChordReply(await ask(prompt), input);
      // 沒照格式回：請它重回一次，只試一次
      if (!r.ok && !ctrl.signal.aborted) r = parseChordReply(await ask(`${prompt}\n\n${buildChordRepairPrompt(input)}`), input);
      if (ctrl.signal.aborted) return;
      if (r.ok) onResult({ id: input.id, edits: r.edits, skipped: r.skipped.length });
      else setError('format');
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof AiError ? e.kind : 'other');
    }
    ctrlRef.current = null;
    setRunning(false);
  }

  return (
    <form
      className="ai-fix-key"
      aria-label={t.keyForm}
      onSubmit={(e) => {
        e.preventDefault();
        if (!running && service.ready) void run();
      }}
    >
      <AiServiceFields service={service} disabled={running} onSwitch={() => setError(null)} />
      <p className="ai-fix-wide">{t.keyNotice(provider.label, provider.company, inChina)}</p>
      <div className="chk-actions">
        {running ? (
          <>
            <span role="status">{t.running}</span>
            <button
              type="button"
              className="btn"
              onClick={() => {
                ctrlRef.current?.abort();
                ctrlRef.current = null;
                setRunning(false);
              }}
            >
              {t.cancel}
            </button>
          </>
        ) : (
          <button type="submit" className="btn primary" disabled={!service.ready}>
            {t.start}
          </button>
        )}
      </div>
      {error && (
        <p className="chk-error" role="alert">
          {error === 'format' ? t.badReply : AI_ERROR_TEXT[error]}
        </p>
      )}
    </form>
  );
}

function PasteMode({ input, onResult }: ModeProps) {
  const t = useMessages(chordAiPanelMessages);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<ChordReplyError | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  /** 瀏覽器不讓複製時，改顯示文字讓使用者自己選取 */
  const [manual, setManual] = useState<string | null>(null);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      setManual(null);
    } catch {
      setCopied(null);
      setManual(value);
    }
  }

  function read() {
    const r = parseChordReply(reply, input);
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    onResult({ id: input.id, edits: r.edits, skipped: r.skipped.length });
    setReply('');
  }

  const prompt = buildChordPrompt(input);
  const repair = buildChordRepairPrompt(input);
  return (
    <div className="chk-form">
      <p>{t.pasteIntro}</p>
      <div className="chk-actions">
        <button type="button" className="btn" onClick={() => void copy(prompt)}>
          {t.copyPrompt(copied === prompt)}
        </button>
      </div>
      {manual !== null && (
        <label className="chk-field">
          {t.copyByHand}
          <textarea readOnly rows={4} value={manual} onFocus={(e) => e.target.select()} />
        </label>
      )}
      <label className="chk-field">
        {t.reply}
        <textarea rows={4} value={reply} onChange={(e) => (setReply(e.target.value), setError(null))} spellCheck={false} />
      </label>
      <div className="chk-actions">
        <button type="button" className="btn primary" disabled={!reply.trim()} onClick={read}>
          {t.readReply}
        </button>
      </div>
      {error && (
        <div className="chk-error" role="alert">
          {t.replyErrors[error]}
          {REPAIRABLE.has(error) && (
            <div className="chk-actions">
              <button type="button" className="btn" onClick={() => void copy(repair)}>
                {t.copyRepair(copied === repair)}
              </button>
              <span>{t.repairHint}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
