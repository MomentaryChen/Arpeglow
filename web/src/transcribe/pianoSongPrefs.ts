/**
 * 鋼琴練習頁每首曲子的開始設定：上次這首練哪隻手、學（等待）或考（節奏）、速度。
 * 開同一首時照上次的設定；沒練過的曲子用全站的設定（yt2midi.practiceHand、practiceMode、播放速度）。
 * 只存在這台裝置的瀏覽器（隱私權政策會列出 PIANO_SONG_PREFS_KEY），最多 MAX_SONG_PREFS 首，超過時最久沒動的先刪。
 */
import { PLAYBACK_RATES, type PlaybackRate } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret

export const PIANO_SONG_PREFS_KEY = 'yt2midi.pianoSongPrefs';
export const MAX_SONG_PREFS = 60;

export interface SongPrefs {
  hand: 'both' | 'right' | 'left';
  mode: 'wait' | 'rhythm';
  rate: PlaybackRate;
}

interface Stored extends SongPrefs {
  /** 最後一次改的時間（ms），滿了先刪最舊的 */
  at: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function parseOne(v: unknown): Stored | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const hand = o.hand === 'both' || o.hand === 'right' || o.hand === 'left' ? o.hand : null;
  const mode = o.mode === 'wait' || o.mode === 'rhythm' ? o.mode : null;
  const rate = (PLAYBACK_RATES as readonly number[]).includes(o.rate as number) ? (o.rate as PlaybackRate) : null;
  const at = typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0;
  return hand && mode && rate !== null ? { hand, mode, rate, at } : null;
}

function readAll(s: StorageLike | null): Record<string, Stored> {
  try {
    const raw = JSON.parse(s?.getItem(PIANO_SONG_PREFS_KEY) ?? 'null') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, Stored> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const p = parseOne(v);
      if (p) out[k] = p;
    }
    return out;
  } catch {
    return {};
  }
}

/** 這首曲子上次的設定；沒有是 null */
export function loadSongPrefs(songKey: string, s: StorageLike | null = storage()): SongPrefs | null {
  if (!songKey) return null;
  const p = readAll(s)[songKey];
  return p ? { hand: p.hand, mode: p.mode, rate: p.rate } : null;
}

/** 記下這首的設定。跟上次一樣就不寫（開曲子時不會把它變成「剛改過」） */
export function saveSongPrefs(songKey: string, prefs: SongPrefs, now = Date.now(), s: StorageLike | null = storage()): void {
  if (!songKey) return;
  const all = readAll(s);
  const old = all[songKey];
  if (old && old.hand === prefs.hand && old.mode === prefs.mode && old.rate === prefs.rate) return;
  all[songKey] = { ...prefs, at: now };
  const keys = Object.keys(all);
  if (keys.length > MAX_SONG_PREFS) {
    keys.sort((a, b) => all[a].at - all[b].at);
    for (const k of keys.slice(0, keys.length - MAX_SONG_PREFS)) delete all[k];
  }
  try {
    s?.setItem(PIANO_SONG_PREFS_KEY, JSON.stringify(all));
  } catch {
    /* 配額滿了：這次不記 */
  }
}
