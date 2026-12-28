/**
 * Service worker 的判斷規則（純函式，sw/sw.ts 使用，單元測試在 routes.test.ts）。
 * 這裡不能用 DOM 或 service worker 專屬的 API：兩邊的 tsconfig 都會檢查這個檔案。
 */

/** 所有快取名稱的開頭；activate 只清這個開頭的，不碰別人的快取 */
export const CACHE_PREFIX = 'arpeglow-';

/**
 * - shell：開頁面。先連網路，連不上才用存下的 index.html
 * - asset：/assets/ 的 hash 檔名，內容不會變，先用快取
 * - media：/models/、/samples/，先用快取，快取名稱跟著內容換
 * - bypass：不處理，跟沒有 service worker 一樣
 */
export type Route = 'shell' | 'asset' | 'media' | 'bypass';

export interface RequestInfoLite {
  url: string;
  method: string;
  mode?: string;
  /** 帶 Range 標頭（<audio> 拖曳）：回應是 206，不能放進快取 */
  range?: boolean;
}

export function routeOf(req: RequestInfoLite, origin: string): Route {
  const url = new URL(req.url);
  if (req.method !== 'GET' || req.range || url.origin !== origin) return 'bypass';
  const p = url.pathname;
  // 登入會用開頁面的方式走 /api/auth/…，所以要排在 navigate 前面
  if (p === '/api' || p.startsWith('/api/')) return 'bypass';
  if (req.mode === 'navigate') {
    // 直接打開一個檔案（例如 LICENSE.txt）不是開頁面
    return /\.[a-z0-9]+$/i.test(p) && p !== '/index.html' ? 'bypass' : 'shell';
  }
  if (p.startsWith('/assets/')) return 'asset';
  if (p.startsWith('/models/') || p.startsWith('/samples/')) return 'media';
  return 'bypass';
}

export interface ResponseLite {
  status: number;
  type: string;
  redirected: boolean;
  contentType: string | null;
}

/**
 * 這個回應能不能存。後端找不到檔案時回 index.html（狀態碼 200），
 * 所以部署後舊頁面要一個已經不在的 .js 會拿到 HTML：存下來這個檔名就壞掉了
 */
export function storable(route: Route, res: ResponseLite): boolean {
  if (res.status !== 200 || res.type !== 'basic' || res.redirected) return false;
  const html = /^text\/html\b/i.test(res.contentType ?? '');
  return route === 'shell' ? html : route !== 'bypass' && !html;
}

/** index.html 一開始就要的檔案（入口 JS、modulepreload、CSS）：少一個頁面就開不起來 */
export function shellAssets(html: string): string[] {
  return [...new Set([...html.matchAll(/\b(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
}

/** 去掉 Vite 加的 8 碼 hash：TunerPage-DruG_Sts.js → TunerPage.js */
const withoutHash = (path: string) => path.replace(/-[\w-]{8}(\.\w+)$/, '$1');

/**
 * 部署新版時，使用者存過的檔案在新版叫什麼：檔名一樣的直接搬，hash 變了的重新下載。
 * 只看使用者用過的，所以沒開過 TAB 的人不會因為更新而下載 alphaTab
 */
export function carryOver(oldPaths: readonly string[], buildAssets: readonly string[]): string[] {
  const current = new Set(buildAssets);
  const names = new Set(oldPaths.filter((p) => !current.has(p)).map(withoutHash));
  const kept = new Set(oldPaths.filter((p) => current.has(p)));
  return buildAssets.filter((p) => kept.has(p) || names.has(withoutHash(p)));
}

/** activate 時要刪掉的快取 */
export const staleCaches = (names: readonly string[], keep: readonly string[]): string[] =>
  names.filter((n) => n.startsWith(CACHE_PREFIX) && !keep.includes(n));
