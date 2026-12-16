import { SyncHttpError } from '@arpeglow/midi-core/sync/engine';
import type { ChangesPage, Collection, ConflictResponse, PutResult, SyncApi } from '@arpeglow/midi-core/sync/types';

/**
 * 網頁的 SyncApi：fetch 帶 session cookie（arpeglow_session，Path=/api，同源自動帶上）。
 * 項目是 JSON，blob 是 application/octet-stream（§7.2、§7.3）。CSRF 檢查看 Origin，同源的 PUT／DELETE 瀏覽器會自動帶。
 */

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const PAGE_LIMIT = 200;

/** Retry-After：秒數或 HTTP 日期 → 毫秒；看不懂回 undefined */
export function parseRetryAfter(v: string | null, now = Date.now()): number | undefined {
  if (!v) return undefined;
  const s = Number(v);
  if (Number.isFinite(s) && s >= 0) return Math.round(s * 1000);
  const t = Date.parse(v);
  return Number.isFinite(t) ? Math.max(0, t - now) : undefined;
}

const path = (kind: 'items' | 'blobs', c: Collection, id: string) => `/api/sync/${kind}/${encodeURIComponent(c)}/${encodeURIComponent(id)}`;

export function createFetchSyncApi(fetchFn: FetchLike = (i, init) => fetch(i, init)): SyncApi {
  async function send(url: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await fetchFn(url, { credentials: 'same-origin', ...init });
    } catch (e) {
      throw new SyncHttpError(0, 'NETWORK', undefined, (e as Error)?.message);
    }
    return res;
  }

  async function fail(res: Response): Promise<never> {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    const code = typeof body?.error === 'string' ? body.error : undefined;
    // 429 RATE_LIMITED、503 SERVER_BUSY 帶 Retry-After；413 用狀態碼判斷（太大的 body 是 Fastify 自己的錯誤代碼）
    throw new SyncHttpError(res.status, code, res.status === 429 || res.status === 503 ? parseRetryAfter(res.headers.get('Retry-After')) : undefined);
  }

  /** PUT／DELETE：200 { version }、409 { error: 'CONFLICT', current } */
  async function write(url: string, init: RequestInit): Promise<PutResult> {
    const res = await send(url, init);
    if (res.ok) {
      const body = (await res.json()) as { version: number };
      return { ok: true, version: Number(body.version) };
    }
    if (res.status === 409) {
      const body = (await res.json().catch(() => null)) as ConflictResponse | null;
      if (body?.current) return { ok: false, conflict: body.current };
    }
    return fail(res);
  }

  return {
    async changes(since: number): Promise<ChangesPage> {
      const res = await send(`/api/sync/changes?${new URLSearchParams({ since: String(since), limit: String(PAGE_LIMIT) })}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return fail(res);
      return (await res.json()) as ChangesPage;
    },
    put(c, id, baseVersion, data) {
      return write(path('items', c, id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ baseVersion, data }),
      });
    },
    putBlob(c, id, bytes) {
      return write(path('blobs', c, id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/json' },
        body: bytes as BodyInit,
      });
    },
    async getBlob(c, id) {
      const res = await send(path('blobs', c, id), {});
      if (!res.ok) return fail(res);
      return new Uint8Array(await res.arrayBuffer());
    },
    remove(c, id, baseVersion) {
      return write(`${path('items', c, id)}?${new URLSearchParams({ baseVersion: String(baseVersion) })}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
    },
  };
}
