/**
 * 吉他、烏克麗麗「等待」模式的成績：存在瀏覽器（localStorage）。沒登入時只在這台裝置上；
 * 登入後也會私人同步到帳號（collection waitScore，docs/account-sync-design.md §7）。
 * 鋼琴的等待模式成績照舊存到伺服器（/api/practice，要先同意、沒有樂器欄位），這裡不碰；
 * 節奏模式的成績在 rhythmScores.ts（準 / 早 / 晚 / 漏彈），跟這裡的正確率是不同的數字，分開放。
 */
import type { PracticeStats } from '@arpeglow/midi-core/practice';
import { noteLocalWrite } from '../sync/hooks';
import { capPerInstrument, MAX_TITLE } from './rhythmScores';

export const WAIT_SCORES_KEY = 'yt2midi.stringWaitScores';
/** 每一把琴最多留幾筆（吉他、烏克麗麗各自算），超過時那把琴最舊的先刪 */
export const MAX_WAIT_SCORES = 100;

export type WaitInstrument = 'guitar' | 'ukulele';
export type WaitMethod = 'melody' | 'chords' | 'original';

export interface WaitScore {
  /** 這一輪的 id（同一輪只記一次） */
  id: string;
  songKey: string;
  instrument: WaitInstrument;
  /** 練法：旋律／和弦／照原譜 */
  method: WaitMethod;
  /** 曲名（練習紀錄頁顯示用）；沒有就不記 */
  title?: string;
  /** epoch ms */
  at: number;
  /** 0–1；沒按任何音時是 null（這種不會記） */
  accuracy: number | null;
  correct: number;
  wrong: number;
  /** 這次練了幾組、其中一次就彈對的組數 */
  steps: number;
  cleanSteps: number;
  /** 從第幾組開始、整首幾組：從中間開始或沒練完的，畫面上要看得出來不是整首 */
  startStep: number;
  totalSteps: number;
  /** 用時（毫秒） */
  elapsedMs: number;
}

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const NUM_KEYS = ['at', 'correct', 'wrong', 'steps', 'cleanSteps', 'startStep', 'totalSteps', 'elapsedMs'] as const;

function isWaitScore(r: unknown): r is WaitScore {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.songKey === 'string' &&
    (o.instrument === 'guitar' || o.instrument === 'ukulele') &&
    (o.method === 'melody' || o.method === 'chords' || o.method === 'original') &&
    (o.title === undefined || typeof o.title === 'string') &&
    (o.accuracy === null || (num(o.accuracy) && (o.accuracy as number) >= 0 && (o.accuracy as number) <= 1)) &&
    NUM_KEYS.every((k) => num(o[k]))
  );
}

/** 讀出全部（舊到新）；壞掉的資料當沒有，認不得的一筆跳過 */
export function loadWaitScores(s: StorageLike | null = storage()): WaitScore[] {
  try {
    const v = JSON.parse(s?.getItem(WAIT_SCORES_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter(isWaitScore) : [];
  } catch {
    return [];
  }
}

export function waitScoreFrom(
  id: string,
  songKey: string,
  instrument: WaitInstrument,
  method: WaitMethod,
  st: PracticeStats,
  at = Date.now(),
  title?: string,
): WaitScore {
  const base: WaitScore = {
    id,
    songKey,
    instrument,
    method,
    at,
    accuracy: st.accuracy,
    correct: st.correct,
    wrong: st.wrong,
    steps: st.steps,
    cleanSteps: st.cleanSteps,
    startStep: st.startStep,
    totalSteps: st.totalSteps,
    elapsedMs: st.elapsedMs,
  };
  const t = title?.trim().slice(0, MAX_TITLE);
  return t ? { ...base, title: t } : base;
}

/** 記一筆（同一個 id 不重複記；一個音都沒彈的不記）。回傳有沒有寫進去 */
export function saveWaitScore(score: WaitScore, s: StorageLike | null = storage()): boolean {
  if (!s || score.correct + score.wrong === 0 || score.steps <= 0) return false;
  const all = loadWaitScores(s);
  if (all.some((r) => r.id === score.id)) return false;
  const next = capPerInstrument([...all, score], MAX_WAIT_SCORES, (r) => r.instrument);
  try {
    s.setItem(WAIT_SCORES_KEY, JSON.stringify(next));
    noteLocalWrite('waitScore', score.id, 'put');
    return true;
  } catch {
    /* 存不下就算了 */
    return false;
  }
}

// ---------- 同步用（sync/adapters.ts）：直接寫，不排進同步佇列 ----------

/**
 * 存一筆雲端來的（同一個 id 換掉）。依練的時間排，每一把琴留最新的；
 * 比較舊的只丟雲端已經有的（inCloud）。形狀不對的略過
 */
export function putSyncedWaitScore(raw: unknown, inCloud: ReadonlySet<string>, s: StorageLike | null = storage()) {
  if (!isWaitScore(raw)) return;
  const all = [...loadWaitScores(s).filter((r) => r.id !== raw.id), raw].sort((a, b) => a.at - b.at);
  const newest = new Set(capPerInstrument(all, MAX_WAIT_SCORES, (r) => r.instrument));
  const kept = all.filter((r) => newest.has(r) || (r.id !== raw.id && !inCloud.has(r.id)));
  s?.setItem(WAIT_SCORES_KEY, JSON.stringify(kept));
}

export function removeSyncedWaitScore(id: string, s: StorageLike | null = storage()) {
  s?.setItem(WAIT_SCORES_KEY, JSON.stringify(loadWaitScores(s).filter((r) => r.id !== id)));
}

/** 練完整首（從第一組開始、練到最後一組）才算整首 */
export const isFullRun = (r: Pick<WaitScore, 'startStep' | 'steps' | 'totalSteps'>) => r.startStep === 0 && r.steps >= r.totalSteps;

// ---------- 練習紀錄頁（/practice）用 ----------

/** 一首曲子 × 一種練法的等待模式摘要 */
export interface WaitGroup {
  songKey: string;
  /** 最近一筆有記到的曲名；都沒有是 null */
  title: string | null;
  method: WaitMethod;
  count: number;
  /** 正確率最高的一輪（同分取較新的） */
  best: WaitScore;
  latest: WaitScore;
  /** 新到舊 */
  runs: WaitScore[];
}

/** 只留這一把琴的，照曲子與練法分組，最近練過的在前 */
export function groupWaitScores(list: WaitScore[], inst: WaitInstrument): WaitGroup[] {
  const map = new Map<string, WaitScore[]>();
  for (const r of list) {
    if (r.instrument !== inst) continue;
    const k = `${r.songKey}|${r.method}`;
    const arr = map.get(k);
    if (arr) arr.push(r);
    else map.set(k, [r]);
  }
  const groups: WaitGroup[] = [];
  for (const arr of map.values()) {
    const runs = [...arr].sort((a, b) => b.at - a.at);
    let best = runs[0];
    for (const r of runs) if ((r.accuracy ?? -1) > (best.accuracy ?? -1)) best = r;
    groups.push({
      songKey: runs[0].songKey,
      title: runs.find((r) => r.title)?.title ?? null,
      method: runs[0].method,
      count: runs.length,
      best,
      latest: runs[0],
      runs,
    });
  }
  return groups.sort((a, b) => b.latest.at - a.latest.at);
}
