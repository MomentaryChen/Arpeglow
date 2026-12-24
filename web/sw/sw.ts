/**
 * Service worker：裝到主畫面、離線使用。由 vite-plugin-sw.ts 打包成 dist/sw.js，只有正式 build 才有。
 *
 * - 頁面一律先連網路，連不上才用存下的 index.html：部署新版不會被快取蓋住
 * - 其他檔案用到才存，不預先下載（alphaTab 1.3 MB、轉譜 worker 776 kB，沒開過那些頁面的人不會下載）
 * - /api/ 與外部網站完全不經過這裡
 * 判斷規則在 src/pwa/routes.ts。
 */
import { CACHE_PREFIX, carryOver, routeOf, shellAssets, staleCaches, storable, type Route } from '../src/pwa/routes';

/** 以下三個在 build 時帶入 */
declare const __SW_BUILD__: string;
/** /models/ 與 /samples/ 內容的 hash：沒改這些檔案的部署，不用重新下載 */
declare const __SW_MEDIA__: string;
declare const __SW_ASSETS__: string[];

const sw = self as unknown as ServiceWorkerGlobalScope;
const APP_CACHE = `${CACHE_PREFIX}app-${__SW_BUILD__}`;
const MEDIA_CACHE = `${CACHE_PREFIX}media-${__SW_MEDIA__}`;
/** 每個網址都是同一份 index.html，只存一份 */
const SHELL_KEY = '/';
// 後端送 Vary: Accept-Encoding；同一個網址的內容相同，不用比對標頭
const MATCH: CacheQueryOptions = { ignoreVary: true };

const cacheNameOf = (route: Route) => (route === 'media' ? MEDIA_CACHE : APP_CACHE);
const canStore = (route: Route, res: Response) =>
  storable(route, { status: res.status, type: res.type, redirected: res.redirected, contentType: res.headers.get('Content-Type') });

/** 下載。模型與音色檔名固定、HTTP 快取 7 天：存進新的快取前要向伺服器確認，才不會存到舊的 */
const download = (req: RequestInfo, route: Route) => fetch(req, route === 'media' ? { cache: 'no-cache' } : undefined);

/** 還沒存的就下載存起來；拿不到就丟錯 */
async function ensure(url: string, route: Route): Promise<void> {
  const cache = await caches.open(cacheNameOf(route));
  if (await cache.match(url, MATCH)) return;
  const res = await download(url, route);
  if (!canStore(route, res)) throw new Error(`cannot cache ${url}`);
  await cache.put(url, res);
}

/** 入口檔案都存好了才換掉 index.html：下載到一半斷線時，舊的那份還能開 */
async function saveShell(res: Response): Promise<void> {
  const html = await res.clone().text();
  await Promise.all(shellAssets(html).map((p) => ensure(p, 'asset')));
  await (await caches.open(APP_CACHE)).put(SHELL_KEY, res);
}

/** 上一版存過的檔案，在新版也先準備好（見 carryOver）。盡力而為，失敗不影響安裝 */
async function carryOverAssets(): Promise<void> {
  const app = await caches.open(APP_CACHE);
  const old = new Map<string, Response>();
  for (const name of await caches.keys()) {
    if (name === APP_CACHE || !name.startsWith(`${CACHE_PREFIX}app-`)) continue;
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
      const path = new URL(req.url).pathname;
      const res = path.startsWith('/assets/') && (await cache.match(req, MATCH));
      if (res) old.set(path, res);
    }
  }
  await Promise.allSettled(
    carryOver([...old.keys()], __SW_ASSETS__).map(async (path) => {
      const same = old.get(path);
      if (same) await app.put(path, same);
      else await ensure(path, 'asset');
    }),
  );
}

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const res = await fetch(SHELL_KEY, { cache: 'no-cache' });
      if (!canStore('shell', res)) throw new Error('cannot cache the app shell');
      await saveShell(res);
      await carryOverAssets().catch(() => {});
      // 不等舊分頁關掉：頁面本來就先連網路拿新版，兩版的規則相同，也讓有問題的版本能馬上被換掉
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(staleCaches(await caches.keys(), [APP_CACHE, MEDIA_CACHE]).map((n) => caches.delete(n)));
      await sw.clients.claim();
    })(),
  );
});

/** 頁面回報它已經載入的檔案（第一次來時，那些檔案在 service worker 接手之前就下載了） */
sw.addEventListener('message', (event) => {
  if (!Array.isArray(event.data)) return;
  const jobs = event.data.map(async (url: unknown) => {
    if (typeof url !== 'string') return;
    const route = routeOf({ url, method: 'GET' }, sw.location.origin);
    if (route === 'asset' || route === 'media') await ensure(url, route);
  });
  event.waitUntil(Promise.allSettled(jobs));
});

async function openPage(event: FetchEvent): Promise<Response> {
  try {
    const res = await fetch(event.request);
    if (canStore('shell', res)) event.waitUntil(saveShell(res.clone()).catch(() => {}));
    return res;
  } catch (err) {
    const cached = await (await caches.open(APP_CACHE)).match(SHELL_KEY, MATCH);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(event: FetchEvent, route: Route): Promise<Response> {
  const cache = await caches.open(cacheNameOf(route));
  const hit = await cache.match(event.request, MATCH);
  if (hit) return hit;
  const res = await download(event.request, route);
  // 空間不足等存不進去的情況不影響這次使用
  if (canStore(route, res)) event.waitUntil(cache.put(event.request, res.clone()).catch(() => {}));
  return res;
}

sw.addEventListener('fetch', (event) => {
  const { url, method, mode, headers } = event.request;
  const route = routeOf({ url, method, mode, range: headers.has('range') }, sw.location.origin);
  if (route === 'bypass') return;
  event.respondWith(route === 'shell' ? openPage(event) : cacheFirst(event, route));
});
