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
import {
  AI_ERROR_TEXT,
  AiError,
  askAi,
  loadAiKey,
  loadAiSettings,
  providerOf,
  PROVIDERS,
  saveAiKey,
  saveAiSettings,
  type ProviderId,
} from './aiProviders';
import { findCandidates, onsetStrength } from './correctionCandidates';
import type { Note, NoteParams, RawOutput } from './engine';
import { fmtTime } from './MidiPreview';
import type { SourceInstrument } from './sourcePresets';
import './aiCorrection.css';

/** 刪掉的音超過這個比例就先不勾選刪除（試跑時最多刪 7%） */
const MANY_DELETES = 0.2;
/** 同時送出幾段 */
const PARALLEL = 2;

const REPLY_ERROR_TEXT: Record<ReplyError, string> = {
  'too-long': '貼上的內容太長，請只貼 AI 的回覆',
  'no-json': '找不到 AI 的修改清單。請複製 AI 的整則回覆再貼一次',
  'bad-json': 'AI 的回覆不完整或格式壞掉',
  'bad-shape': 'AI 沒有照格式回覆',
  'wrong-version': 'AI 沒有照格式回覆',
  'wrong-song': '這份回覆不是這次的轉譜：可能貼錯首，或複製 prompt 之後改過轉譜設定、音符。請重新複製 prompt',
  'wrong-part': '這份回覆的段落編號不對，請確認貼的是這首的回覆',
};
/** 請 AI 重回一次就可能好的錯誤 */
const REPAIRABLE: ReadonlySet<ReplyError> = new Set(['no-json', 'bad-json', 'bad-shape', 'wrong-version']);

interface PartResult {
  edits: Edit[];
  skipped: number;
}

interface Props {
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

/** 轉譜頁的進階功能「AI 校正」：用使用者自己的 AI 找出多餘與漏掉的音，看過、試聽過才套用 */
export default function AiCorrection(props: Props) {
  /** 打開過就一直掛著：收合時不丟掉已經拿到的結果，也不中斷進行中的請求 */
  const [opened, setOpened] = useState(false);
  return (
    <details className="params ai-fix" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>
        AI 校正 <span className="muted small">— 進階：用你自己的 AI 找出多餘和漏掉的音</span>
      </summary>
      {opened && <Panel {...props} />}
    </details>
  );
}

function Panel({ raw, params, transcribed, notes, bpm, source, onPreview, onApply }: Props) {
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

  if (parts.length === 0) return <p className="muted small">沒有可以校正的音符。</p>;

  const done = parts.filter((p) => results.has(p.part)).length;
  const skipped = [...results.values()].reduce((s, r) => s + r.skipped, 0);

  return (
    <>
      <p className="ai-fix-intro">
        AI 聽不到錄音，是看音符和辨識強度來判斷，只能刪掉音，或補上「有聽到一點但太弱」的音。它會猜錯，請試聽後再套用。
      </p>
      {undo && undo.after === notes && (
        <div className="ai-fix-applied" role="status">
          已套用 {undo.count} 項校正。
          <button type="button" className="btn small" onClick={() => (onApply(undo.before), setUndo(null))}>
            還原校正
          </button>
        </div>
      )}
      <div className="toggle-group ai-fix-mode" role="radiogroup" aria-label="怎麼使用 AI">
        <label>
          <input type="radio" name="ai-fix-mode" checked={mode === 'key'} onChange={() => setMode('key')} /> 用 API key 自動完成
        </label>
        <label>
          <input type="radio" name="ai-fix-mode" checked={mode === 'paste'} onChange={() => setMode('paste')} /> 複製 prompt 到自己的 AI
        </label>
      </div>
      {/* 換另一份音符就重新掛載：進行中的請求取消，不會把舊結果放進來 */}
      {mode === 'key' ? (
        <KeyMode key={`key:${idOf(input)}`} input={input} parts={parts} promptOf={promptOf} results={results} onResult={addResult} />
      ) : (
        <PasteMode key={`paste:${idOf(input)}`} input={input} parts={parts} promptOf={promptOf} results={results} onResult={addResult} />
      )}

      {done > 0 && (
        <section className="ai-fix-review" aria-label="AI 建議的修改">
          <div className="ai-fix-head">
            <strong>
              {edits.length === 0 ? 'AI 覺得不用修改' : `AI 建議刪 ${deletes} 個、補 ${edits.length - deletes} 個音`}
              {done < parts.length && `（完成 ${done}／${parts.length} 段）`}
            </strong>
            {skipped > 0 && <span className="muted small">另有 {skipped} 項看不懂，已略過</span>}
          </div>
          {manyDeletes && (
            <div className="warn">AI 想刪掉的音特別多（{Math.round((deletes / notes.length) * 100)}%），可能判斷錯了，所以先不勾選刪除。請試聽後自己決定。</div>
          )}
          {edits.length > 0 && (
            <>
              <div className="ai-fix-actions">
                <span className="toggle-group" role="radiogroup" aria-label="試聽">
                  <label>
                    <input type="radio" name="ai-fix-listen" checked={listen === 'before'} onChange={() => setListen('before')} /> 聽校正前
                  </label>
                  <label>
                    <input type="radio" name="ai-fix-listen" checked={listen === 'after'} onChange={() => setListen('after')} /> 聽校正後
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
                  套用勾選的 {chosen.length} 項
                </button>
                <button type="button" className="btn" onClick={() => setSession({ input, results: new Map() })}>
                  全部不要
                </button>
              </div>
              <p className="muted small">按下面播放器的播放來試聽。還沒套用前，下載和存檔都是校正前的音。</p>
              <EditList title="刪掉" list={edits.filter((e) => e.op === 'delete')} input={input} isOn={isOn} setOn={setOn} />
              <EditList title="補上" list={edits.filter((e) => e.op === 'add')} input={input} isOn={isOn} setOn={setOn} />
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
  if (!list.length) return null;
  const all = list.every(isOn);
  return (
    <fieldset className="ai-fix-list">
      <legend>
        {title} {list.length} 個音
        <button type="button" className="ghost" onClick={() => setOn(list, !all)}>
          {all ? '全部取消' : '全選'}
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
  const [settings, setSettings] = useState(loadAiSettings);
  const provider = providerOf(settings.provider);
  const [saved] = useState(() => loadAiKey(settings.provider));
  const [key, setKey] = useState(saved.key);
  const [remember, setRemember] = useState(saved.remembered);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const model = settings.models[provider.id] ?? provider.defaultModel;
  const todo = parts.filter((p) => !results.has(p.part));
  const chars = todo.reduce((s, p) => s + promptOf(p).length, 0);

  function chooseProvider(id: ProviderId) {
    const s = { ...settings, provider: id };
    setSettings(s);
    saveAiSettings(s);
    const k = loadAiKey(id);
    setKey(k.key);
    setRemember(k.remembered);
    setError(null);
  }

  async function run() {
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    // 瀏覽器自動填入、貼上時常帶空白
    const k = key.trim();
    saveAiKey(provider.id, k, remember);
    saveAiSettings(settings);
    setError(null);
    setRunning(true);
    const queue = [...todo];
    let failed: string | null = null;
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const text = await askAi({ provider: provider.id, key: k, model: model.trim(), prompt: promptOf(p), signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        const r = parseCorrectionReply(text, input, parts, p.part);
        if (r.ok) onResult(p.part, { edits: r.edits, skipped: r.skipped.length });
        else failed = `第 ${p.part} 段：AI 沒有照格式回覆，請再試一次或換一個模型`;
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, worker));
    } catch (e) {
      // 一段失敗（key 錯、額度用完）其他段多半也會：停下來，做好的留著
      if (ctrl.signal.aborted) return;
      failed = AI_ERROR_TEXT[e instanceof AiError ? e.kind : 'other'];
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
      aria-label="用 API key 校正"
      onSubmit={(e) => {
        e.preventDefault();
        if (!running && key.trim() && model.trim() && todo.length) void run();
      }}
    >
      <label>
        AI 服務
        <select value={provider.id} disabled={running} onChange={(e) => chooseProvider(e.target.value as ProviderId)}>
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        模型
        <input
          list={`ai-fix-models-${provider.id}`}
          value={model}
          disabled={running}
          spellCheck={false}
          onChange={(e) => setSettings({ ...settings, models: { ...settings.models, [provider.id]: e.target.value } })}
        />
        <datalist id={`ai-fix-models-${provider.id}`}>
          {provider.models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <label className="ai-fix-wide">
        <span>
          API key（
          <a href={provider.keyUrl} target="_blank" rel="noreferrer">
            到 {provider.label} 建立
          </a>
          ）
        </span>
        <input type="password" value={key} disabled={running} placeholder={provider.keyHint} autoComplete="off" spellCheck={false} onChange={(e) => setKey(e.target.value)} />
      </label>
      <label className="check ai-fix-wide">
        <input
          type="checkbox"
          checked={remember}
          disabled={running}
          onChange={(e) => {
            setRemember(e.target.checked);
            // 取消記住要馬上清掉，不等下一次送出
            if (!e.target.checked) saveAiKey(provider.id, key.trim(), false);
          }}
        />
        記住這把 key<span className="muted small">存在這個瀏覽器裡，共用的電腦請不要勾。沒勾的話，重新整理就會忘記</span>
      </label>
      <p className="muted small ai-fix-wide">
        按下開始後，音符資料會從你的瀏覽器直接傳給 {provider.label}（不含錄音和曲名），費用算在你的帳戶。key 不會傳給本站。建議用設了額度上限的 key。
        {todo.length > 0 && ` 這次要送 ${todo.length} 段，約 ${Math.max(1, Math.round(chars / 1000))} 千字元。`}
      </p>
      <div className="ai-fix-actions ai-fix-wide">
        {running ? (
          <>
            <span role="status">
              AI 校正中… {parts.length - todo.length}／{parts.length} 段
            </span>
            <button type="button" className="btn" onClick={cancel}>
              取消
            </button>
          </>
        ) : (
          <button type="submit" className="btn primary" disabled={!key.trim() || !model.trim() || todo.length === 0}>
            {todo.length === 0 ? '已完成' : todo.length < parts.length ? '繼續剩下的段落' : '開始校正'}
          </button>
        )}
      </div>
      {error && (
        <div className="error ai-fix-wide" role="alert">
          {error}
        </div>
      )}
    </form>
  );
}

function PasteMode({ input, parts, promptOf, results, onResult }: ModeProps) {
  const [text, setText] = useState('');
  const [message, setMessage] = useState<{ error: ReplyError } | { ok: string } | null>(null);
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
    setMessage({ ok: parts.length > 1 ? `已讀取第 ${r.part} 段` : '已讀取' });
  }

  const next = parts.find((p) => !results.has(p.part)) ?? parts[0];

  return (
    <div className="ai-fix-paste">
      <p className="muted small">
        適合 Claude、ChatGPT、Gemini 等聊天訂閱。prompt 只有音符資料，沒有錄音和曲名；貼給哪個 AI，資料就會傳給它。
        {parts.length > 1 && ` 這首比較長，分成 ${parts.length} 段，可以在同一個對話裡一段一段貼。`}
      </p>
      <ol>
        <li>
          <span>複製 prompt，貼到你的 AI 送出</span>
          <div className="ai-fix-actions">
            {parts.map((p) => (
              <button key={p.part} type="button" className="btn" onClick={() => void copy(`p${p.part}`, promptOf(p))}>
                {parts.length > 1 ? `複製第 ${p.part} 段` : '複製 prompt'}
                {results.has(p.part) ? '（已完成）' : copied === `p${p.part}` ? '（已複製）' : ''}
              </button>
            ))}
          </div>
          {manual !== null && (
            <label>
              瀏覽器不允許自動複製，請全選下面的文字複製
              <textarea readOnly rows={4} value={manual} onFocus={(e) => e.target.select()} />
            </label>
          )}
        </li>
        <li>
          <label>
            把 AI 的整則回覆貼回來
            <textarea rows={4} value={text} onChange={(e) => (setText(e.target.value), setMessage(null))} spellCheck={false} />
          </label>
          <div className="ai-fix-actions">
            <button type="button" className="btn primary" disabled={!text.trim()} onClick={read}>
              讀取回覆
            </button>
            {message && 'ok' in message && <span role="status">{message.ok}</span>}
          </div>
          {message && 'error' in message && (
            <div className="error" role="alert">
              {REPLY_ERROR_TEXT[message.error]}
              {REPAIRABLE.has(message.error) && (
                <div className="ai-fix-actions">
                  <button type="button" className="btn" onClick={() => void copy('repair', buildRepairPrompt(input, next))}>
                    複製「請 AI 重回一次」{copied === 'repair' ? '（已複製）' : ''}
                  </button>
                  <span className="small">貼到同一個對話裡送出，再把新的回覆貼回來</span>
                </div>
              )}
            </div>
          )}
        </li>
      </ol>
    </div>
  );
}
