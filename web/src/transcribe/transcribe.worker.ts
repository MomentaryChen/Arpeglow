/**
 * 轉譜 Web Worker：模型載入與推論都在這裡跑，主執行緒（進度條、取消鈕）不會被卡住。
 * WebGL 透過 OffscreenCanvas 使用；不支援時 tfjs 會自動改用 cpu，實際後端回報給 engine.ts。
 * 通訊協定見 engine.ts 的 WorkerRequest / WorkerResponse。
 */
import './worker-env'; // 必須最先載入，見檔案說明
import { loadModel, runModel, StreamSession } from './inference';
import { problemOf } from './transcribeError';
import type { WorkerRequest, WorkerResponse } from './engine';

// 不在 tsconfig 加 WebWorker lib（會和 DOM 型別衝突），這裡只描述用到的部分
const ctx = self as unknown as {
  postMessage(msg: WorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};

const post = (msg: WorkerResponse, transfer: Transferable[] = []) => ctx.postMessage(msg, transfer);

/** 已被取消的 run id；推論迴圈每處理完一段就檢查一次 */
const cancelled = new Set<number>();
/** 一次只跑一個工作（engine.ts 也保證同時只送一個 run）；邊錄邊轉的窗口也排在同一條佇列 */
let queue: Promise<void> = Promise.resolve();
/** 進行中的邊錄邊轉（id → 累積中的結果） */
const streams = new Map<number, StreamSession>();

ctx.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    // 邊錄邊轉：立刻丟掉累積的結果，佇列裡還沒跑的窗口看到沒有 session 就略過
    if (streams.delete(msg.id)) post({ type: 'cancelled', id: msg.id });
    else cancelled.add(msg.id);
    return;
  }
  if (msg.type === 'stream-open') {
    streams.set(msg.id, new StreamSession());
    return;
  }
  queue = queue.then(() => handle(msg));
};

async function handle(msg: Exclude<WorkerRequest, { type: 'cancel' | 'stream-open' }>) {
  if (msg.type === 'stream-window' || msg.type === 'stream-end') return handleStream(msg);
  if (msg.type === 'load') {
    try {
      post({ type: 'loaded', backend: await loadModel() });
    } catch (err) {
      post({ type: 'load-error', problem: problemOf(err) });
    }
    return;
  }
  const { id } = msg;
  try {
    const raw = await runModel(
      msg.audio,
      (p) => post({ type: 'progress', id, p }),
      () => cancelled.has(id),
    );
    post({ type: 'result', id, raw }, [raw.frames.buffer, raw.onsets.buffer]);
  } catch (err) {
    if ((err as Error).name === 'AbortError') post({ type: 'cancelled', id });
    else post({ type: 'error', id, problem: problemOf(err) });
  } finally {
    cancelled.delete(id);
  }
}

async function handleStream(msg: Extract<WorkerRequest, { type: 'stream-window' | 'stream-end' }>) {
  const { id } = msg;
  const session = streams.get(id);
  if (!session) return; // 已取消
  try {
    if (msg.type === 'stream-window') {
      const windows = await session.run(msg.window);
      if (streams.has(id)) post({ type: 'stream-progress', id, windows });
      return;
    }
    streams.delete(id);
    const raw = session.finish(msg.nSamples);
    post({ type: 'result', id, raw }, [raw.frames.buffer, raw.onsets.buffer]);
  } catch (err) {
    if (!streams.delete(id) && msg.type === 'stream-window') return;
    post({ type: 'error', id, problem: problemOf(err) });
  }
}
