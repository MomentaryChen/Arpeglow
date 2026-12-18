/**
 * 錄下 YouTube 影片聲音（分頁音訊）的共用邏輯：錄音格式、長度上限、練習紀錄的曲子識別碼，
 * 以及包住 getDisplayMedia（分頁）或 getUserMedia（麥克風）+ MediaRecorder 的錄音器。
 * 錄到的聲音只放在記憶體裡：不寫進 IndexedDB / localStorage，也不上傳；轉成 File 交給轉譜後就不再保留。
 * 匯入時不碰 DOM 全域，node 測試直接載得起來（錄音器只在呼叫時才用到瀏覽器 API）。
 */
import { hashBytes } from '@arpeglow/midi-core/songKey';

/** MediaRecorder 的格式偏好：webm/opus 最好（Chrome、Edge 都支援，decodeAudioData 也解得開） */
export const RECORDER_MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

/** 挑第一個支援的格式；都不支援就回空字串（交給瀏覽器用預設格式） */
export function pickRecorderMime(isSupported: (type: string) => boolean): string {
  return RECORDER_MIME_TYPES.find((t) => isSupported(t)) ?? '';
}

/** 錄音檔的副檔名（轉譜頁靠副檔名以外的內容解碼，這裡只是讓檔名看得懂） */
export function extensionForMime(mime: string): string {
  if (mime.startsWith('audio/ogg')) return 'ogg';
  if (mime.startsWith('audio/mp4')) return 'm4a';
  return 'webm';
}

/**
 * 錄音要比轉譜上限短一點：計時器觸發到錄音器真的停下來還會多錄一小段，
 * 剛好錄滿上限的話，解碼時會被判成「太長」而失敗。
 */
export const RECORD_LIMIT_MARGIN_SEC = 3;

export function recordLimitSec(maxDurationSec: number): number {
  return Math.max(1, maxDurationSec - RECORD_LIMIT_MARGIN_SEC);
}

/** 錄音中顯示的經過時間 m:ss */
export function fmtElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * 跟彈練習紀錄用的曲子識別碼：用影片 ID 算，不用錄到的檔案內容。
 * 同一部影片每次錄的位元組都不一樣，用影片 ID 才能讓重錄的紀錄歸在同一首。
 */
export function ytPracticeKey(videoId: string): string {
  return hashBytes(new TextEncoder().encode('youtube:' + videoId));
}

/** getDisplayMedia 的選項：關掉通話用的音訊處理（會把音樂當雜音削掉），並建議分享目前分頁 */
export function displayMediaOptions(): DisplayMediaStreamOptions {
  return {
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    systemAudio: 'exclude',
  } as DisplayMediaStreamOptions;
}

/** 錄音器結束的原因 */
export type StopReason = 'user' | 'ended' | 'share-ended' | 'limit';

export interface TabRecording {
  /** 手動停止（重複呼叫沒關係） */
  stop(reason?: StopReason): void;
  /** 停止並丟掉錄到的內容（離開頁面時用） */
  discard(): void;
  /** 錄完：回傳錄到的聲音與結束原因；錄不到東西時 blob 是 null */
  done: Promise<{ blob: Blob | null; mimeType: string; reason: StopReason }>;
}

/** 分享的畫面沒有聲音（沒勾「分享分頁音訊」） */
export class NoAudioTrackError extends Error {
  constructor() {
    super('no audio track');
    this.name = 'NoAudioTrackError';
  }
}

/** getUserMedia 的選項：一樣關掉通話用的音訊處理，回音消除會把喇叭播出的影片聲音當回音削掉 */
export function micMediaOptions(): MediaStreamConstraints {
  return { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false };
}

/**
 * 開始錄分頁的聲音。一定要在使用者點擊的處理函式裡「第一個」呼叫（前面不能有 await），
 * 否則瀏覽器會拒絕 getDisplayMedia。
 * 影像軌只是分享時拿到的附帶品，不錄進去，但錄完前不停掉（有些瀏覽器停掉影像軌會連聲音一起結束）。
 */
export async function startTabRecording(limitSec: number, beforeStart?: BeforeStart): Promise<TabRecording> {
  const stream = await navigator.mediaDevices.getDisplayMedia(displayMediaOptions());
  return recordStream(stream, limitSec, beforeStart);
}

/**
 * 錄不到分頁聲音的瀏覽器（Firefox、Safari、手機）：用麥克風錄喇叭播出的影片聲音。
 * 跟分頁錄音一樣要在點擊後第一個呼叫；錄到的聲音同樣只放在記憶體。
 */
export async function startMicRecording(limitSec: number, beforeStart?: BeforeStart): Promise<TabRecording> {
  const stream = await navigator.mediaDevices.getUserMedia(micMediaOptions());
  return recordStream(stream, limitSec, beforeStart);
}

/**
 * 錄音器 start() 之前要做的事（例如接上邊錄邊轉）：拿到聲音軌、做完後錄音器立刻開始，兩邊的時間軸才對得齊。
 * 不能丟錯（失敗就自己吞掉，錄音照常）。
 */
export type BeforeStart = (audioTracks: MediaStreamTrack[]) => Promise<void>;

/** 錄 stream 裡的聲音軌；沒有聲音軌就停掉 stream 並丟 NoAudioTrackError */
async function recordStream(stream: MediaStream, limitSec: number, beforeStart?: BeforeStart): Promise<TabRecording> {
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  const audioTracks = stream.getAudioTracks();
  if (audioTracks.length === 0) {
    stopTracks();
    throw new NoAudioTrackError();
  }

  const mimeType = pickRecorderMime((t) => MediaRecorder.isTypeSupported(t));
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(new MediaStream(audioTracks), mimeType ? { mimeType } : undefined);
  } catch (e) {
    stopTracks(); // 不然瀏覽器的「正在分享」列會一直留著
    throw e;
  }
  let chunks: Blob[] = [];
  let reason: StopReason = 'user';
  let discarded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  if (beforeStart) {
    try {
      await beforeStart(audioTracks);
    } catch (e) {
      console.warn('[yt-capture] beforeStart failed', e);
    }
  }

  const done = new Promise<{ blob: Blob | null; mimeType: string; reason: StopReason }>((resolve) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      clearTimeout(timer);
      stopTracks();
      const type = recorder.mimeType || mimeType || 'audio/webm';
      const blob = !discarded && chunks.length > 0 ? new Blob(chunks, { type }) : null;
      chunks = []; // 只留合併後的一份，交出去後就不再持有
      resolve({ blob, mimeType: type, reason });
    };
  });

  function stop(why: StopReason = 'user') {
    if (recorder.state === 'inactive') return;
    reason = why;
    recorder.stop();
  }

  // 使用者按瀏覽器的「停止分享」，或分享的分頁關掉
  for (const t of stream.getTracks()) t.addEventListener('ended', () => stop('share-ended'));
  try {
    recorder.start(1000);
  } catch (e) {
    stopTracks();
    throw e;
  }
  timer = setTimeout(() => stop('limit'), limitSec * 1000);

  return {
    stop,
    discard() {
      discarded = true;
      if (recorder.state === 'inactive') stopTracks();
      else stop('user');
    },
    done,
  };
}
