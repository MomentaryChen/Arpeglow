/**
 * YouTube IFrame Player API：只用來「從頭播放」與「播完通知」，不改播放器本身的外觀與控制列。
 * 腳本只載一次；載不到（被擋、離線）就回 null，錄音仍可手動播放、手動停止。
 * 只宣告用得到的型別，不另外裝套件。
 */

export interface YtPlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  /** -1 未開始、0 結束、1 播放中、2 暫停、3 緩衝中、5 已載入 */
  getPlayerState?(): number;
}

export interface YtPlayerEvents {
  onReady?: (e: { target: YtPlayer }) => void;
  onStateChange?: (e: { data: number; target: YtPlayer }) => void;
  onError?: (e: { data: number; target: YtPlayer }) => void;
}

export interface YtNamespace {
  Player: new (el: HTMLIFrameElement | string, opts: { events?: YtPlayerEvents }) => YtPlayer;
}

/** 播放狀態：播完 */
export const YT_STATE_ENDED = 0;
export const YT_STATE_PLAYING = 1;
export const YT_STATE_BUFFERING = 3;
/** 錯誤碼：影片不存在或設為私人 */
export const YT_ERROR_NOT_FOUND = 100;
/** 錯誤碼：影片擁有者不允許嵌入播放 */
export const YT_ERROR_EMBED_BLOCKED = [101, 150];

const API_URL = 'https://www.youtube.com/iframe_api';
const LOAD_TIMEOUT_MS = 10_000;

let loading: Promise<YtNamespace | null> | null = null;

export function loadYouTubeIframeApi(): Promise<YtNamespace | null> {
  const w = window as unknown as { YT?: YtNamespace & { loaded?: number }; onYouTubeIframeAPIReady?: () => void };
  if (w.YT?.Player) return Promise.resolve(w.YT);
  loading ??= new Promise<YtNamespace | null>((resolve) => {
    let settled = false;
    const finish = (yt: YtNamespace | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!yt) loading = null; // 失敗的話下次再試
      resolve(yt);
    };
    const timer = setTimeout(() => finish(null), LOAD_TIMEOUT_MS);
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      finish(w.YT?.Player ? w.YT : null);
    };
    const s = document.createElement('script');
    s.src = API_URL;
    s.async = true;
    s.onerror = () => {
      s.remove();
      finish(null);
    };
    document.head.appendChild(s);
  });
  return loading;
}
