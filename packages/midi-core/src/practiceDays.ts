/**
 * 每天練了多久（純計算，不碰瀏覽器儲存；儲存在 web/src/practiceDays.ts）：
 * - 每一天、每一把琴：真的在練的秒數、練完幾輪、那天的目標（分鐘）
 * - 每日目標的進度、連續達標幾天、最近 7 天的摘要
 * - ActiveTimer：等你彈的時候人走開了，不要一直算進去
 *
 * 一天照這台裝置的時區切（Date 的本地時間）。跨過午夜的一段照午夜分到兩天。
 */

export type PracticeInstrument = 'piano' | 'guitar' | 'ukulele';
export const PRACTICE_INSTRUMENTS: readonly PracticeInstrument[] = ['piano', 'guitar', 'ukulele'];

export interface DayPractice {
  /** 真的在練的秒數 */
  sec: number;
  /** 練到曲子結尾的次數 */
  runs: number;
  /** 那天的每日目標（分鐘；0 = 關閉）：之後改目標，過去的日子還是照當時的目標算 */
  goal: number;
}

/** 日期（YYYY-MM-DD，本地時區）→ 每一把琴 */
export type PracticeDays = Record<string, Partial<Record<PracticeInstrument, DayPractice>>>;

/** 每天的目標可以選的分鐘數；0 = 關閉 */
export const GOAL_CHOICES: readonly number[] = [0, 5, 10, 15, 20, 30, 45, 60];
/** 還沒選過時的目標：短到每天做得到，先養成習慣 */
export const DEFAULT_GOAL_MIN = 10;
/** 最多留幾天，超過時最舊的先刪 */
export const MAX_PRACTICE_DAYS = 400;
/** 一段最多算多久：忘了關的循環不會變成練了一整晚 */
export const MAX_STRETCH_SEC = 60 * 60;

const pad = (n: number) => String(n).padStart(2, '0');

/** 這個時間在本地時區是哪一天 */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 往前（負）或往後幾天。用日曆算，不用 24 小時，換日光節約時間那天才不會錯 */
export function shiftDay(key: string, by: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by, 12).getTime());
}

const isDay = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k);
const count = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);

/** 讀回存下來的資料；看不懂的日子、琴略過 */
export function parsePracticeDays(raw: string | null | undefined): PracticeDays {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? '{}');
  } catch {
    return {};
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: PracticeDays = {};
  for (const [day, insts] of Object.entries(v as Record<string, unknown>)) {
    if (!isDay(day) || !insts || typeof insts !== 'object') continue;
    const row: PracticeDays[string] = {};
    for (const inst of PRACTICE_INSTRUMENTS) {
      const e = (insts as Record<string, unknown>)[inst] as Partial<DayPractice> | undefined;
      const sec = count(e?.sec);
      const runs = count(e?.runs);
      if (sec === null || runs === null) continue;
      row[inst] = { sec, runs, goal: count(e?.goal) ?? 0 };
    }
    if (Object.keys(row).length) out[day] = row;
  }
  return out;
}

/** 目標的存檔（每一把琴各自一個）；沒選過、看不懂是預設 */
export function parseGoals(raw: string | null | undefined): Record<PracticeInstrument, number> {
  let v: Record<string, unknown> = {};
  try {
    const x = JSON.parse(raw ?? '{}') as unknown;
    if (x && typeof x === 'object') v = x as Record<string, unknown>;
  } catch {
    /* 用預設 */
  }
  const one = (i: PracticeInstrument) => (GOAL_CHOICES.includes(v[i] as number) ? (v[i] as number) : DEFAULT_GOAL_MIN);
  return { piano: one('piano'), guitar: one('guitar'), ukulele: one('ukulele') };
}

/** 到 endMs 為止、連續 sec 秒的一段，照本地午夜分到每一天（舊的在前） */
export function splitByDay(endMs: number, sec: number): { day: string; sec: number }[] {
  const out: { day: string; sec: number }[] = [];
  let end = endMs;
  let left = Math.min(MAX_STRETCH_SEC, sec);
  while (left > 0) {
    const day = dayKey(end);
    const [y, m, d] = day.split('-').map(Number);
    const since = (end - new Date(y, m - 1, d).getTime()) / 1000;
    // 剛好午夜結束：整段都是前一天的
    if (since <= 0) {
      end -= 1;
      continue;
    }
    const part = Math.min(left, since);
    out.unshift({ day, sec: part });
    left -= part;
    end -= part * 1000 + 1;
  }
  return out;
}

/** 加上剛練的一段（到 at 為止的 sec 秒，加上練完的 runs 輪），回傳新的一份 */
export function addPractice(days: PracticeDays, inst: PracticeInstrument, add: { sec?: number; runs?: number }, goal: number, at: number): PracticeDays {
  const sec = count(add.sec) ?? 0;
  const runs = count(add.runs) ?? 0;
  if (!sec && !runs) return days;
  const next = { ...days };
  const put = (day: string, s: number, r: number) => {
    const old = next[day]?.[inst];
    next[day] = { ...next[day], [inst]: { sec: Math.round(((old?.sec ?? 0) + s) * 10) / 10, runs: (old?.runs ?? 0) + r, goal } };
  };
  for (const p of splitByDay(at, sec)) put(p.day, p.sec, 0);
  if (runs) put(dayKey(at), 0, runs);
  const keys = Object.keys(next).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_PRACTICE_DAYS))) delete next[k];
  return next;
}

/** 改了目標：今天照新的目標算，過去的不動 */
export function regoalToday(days: PracticeDays, inst: PracticeInstrument, goal: number, now: number): PracticeDays {
  const today = dayKey(now);
  const e = days[today]?.[inst];
  return e ? { ...days, [today]: { ...days[today], [inst]: { ...e, goal } } } : days;
}

export interface DayStatus extends DayPractice {
  day: string;
  met: boolean;
}

/** 某一天的狀況。那天目標關著就用現在的目標看 */
function statusOf(days: PracticeDays, inst: PracticeInstrument, day: string, goalNow: number, today: string): DayStatus {
  const e = days[day]?.[inst];
  const goal = day === today ? goalNow : e?.goal || goalNow;
  return { day, sec: e?.sec ?? 0, runs: e?.runs ?? 0, goal, met: goal > 0 && (e?.sec ?? 0) >= goal * 60 };
}

export interface PracticeSummary {
  today: DayStatus;
  /** 連續達標幾天。今天還沒達標時算到昨天（今天還沒過完，不算斷） */
  streak: number;
  /** 最近 7 天，舊的在前，最後一個是今天 */
  week: DayStatus[];
  weekSec: number;
  weekRuns: number;
  /** 最近 7 天有練的天數、達標的天數 */
  weekDays: number;
  weekMet: number;
}

export function summarizePractice(days: PracticeDays, inst: PracticeInstrument, goal: number, now: number): PracticeSummary {
  const todayKey = dayKey(now);
  const at = (day: string) => statusOf(days, inst, day, goal, todayKey);
  const today = at(todayKey);
  let streak = 0;
  if (goal > 0) {
    for (let day = today.met ? todayKey : shiftDay(todayKey, -1); at(day).met; day = shiftDay(day, -1)) streak++;
  }
  const week = Array.from({ length: 7 }, (_, i) => at(shiftDay(todayKey, i - 6)));
  return {
    today,
    streak,
    week,
    weekSec: week.reduce((a, d) => a + d.sec, 0),
    weekRuns: week.reduce((a, d) => a + d.runs, 0),
    weekDays: week.filter((d) => d.sec > 0 || d.runs > 0).length,
    weekMet: week.filter((d) => d.met).length,
  };
}

/** 兩次彈奏之間最多算這麼多毫秒：等待模式會一直等，人走開的時間不算練習 */
export const IDLE_MS = 30_000;

/** 練習的碼表：開始、每彈一下（touch）、停下來各打一個點，兩點之間最多算 IDLE_MS */
export class ActiveTimer {
  private last: number | null = null;
  private ms = 0;

  constructor(private readonly idleMs = IDLE_MS) {}

  start(now: number) {
    if (this.last === null) this.last = now;
  }

  touch(now: number) {
    if (this.last === null) return;
    this.ms += Math.min(this.idleMs, Math.max(0, now - this.last));
    this.last = now;
  }

  /** 拿走到現在為止累積的秒數。stop = false：先記下來，碼表繼續走 */
  take(now: number, stop = true): number {
    this.touch(now);
    if (stop) this.last = null;
    const sec = this.ms / 1000;
    this.ms = 0;
    return sec;
  }
}
