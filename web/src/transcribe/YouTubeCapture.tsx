import { useEffect, useRef, useState } from 'react';
import { MAX_DURATION_SEC } from './engine';
import { browserCaptureEnv, canCaptureTabAudio, ytFileBase, type YtTranscribeTarget } from './ytLink';
import { extensionForMime, fmtElapsed, NoAudioTrackError, recordLimitSec, startTabRecording, type TabRecording } from './ytCapture';
import {
  loadYouTubeIframeApi,
  YT_ERROR_EMBED_BLOCKED,
  YT_ERROR_NOT_FOUND,
  YT_STATE_ENDED,
  type YtPlayer,
} from './ytIframeApi';

type Phase = 'idle' | 'asking' | 'recording';

const LIMIT_SEC = recordLimitSec(MAX_DURATION_SEC);

/**
 * 轉譜頁上方的「錄下 YouTube 影片的聲音」卡片（網址帶 ?yt=<影片 ID>）。
 * 播放器照 YouTube 原樣嵌入，不遮、不改樣式；錄到的聲音只放在記憶體，錄完直接交給轉譜。
 */
export default function YouTubeCapture({
  target,
  busy,
  onCaptured,
}: {
  target: YtTranscribeTarget;
  /** 轉譜進行中：不能再開始錄 */
  busy: boolean;
  onCaptured: (file: File) => void;
}) {
  const supported = canCaptureTabAudio(browserCaptureEnv());
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [embedError, setEmbedError] = useState<string | null>(null);
  /** IFrame API 沒載到時，提醒使用者自己按播放 */
  const [manualPlay, setManualPlay] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const recRef = useRef<TabRecording | null>(null);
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
    };
  }, []);

  async function record() {
    setError(null);
    setNotice(null);
    setPhase('asking');
    let rec: TabRecording;
    try {
      // 必須是點擊後第一個非同步動作，前面不能 await 別的東西
      rec = await startTabRecording(LIMIT_SEC);
    } catch (e) {
      if (!aliveRef.current) return;
      setPhase('idle');
      const name = (e as Error).name;
      if (e instanceof NoAudioTrackError) {
        setError('沒有錄到聲音：分享時請選「這個分頁」，並勾選「同時分享分頁音訊」後再試一次。');
      } else if (name !== 'NotAllowedError' && name !== 'AbortError') {
        // NotAllowedError = 使用者在分享視窗按了取消，不算錯誤
        console.warn('[yt-capture] getDisplayMedia failed', e);
        setError(`無法開始錄音（${(e as Error).message || name}）。可以改用下方上傳音檔。`);
      }
      return;
    }
    if (!aliveRef.current) {
      rec.discard();
      return;
    }
    recRef.current = rec;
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

    const { blob, mimeType, reason } = await rec.done;
    clearInterval(tick);
    if (recRef.current === rec) recRef.current = null;
    if (!aliveRef.current) return;
    setPhase('idle');
    setManualPlay(false);
    if (reason !== 'ended') {
      try {
        playerRef.current?.pauseVideo();
      } catch {}
    }
    if (!blob) {
      setError('沒有錄到聲音：分享時請選「這個分頁」，並勾選「同時分享分頁音訊」後再試一次。');
      return;
    }
    if (reason === 'limit') {
      setNotice(`錄音已達 ${MAX_DURATION_SEC / 60} 分鐘上限，只轉前 ${fmtElapsed(LIMIT_SEC)} 的部分。`);
    }
    onCaptured(new File([blob], `${ytFileBase(target)}.${extensionForMime(mimeType)}`, { type: mimeType }));
  }

  const origin = typeof location === 'undefined' ? '' : location.origin;
  const src = `https://www.youtube-nocookie.com/embed/${target.videoId}?enablejsapi=1&rel=0&origin=${encodeURIComponent(origin)}`;
  const title = target.title || 'YouTube 影片';

  return (
    <section className="tx-card yt-capture" aria-label="錄下 YouTube 影片的聲音">
      <h2 className="yt-capture-title">▶ {title}</h2>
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

      {supported ? (
        <>
          <div className="yt-capture-actions">
            {phase === 'recording' ? (
              <>
                <span className="yt-capture-rec" role="status">
                  ● 錄音中 {fmtElapsed(elapsed)}
                </span>
                <button type="button" className="btn primary" onClick={() => recRef.current?.stop('user')}>
                  ■ 停止並轉譜
                </button>
              </>
            ) : (
              <button type="button" className="btn primary lg" onClick={() => void record()} disabled={busy || phase === 'asking' || !!embedError}>
                🎙 開始錄音
              </button>
            )}
          </div>
          {manualPlay && phase === 'recording' && (
            <div className="warn">播放器沒有回應，請自己按播放器的播放鍵；播完後按「停止並轉譜」。</div>
          )}
          <p className="muted small">
            按下「開始錄音」後，瀏覽器會問要分享哪個畫面：請選「這個分頁」，並勾選「同時分享分頁音訊」。影片會從頭播放，播完自動停止並開始轉譜，也可以隨時按停止；最長 {MAX_DURATION_SEC / 60} 分鐘。錄音時請不要把影片調成靜音。
          </p>
        </>
      ) : (
        <div className="warn">只有桌機版 Chrome、Edge 能錄下分頁聲音；可以改用下方上傳音檔。</div>
      )}

      {error && <div className="error">⚠️ {error}</div>}
      {notice && <div className="warn">{notice}</div>}
      <p className="muted small">
        🔒 錄到的聲音只留在這個分頁的記憶體裡，不會存檔也不會上傳；只有按「下載 MIDI」或「存到我的曲子」時才會保存轉出的音符。
      </p>
    </section>
  );
}
