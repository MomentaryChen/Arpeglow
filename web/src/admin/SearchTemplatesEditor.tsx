import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { adminApi } from './api';
import type { SearchTemplates, SettingItem, TemplateInstrument, TemplateLang, TemplatePreview } from './types';
import { ErrorBox, errorText, fmtTime, useConfirm } from './ui';

/**
 * 搜尋查詢範本（settings 的 searchTemplates）：各樂器、各語言要補在歌名後面的字與別名，
 * 以及比對歌名時忽略的字。管理者只填一般文字，regex 由伺服器產生（server/src/searchTemplates.ts）。
 */

const INSTRUMENTS: [TemplateInstrument, string][] = [
  ['piano', '鋼琴'],
  ['guitar', '吉他'],
  ['ukulele', '烏克麗麗'],
];
const LANGS: [TemplateLang, string, string][] = [
  ['zh', '中文輸入', '輸入裡有中日韓文字時用這組'],
  ['en', '其他輸入', '輸入沒有中日韓文字時用這組'],
];
const SOURCE_TEXT: Record<SettingItem['source'], string> = { db: '後台設定', env: '環境變數', default: '程式預設' };

type DraftWord = { word: string; aliases: string };
type DraftInstrument = { append: Record<TemplateLang, DraftWord[]>; ignore: string };
type Draft = Record<TemplateInstrument, DraftInstrument>;

/** 逗號、頓號、換行都可以分隔 */
const splitList = (s: string) =>
  s
    .split(/[,，、\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

function toDraft(t: SearchTemplates): Draft {
  const one = (id: TemplateInstrument): DraftInstrument => ({
    append: {
      zh: t[id].append.zh.map((w) => ({ word: w.word, aliases: w.aliases.join(', ') })),
      en: t[id].append.en.map((w) => ({ word: w.word, aliases: w.aliases.join(', ') })),
    },
    ignore: t[id].ignore.join(', '),
  });
  return { piano: one('piano'), guitar: one('guitar'), ukulele: one('ukulele') };
}

function fromDraft(d: Draft): SearchTemplates {
  const one = (id: TemplateInstrument) => ({
    append: {
      zh: d[id].append.zh.map((w) => ({ word: w.word.trim(), aliases: splitList(w.aliases) })),
      en: d[id].append.en.map((w) => ({ word: w.word.trim(), aliases: splitList(w.aliases) })),
    },
    ignore: splitList(d[id].ignore),
  });
  return { piano: one('piano'), guitar: one('guitar'), ukulele: one('ukulele') };
}

export function SearchTemplatesEditor({ item, onSaved }: { item: SettingItem; onSaved: (i: SettingItem) => void }) {
  const confirm = useConfirm();
  const value = item.value as unknown as SearchTemplates;
  const defaults = item.default as unknown as SearchTemplates;
  const [draft, setDraft] = useState<Draft>(() => toDraft(value));
  const [inst, setInst] = useState<TemplateInstrument>('guitar');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => setDraft(toDraft(value)), [value]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(t);
  }, [saved]);

  const next = useMemo(() => fromDraft(draft), [draft]);
  const dirty = JSON.stringify(next) !== JSON.stringify(value);
  const instDirty = (id: TemplateInstrument) => JSON.stringify(next[id]) !== JSON.stringify(value[id]);
  const instIsDefault = JSON.stringify(next[inst]) === JSON.stringify(defaults[inst]);

  const cur = draft[inst];
  const update = (fn: (d: DraftInstrument) => DraftInstrument) => setDraft((d) => ({ ...d, [inst]: fn(d[inst]) }));
  const setWords = (lang: TemplateLang, fn: (ws: DraftWord[]) => DraftWord[]) =>
    update((d) => ({ ...d, append: { ...d.append, [lang]: fn(d.append[lang]) } }));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!dirty || busy) return;
    const ok = await confirm({
      title: '儲存搜尋查詢範本',
      message: (
        <>
          儲存後立刻生效。改過的樂器不會再沿用舊的搜尋快取：熱門歌曲的下一次搜尋都會重新向 YouTube 查詢，
          會使用每日配額（每次約 101 units）。確定要儲存嗎？
        </>
      ),
      confirmLabel: '儲存',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.updateSetting(item.key, next));
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function resetAll() {
    const ok = await confirm({
      title: '還原預設',
      message: '確定要把三種樂器的搜尋查詢範本都還原成程式預設嗎？還原後會重新使用改之前的搜尋快取。',
      confirmLabel: '還原預設',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.resetSetting(item.key));
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="adm-panel adm-setting adm-templates" onSubmit={save} aria-label="搜尋查詢範本">
      <div className="adm-setting-head">
        <span className="adm-setting-label">{item.label}</span>
        <span className={`adm-tag src-${item.source}`}>{SOURCE_TEXT[item.source] ?? item.source}</span>
        <code className="adm-muted adm-small">{item.key}</code>
      </div>
      <p className="adm-muted adm-small adm-tight">
        搜尋時依序補在歌名後面的字；輸入裡已經有這個字或任一別名就不補。比對時忽略的字只用來判斷影片跟歌名是否相關，不會送給
        YouTube。全部用一般文字填寫，別名、忽略的字用逗號分隔。
      </p>

      <div className="adm-row" role="tablist" aria-label="樂器">
        {INSTRUMENTS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={inst === id}
            className={`adm-btn small${inst === id ? ' primary' : ''}`}
            onClick={() => setInst(id)}
          >
            {label}
            {instDirty(id) ? ' •' : ''}
          </button>
        ))}
      </div>

      <div className="adm-grid2">
        {LANGS.map(([lang, label, hint]) => (
          <fieldset key={lang} className="adm-templates-lang">
            <legend className="adm-small">
              補上的字（{label}）
              <span className="adm-muted"> · {hint}</span>
            </legend>
            {cur.append[lang].map((w, i) => (
              <div key={i} className="adm-row adm-templates-word">
                <input
                  className="adm-input"
                  value={w.word}
                  placeholder="要補的字"
                  aria-label={`${label}第 ${i + 1} 個補上的字`}
                  maxLength={30}
                  onChange={(e) => setWords(lang, (ws) => ws.map((x, j) => (j === i ? { ...x, word: e.target.value } : x)))}
                />
                <input
                  className="adm-input grow"
                  value={w.aliases}
                  placeholder="別名（逗號分隔）"
                  aria-label={`${label}第 ${i + 1} 個字的別名`}
                  onChange={(e) => setWords(lang, (ws) => ws.map((x, j) => (j === i ? { ...x, aliases: e.target.value } : x)))}
                />
                <button
                  type="button"
                  className="adm-btn small"
                  title="往前"
                  aria-label="往前"
                  disabled={i === 0}
                  onClick={() => setWords(lang, (ws) => ws.map((x, j) => (j === i - 1 ? ws[i] : j === i ? ws[i - 1] : x)))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="adm-btn small"
                  title="往後"
                  aria-label="往後"
                  disabled={i === cur.append[lang].length - 1}
                  onClick={() => setWords(lang, (ws) => ws.map((x, j) => (j === i + 1 ? ws[i] : j === i ? ws[i + 1] : x)))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="adm-btn small danger"
                  aria-label="刪除"
                  onClick={() => setWords(lang, (ws) => ws.filter((_, j) => j !== i))}
                >
                  刪除
                </button>
              </div>
            ))}
            {cur.append[lang].length < 6 && (
              <button type="button" className="adm-btn small" onClick={() => setWords(lang, (ws) => [...ws, { word: '', aliases: '' }])}>
                新增一個字
              </button>
            )}
          </fieldset>
        ))}
      </div>

      <label className="adm-small" htmlFor="tpl-ignore">
        比對歌名時忽略的字（逗號分隔）
      </label>
      <textarea
        id="tpl-ignore"
        className="adm-input"
        rows={2}
        value={cur.ignore}
        onChange={(e) => update((d) => ({ ...d, ignore: e.target.value }))}
      />

      <div className="adm-row">
        <button className="adm-btn primary" disabled={!dirty || busy}>
          {busy ? '儲存中…' : saved ? '已儲存' : '儲存'}
        </button>
        {dirty && (
          <button type="button" className="adm-btn" onClick={() => setDraft(toDraft(value))} disabled={busy}>
            取消變更
          </button>
        )}
        {!instIsDefault && (
          <button
            type="button"
            className="adm-btn"
            onClick={() => setDraft((d) => ({ ...d, [inst]: toDraft(defaults)[inst] }))}
            disabled={busy}
          >
            這個樂器改回預設
          </button>
        )}
        {item.source === 'db' && (
          <button type="button" className="adm-btn" onClick={resetAll} disabled={busy}>
            還原預設
          </button>
        )}
      </div>
      {item.source === 'db' && item.updatedAt && (
        <div className="adm-small adm-muted">
          {item.updatedBy ?? '?'} 於 {fmtTime(item.updatedAt)} 修改
        </div>
      )}
      <ErrorBox>{error}</ErrorBox>

      <TemplateTrial instrument={inst} draft={next} dirty={dirty} />
    </form>
  );
}

/** 試算：輸入歌名，看會送給 YouTube 的查詢（伺服器計算，不打 YouTube、不花配額） */
function TemplateTrial({ instrument, draft, dirty }: { instrument: TemplateInstrument; draft: SearchTemplates; dirty: boolean }) {
  const [input, setInput] = useState('');
  const [result, setResult] = useState<TemplatePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setResult(null), [instrument, draft]);

  async function run() {
    if (!input.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await adminApi.previewSearchTemplate(instrument, input, draft));
    } catch (err) {
      setResult(null);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="adm-templates-trial" aria-label="試算">
      <div className="adm-row">
        <input
          className="adm-input grow"
          value={input}
          placeholder="輸入歌名試算，例如：晴天、Yesterday chords"
          aria-label="試算歌名"
          maxLength={100}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void run();
            }
          }}
        />
        <button type="button" className="adm-btn" onClick={() => void run()} disabled={!input.trim() || busy}>
          試算
        </button>
      </div>
      {result && (
        <div className="adm-small">
          <div>
            送給 YouTube 的查詢：<code data-testid="tpl-preview-query">{result.query}</code>
            {dirty && result.liveQuery !== result.query && (
              <span className="adm-muted">
                （目前生效：<code>{result.liveQuery}</code>）
              </span>
            )}
          </div>
          <div className="adm-muted">
            比對歌名的關鍵詞：{result.terms.length ? result.terms.join('、') : '（無）'} · 使用{result.lang === 'zh' ? '中文' : '其他'}
            輸入的範本{result.isDefault ? ' · 與程式預設相同' : ''}
          </div>
        </div>
      )}
      <ErrorBox>{error}</ErrorBox>
    </section>
  );
}
