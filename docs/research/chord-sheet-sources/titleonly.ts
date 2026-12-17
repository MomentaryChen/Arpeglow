/**
 * Follow-up: title-only queries, two templates per language × instrument.
 *
 *   pnpm exec tsx docs/research/chord-sheet-sources/titleonly.ts fetch [--allow-network] [--only en01-guitar-A]
 *   pnpm exec tsx docs/research/chord-sheet-sources/titleonly.ts analyze [--dump <dir>] [--sample <dir>]
 *
 * The queries send only the song title plus the instrument words, with the same search.list
 * parameters as server/src/youtube.ts (no artist, no regionCode, no relevanceLanguage).
 *
 * Env:
 *   ENV_FILE             .env with YOUTUBE_API_KEY (default: server/.env of this checkout); never printed
 *   TITLEONLY_CACHE_DIR  required: cache and ledger for these searches (outside the repo, not the old cache)
 *   CACHE_DIR            required by `analyze`: the earlier study's cache (artist-included queries), read only
 *
 * `fetch` is cache-only unless --allow-network is given. Its ledger is charged before each request,
 * and it refuses to start, or to make a call, that would take the ledger past HARD_CAP units.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SONGS, type Instrument, type Lang, type Song } from './songs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV_FILE = process.env.ENV_FILE ?? fileURLToPath(new URL('../../../server/.env', import.meta.url));
export const TITLE_CACHE = process.env.TITLEONLY_CACHE_DIR ?? '';
if (!TITLE_CACHE) throw new Error('Set TITLEONLY_CACHE_DIR to a folder outside the repository');
/** The run's approved quota: never exceeded, whatever --budget says */
const HARD_CAP = 4300;
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const BUDGET = Math.min(Number(arg('--budget') ?? HARD_CAP), HARD_CAP);

// ---------------------------------------------------------------- songs, templates, queries

/** Common titles that other songs share, then controls */
export const AMBIGUOUS = ['zh01', 'zh07', 'en03', 'en05', 'en02', 'en06'];
export const CONTROLS = ['zh06', 'zh03', 'zh02', 'en01'];
export const TITLE_SONGS: Song[] = [...AMBIGUOUS, ...CONTROLS].map((id) => SONGS.find((s) => s.id === id)!);
export const INSTRUMENTS: Instrument[] = ['guitar', 'ukulele'];
export type Template = 'A' | 'B';
export const TEMPLATES: Template[] = ['A', 'B'];

/** A is the earlier study's template (without the artist); B is the "worth testing" one */
export const TEMPLATE_WORDS: Record<Lang, Record<Instrument, Record<Template, string>>> = {
  zh: { guitar: { A: '吉他 和弦', B: '吉他譜' }, ukulele: { A: '烏克麗麗 和弦', B: '烏克麗麗 譜' } },
  en: { guitar: { A: 'guitar chords', B: 'easy guitar chords' }, ukulele: { A: 'ukulele chords', B: 'easy ukulele chords' } },
};

export const titleQuery = (song: Song, inst: Instrument, t: Template) => `${song.title} ${TEMPLATE_WORDS[song.lang][inst][t]}`;

/** Exactly the product's search.list parameters (server/src/youtube.ts), only the query differs */
export const titleSearchArgs = (song: Song, inst: Instrument, t: Template): Record<string, string> => ({
  part: 'snippet',
  type: 'video',
  videoEmbeddable: 'true',
  maxResults: '50',
  safeSearch: 'moderate',
  q: titleQuery(song, inst, t),
});
export const videosArgs = (ids: string[]) => ({ part: 'snippet,contentDetails,statistics', id: ids.join(',') });

export interface Job { song: Song; inst: Instrument; t: Template; tag: string }
/** Both templates of one song × instrument run back to back, so a partial run leaves whole pairs */
export const JOBS: Job[] = TITLE_SONGS.flatMap((song) =>
  INSTRUMENTS.flatMap((inst) => TEMPLATES.map((t) => ({ song, inst, t, tag: `${song.id}-${inst}-${t}` }))),
);

// ---------------------------------------------------------------- cache (same key scheme as fetch.ts)

export function cachePath(dir: string, path: string, params: Record<string, string>): string {
  const sorted = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  const h = createHash('sha1').update(`${path}?${sorted}`).digest('hex').slice(0, 16);
  return join(dir, path, `${h}.json`);
}
export function readCache(dir: string, path: string, params: Record<string, string>): any | undefined {
  const f = cachePath(dir, path, params);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined;
}
export function needCache(dir: string, path: string, params: Record<string, string>): any {
  const b = readCache(dir, path, params);
  if (b === undefined) throw new Error(`missing cache entry: ${path} ${params.q ?? params.id?.slice(0, 40) ?? ''}`);
  return b;
}
export function videosFrom(dir: string, ids: string[]): Map<string, any> {
  const out = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 50) for (const v of needCache(dir, 'videos', videosArgs(ids.slice(i, i + 50))).items ?? []) out.set(v.id, v);
  return out;
}

// ---------------------------------------------------------------- fetch with a hard-capped ledger

const COST: Record<string, number> = { search: 100, videos: 1 };
const ledgerPath = () => join(TITLE_CACHE, 'ledger.json');
interface Ledger { cap: number; used: number; calls: { path: string; cost: number; at: string; status: number | 'pending' }[] }
const loadLedger = (): Ledger => (existsSync(ledgerPath()) ? JSON.parse(readFileSync(ledgerPath(), 'utf8')) : { cap: HARD_CAP, used: 0, calls: [] });
const saveLedger = (l: Ledger) => writeFileSync(ledgerPath(), JSON.stringify(l, null, 1));
class Stop extends Error {}

function readKey(): string {
  const m = /^\s*YOUTUBE_API_KEY\s*=\s*"?([^"\r\n]+)"?\s*$/m.exec(readFileSync(ENV_FILE, 'utf8'));
  if (!m) throw new Stop('YOUTUBE_API_KEY not found in ENV_FILE');
  return m[1].trim();
}

async function api(path: string, params: Record<string, string>, key: () => string, allow: boolean): Promise<any> {
  const cached = readCache(TITLE_CACHE, path, params);
  if (cached !== undefined) return cached;
  if (!allow) throw new Stop(`cache miss for ${path} and --allow-network not given`);
  const ledger = loadLedger();
  const cost = COST[path];
  if (ledger.used + cost > BUDGET) throw new Stop(`budget: ${ledger.used} used, ${cost} more would exceed ${BUDGET}`);
  // charge before the request, so a crash can never under-count
  ledger.used += cost;
  const entry = { path, cost, at: new Date().toISOString(), status: 'pending' as Ledger['calls'][number]['status'] };
  ledger.calls.push(entry);
  saveLedger(ledger);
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
  entry.status = status;
  saveLedger(ledger);
  const reason = body?.error?.errors?.[0]?.reason;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') throw new Stop(`${path}: ${status} ${reason}`);
  // never cache a failure: stop instead of retrying (each retry costs units)
  if (reason || status >= 400 || status === 0) throw new Stop(`${path}: ${status} ${reason ?? 'error'}`);
  mkdirSync(join(TITLE_CACHE, path), { recursive: true });
  writeFileSync(cachePath(TITLE_CACHE, path, params), JSON.stringify(body));
  return body;
}

async function fetchMain() {
  mkdirSync(TITLE_CACHE, { recursive: true });
  const allow = process.argv.includes('--allow-network');
  const only = arg('--only')?.split(',');
  const jobs = JOBS.filter((j) => !only || only.includes(j.tag));
  // pre-flight: what the missing entries would cost (a missing search also needs one videos chunk)
  let planned = 0;
  for (const j of jobs) {
    const s = readCache(TITLE_CACHE, 'search', titleSearchArgs(j.song, j.inst, j.t));
    if (!s) { planned += COST.search + COST.videos; continue; }
    const ids: string[] = (s.items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
    for (let i = 0; i < ids.length; i += 50) if (!readCache(TITLE_CACHE, 'videos', videosArgs(ids.slice(i, i + 50)))) planned += COST.videos;
  }
  const used = loadLedger().used;
  console.log(`jobs ${jobs.length}; ledger ${used}; planned ${planned}; cap ${BUDGET}`);
  if (planned > 0 && used + planned > BUDGET) {
    console.error(`STOP: ${used} + ${planned} planned would exceed ${BUDGET}; nothing fetched`);
    process.exitCode = 1;
    return;
  }
  let key: string | undefined;
  const getKey = () => (key ??= readKey());
  try {
    for (const j of jobs) {
      const s = await api('search', titleSearchArgs(j.song, j.inst, j.t), getKey, allow);
      const ids: string[] = (s.items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
      for (let i = 0; i < ids.length; i += 50) await api('videos', videosArgs(ids.slice(i, i + 50)), getKey, allow);
      console.log(`${j.tag}: ${ids.length} results; ledger ${loadLedger().used}`);
    }
  } catch (e) {
    console.error(e instanceof Stop ? `STOP: ${e.message}` : `failed: ${(e as Error).name}`);
    process.exitCode = 1;
  }
  console.log(`quota units used (ledger): ${loadLedger().used}`);
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('titleonly.ts');
if (isMain && process.argv[2] === 'fetch') fetchMain();
else if (isMain && process.argv[2] === 'analyze') import('./titleonly-analyze').then((m) => m.analyze(HERE));
else if (isMain) console.error('usage: titleonly.ts fetch|analyze');
