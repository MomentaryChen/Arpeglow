/**
 * 「錄下 YouTube 影片的聲音轉成 MIDI」的共用介面：網址格式與錄音方式判斷。
 * 搜尋結果（Detail）用 ytTranscribeHref 產生連結，轉譜頁用 parseYtTranscribe 讀回來。
 * 純函式、不碰 DOM 全域，node 測試直接載得起來。
 */

/** YouTube 影片 ID：11 個 URL-safe base64 字元 */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** 曲名最長保留幾個字（網址與檔名都用得到，太長沒意義） */
export const MAX_TITLE_LENGTH = 120;

export interface YtTranscribeTarget {
  videoId: string;
  title: string;
}

export function isVideoId(id: string): boolean {
  return VIDEO_ID.test(id);
}

/** 轉譜頁的網址：/transcribe?yt=<id>&title=<曲名> */
export function ytTranscribeHref(videoId: string, title: string): string {
  if (!isVideoId(videoId)) throw new Error(`invalid YouTube video id: ${videoId}`);
  const params = new URLSearchParams({ yt: videoId });
  const t = title.trim().slice(0, MAX_TITLE_LENGTH);
  if (t) params.set('title', t);
  return `/transcribe?${params.toString()}`;
}

/**
 * 使用者貼上的 YouTube 網址（或 11 碼影片 ID）→ 影片 ID；認不出來回 null。
 * 支援 youtube.com/watch?v=、youtu.be/、/shorts/、/embed/、/live/，m.、music. 與 youtube-nocookie.com；沒寫 https:// 也可以。
 * 與伺服器的 parseVideoId（server/src/youtube.ts）認得的格式相同。
 */
export function parseYouTubeInput(input: string): string | null {
  const s = input.trim();
  if (isVideoId(s)) return s;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be') {
    const m = u.pathname.match(/^\/([A-Za-z0-9_-]{11})(?:\/|$)/);
    return m ? m[1] : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    if (v && isVideoId(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
    if (m) return m[1];
  }
  return null;
}

/** 讀 location.search；沒有或 ID 不合法就回 null */
export function parseYtTranscribe(search: string): YtTranscribeTarget | null {
  const params = new URLSearchParams(search);
  const videoId = params.get('yt') ?? '';
  if (!isVideoId(videoId)) return null;
  const title = (params.get('title') ?? '').trim().slice(0, MAX_TITLE_LENGTH);
  return { videoId, title };
}

/** 存檔、下載用的檔名主體：去掉檔名不能用的字元；空的就用影片 ID */
export function ytFileBase(target: YtTranscribeTarget): string {
  const cleaned = target.title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || `youtube-${target.videoId}`;
}

/** 判斷錄音方式需要的瀏覽器環境（從 navigator / window 取出來傳入，方便測試） */
export interface CaptureEnv {
  hasGetDisplayMedia: boolean;
  hasMediaRecorder: boolean;
  /** navigator.mediaDevices.getUserMedia（麥克風）；沒傳就當沒有 */
  hasGetUserMedia?: boolean;
  /** navigator.userAgentData?.brands 的 brand 名稱；沒有 userAgentData 就傳 undefined */
  brands?: string[];
  /** navigator.userAgentData?.mobile */
  mobile?: boolean;
  /** window.isSecureContext：http 開的頁面拿不到 mediaDevices，要提示改用 https */
  secure?: boolean;
}

/**
 * 只有桌機版 Chromium（Chrome、Edge）能錄到「分頁音訊」：
 * Firefox 與 Safari 的 getDisplayMedia 拿不到分頁聲音，手機沒有 getDisplayMedia。
 */
export function canCaptureTabAudio(env: CaptureEnv): boolean {
  if (!env.hasGetDisplayMedia || !env.hasMediaRecorder) return false;
  if (!env.brands || env.mobile) return false;
  return env.brands.some((b) => b === 'Chromium' || b === 'Google Chrome' || b === 'Microsoft Edge');
}

/**
 * 錄影片聲音的方式：
 * - tab：直接錄分頁聲音（桌機 Chrome、Edge）
 * - mic：用麥克風錄喇叭播出來的聲音（Firefox、Safari、手機；品質較差，要先提示）
 * - none：都不行（http 頁面、很舊的瀏覽器），只能上傳音檔
 */
export type CaptureMode = 'tab' | 'mic' | 'none';

export function captureMode(env: CaptureEnv): CaptureMode {
  if (canCaptureTabAudio(env)) return 'tab';
  if (env.hasGetUserMedia && env.hasMediaRecorder) return 'mic';
  return 'none';
}

/** 瀏覽器裡實際呼叫：讀目前環境 */
export function browserCaptureEnv(): CaptureEnv {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const uaData = (nav as { userAgentData?: { brands?: { brand: string }[]; mobile?: boolean } } | undefined)?.userAgentData;
  return {
    hasGetDisplayMedia: typeof nav?.mediaDevices?.getDisplayMedia === 'function',
    hasMediaRecorder: typeof MediaRecorder !== 'undefined',
    hasGetUserMedia: typeof nav?.mediaDevices?.getUserMedia === 'function',
    brands: uaData?.brands?.map((b) => b.brand),
    mobile: uaData?.mobile,
    secure: typeof window === 'undefined' ? true : window.isSecureContext !== false,
  };
}

/**
 * 錄影片聲音轉 MIDI 還是 Beta：錄音要播完整首（錄音中邊錄邊轉，錄完只剩最後幾秒要轉），轉出的音符也常比原曲少
 * （預設門檻依乾淨的鋼琴錄音調整，快速琶音、踏板殘響裡的音容易被刷掉）。轉譜頁的說明在 transcribePage.messages 的 captureBeta。
 */
// eslint-disable-next-line arpeglow/han-text -- 只剩影片詳細（components/Detail.tsx）還在用；那裡改用文字目錄後刪掉
export const BETA_NOTE = 'Beta 功能：要播完整首影片才能轉，轉出的音符可能比原曲少。';

/**
 * /transcribe?yt= 的錄影片聲音卡片要不要開：嵌入 YouTube 播放器前要先同意（跟首頁搜尋同一份同意）。
 * - none：網址沒有影片
 * - pending：還不知道有沒有同意（讀設定中）：什麼都不顯示，也不載入 YouTube
 * - consent：還沒同意，先顯示同意步驟
 * - capture：已同意，開卡片
 * 貼上的網址、分享的連結、從搜尋結果點過來的都走這裡，鋼琴、吉他、烏克麗麗模式一樣。
 */
export type CaptureGate = 'none' | 'pending' | 'consent' | 'capture';

export function captureGate(target: YtTranscribeTarget | null, consented: boolean | null): CaptureGate {
  if (!target) return 'none';
  if (consented === null) return 'pending';
  return consented ? 'capture' : 'consent';
}
