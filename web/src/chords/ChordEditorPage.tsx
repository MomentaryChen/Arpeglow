import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { parseChordSheet, sheetChords } from '@arpeglow/midi-core/chordSheet';
import { checkSheet } from '@arpeglow/midi-core/sheetCheck';
import { convertChordsOverLyrics, looksLikeChordsOverLyrics } from '@arpeglow/midi-core/chordsOverLyrics';
import { Link, navigate } from '../router';
import type { SheetInstrument, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import { sheetStore } from './sheetStore';
import { SheetPreview } from './SheetPreview';
import { SheetCheckPanel, type SheetChange } from './SheetCheckPanel';
import { editHref, playHref } from './ChordHubPage';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { exportFileName, IMPORT_ACCEPT, sheetTitle, titleFromFileName, transposeText } from '@arpeglow/midi-core/sheetText';
import './chordLibrary.css';
import { useCloudSynced } from '../sync/status';
import { rich, useMessages } from '../i18n';
import { chordEditorMessages } from './chordEditor.messages';

/** 「和弦在歌詞上一行」的譜：先給使用者看轉換後的樣子，確定才換掉原文 */
interface ConvertOffer {
  original: string;
  converted: string;
}

const code = (text: string) => <code>{text}</code>;

function currentId(): string | null {
  return new URLSearchParams(location.search).get('id');
}

/** /chords/edit（新增）與 /chords/edit?id=…（編輯） */
export function ChordEditorPage({ profile }: { profile: InstrumentProfile }) {
  const t = useMessages(chordEditorMessages);
  const synced = useCloudSynced();
  const instrument: SheetInstrument | undefined =
    profile.id === 'guitar' || profile.id === 'ukulele' ? profile.id : undefined;
  const [store, setStore] = useState<SheetStore | null>(null);
  const [id, setId] = useState<string | null>(currentId);
  const [loading, setLoading] = useState(!!id);
  const [notFound, setNotFound] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  /** 最後一次存檔（或讀進來）時的內容，用來判斷有沒有改過 */
  const [saved, setSaved] = useState({ title: '', text: '' });
  /** 剛存好；內容再改就不顯示 */
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<'tooLarge' | 'saveFailed' | null>(null);
  const [offer, setOffer] = useState<ConvertOffer | null>(null);
  const [shift, setShift] = useState(0);
  /** 上一次一鍵修改或 AI 校正；譜再改過就不能還原 */
  const [fixed, setFixed] = useState<{ before: string; after: string; change: SheetChange } | null>(null);
  const pasted = useRef(false);
  const sheetInput = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const dirty = title !== saved.title || text !== saved.text;
  const activeOffer = offer && offer.original === text ? offer : null;
  const check = useMemo(() => checkSheet(text), [text]);

  useEffect(() => {
    let alive = true;
    sheetStore().then(async (s) => {
      if (!alive) return;
      setStore(s);
      const want = currentId();
      if (!want) return;
      try {
        const r = await s.get(want);
        if (!alive) return;
        if (!r) setNotFound(true);
        else {
          const shown = r.title && sheetName(r.title);
          setTitle(shown);
          setText(r.text);
          setSaved({ title: shown, text: r.text });
        }
      } catch (e) {
        console.warn('[chord-sheets] load failed', e);
        if (alive) setNotFound(true);
      } finally {
        if (alive) setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // 有沒存的修改時，關分頁或重新整理先問一下（站內的導覽列連結擋不住，只擋「取消」按鈕）
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    addEventListener('beforeunload', onBeforeUnload);
    return () => removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  /** 新的內容進來（貼上、匯入）：補上標題，看起來是「和弦在上一行」就提議轉換 */
  function takeIncoming(next: string, fallbackTitle?: string) {
    setText(next);
    setJustSaved(false);
    if (!title.trim()) {
      const found = parseChordSheet(next).meta.title?.trim() || fallbackTitle;
      if (found) setTitle(found);
    }
    setOffer(looksLikeChordsOverLyrics(next) ? { original: next, converted: convertChordsOverLyrics(next) } : null);
  }

  function onTextChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const next = e.target.value;
    if (pasted.current) {
      pasted.current = false;
      takeIncoming(next);
      return;
    }
    setText(next);
    setJustSaved(false);
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError('tooLarge');
      return;
    }
    if (text.trim() && !confirm(t.replaceConfirm)) return;
    setError(null);
    takeIncoming(await file.text(), titleFromFileName(file.name));
  }

  function onExport() {
    const blob = new Blob([text.endsWith('\n') ? text : `${text}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(sheetTitle(title, text));
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function transpose(n: number) {
    setText((s) => transposeText(s, n));
    setShift((s) => (((s + n + 6) % 12) + 12) % 12 - 6);
    setJustSaved(false);
  }

  function applyFix(next: string, change: SheetChange) {
    setFixed({ before: text, after: next, change });
    setText(next);
    setJustSaved(false);
  }

  function undoFix() {
    if (!fixed) return;
    setText(fixed.before);
    setFixed(null);
    setJustSaved(false);
  }

  /** 選取編輯框裡的一段。textarea 把 CRLF 當一個字，位置要換算 */
  function locate(start: number, end: number) {
    const el = sheetInput.current;
    if (!el) return;
    const at = (i: number) => text.slice(0, i).replace(/\r\n/g, '\n').length;
    el.focus({ preventScroll: true });
    el.setSelectionRange(at(start), at(end));
    const lines = el.value.split('\n').length;
    el.scrollTop = (el.value.slice(0, at(start)).split('\n').length / lines) * el.scrollHeight - el.clientHeight / 2;
    el.scrollIntoView({ block: 'center' });
  }

  async function save(): Promise<string | null> {
    if (!store || !text.trim()) return null;
    try {
      const finalTitle = sheetTitle(title, text);
      const r = await store.save({ id: id ?? undefined, title: finalTitle, text, instrument });
      setId(r.id);
      setTitle(r.title);
      setSaved({ title: r.title, text: r.text });
      setError(null);
      setJustSaved(true);
      if (currentId() !== r.id) history.replaceState(null, '', editHref(r.id));
      return r.id;
    } catch (e) {
      console.warn('[chord-sheets] save failed', e);
      setError('saveFailed');
      return null;
    }
  }

  async function saveAndPlay() {
    const savedId = await save();
    if (savedId) navigate(playHref(savedId));
  }

  function cancel() {
    if (dirty && !confirm(t.leaveConfirm)) return;
    // 已確定不存：先把 dirty 清掉，避免 beforeunload 還在
    setSaved({ title, text });
    navigate('/chords');
  }

  if (loading) return <p className="empty">{t.loading}</p>;
  if (notFound)
    return (
      <div className="chord-lib">
        <div className="chord-empty">
          <strong>{t.notFound}</strong>
          <p>{t.notFoundHint}</p>
          <div className="editor-actions center">
            <Link to="/chords" className="btn lg">
              {t.backToPractice}
            </Link>
          </div>
        </div>
      </div>
    );

  const sheet = parseChordSheet(text);
  const canTranspose = !!sheet.meta.key || sheetChords(sheet).length > 0;
  const heading = id ? t.editSheet : t.newSheet;
  const keyLabel = sheet.meta.key ? t.keyOf(sheet.meta.key) : check.guess.candidates.length ? t.keyMaybe(check.guess.candidates) : canTranspose ? t.keyUnknown : '—';

  return (
    <div className="chord-lib chord-editor">
      <header className="chord-lib-head">
        <p className="chord-crumb">
          <Link to="/chords">{t.practice}</Link> / {heading}
        </p>
        <h1>{heading}</h1>
        <p className="chord-notice" role="note">
          {t.notice(synced)}
        </p>
      </header>

      {store && !store.persistent && (
        <p className="chord-note warn" role="note">
          {t.notPersistent}
        </p>
      )}

      <div className="editor-grid">
        <div className="editor-pane">
          <label className="cl-field">
            <span>{t.songTitle}</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.songTitleExample}
              maxLength={120}
            />
          </label>

          <label className="cl-field">
            <span>{t.sheet}</span>
            <textarea
              ref={sheetInput}
              value={text}
              onChange={onTextChange}
              onPaste={() => (pasted.current = true)}
              spellCheck={false}
              rows={16}
              placeholder={t.sheetExample}
              aria-describedby="sheet-help"
            />
          </label>

          {activeOffer && (
            <div className="convert-offer" role="status" data-testid="convert-offer">
              <p>{rich(t.convertOffer((text) => <strong>{text}</strong>))}</p>
              <div className="editor-actions">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setText(activeOffer.converted);
                    setOffer(null);
                  }}
                >
                  {t.convert}
                </button>
                <button type="button" className="btn" onClick={() => setOffer(null)}>
                  {t.keepOriginal}
                </button>
              </div>
            </div>
          )}

          <div className="editor-tools" role="group" aria-label={t.tools}>
            <div className="transpose" role="group" aria-label={t.transpose}>
              <button type="button" className="btn" onClick={() => transpose(-1)} disabled={!canTranspose}>
                {t.semitoneDown}
              </button>
              <span className="transpose-key" aria-live="polite">
                {keyLabel}
                {shift !== 0 && <small>{t.shifted(shift)}</small>}
              </span>
              <button type="button" className="btn" onClick={() => transpose(1)} disabled={!canTranspose}>
                {t.semitoneUp}
              </button>
            </div>
            <div className="file-tools">
              <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
                {t.importFile}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={IMPORT_ACCEPT}
                onChange={onImport}
                hidden
                data-testid="import-input"
              />
              <button type="button" className="btn" onClick={onExport} disabled={!text.trim()}>
                {t.exportFile}
              </button>
            </div>
          </div>

          <details className="sheet-help" id="sheet-help">
            <summary>{t.help.title}</summary>
            <dl>
              <dt>{code(t.help.inlineExample)}</dt>
              <dd>{t.help.inline}</dd>
              <dt>{code(t.help.sharedExample)}</dt>
              <dd>{rich(t.help.shared(code))}</dd>
              <dt>{code('| C | F G | C |')}</dt>
              <dd>{t.help.bars}</dd>
              <dt>
                {code(t.help.titleExample)} {code('{key: C}')} {code('{capo: 2}')} {code('{tempo: 90}')} {code('{time: 3/4}')}
              </dt>
              <dd>{t.help.info}</dd>
              <dt>{code('{beats: 2}')}</dt>
              <dd>{rich(t.help.beats(code))}</dd>
              <dt>{code(t.help.chordBeatsExample)}</dt>
              <dd>{t.help.chordBeats}</dd>
              <dt>
                {code(t.help.verseExample)} {code(t.help.chorusExample)} {code('[Chorus]')} {code('{verse}')}
              </dt>
              <dd>{t.help.sections}</dd>
              <dt>{code(t.help.commentExample)}</dt>
              <dd>{t.help.comments}</dd>
            </dl>
            <p>{rich(t.help.convert(code))}</p>
          </details>
        </div>

        <div className="preview-pane" aria-label={t.preview}>
          <h2 className="pane-title">{t.preview}</h2>
          <SheetPreview
            text={activeOffer ? activeOffer.converted : text}
            label={activeOffer ? t.previewConverted : undefined}
            listInvalid={!!activeOffer}
          />
          {!activeOffer && text.trim() && (
            <SheetCheckPanel
              text={text}
              check={check}
              instrument={instrument}
              undo={fixed && fixed.after === text ? { change: fixed.change, onUndo: undoFix } : null}
              onChange={applyFix}
              onLocate={locate}
            />
          )}
        </div>
      </div>

      {error && <p className="chord-note warn">{t.errors[error]}</p>}

      <div className="editor-bar">
        <span className="editor-status" role="status">
          {justSaved ? t.saved : dirty ? t.unsaved : ''}
        </span>
        <div className="editor-actions">
          <button type="button" className="btn lg" onClick={cancel}>
            {t.cancel}
          </button>
          <button type="button" className="btn lg" onClick={() => void save()} disabled={!store || !text.trim()}>
            {t.save}
          </button>
          <button type="button" className="btn primary lg" onClick={saveAndPlay} disabled={!store || !text.trim()}>
            {t.saveAndPlay}
          </button>
        </div>
      </div>
    </div>
  );
}
