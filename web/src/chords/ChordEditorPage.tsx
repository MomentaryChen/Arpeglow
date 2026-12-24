import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { parseChordSheet, sheetChords } from '@arpeglow/midi-core/chordSheet';
import { checkSheet } from '@arpeglow/midi-core/sheetCheck';
import { convertChordsOverLyrics, looksLikeChordsOverLyrics } from '@arpeglow/midi-core/chordsOverLyrics';
import { Link, navigate } from '../router';
import type { SheetInstrument, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import { sheetStore } from './sheetStore';
import { SheetPreview } from './SheetPreview';
import { SheetCheckPanel } from './SheetCheckPanel';
import { editHref, playHref } from './ChordHubPage';
import { exportFileName, IMPORT_ACCEPT, sheetTitle, titleFromFileName, transposeText } from '@arpeglow/midi-core/sheetText';
import './chordLibrary.css';
import { useCloudSynced } from '../sync/status';

const LEAVE_PROMPT = '還沒儲存的修改會不見，確定要離開嗎？';

/** 「和弦在歌詞上一行」的譜：先給使用者看轉換後的樣子，確定才換掉原文 */
interface ConvertOffer {
  original: string;
  converted: string;
}

function currentId(): string | null {
  return new URLSearchParams(location.search).get('id');
}

/** /chords/edit（新增）與 /chords/edit?id=…（編輯） */
export function ChordEditorPage({ profile }: { profile: InstrumentProfile }) {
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
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState<ConvertOffer | null>(null);
  const [shift, setShift] = useState(0);
  /** 上一次一鍵修改或 AI 校正；譜再改過就不能還原 */
  const [fixed, setFixed] = useState<{ before: string; after: string; label: string; ai: boolean } | null>(null);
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
          setTitle(r.title);
          setText(r.text);
          setSaved({ title: r.title, text: r.text });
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
    setStatus(null);
    if (!title.trim()) {
      const t = parseChordSheet(next).meta.title?.trim() || fallbackTitle;
      if (t) setTitle(t);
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
    setStatus(null);
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError('檔案太大了，和弦譜通常只有幾 KB。');
      return;
    }
    if (text.trim() && !confirm('匯入會取代目前的內容，確定嗎？')) return;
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
    setText((t) => transposeText(t, n));
    setShift((s) => (((s + n + 6) % 12) + 12) % 12 - 6);
    setStatus(null);
  }

  function applyFix(next: string, label: string, ai: boolean) {
    setFixed({ before: text, after: next, label, ai });
    setText(next);
    setStatus(null);
  }

  function undoFix() {
    if (!fixed) return;
    setText(fixed.before);
    setFixed(null);
    setStatus(null);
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
      setStatus('已儲存在這台裝置上');
      if (currentId() !== r.id) history.replaceState(null, '', editHref(r.id));
      return r.id;
    } catch (e) {
      console.warn('[chord-sheets] save failed', e);
      setError('存不起來，請再試一次。');
      return null;
    }
  }

  async function saveAndPlay() {
    const savedId = await save();
    if (savedId) navigate(playHref(savedId));
  }

  function cancel() {
    if (dirty && !confirm(LEAVE_PROMPT)) return;
    // 已確定不存：先把 dirty 清掉，避免 beforeunload 還在
    setSaved({ title, text });
    navigate('/chords');
  }

  if (loading) return <p className="empty">讀取和弦譜…</p>;
  if (notFound)
    return (
      <div className="chord-lib">
        <div className="chord-empty">
          <strong>找不到這份和弦譜</strong>
          <p>可能已經刪除了，或是存在別的瀏覽器、別的裝置上。</p>
          <div className="editor-actions center">
            <Link to="/chords" className="btn lg">
              回練習
            </Link>
          </div>
        </div>
      </div>
    );

  const sheet = parseChordSheet(text);
  const canTranspose = !!sheet.meta.key || sheetChords(sheet).length > 0;
  const keyLabel = sheet.meta.key ? `${sheet.meta.key} 調` : check.guess.candidates.length ? `可能是 ${check.guess.candidates.join(' 或 ')} 調` : canTranspose ? '調不確定' : '—';

  return (
    <div className="chord-lib chord-editor">
      <header className="chord-lib-head">
        <p className="chord-crumb">
          <Link to="/chords">練習</Link> / {id ? '編輯和弦譜' : '新增和弦譜'}
        </p>
        <h1>{id ? '編輯和弦譜' : '新增和弦譜'}</h1>
        <p className="chord-notice" role="note">
          只貼上你有權使用的和弦譜。
          {synced ? '和弦譜存在這台裝置上，並私人同步到你的帳號，只有你看得到。' : '和弦譜只存在這台裝置上，不會上傳。'}
        </p>
      </header>

      {store && !store.persistent && (
        <p className="chord-note warn" role="note">
          這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見。
        </p>
      )}

      <div className="editor-grid">
        <div className="editor-pane">
          <label className="cl-field">
            <span>歌名</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：小星星"
              maxLength={120}
            />
          </label>

          <label className="cl-field">
            <span>和弦譜</span>
            <textarea
              ref={sheetInput}
              value={text}
              onChange={onTextChange}
              onPaste={() => (pasted.current = true)}
              spellCheck={false}
              rows={16}
              placeholder={'[C]一閃一閃[F]亮晶[C]晶\n| C | F G | C |'}
              aria-describedby="sheet-help"
            />
          </label>

          {activeOffer && (
            <div className="convert-offer" role="status" data-testid="convert-offer">
              <p>
                <strong>這份譜的和弦是網路上常見的寫法（寫在歌詞上一行，或沒有加方括號）。</strong>
                要轉換成和弦譜格式嗎？右邊預覽顯示的是轉換後的樣子。
              </p>
              <div className="editor-actions">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setText(activeOffer.converted);
                    setOffer(null);
                  }}
                >
                  轉換成和弦譜格式
                </button>
                <button type="button" className="btn" onClick={() => setOffer(null)}>
                  保持原樣
                </button>
              </div>
            </div>
          )}

          <div className="editor-tools" role="group" aria-label="移調與檔案">
            <div className="transpose" role="group" aria-label="移調">
              <button type="button" className="btn" onClick={() => transpose(-1)} disabled={!canTranspose}>
                降半音
              </button>
              <span className="transpose-key" aria-live="polite">
                {keyLabel}
                {shift !== 0 && <small>（{shift > 0 ? `+${shift}` : shift}）</small>}
              </span>
              <button type="button" className="btn" onClick={() => transpose(1)} disabled={!canTranspose}>
                升半音
              </button>
            </div>
            <div className="file-tools">
              <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
                匯入檔案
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
                匯出 .txt
              </button>
            </div>
          </div>

          <details className="sheet-help" id="sheet-help">
            <summary>和弦譜怎麼寫？</summary>
            <dl>
              <dt>
                <code>[C]一閃一閃[F]亮晶晶</code>
              </dt>
              <dd>和弦放在方括號裡，寫在它開始的那個字前面。</dd>
              <dt>
                <code>鐘聲響起[C][G/B]</code>
              </dt>
              <dd>
                兩個和弦緊貼在一起（中間沒有字也沒有空白）＝同一小節，各彈一半；要各彈一整個就在中間加空白：<code>[C] [G/B]</code>。
              </dd>
              <dt>
                <code>| C | F G | C |</code>
              </dt>
              <dd>小節行：以 | 開頭，| 分小節；一小節兩個和弦就各彈一半，空小節＝延續前一個和弦。</dd>
              <dt>
                <code>{'{title: 小星星}'}</code> <code>{'{key: C}'}</code> <code>{'{capo: 2}'}</code>{' '}
                <code>{'{tempo: 90}'}</code> <code>{'{time: 3/4}'}</code>
              </dt>
              <dd>歌名、調、移調夾、速度（每分鐘幾拍）、拍號，放在任一行都可以。</dd>
              <dt>
                <code>{'{beats: 2}'}</code>
              </dt>
              <dd>
                歌詞行每個和弦幾拍（沒寫就是一小節）。寫在第一個和弦之前是整首的預設；寫在中間就從那一行起改，例如主歌前寫{' '}
                <code>{'{beats: 2}'}</code>、副歌前寫 <code>{'{beats: 4}'}</code>。小節行照小節線，不受影響。
              </dd>
              <dt>
                <code>但偏[C:2]偏 雨漸[D:2]漸</code>
              </dt>
              <dd>只改這一個和弦的拍數，寫在和弦後面、用冒號隔開。同一行的和弦長短不一樣時用。</dd>
              <dt>
                <code>主歌:</code> <code>副歌：</code> <code>[Chorus]</code> <code>{'{verse}'}</code>
              </dt>
              <dd>段落標籤，單獨一行。</dd>
              <dt>
                <code># 輕一點</code>
              </dt>
              <dd>註解，不影響和弦。</dd>
            </dl>
            <p>
              從網路上複製的譜，和弦寫在歌詞上一行（也可以是小寫的 <code>am em</code>、全形的 <code>Ａｍ</code>），
              或直接寫在歌詞中間、沒有方括號（<code>C 晚風吹過 G 小小的窗</code>，至少兩行），貼上後可以一鍵轉換；
              <code>【主歌】</code>、<code>Verse 1</code> 這種段落名稱、<code>Capo 2</code>、<code>拍號：3/4</code>、
              <code>BPM 72</code> 這種說明也會一起轉。
            </p>
          </details>
        </div>

        <div className="preview-pane" aria-label="預覽">
          <h2 className="pane-title">預覽</h2>
          <SheetPreview
            text={activeOffer ? activeOffer.converted : text}
            label={activeOffer ? '轉換後的樣子（還沒套用）' : undefined}
            listInvalid={!!activeOffer}
          />
          {!activeOffer && text.trim() && (
            <SheetCheckPanel
              text={text}
              check={check}
              instrument={instrument}
              undo={fixed && fixed.after === text ? { label: fixed.label, ai: fixed.ai, onUndo: undoFix } : null}
              onChange={applyFix}
              onLocate={locate}
            />
          )}
        </div>
      </div>

      {error && <p className="chord-note warn">{error}</p>}

      <div className="editor-bar">
        <span className="editor-status" role="status">
          {status ?? (dirty ? '有還沒儲存的修改' : '')}
        </span>
        <div className="editor-actions">
          <button type="button" className="btn lg" onClick={cancel}>
            取消
          </button>
          <button type="button" className="btn lg" onClick={() => void save()} disabled={!store || !text.trim()}>
            儲存
          </button>
          <button type="button" className="btn primary lg" onClick={saveAndPlay} disabled={!store || !text.trim()}>
            儲存並練習
          </button>
        </div>
      </div>
    </div>
  );
}
