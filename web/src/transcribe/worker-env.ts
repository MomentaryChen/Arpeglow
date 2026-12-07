/**
 * 必須是 transcribe.worker.ts 的第一個 import（ES module 依 import 順序執行，要比 tfjs 先跑）。
 *
 * tfjs-core 3.x 的 PlatformBrowser.setTimeoutCustom 寫成 `if (!window || ...)`，
 * 在 worker 裡沒有 window，直接丟 ReferenceError；WebGL 後端讀回 GPU 結果時會用到它，
 * 結果是 tensor.array() 永遠不會 resolve、轉譜卡死。
 * 在 worker 的全域定義一個值為 undefined 的 window：`!window` 為 true，tfjs 改用一般的 setTimeout；
 * `typeof window === 'undefined'` 的判斷也維持不變，不會讓其他程式誤以為身在主執行緒。
 */
const g = globalThis as { window?: unknown };
if (!('window' in g)) g.window = undefined;

export {};
