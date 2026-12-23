import { useEffect, useRef, useState } from 'react';
import { MAX_DURATION_SEC } from './engine';
import { startLiveTranscription, type LiveStatus, type LiveTranscription } from './liveTranscribe';
import { BETA_NOTE, browserCaptureEnv, captureMode, ytFileBase, type YtTranscribeTarget } from './ytLink';
import {
  extensionForMime,
  fmtElapsed,
  NoAudioTrackError,
  recordLimitSec,
  startMicRecording,
  startTabRecording,
  type TabRecording,
} from './ytCapture';
import {
  loadYouTubeIframeApi,
  YT_ERROR_EMBED_BLOCKED,
  YT_ERROR_NOT_FOUND,
  YT_STATE_BUFFERING,
  YT_STATE_ENDED,
  YT_STATE_PLAYING,
  type YtPlayer,
} from './ytIframeApi';
import { Icon } from '../components/Icon';

type Phase = 'idle' | 'asking' | 'recording';
/** 這次用什麼錄：分頁聲音，或麥克風錄喇叭 */
type Source = 'tab' | 'mic';

/** 開始錄音後多久還沒在播放，就提醒使用者自己按播放（手機常擋掉非點擊觸發的播放） */
const PLAY_CHECK_MS = 3000;

const NO_TAB_AUDIO = '沒有錄到聲音：分享時請選「這個分頁」，並勾選「同時分享分頁音訊」後再試一次。';
const NO_MIC_AUDIO = '沒有錄到聲音：請確認麥克風沒有被靜音或被其他程式占用，再試一次。';

const LIMIT_SEC = recordLimitSec(MAX_DURATION_SEC);

/**
 * 轉譜頁上方的「錄下 YouTube 影片的聲音」卡片（網址帶 ?yt=<影片 ID>）。
 * 播放器照 YouTube 原樣嵌入，不遮、不改樣式；錄到的聲音只放在記憶體，錄完直接交給轉譜。
 * 桌機 Chrome、Edge 直接錄分頁聲音；Firefox、Safari、手機錄不到分頁聲音，先跳提示再改用麥克風錄喇叭播出的聲音。
 */
export default function YouTubeCapture({
  target,
  busy,
  onCaptured,
}: {
  target: YtTranscribeTarget;
  /** 轉譜進行中：不能再開始錄 */
  busy: boolean;
  /** live：錄音中已經邊錄邊轉的部分（沒辦法邊錄邊轉時是 null）；交出去後由轉譜頁負責 finish 或 discard */
  onCaptured: (file: File, live: LiveTranscription | null) => void;
}) {
  const [env] = useState(browserCaptureEnv);
  const mode = captureMode(env);
  const [source, setSource] = useState<Source>(mode === 'tab' ? 'tab' : 'mic');
  /** 麥克風錄音前的提示視窗 */
  const [micPrompt, setMicPrompt] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [embedError, setEmbedError] = useState<string | null>(null);
  /** IFrame API 沒載到時，提醒使用者自己按播放 */
  const [manualPlay, setManualPlay] = useState(false);
  /** 邊錄邊轉的進度；null = 這次沒有邊錄邊轉 */
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const recRef = useRef<TabRecording | null>(null);
  /** 還沒交給轉譜頁的邊錄邊轉 */
  const liveRef = useRef<LiveTranscription | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    let cancelled = false;
    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !iframeRef.current) return;
      try {
        new YT.Player(iframeRef.current, {
          events: {
            onReady: (e) => !cancelled && (playerRef.current = e.target),
            onStateChange: (e) => {
              if (e.data === YT_STATE_ENDED) recRef.current?.stop('ended');
            },
            onError: (e) => {
              if (cancelled) return;
              if (YT_ERROR_EMBED_BLOCKED.includes(e.data)) {
                setEmbedError('這部影片的擁有者不允許在其他網站播放，無法在這裡錄音。可以改用下方上傳你有權使用的音檔。');
              } else if (e.data === YT_ERROR_NOT_FOUND) {
                setEmbedError('找不到這部影片（可能已刪除或設為私人）。可以改用下方上傳音檔。');
              }
            },
          },
        });
      } catch (e) {
        console.warn('[yt-capture] player api unavailable', e);
      }
    });
    return () => {
      cancelled = true;
      aliveRef.current = false;
      playerRef.current = null;
      // 離開頁面：停止分享並丟掉錄到的聲音
      recRef.current?.discard();
      recRef.current = null;
      liveRef.current?.discard();
      liveRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!micPrompt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMicPrompt(false);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [micPrompt]);

  async function record(kind: Source) {
    setError(null);
    setNotice(null);
    setSource(kind);
    setPhase('asking');
    setLiveStatus(null);
    let rec: TabRecording;
    let live: LiveTranscription | null = null;
    // 錄音器開始前接上邊錄邊轉（也從這時開始載入模型）
    const attachLive = async (tracks: MediaStreamTrack[]) => {
      live = await startLiveTranscription(tracks);
    };
    try {
      // 必須是點擊後第一個非同步動作，前面不能 await 別的東西
      rec = await (kind === 'tab' ? startTabRecording(LIMIT_SEC, attachLive) : startMicRecording(LIMIT_SEC, attachLive));
    } catch (e) {
      (live as LiveTranscription | null)?.discard();
      if (!aliveRef.current) return;
      setPhase('idle');
      const name = (e as Error).name;
      if (e instanceof NoAudioTrackError) {
        setError(kind === 'tab' ? NO_TAB_AUDIO : NO_MIC_AUDIO);
      } else if (kind === 'mic' && (name === 'NotAllowedError' || name === 'SecurityError')) {
        setError('沒有取得麥克風權限，無法錄音。請在瀏覽器網址列旁的權限設定允許使用麥克風後再試一次，或改用下方上傳音檔。');
      } else if (kind === 'mic' && (name === 'NotFoundError' || name === 'OverconstrainedError')) {
        setError('找不到麥克風。請接上麥克風後再試一次，或改用下方上傳音檔。');
      } else if (kind === 'mic' && name === 'NotReadableError') {
        setError('麥克風正被其他程式使用，無法錄音。請關掉其他使用麥克風的程式後再試一次。');
      } else if (name !== 'NotAllowedError' && name !== 'AbortError') {
        // 分頁錄音的 NotAllowedError = 使用者在分享視窗按了取消，不算錯誤
        console.warn('[yt-capture] start recording failed', kind, e);
        setError(`無法開始錄音（${(e as Error).message || name}）。可以改用下方上傳音檔。`);
      }
      return;
    }
    if (!aliveRef.current) {
      rec.discard();
      (live as LiveTranscription | null)?.discard();
      return;
    }
    recRef.current = rec;
    const liveNow = live as LiveTranscription | null;
    liveRef.current = liveNow;
    if (liveNow) {
      setLiveStatus({ ready: false, transcribedSec: 0 });
      liveNow.onStatus = (s) => aliveRef.current && liveRef.current === liveNow && setLiveStatus(s);
    }
    setPhase('recording');
    setElapsed(0);
    const t0 = performance.now();
    const tick = setInterval(() => setElapsed((performance.now() - t0) / 1000), 250);

    const player = playerRef.current;
    if (player) {
      try {
        player.seekTo(0, true);
        player.playVideo();
      } catch {
        setManualPlay(true);
      }
    } else {
      setManualPlay(true);
    }
    // 手機瀏覽器常擋掉不是點擊直接觸發的播放：一陣子後還沒在播，就請使用者自己按播放
    const playCheck = setTimeout(() => {
      const state = playerRef.current?.getPlayerState?.();
      if (state !== undefined && state !== YT_STATE_PLAYING && state !== YT_STATE_BUFFERING && state !== YT_STATE_ENDED) setManualPlay(true);
    }, PLAY_CHECK_MS);

    const { blob, mimeType, reason } = await rec.done;
    clearInterval(tick);
    clearTimeout(playCheck);
    if (recRef.current === rec) recRef.current = null;
    if (liveRef.current === liveNow) liveRef.current = null;
    if (liveNow) {
      liveNow.onStatus = null;
      // 錄音停了就不再收聲音（不然模型載入、解碼的這段時間會多收一段靜音）
      void liveNow.stop();
    }
    if (!aliveRef.current) {
      liveNow?.discard();
      return;
    }
    setPhase('idle');
    setLiveStatus(null);
    setManualPlay(false);
    if (reason !== 'ended') {
      try {
        playerRef.current?.pauseVideo();
      } catch {}
    }
    if (!blob) {
      liveNow?.discard();
      setError(kind === 'tab' ? NO_TAB_AUDIO : NO_MIC_AUDIO);
      return;
    }
    if (reason === 'limit') {
      setNotice(`錄音已達 ${MAX_DURATION_SEC / 60} 分鐘上限，只轉前 ${fmtElapsed(LIMIT_SEC)} 的部分。`);
    }
    onCaptured(new File([blob], `${ytFileBase(target)}.${extensionForMime(mimeType)}`, { type: mimeType }), liveNow);
  }

  const origin = typeof location === 'undefined' ? '' : location.origin;
  const src = `https://www.youtube-nocookie.com/embed/${target.videoId}?enablejsapi=1&rel=0&origin=${encodeURIComponent(origin)}`;
  const title = target.title || 'YouTube 影片';

  return (
    <section className="tx-card yt-capture" aria-label="錄下 YouTube 影片的聲音">
      <h2 className="yt-capture-title">
        <Icon name="play" size={16} /> {title} <span className="badge-beta">Beta</span>
      </h2>
      <p className="muted small yt-capture-beta">
        {BETA_NOTE}轉完覺得漏音，可以打開下方「進階設定」調低「音符起始門檻」，不用重新錄音。
      </p>
      <div className="player">
        <iframe
          ref={iframeRef}
          src={src}
          title={title}
          allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      {embedError && <div className="warn">{embedError}</div>}

      {mode !== 'none' ? (
        <>
          <div className="yt-capture-actions">
            {phase === 'recording' ? (
              <>
                <span className="yt-capture-rec" role="status">
                  <Icon name="record" size={14} /> {source === 'mic' ? '麥克風錄音中' : '錄音中'} {fmtElapsed(elapsed)}
                  {liveStatus && (
                    <span className="yt-capture-live">
                      {' · '}
                      {liveStatus.ready ? `已轉譜到 ${fmtElapsed(liveStatus.transcribedSec)}` : '準備邊錄邊轉…'}
                    </span>
                  )}
                </span>
                <button type="button" className="btn primary" onClick={() => recRef.current?.stop('user')}>
                  <Icon name="stop" size={16} /> 停止並轉譜
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn primary lg"
                onClick={() => (mode === 'tab' ? void record('tab') : setMicPrompt(true))}
                disabled={busy || phase === 'asking' || !!embedError}
              >
                <Icon name="mic" size={18} /> 開始錄音
              </button>
            )}
          </div>
          {manualPlay && phase === 'recording' && (
            <div className="warn">影片沒有開始播放，請自己按播放器的播放鍵；播完後按「停止並轉譜」。</div>
          )}
          {mode === 'tab' ? (
            <p className="muted small">
              按下「開始錄音」後，瀏覽器會問要分享哪個畫面：請選「這個分頁」，並勾選「同時分享分頁音訊」。影片會從頭播放，播完自動停止並開始轉譜，也可以隨時按停止；最長 {MAX_DURATION_SEC / 60} 分鐘。錄音時請不要把影片調成靜音。
              {env.hasGetUserMedia && phase !== 'recording' && (
                <>
                  {' '}
                  錄不到分頁聲音？
                  <button type="button" className="link-btn" onClick={() => setMicPrompt(true)} disabled={busy || phase === 'asking' || !!embedError}>
                    改用麥克風錄音
                  </button>
                </>
              )}
            </p>
          ) : (
            <p className="muted small">
              這個瀏覽器不能直接錄分頁聲音，會改用麥克風錄下喇叭播出的影片聲音。請用喇叭播放（不要戴耳機），音量調大一點；影片會從頭播放，播完自動停止並開始轉譜，最長 {MAX_DURATION_SEC / 60} 分鐘。
            </p>
          )}
        </>
      ) : (
        <div className="warn">
          {env.secure === false
            ? '這個頁面不是用 https 開啟，瀏覽器不允許錄音。請改用 https 網址開啟這一頁，或改用下方上傳音檔。'
            : '這個瀏覽器不能錄音；請改用桌機版 Chrome、Edge，或改用下方上傳音檔。'}
        </div>
      )}

      {error && <div className="error"><Icon name="warn" size={18} /> {error}</div>}
      {notice && <div className="warn">{notice}</div>}
      <p className="muted small">
        <Icon name="lock" size={16} /> 錄到的聲音只留在這個分頁的記憶體裡，不會存檔也不會上傳；只有按「下載 MIDI」或「存到我的曲子」時才會保存轉出的音符。
      </p>

      {micPrompt && (
        <div className="modal-backdrop" onClick={() => setMicPrompt(false)}>
          <div className="modal yt-mic-dialog" role="dialog" aria-modal="true" aria-labelledby="yt-mic-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="yt-mic-title">改用麥克風錄音</h2>
            <p>
              {mode === 'tab'
                ? '改用麥克風錄下喇叭播出的影片聲音。'
                : '這個瀏覽器（Firefox、Safari 或手機）不能直接錄下分頁的聲音，所以會改用麥克風錄下喇叭播出的影片聲音。'}
            </p>
            <ul>
              <li>請用喇叭播放，不要戴耳機，否則麥克風錄不到。</li>
              <li>音量調大一點，周圍保持安靜；說話聲、雜音也會被錄進去。</li>
              <li>轉出的音符會比直接錄分頁聲音不準，建議轉完再檢查一下。</li>
              <li>瀏覽器會詢問是否允許使用麥克風，請按「允許」。手機錄音時影片音量可能變小，可以把音量調大。</li>
            </ul>
            <p className="muted small">錄到的聲音只留在這個分頁的記憶體裡，不會存檔也不會上傳；轉完就丟掉。</p>
            <div className="actions">
              <button type="button" onClick={() => setMicPrompt(false)}>
                取消
              </button>
              <button
                type="button"
                className="primary"
                autoFocus
                onClick={() => {
                  setMicPrompt(false);
                  void record('mic');
                }}
              >
                <Icon name="mic" size={18} /> 用麥克風開始錄音
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
