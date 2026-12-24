import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMessages } from '../i18n';
import { adminMessages } from './messages';
import { adminApi } from './api';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { rich } from '../i18n';
import { formatList } from '../format';
import type { SearchTemplates, SettingItem, TemplateInstrument, TemplateLang, TemplatePreview } from './types';
import { ErrorBox, fmtTime, textOf, useConfirm } from './ui';

/**
 * 搜尋查詢範本（settings 的 searchTemplates）：各樂器、各語言要補在歌名後面的字與別名，
 * 以及比對歌名時忽略的字。管理者只填一般文字，regex 由伺服器產生（server/src/searchTemplates.ts）。
 */

const INSTRUMENTS: TemplateInstrument[] = ['piano', 'guitar', 'ukulele'];
const LANGS: TemplateLang[] = ['zh', 'en'];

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
  const t = useMessages(adminMessages);
  const confirm = useConfirm();
  const value = item.value as unknown as SearchTemplates;
  const defaults = item.default as unknown as SearchTemplates;
  const [draft, setDraft] = useState<Draft>(() => toDraft(value));
  const [inst, setInst] = useState<TemplateInstrument>('guitar');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => setDraft(toDraft(value)), [value]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(timer);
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
      title: t.tplSaveTitle,
      message: t.tplSaveConfirm,
      confirmLabel: t.save,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.updateSetting(item.key, next));
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function resetAll() {
    const ok = await confirm({
      title: t.tplReset,
      message: t.tplResetConfirm,
      confirmLabel: t.tplReset,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.resetSetting(item.key));
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="adm-panel adm-setting adm-templates" onSubmit={save} aria-label={t.settings.searchTemplates.label}>
      <div className="adm-setting-head">
        <span className="adm-setting-label">{t.settings.searchTemplates.label}</span>
        <span className={`adm-tag src-${item.source}`}>{textOf(t.sources, item.source)}</span>
        <code className="adm-muted adm-small">{item.key}</code>
      </div>
      <p className="adm-muted adm-small adm-tight">{t.tplHelp}</p>

      <div className="adm-row" role="tablist" aria-label={t.tplInstrument}>
        {INSTRUMENTS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={inst === id}
            className={`adm-btn small${inst === id ? ' primary' : ''}`}
            onClick={() => setInst(id)}
          >
            {instrumentName(id)}
            {instDirty(id) ? ' •' : ''}
          </button>
        ))}
      </div>

      <div className="adm-grid2">
        {LANGS.map((lang) => (
          <fieldset key={lang} className="adm-templates-lang">
            <legend className="adm-small">
              {t.tplWords(t.tplLangs[lang].label)}
              <span className="adm-muted"> · {t.tplLangs[lang].hint}</span>
            </legend>
            {cur.append[lang].map((w, i) => (
              <div key={i} className="adm-row adm-templates-word">
                <input
                  className="adm-input"
                  value={w.word}
                  placeholder={t.tplWord}
                  aria-label={t.tplWordLabel(t.tplLangs[lang].label, i + 1)}
                  maxLength={30}
                  onChange={(e) => setWords(lang, (ws) => ws.map((x, j) => (j === i ? { ...x, word: e.target.value } : x)))}
                />
                <input
                  className="adm-input grow"
                  value={w.aliases}
                  placeholder={t.tplAliases}
                  aria-label={t.tplAliasesLabel(t.tplLangs[lang].label, i + 1)}
                  onChange={(e) => setWords(lang, (ws) => ws.map((x, j) => (j === i ? { ...x, aliases: e.target.value } : x)))}
                />
                <button
                  type="button"
                  className="adm-btn small"
                  title={t.tplMoveUp}
                  aria-label={t.tplMoveUp}
                  disabled={i === 0}
                  onClick={() => setWords(lang, (ws) => ws.map((x, j) => (j === i - 1 ? ws[i] : j === i ? ws[i - 1] : x)))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="adm-btn small"
                  title={t.tplMoveDown}
                  aria-label={t.tplMoveDown}
                  disabled={i === cur.append[lang].length - 1}
                  onClick={() => setWords(lang, (ws) => ws.map((x, j) => (j === i + 1 ? ws[i] : j === i ? ws[i + 1] : x)))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="adm-btn small danger"
                  aria-label={t.delete}
                  onClick={() => setWords(lang, (ws) => ws.filter((_, j) => j !== i))}
                >
                  {t.delete}
                </button>
              </div>
            ))}
            {cur.append[lang].length < 6 && (
              <button type="button" className="adm-btn small" onClick={() => setWords(lang, (ws) => [...ws, { word: '', aliases: '' }])}>
                {t.tplAddWord}
              </button>
            )}
          </fieldset>
        ))}
      </div>

      <label className="adm-small" htmlFor="tpl-ignore">
        {t.tplIgnore}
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
          {busy ? t.saving : saved ? t.saved : t.save}
        </button>
        {dirty && (
          <button type="button" className="adm-btn" onClick={() => setDraft(toDraft(value))} disabled={busy}>
            {t.tplDiscard}
          </button>
        )}
        {!instIsDefault && (
          <button
            type="button"
            className="adm-btn"
            onClick={() => setDraft((d) => ({ ...d, [inst]: toDraft(defaults)[inst] }))}
            disabled={busy}
          >
            {t.tplInstrumentDefault}
          </button>
        )}
        {item.source === 'db' && (
          <button type="button" className="adm-btn" onClick={resetAll} disabled={busy}>
            {t.tplReset}
          </button>
        )}
      </div>
      {item.source === 'db' && item.updatedAt && (
        <div className="adm-small adm-muted">{t.changedBy(item.updatedBy ?? '?', fmtTime(item.updatedAt))}</div>
      )}
      <ErrorBox error={error} />

      <TemplateTrial instrument={inst} draft={next} dirty={dirty} />
    </form>
  );
}

/** 試算：輸入歌名，看會送給 YouTube 的查詢（伺服器計算，不打 YouTube、不花配額） */
function TemplateTrial({ instrument, draft, dirty }: { instrument: TemplateInstrument; draft: SearchTemplates; dirty: boolean }) {
  const t = useMessages(adminMessages);
  const [input, setInput] = useState('');
  const [result, setResult] = useState<TemplatePreview | null>(null);
  const [error, setError] = useState<unknown>(null);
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
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="adm-templates-trial" aria-label={t.tplTrial}>
      <div className="adm-row">
        <input
          className="adm-input grow"
          value={input}
          placeholder={t.tplTrialExample}
          aria-label={t.tplTrialInput}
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
          {t.tplTrial}
        </button>
      </div>
      {result && (
        <div className="adm-small">
          <div>
            {rich(t.tplQuery(<code data-testid="tpl-preview-query">{result.query}</code>))}
            {dirty && result.liveQuery !== result.query && (
              <span className="adm-muted">{rich(t.tplLiveQuery(<code>{result.liveQuery}</code>))}</span>
            )}
          </div>
          <div className="adm-muted">{t.tplTerms(formatList(result.terms), result.lang === 'zh', result.isDefault)}</div>
        </div>
      )}
      <ErrorBox error={error} />
    </section>
  );
}
