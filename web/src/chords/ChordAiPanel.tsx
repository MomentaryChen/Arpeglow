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
import { AI_ERROR_TEXT, AiError, askAi } from '../transcribe/aiProviders';
import AiServiceFields, { useAiService } from '../transcribe/AiServiceFields';

/** 想換掉的和弦（不算只改拍數的）超過這個比例，就先不勾選 */
const MANY = 0.2;

const REPLY_ERROR_TEXT: Record<ChordReplyError, string> = {
  'too-long': '貼上的內容太長，請只貼 AI 的回覆',
  'no-json': '找不到 AI 的修改清單。請複製 AI 的整則回覆再貼一次',
  'bad-json': 'AI 的回覆不完整或格式壞掉',
  'bad-shape': 'AI 沒有照格式回覆',
  'wrong-version': 'AI 沒有照格式回覆',
  'wrong-sheet': '這份回覆不是現在這份和弦：可能貼錯，或複製 prompt 之後改過和弦。請重新複製 prompt',
};
/** 請 AI 重回一次就可能好的錯誤 */
const REPAIRABLE: ReadonlySet<ChordReplyError> = new Set(['no-json', 'bad-json', 'bad-shape', 'wrong-version']);

interface Result {
  /** 屬於哪一份和弦；和弦改了就不顯示（還原後又會出現） */
  id: string;
  edits: ChordEdit[];
  skipped: number;
}

/** 編輯頁的 AI 校正：AI 只能建議「第幾個和弦改成什麼」，看過、勾選、按套用才會改 */
export default function ChordAiPanel({ text, instrument, onApply }: { text: string; instrument?: SheetInstrument; onApply: (next: string, label: string) => void }) {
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
    <section className="chk-ai" aria-label="AI 校正">
      <h3>AI 校正</h3>
      <p>用你自己的 AI 再看一次和弦與拍數。AI 聽不到這首歌，只能從和弦的前後關係和字數猜，也會猜錯，所以套用之前請自己彈彈看、聽聽看。</p>
      {!input ? (
        <p role="status">還沒有看得懂的和弦，先寫幾個和弦再來。</p>
      ) : input.tokens.length > MAX_CHORDS ? (
        <p role="status">這份譜有 {input.tokens.length} 個和弦，太長了，AI 校正一次最多 {MAX_CHORDS} 個。</p>
      ) : (
        <>
          <p>
            <strong>不會送出歌詞</strong>，也不送歌名、演出者和註解。只送和弦、每個和弦唱幾個字（只有數字）、拍數、小節、段落、調、移調夾、速度、拍號和樂器。
          </p>
          <details className="chk-sent">
            <summary>看會送出的和弦資料</summary>
            <pre data-testid="chord-ai-payload">{input.payload}</pre>
          </details>
          <div className="chk-modes" role="radiogroup" aria-label="怎麼使用 AI">
            <label>
              <input type="radio" name="chk-mode" checked={mode === 'key'} onChange={() => setMode('key')} />
              用 API key
            </label>
            <label>
              <input type="radio" name="chk-mode" checked={mode === 'paste'} onChange={() => setMode('paste')} />
              複製 prompt 到自己的 AI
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
              onApply={(edits) => onApply(applyChordEdits(text, edits), `套用 ${edits.length} 項 AI 建議`)}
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
    <section ref={ref} className="chk-review" aria-label="AI 建議的修改">
      <p role="status">
        <strong>{edits.length ? `AI 建議改 ${edits.length} 個和弦` : 'AI 覺得不用修改'}</strong>
        {skipped > 0 && `（另有 ${skipped} 項不能用，已略過）`}
      </p>
      {many && <p className="chk-many">AI 想改的特別多，可能判斷錯了，所以先不勾選。請一個一個看過再決定。</p>}
      {edits.length > 0 && (
        <>
          <ul className="chk-list">
            {edits.map((e) => (
              <li key={e.index}>
                <label className="chk-tick">
                  <input type="checkbox" checked={isOn(e)} onChange={(ev) => setPicks(new Map([...picks, [e.index, ev.target.checked]]))} />
                  <span>
                    <span className="chk-change">
                      第 {input.tokens[e.index].lineNo} 行 <strong>{e.from}</strong> →{' '}
                      <strong>{[e.to !== e.from && e.to, e.beats !== undefined && `${e.beats} 拍`].filter(Boolean).join('・')}</strong>
                    </span>
                    {e.reason && <span className="chk-reason">{e.reason}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="chk-actions">
            <button type="button" className="btn primary" disabled={!chosen.length} onClick={() => onApply(chosen)}>
              套用勾選的 {chosen.length} 項
            </button>
            <button type="button" className="btn" onClick={onDiscard}>
              全部不要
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
  const service = useAiService();
  const { provider } = service;
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      else setError('AI 沒有照格式回覆，請再試一次或換一個模型');
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(AI_ERROR_TEXT[e instanceof AiError ? e.kind : 'other']);
    }
    ctrlRef.current = null;
    setRunning(false);
  }

  return (
    <form
      className="ai-fix-key"
      aria-label="用 API key 校正和弦"
      onSubmit={(e) => {
        e.preventDefault();
        if (!running && service.ready) void run();
      }}
    >
      <AiServiceFields service={service} disabled={running} onSwitch={() => setError(null)} />
      <p className="ai-fix-wide">
        按下開始後，上面的和弦資料會從你的瀏覽器直接傳給 {provider.label}（由{provider.place}的 {provider.company} 營運），費用算在你的帳戶。key 不會傳給本站，建議用設了額度上限的 key。
      </p>
      <div className="chk-actions">
        {running ? (
          <>
            <span role="status">AI 檢查中…</span>
            <button
              type="button"
              className="btn"
              onClick={() => {
                ctrlRef.current?.abort();
                ctrlRef.current = null;
                setRunning(false);
              }}
            >
              取消
            </button>
          </>
        ) : (
          <button type="submit" className="btn primary" disabled={!service.ready}>
            開始校正
          </button>
        )}
      </div>
      {error && (
        <p className="chk-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function PasteMode({ input, onResult }: ModeProps) {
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
      <p>適合聊天訂閱：把 prompt 貼給你的 AI，再把回覆貼回來。貼給哪個 AI，和弦資料就會傳給它。</p>
      <div className="chk-actions">
        <button type="button" className="btn" onClick={() => void copy(prompt)}>
          複製 prompt{copied === prompt ? '（已複製）' : ''}
        </button>
      </div>
      {manual !== null && (
        <label className="chk-field">
          瀏覽器不允許自動複製，請全選下面的文字複製
          <textarea readOnly rows={4} value={manual} onFocus={(e) => e.target.select()} />
        </label>
      )}
      <label className="chk-field">
        把 AI 的整則回覆貼回來
        <textarea rows={4} value={reply} onChange={(e) => (setReply(e.target.value), setError(null))} spellCheck={false} />
      </label>
      <div className="chk-actions">
        <button type="button" className="btn primary" disabled={!reply.trim()} onClick={read}>
          讀取回覆
        </button>
      </div>
      {error && (
        <div className="chk-error" role="alert">
          {REPLY_ERROR_TEXT[error]}
          {REPAIRABLE.has(error) && (
            <div className="chk-actions">
              <button type="button" className="btn" onClick={() => void copy(repair)}>
                複製「請 AI 重回一次」{copied === repair ? '（已複製）' : ''}
              </button>
              <span>貼到同一個對話裡送出，再把新的回覆貼回來</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
