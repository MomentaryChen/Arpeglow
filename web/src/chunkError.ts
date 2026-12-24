import { getMessages } from './i18n';
import { shellMessages } from './shell/messages';

/**
 * 部署新版後，舊分頁要的 chunk（檔名含 hash）已經不在了：判斷錯誤是不是「程式檔下載失敗」，以及能不能自動重新載入。
 * 不碰 DOM，畫面在 components/ErrorBoundary.tsx。
 */

/** 各瀏覽器動態 import 失敗的訊息（Chrome／Firefox／Safari），加上 Vite 載不到 chunk 的 CSS */
const CHUNK_MESSAGE =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i;

/** Vite 用 vite:preloadError 通報過的錯誤：不靠訊息文字也認得出來 */
const preloadErrors = new WeakSet<object>();
/** 整頁的 chunk 下載失敗（lazyPage）：頁面還沒出現過，頁面裡不會有做到一半的東西 */
const pageLoadErrors = new WeakSet<object>();

const isObject = (e: unknown): e is object => typeof e === 'object' && e !== null;

/** 只做記號、不在這裡重新載入：滑鼠移到連結上的預先下載失敗也會發出這個事件 */
export function watchPreloadErrors(target: EventTarget) {
  target.addEventListener('vite:preloadError', (e) => {
    const { payload } = e as Event & { payload?: unknown };
    if (isObject(payload)) preloadErrors.add(payload);
  });
}

export function isChunkLoadError(error: unknown): boolean {
  if (!isObject(error)) return false;
  return preloadErrors.has(error) || CHUNK_MESSAGE.test(String((error as { message?: unknown }).message ?? ''));
}

/** 畫面上的說明。離線時下載失敗是因為這一頁還沒存到這台裝置（web/sw/sw.ts），不是網站更新 */
export function failureText(error: unknown, online: boolean): { title: string; detail: string } {
  const t = getMessages(shellMessages);
  if (!isChunkLoadError(error)) return { title: t.failTitle, detail: t.failText };
  return online ? { title: t.updatedTitle, detail: t.updatedText } : { title: t.offlineTitle, detail: t.offlineText };
}

/** 給 lazy 頁面的 import().catch()：標記後照樣丟出去 */
export function rethrowPageLoad(error: unknown): never {
  if (isObject(error)) pageLoadErrors.add(error);
  throw error;
}

/**
 * 離開後不會在記憶體留下東西的頁面。其他頁面（練習、轉譜、和弦譜…）可能有只放在這個分頁的資料
 * （隱私模式存不了的譜、沒勾「記住」的 API key），看過就不自動重新載入。新頁面沒列在這裡＝不自動。
 */
const STATELESS_PATHS = ['/', '/intro', '/about', '/terms', '/privacy', '/find', '/practice'];
export const mayHoldState = (path: string) => !STATELESS_PATHS.includes(path);

export const RELOAD_KEY = 'yt2midi.chunkReload';

/** 這個分頁第一次呼叫才回傳 true。sessionStorage 不能用時一律 false：記不住就可能一直重新載入 */
export function claimReload(storage: () => Pick<Storage, 'getItem' | 'setItem'>): boolean {
  try {
    const s = storage();
    if (s.getItem(RELOAD_KEY)) return false;
    s.setItem(RELOAD_KEY, '1');
    return s.getItem(RELOAD_KEY) === '1';
  } catch {
    return false;
  }
}

/** 可以自動重新載入：整頁的 chunk 下載失敗、有網路、這個分頁沒有可能遺失的東西，而且還沒自動重新載入過 */
export function shouldAutoReload(
  error: unknown,
  { stateAtRisk, online, storage }: { stateAtRisk: boolean; online: boolean; storage: Parameters<typeof claimReload>[0] },
): boolean {
  return isChunkLoadError(error) && pageLoadErrors.has(error as object) && online && !stateAtRisk && claimReload(storage);
}
