import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ConsentTerms } from '../components/ConsentTerms';
import { Icon } from '../components/Icon';
import { Link, navigate } from '../router';
import { MAX_DURATION_SEC } from './engine';
import { SourcePicker } from './SourcePicker';
import type { SourceInstrument } from './sourcePresets';
import type { StringKind } from './stringTranscribe';
import { parseYouTubeInput, ytTranscribeHref, type YtTranscribeTarget } from './ytLink';

export const STRING_NAMES = { guitar: '吉他', ukulele: '烏克麗麗' } as const;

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
        <section className="pf-sheet tx-kept" aria-label="上一個結果">
          <p>
            <strong>{kept.name}</strong>
            <span>{kept.info}，選新的音檔之前都還在</span>
          </p>
          <button type="button" className="pf-btn pf-main" onClick={kept.open}>
            回到結果
          </button>
        </section>
      )}

      {youtube}

      <section className="pf-sheet tx-file" aria-label="選擇音檔">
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
              {!busy && <div className="tx-hint">點這裡或拖曳換一個檔案</div>}
            </div>
          ) : (
            <div>
              <div className="big" aria-hidden>
                <Icon name="headphones" size={36} />
              </div>
              <div className="main">
                拖曳音檔到這裡，或<u>點此選擇檔案</u>
              </div>
              <div className="tx-hint">支援 mp3 / wav / m4a / ogg / flac，最長 {MAX_DURATION_SEC / 60} 分鐘</div>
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
              取消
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
          <div className="warn">這個瀏覽器無法使用 GPU 加速（目前用 {backend}），轉譜會很慢。建議改用桌機版 Chrome、Edge 或 Firefox。</div>
        )}

        <div className="tx-file-side">
          {!fileName && !busy && (
            <div className="tx-example">
              <button type="button" className="pf-btn" onClick={example.start}>
                <Icon name="play" /> 用範例試試
              </button>
              <span className="tx-hint">
                {example.seconds} 秒的〈{example.title}〉，由本站的{example.label}音色合成
              </span>
            </div>
          )}
          <SourcePicker source={source} stringKind={stringKind} onChange={onSource} disabled={busy} />
        </div>
      </section>

      {/* 吉他、烏克麗麗模式沒有找 MIDI 的搜尋：貼上影片網址，開同一個錄影片聲音的卡片 */}
      {stringKind && !youtube && <YouTubeLinkForm />}

      <section className="pf-sheet tx-legal" aria-label="使用說明">
        <p className="tx-privacy">
          <Icon name="lock" size={18} /> 轉譜在你的電腦上完成，檔案不會上傳到伺服器
        </p>
        <p>
          <Icon name="scales" size={18} /> 轉出的 MIDI 會重現原曲的旋律與和聲。如果原曲受著作權保護，轉出的 MIDI 請只用於個人練習，不要公開分享、上傳或販售。詳見
          <Link to="/terms">服務條款</Link>。
        </p>
        {stringKind ? (
          <p className="cross">
            已經有 TAB 或 MIDI 檔？到 <Link to="/tab">TAB 指彈</Link> 直接開。
          </p>
        ) : (
          <p className="cross">
            已經有 MIDI 檔？到 <Link to="/midi">練習</Link> 直接聽。
          </p>
        )}
        <p className="credits">
          轉譜模型：
          <a href="https://github.com/spotify/basic-pitch-ts" target="_blank" rel="noreferrer">
            Spotify Basic Pitch
          </a>
          （Apache-2.0）；鋼琴音色：Salamander Grand Piano（Alexander Holm，CC BY 3.0）。轉出的 MIDI 是聽寫草稿，通常還需要整理。請只轉換你有權使用的音訊。
        </p>
      </section>
    </div>
  );
}

/** 還沒同意就開了 /transcribe?yt=：先同意才嵌入影片（同意前不載入 YouTube 的任何東西） */
export function YtConsent({ target, onAgree }: { target: YtTranscribeTarget; onAgree: () => void }) {
  // 取消：拿掉 ?yt=，留在轉譜頁（navigate 只比路徑，同一頁換查詢字串要自己通知）
  const cancel = () => {
    history.pushState(null, '', '/transcribe');
    dispatchEvent(new PopStateEvent('popstate'));
  };
  return (
    <section className="pf-sheet tx-card yt-consent" role="region" aria-label="使用前請先同意">
      <h2>開啟影片前，請先同意</h2>
      <p>
        即將開啟：<strong>{target.title || `YouTube 影片（${target.videoId}）`}</strong>
      </p>
      <p>這一頁會用 YouTube API 服務嵌入播放影片，再錄下聲音轉譜。開始使用前，請閱讀並同意：</p>
      <ConsentTerms />
      <div className="yt-consent-actions">
        <button type="button" className="pf-btn" onClick={cancel}>
          取消
        </button>
        <button type="button" className="pf-btn pf-main" onClick={onAgree}>
          我同意，開啟影片
        </button>
      </div>
    </section>
  );
}

/** 吉他、烏克麗麗模式：貼上 YouTube 影片網址，開「錄下影片的聲音」卡片（/transcribe?yt=<影片 ID>） */
function YouTubeLinkForm() {
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="pf-sheet tx-card yt-link-form"
      aria-label="從 YouTube 影片轉譜"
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
        或錄下 YouTube 影片的聲音轉譜 <span className="badge-beta">Beta</span>
      </label>
      <div className="yt-link-row">
        <input
          id="yt-link-input"
          type="url"
          inputMode="url"
          placeholder="貼上 YouTube 影片網址"
          value={value}
          onChange={(e) => (setValue(e.target.value), setInvalid(false))}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'yt-link-error' : undefined}
        />
        <button type="submit" className="pf-btn" disabled={!value.trim()}>
          開啟影片
        </button>
      </div>
      {invalid && (
        <div id="yt-link-error" className="tx-hint" role="alert">
          <Icon name="warn" size={16} /> 認不出這個網址，請貼上 YouTube 影片的網址（例如 https://www.youtube.com/watch?v=…）
        </div>
      )}
      <div className="tx-hint">影片會嵌入在這一頁，按下錄音後邊播邊錄，聲音只留在這個分頁的記憶體裡。請只轉換你有權使用的音訊。</div>
    </form>
  );
}
