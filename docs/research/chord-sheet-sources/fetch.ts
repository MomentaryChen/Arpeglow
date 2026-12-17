/**
 * Fetch step: search.list → videos.list → commentThreads.list, cached on disk.
 *
 *   pnpm exec tsx docs/research/chord-sheet-sources/fetch.ts [--only zh01-guitar] [--budget 4500] [--allow-network]
 *
 * Cache-only by default: without --allow-network a missing cache entry throws (CacheMiss) before
 * the API key is read, so a run can only verify the cache, never spend quota by accident.
 * analyze.ts and coverage.ts only read the cache and fail on a missing search or videos entry.
 *
 * Env:
 *   ENV_FILE   path of the .env holding YOUTUBE_API_KEY (default: server/.env of this checkout)
 *   CACHE_DIR  required: where raw API responses and the quota ledger go (must be outside the repo;
 *              YouTube data and descriptions with lyrics are never committed)
 *
 * The key is read at runtime and never printed. Errors log only the API path, status and reason.
 * Every call is cached by its params (without the key), and the ledger file accumulates units
 * across runs, so a rerun costs nothing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { INSTRUMENTS, SONGS, buildQuery, searchParams, type Instrument, type Song } from './songs';
import { relevance } from './detect';

const ENV_FILE = process.env.ENV_FILE ?? fileURLToPath(new URL('../../../server/.env', import.meta.url));
export const CACHE_DIR = process.env.CACHE_DIR ?? '';
if (!CACHE_DIR) throw new Error('Set CACHE_DIR to a folder outside the repository');
const BUDGET = Number(argValue('--budget') ?? 4500);
const ONLY = argValue('--only');
/** Network calls need an explicit opt-in; everything else reads the cache only */
const ALLOW_NETWORK = process.argv.includes('--allow-network');
const COMMENT_VIDEOS = 5;

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readKey(): string {
  const text = readFileSync(ENV_FILE, 'utf8');
  const m = /^\s*YOUTUBE_API_KEY\s*=\s*"?([^"\r\n]+)"?\s*$/m.exec(text);
  if (!m) throw new Error('YOUTUBE_API_KEY not found in ENV_FILE');
  return m[1].trim();
}

const COST: Record<string, number> = { search: 100, videos: 1, commentThreads: 1 };
const ledgerPath = () => join(CACHE_DIR, 'ledger.json');

interface Ledger { used: number; calls: { path: string; cost: number; at: string; status: number }[] }

function loadLedger(): Ledger {
  return existsSync(ledgerPath()) ? JSON.parse(readFileSync(ledgerPath(), 'utf8')) : { used: 0, calls: [] };
}

export function cacheFile(path: string, params: Record<string, string>): string {
  const sorted = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  const h = createHash('sha1').update(`${path}?${sorted}`).digest('hex').slice(0, 16);
  return join(CACHE_DIR, path, `${h}.json`);
}

export function readCached(path: string, params: Record<string, string>): any | undefined {
  const f = cacheFile(path, params);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined;
}

class QuotaStop extends Error {}
export class CacheMiss extends Error {}

/** Cached body, or throw: for scripts that must never fetch */
export function requireCached(path: string, params: Record<string, string>): any {
  const body = readCached(path, params);
  if (body === undefined) throw new CacheMiss(`missing cache entry: ${path} ${params.q ?? params.id?.slice(0, 40) ?? params.videoId ?? ''}`);
  return body;
}

async function api(path: string, params: Record<string, string>, key: () => string): Promise<any> {
  const cached = readCached(path, params);
  if (cached !== undefined) return cached;
  if (!ALLOW_NETWORK) throw new CacheMiss(`cache miss for ${path} and --allow-network not given; not fetching`);
  const ledger = loadLedger();
  const cost = COST[path];
  if (ledger.used + cost > BUDGET) throw new QuotaStop(`budget: ${ledger.used} used, ${cost} more would exceed ${BUDGET}`);
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', key());
  let status = 0;
  let body: any;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    status = res.status;
    body = await res.json().catch(() => ({}));
  } catch {
    body = { error: { errors: [{ reason: 'network' }] } };
  }
  // Count every attempt as spent, failed or not
  ledger.used += cost;
  ledger.calls.push({ path, cost, at: new Date().toISOString(), status });
  writeFileSync(ledgerPath(), JSON.stringify(ledger, null, 1));
  const reason = body?.error?.errors?.[0]?.reason;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') throw new QuotaStop(`${path}: ${status} ${reason}`);
  if (reason === 'network') {
    console.error(`${path}: network error (not cached)`);
    return body;
  }
  if (status >= 400) console.error(`${path}: ${status} ${reason ?? 'error'}`);
  const f = cacheFile(path, params);
  mkdirSync(join(CACHE_DIR, path), { recursive: true });
  writeFileSync(f, JSON.stringify(body));
  return body;
}

export function searchArgs(song: Song, inst: Instrument): Record<string, string> {
  return {
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: '50',
    safeSearch: 'moderate',
    q: buildQuery(song, inst),
    ...searchParams(song),
  };
}

export const videosArgs = (ids: string[]) => ({ part: 'snippet,contentDetails,statistics', id: ids.join(',') });
export const commentArgs = (videoId: string) => ({ part: 'snippet', videoId, order: 'relevance', maxResults: '20', textFormat: 'plainText' });

/** Video details from the cache (all chunks), keyed by id; `strict` throws on a missing chunk */
export function cachedVideos(ids: string[], strict = false): Map<string, any> {
  const out = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 50) {
    const args = videosArgs(ids.slice(i, i + 50));
    const body = strict ? requireCached('videos', args) : readCached('videos', args);
    for (const v of body?.items ?? []) out.set(v.id, v);
  }
  return out;
}

async function main() {
  mkdirSync(CACHE_DIR, { recursive: true });
  let cachedKey: string | undefined;
  // read lazily: a cache-only run never touches the .env file
  const key = () => (cachedKey ??= readKey());
  const jobs = SONGS.flatMap((s) => INSTRUMENTS.map((inst) => ({ song: s, inst, tag: `${s.id}-${inst}` }))).filter((j) => !ONLY || ONLY.split(',').includes(j.tag));
  try {
    for (const { song, inst, tag } of jobs) {
      const search = await api('search', searchArgs(song, inst), key);
      const ids: string[] = (search.items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
      for (let i = 0; i < ids.length; i += 50) await api('videos', videosArgs(ids.slice(i, i + 50)), key);
      const details = cachedVideos(ids);
      const top = ids
        .map((id) => details.get(id))
        .filter((v) => v && relevance(song, inst, v.snippet?.title ?? '', v.snippet?.description ?? '').relevant)
        .slice(0, COMMENT_VIDEOS);
      for (const v of top) await api('commentThreads', commentArgs(v.id), key);
      console.log(`${tag}: ${ids.length} results, ${details.size} details, comments for ${top.length}; ledger ${loadLedger().used}`);
    }
  } catch (e) {
    if (e instanceof QuotaStop) console.error(`STOP: ${e.message}`);
    else if (e instanceof CacheMiss) console.error(`STOP: ${e.message}`);
    else console.error(`failed: ${(e as Error).name}`);
    process.exitCode = 1;
  }
  console.log(`quota units used (ledger): ${loadLedger().used}`);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('fetch.ts')) main();
