/**
 * 轉譜會顯示在畫面上的錯誤：代碼加參數，由 TranscribePage 照目前的語言變成句子（transcribePage.messages.ts）。
 * worker 裡也用這個檔案，所以不 import 任何文字目錄；代碼用 postMessage 傳得過去。
 */
export type TranscribeProblem =
  /** 瀏覽器解不開這個檔案 */
  | { code: 'decode' }
  /** 音檔太長（分鐘） */
  | { code: 'tooLong'; minutes: number; max: number }
  /** 模型下載或載入失敗 */
  | { code: 'model' }
  /** worker 太久沒有載好模型 */
  | { code: 'workerTimeout' }
  /** worker 起不來。detail 都是瀏覽器或 tfjs 的原文，可能是空的 */
  | { code: 'workerStart'; detail: string }
  /** 轉到一半 worker 當掉 */
  | { code: 'workerCrashed'; detail: string }
  /** 其他 */
  | { code: 'failed'; detail: string };

export class TranscribeError extends Error {
  constructor(readonly problem: TranscribeProblem) {
    super(`transcription: ${problem.code}${'detail' in problem && problem.detail ? ` (${problem.detail})` : ''}`);
    this.name = 'TranscribeError';
  }
}

export const problemOf = (e: unknown): TranscribeProblem =>
  e instanceof TranscribeError ? e.problem : { code: 'failed', detail: (e as Error | null)?.message ?? '' };
