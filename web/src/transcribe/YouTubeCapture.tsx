import { useEffect, useRef, useState } from 'react';
import { MAX_DURATION_SEC } from './engine';
import { startLiveTranscription, type LiveStatus, type LiveTranscription } from './liveTranscribe';
import { transcribePageMessages } from './transcribePage.messages';
import { browserCaptureEnv, captureMode, ytFileBase, type YtTranscribeTarget } from './ytLink';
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
import { rich, useMessages } from '../i18n';

type Phase = 'idle' | 'asking' | 'recording';
/** 這次用什麼錄：分頁聲音，或麥克風錄喇叭 */
type Source = 'tab' | 'mic';

/** 開始錄音後多久還沒在播放，就提醒使用者自己按播放（手機常擋掉非點擊觸發的播放） */
const PLAY_CHECK_MS = 3000;

/** 錄不成的原因；failed 是其他，detail 是瀏覽器的訊息 */
type RecordError = { code: 'noTabAudio' | 'noMicAudio' | 'micDenied' | 'micNotFound' | 'micBusy' } | { code: 'failed'; detail: string };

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
  /**
   * live：錄音中已經邊錄邊轉的部分（沒辦法邊錄邊轉時是 null）；交出去後由轉譜頁負責 finish 或 discard。
   * limitSec：錄到上限時只錄了幾秒（轉譜中與結果上要提醒），沒到上限是 null
   */
  onCaptured: (file: File, live: LiveTranscription | null, limitSec: number | null) => void;
}) {
  const t = useMessages(transcribePageMessages);
  const [env] = useState(browserCaptureEnv);
  const mode = captureMode(env);
  const [source, setSource] = useState<Source>(mode === 'tab' ? 'tab' : 'mic');
  /** 麥克風錄音前的提示視窗 */
  const [micPrompt, setMicPrompt] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<RecordError | null>(null);
  const [embedError, setEmbedError] = useState<'blocked' | 'notFound' | null>(null);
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
                setEmbedError('blocked');
              } else if (e.data === YT_ERROR_NOT_FOUND) {
                setEmbedError('notFound');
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
        setError({ code: kind === 'tab' ? 'noTabAudio' : 'noMicAudio' });
      } else if (kind === 'mic' && (name === 'NotAllowedError' || name === 'SecurityError')) {
        setError({ code: 'micDenied' });
      } else if (kind === 'mic' && (name === 'NotFoundError' || name === 'OverconstrainedError')) {
        setError({ code: 'micNotFound' });
      } else if (kind === 'mic' && name === 'NotReadableError') {
        setError({ code: 'micBusy' });
      } else if (name !== 'NotAllowedError' && name !== 'AbortError') {
        // 分頁錄音的 NotAllowedError = 使用者在分享視窗按了取消，不算錯誤
        console.warn('[yt-capture] start recording failed', kind, e);
        setError({ code: 'failed', detail: (e as Error).message || name });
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
      setError({ code: kind === 'tab' ? 'noTabAudio' : 'noMicAudio' });
      return;
    }
    // 轉完就換到結果畫面，這張卡片看不到了：到上限的提醒交給轉譜頁顯示
    onCaptured(new File([blob], `${ytFileBase(target)}.${extensionForMime(mimeType)}`, { type: mimeType }), liveNow, reason === 'limit' ? LIMIT_SEC : null);
  }

  const origin = typeof location === 'undefined' ? '' : location.origin;
  const src = `https://www.youtube-nocookie.com/embed/${target.videoId}?enablejsapi=1&rel=0&origin=${encodeURIComponent(origin)}`;
  const title = target.title || t.captureVideo;

  return (
    <section className="tx-card yt-capture" aria-label={t.capture}>
      <h2 className="yt-capture-title">
        <Icon name="play" size={16} /> {title} <span className="badge-beta">{t.beta}</span>
      </h2>
      <p className="muted small yt-capture-beta">{t.captureBeta}</p>
      <div className="player">
        <iframe
          ref={iframeRef}
          src={src}
          title={title}
          allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      {embedError && <div className="warn">{t.embedErrors[embedError]}</div>}

      {mode !== 'none' ? (
        <>
          <div className="yt-capture-actions">
            {phase === 'recording' ? (
              <>
                <span className="yt-capture-rec" role="status">
                  <Icon name="record" size={14} /> {t.recording(source === 'mic', fmtElapsed(elapsed))}
                  {liveStatus && (
                    <span className="yt-capture-live">
                      {' · '}
                      {liveStatus.ready ? t.liveDone(fmtElapsed(liveStatus.transcribedSec)) : t.livePreparing}
                    </span>
                  )}
                </span>
                <button type="button" className="btn primary" onClick={() => recRef.current?.stop('user')}>
                  <Icon name="stop" size={16} /> {t.recordStop}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn primary lg"
                onClick={() => (mode === 'tab' ? void record('tab') : setMicPrompt(true))}
                disabled={busy || phase === 'asking' || !!embedError}
              >
                <Icon name="mic" size={18} /> {t.recordStart}
              </button>
            )}
          </div>
          {manualPlay && phase === 'recording' && (
            <div className="warn">{t.playManually}</div>
          )}
          {mode === 'tab' ? (
            <p className="muted small">
              {t.tabHint(MAX_DURATION_SEC / 60)}
              {env.hasGetUserMedia && phase !== 'recording' && (
                <>
                  {' '}
                  {rich(
                    t.tabFallback((text) => (
                      <button type="button" className="link-btn" onClick={() => setMicPrompt(true)} disabled={busy || phase === 'asking' || !!embedError}>
                        {text}
                      </button>
                    )),
                  )}
                </>
              )}
            </p>
          ) : (
            <p className="muted small">{t.micHint(MAX_DURATION_SEC / 60)}</p>
          )}
        </>
      ) : (
        <div className="warn">{env.secure === false ? t.insecure : t.cannotRecord}</div>
      )}

      {error && <div className="error"><Icon name="warn" size={18} /> {error.code === 'failed' ? t.recordFailed(error.detail) : t.recordErrors[error.code]}</div>}
      <p className="muted small">
        <Icon name="lock" size={16} /> {t.capturePrivacy}
      </p>

      {micPrompt && (
        <div className="modal-backdrop" onClick={() => setMicPrompt(false)}>
          <div className="modal yt-mic-dialog" role="dialog" aria-modal="true" aria-labelledby="yt-mic-title" onClick={(e) => e.stopPropagation()}>
            <h2 id="yt-mic-title">{t.micTitle}</h2>
            <p>{mode === 'tab' ? t.micWhyChosen : t.micWhy}</p>
            <ul>
              <li>{t.micTipSpeaker}</li>
              <li>{t.micTipVolume}</li>
              <li>{t.micTipAccuracy}</li>
              <li>{t.micTipPermission}</li>
            </ul>
            <p className="muted small">{t.micPrivacy}</p>
            <div className="actions">
              <button type="button" onClick={() => setMicPrompt(false)}>
                {t.cancel}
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
                <Icon name="mic" size={18} /> {t.micStart}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
