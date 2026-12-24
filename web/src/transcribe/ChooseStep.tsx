import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ConsentTerms } from '../components/ConsentTerms';
import { Icon } from '../components/Icon';
import { rich, useMessages } from '../i18n';
import { Link, navigate } from '../router';
import { MAX_DURATION_SEC } from './engine';
import { SourcePicker } from './SourcePicker';
import type { SourceInstrument } from './sourcePresets';
import type { StringKind } from './stringTranscribe';
import { transcribePageMessages } from './transcribePage.messages';
import { parseYouTubeInput, ytTranscribeHref, type YtTranscribeTarget } from './ytLink';

interface Props {
  stringKind: StringKind | null;
  /** 上一個結果還在：放在最上面，可以回去看 */
  kept: { name: string; info: string; open: () => void } | null;
  /** 錄影片聲音的卡片，或開影片前的同意 */
  youtube: ReactNode;
  /** 正在轉（或剛剛轉失敗）的檔名 */
  fileName: string | null;
  working: { label: string; progress: number | null } | null;
  /** 轉譜中要提醒的事（錄音到上限） */
  notice: string | null;
  error: string | null;
  backend: string | null;
  source: SourceInstrument;
  onSource: (s: SourceInstrument) => void;
  onFile: (f: File) => void;
  onCancel: () => void;
  example: { title: string; seconds: number; label: string; start: () => void };
}

/** 步驟 1「選音檔」：選檔、範例、影片裡的樂器、YouTube；轉譜的進度也在這裡 */
export function ChooseStep({ stringKind, kept, youtube, fileName, working, notice, error, backend, source, onSource, onFile, onCancel, example }: Props) {
  const t = useMessages(transcribePageMessages);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const busy = !!working;

  // 錄完影片聲音開始轉時，進度可能在畫面外
  useEffect(() => {
    if (busy) progressRef.current?.scrollIntoView({ block: 'nearest' });
  }, [busy]);

  function drop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  }

  return (
    <div className={`tx-choose${busy ? ' is-busy' : ''}`}>
      {kept && (
        <section className="pf-sheet tx-kept" aria-label={t.kept}>
          <p>
            <strong>{kept.name}</strong>
            <span>{t.keptInfo(kept.info)}</span>
          </p>
          <button type="button" className="pf-btn pf-main" onClick={kept.open}>
            {t.keptOpen}
          </button>
        </section>
      )}

      {youtube}

      <section className="pf-sheet tx-file" aria-label={t.fileSection}>
        <div
          className={`dropzone${dragging ? ' over' : ''}${busy ? ' busy' : ''}${fileName ? ' has-file' : ''}`}
          onDragOver={(e) => (e.preventDefault(), setDragging(true))}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          onClick={() => !busy && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-disabled={busy}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && (e.preventDefault(), inputRef.current?.click())}
        >
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = ''; // 同一個檔案可以再選一次
              if (f) onFile(f);
            }}
          />
          {fileName ? (
            <div>
              <div className="main">
                <Icon name="score" size={18} /> {fileName}
              </div>
              {!busy && <div className="tx-hint">{t.fileChange}</div>}
            </div>
          ) : (
            <div>
              <div className="big" aria-hidden>
                <Icon name="headphones" size={36} />
              </div>
              <div className="main">{rich(t.fileDrop((text) => <u>{text}</u>))}</div>
              <div className="tx-hint">{t.fileFormats(MAX_DURATION_SEC / 60)}</div>
            </div>
          )}
        </div>

        {working && (
          <div className="progress-row" role="status" ref={progressRef}>
            <span>{working.label}</span>
            <div className="progress">
              <div
                className={working.progress === null ? 'indeterminate' : ''}
                style={working.progress === null ? undefined : { width: `${Math.round(working.progress * 100)}%` }}
              />
            </div>
            <span className="tx-hint">{working.progress === null ? '' : `${Math.round(working.progress * 100)}%`}</span>
            <button type="button" className="pf-btn" onClick={onCancel}>
              {t.cancel}
            </button>
          </div>
        )}
        {notice && <div className="warn">{notice}</div>}
        {error && (
          <div className="error" role="alert">
            <Icon name="warn" size={18} /> {error}
          </div>
        )}
        {backend && backend !== 'webgl' && (
          <div className="warn">{t.noGpu(backend)}</div>
        )}

        <div className="tx-file-side">
          {!fileName && !busy && (
            <div className="tx-example">
              <button type="button" className="pf-btn" onClick={example.start}>
                <Icon name="play" /> {t.exampleTry}
              </button>
              <span className="tx-hint">{t.exampleInfo(example.seconds, example.title, example.label)}</span>
            </div>
          )}
          <SourcePicker source={source} stringKind={stringKind} onChange={onSource} disabled={busy} />
        </div>
      </section>

      {/* 吉他、烏克麗麗模式沒有找 MIDI 的搜尋：貼上影片網址，開同一個錄影片聲音的卡片 */}
      {stringKind && !youtube && <YouTubeLinkForm />}

      <section className="pf-sheet tx-legal" aria-label={t.legalSection}>
        <p className="tx-privacy">
          <Icon name="lock" size={18} /> {t.privacy}
        </p>
        <p>
          <Icon name="scales" size={18} /> {rich(t.copyright((text) => <Link to="/terms">{text}</Link>))}
        </p>
        {stringKind ? (
          <p className="cross">{rich(t.haveTab((text) => <Link to="/tab">{text}</Link>))}</p>
        ) : (
          <p className="cross">{rich(t.haveMidi((text) => <Link to="/midi">{text}</Link>))}</p>
        )}
        <p className="credits">
          {rich(
            t.credits((text) => (
              <a href="https://github.com/spotify/basic-pitch-ts" target="_blank" rel="noreferrer">
                {text}
              </a>
            )),
          )}
        </p>
      </section>
    </div>
  );
}

/** 還沒同意就開了 /transcribe?yt=：先同意才嵌入影片（同意前不載入 YouTube 的任何東西） */
export function YtConsent({ target, onAgree }: { target: YtTranscribeTarget; onAgree: () => void }) {
  const t = useMessages(transcribePageMessages);
  // 取消：拿掉 ?yt=，留在轉譜頁（navigate 只比路徑，同一頁換查詢字串要自己通知）
  const cancel = () => {
    history.pushState(null, '', '/transcribe');
    dispatchEvent(new PopStateEvent('popstate'));
  };
  return (
    <section className="pf-sheet tx-card yt-consent" role="region" aria-label={t.consentSection}>
      <h2>{t.consentTitle}</h2>
      <p>{rich(t.consentOpening((text) => <strong>{text}</strong>, target.title, target.videoId))}</p>
      <p>{t.consentBody}</p>
      <ConsentTerms />
      <div className="yt-consent-actions">
        <button type="button" className="pf-btn" onClick={cancel}>
          {t.cancel}
        </button>
        <button type="button" className="pf-btn pf-main" onClick={onAgree}>
          {t.consentAgree}
        </button>
      </div>
    </section>
  );
}

/** 吉他、烏克麗麗模式：貼上 YouTube 影片網址，開「錄下影片的聲音」卡片（/transcribe?yt=<影片 ID>） */
function YouTubeLinkForm() {
  const t = useMessages(transcribePageMessages);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="pf-sheet tx-card yt-link-form"
      aria-label={t.linkForm}
      // 沒寫 https:// 的網址（youtu.be/…）、只有影片 ID 也要收：不用瀏覽器的網址格式檢查
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const id = parseYouTubeInput(value);
        setInvalid(!id);
        if (id) navigate(ytTranscribeHref(id, ''));
      }}
    >
      <label htmlFor="yt-link-input">
        {t.linkLabel} <span className="badge-beta">{t.beta}</span>
      </label>
      <div className="yt-link-row">
        <input
          id="yt-link-input"
          type="url"
          inputMode="url"
          placeholder={t.linkPlaceholder}
          value={value}
          onChange={(e) => (setValue(e.target.value), setInvalid(false))}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'yt-link-error' : undefined}
        />
        <button type="submit" className="pf-btn" disabled={!value.trim()}>
          {t.linkOpen}
        </button>
      </div>
      {invalid && (
        <div id="yt-link-error" className="tx-hint" role="alert">
          <Icon name="warn" size={16} /> {t.linkInvalid}
        </div>
      )}
      <div className="tx-hint">{t.linkHint}</div>
    </form>
  );
}
