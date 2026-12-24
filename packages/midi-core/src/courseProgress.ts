/**
 * 入門課程的進度：怎樣算練完一課，與這台裝置上的紀錄（localStorage，不同步）。純邏輯，儲存由呼叫的人傳進來。
 *
 * 一課算完成要同時符合：
 * - 從頭到尾一輪：從中間開始、只練循環的一段都不算；鋼琴兩手的曲子要兩手一起
 * - 有判定：和弦跟彈要開麥克風；鋼琴用螢幕鍵盤、電腦鍵盤是試玩，不算（和成績、段落熟練度同一條規則）
 * - 分數到門檻（LESSON_PASS）。速度不限：初學者放慢練是對的，入門課程看的是彈得完、彈得對
 * 沒練完的課不鎖，隨時可以開後面的。
 */
export const COURSE_PROGRESS_KEY = 'yt2midi.courseProgress';

/** 門檻（0–1），數字都是成績畫面上看得到的：等待模式的正確率、節奏模式的準時率、和弦跟彈準時的比例（漏掉的也算分母） */
export const LESSON_PASS = { wait: 0.8, rhythm: 0.7, chords: 0.6 } as const;
export type LessonRunMode = keyof typeof LESSON_PASS;

/** 沒完成的原因：試玩、只練一隻手、不是整首、沒開麥克風判定、分數不到 */
export type LessonMiss = 'trial' | 'hand' | 'partial' | 'unjudged' | 'score';

export interface LessonOutcome {
  mode: LessonRunMode;
  passed: boolean;
  miss: LessonMiss | null;
  /** 0–1；沒有判定是 null */
  score: number | null;
}

function outcome(mode: LessonRunMode, miss: Exclude<LessonMiss, 'score'> | null, score: number | null): LessonOutcome {
  const why = miss ?? (score === null ? 'unjudged' : score < LESSON_PASS[mode] ? 'score' : null);
  return { mode, passed: why === null, miss: why, score };
}

/** 照音符彈的一輪（鋼琴、TAB） */
export function judgeNotesRun(r: {
  mode: 'wait' | 'rhythm';
  startStep: number;
  /** 這一輪練了（節奏模式：判了）幾組 */
  steps: number;
  totalSteps: number;
  /** 正確率或準時率 */
  score: number | null;
  trial: boolean;
  /** 該彈的手都彈了 */
  allHands: boolean;
}): LessonOutcome {
  const full = r.startStep === 0 && r.totalSteps > 0 && r.steps >= r.totalSteps;
  return outcome(r.mode, r.trial ? 'trial' : !r.allHands ? 'hand' : !full ? 'partial' : null, r.score);
}

/**
 * 彈完的一輪和弦跟彈。events：譜上有幾個和弦；results：每次換和弦的判定（index 是第幾個和弦）。
 * 判到的和弦可以少一個（沒有預備拍時第一個不判）或一成以內，再多就當成不是整首。
 */
export function judgeChordRun(r: { mic: boolean; events: number; results: readonly { index: number; verdict: string }[] }): LessonOutcome {
  if (!r.mic || !r.results.some((x) => x.verdict !== 'missed')) return outcome('chords', 'unjudged', null);
  const judged = new Set(r.results.map((x) => x.index)).size;
  const full = r.events - judged <= Math.max(1, Math.floor(r.events * 0.1));
  return outcome('chords', full ? null : 'partial', r.results.filter((x) => x.verdict === 'onTime').length / r.results.length);
}

export interface LessonRecord {
  /** 第一次完成的時間（epoch ms） */
  at: number;
  /** 完成時的分數，之後彈得更好就更新 */
  score: number;
  mode: LessonRunMode;
}

export type CourseProgress = Readonly<Record<string, LessonRecord>>;

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function isRecord(v: unknown): v is LessonRecord {
  const o = v as LessonRecord | null;
  return !!o && typeof o === 'object' && Number.isFinite(o.at) && Number.isFinite(o.score) && typeof o.mode === 'string' && o.mode in LESSON_PASS;
}

/** 完成的課；壞掉的資料當沒有 */
export function loadCourseProgress(s: StorageLike | null): CourseProgress {
  try {
    const v = JSON.parse(s?.getItem(COURSE_PROGRESS_KEY) ?? '{}') as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, r]) => isRecord(r)));
  } catch {
    return {};
  }
}

/** 記下完成的一課（沒通過的不記）。回傳寫入有沒有成功 */
export function saveLessonDone(id: string, o: LessonOutcome, s: StorageLike | null, now: number): boolean {
  if (!o.passed || o.score === null || !s) return false;
  const all = loadCourseProgress(s);
  const old = all[id];
  if (old && old.score >= o.score) return true;
  try {
    s.setItem(COURSE_PROGRESS_KEY, JSON.stringify({ ...all, [id]: { at: old?.at ?? now, score: o.score, mode: o.mode } }));
    return true;
  } catch {
    return false;
  }
}

/** 接下來練哪一課：照順序第一個還沒完成的；全部完成是 undefined */
export const nextLesson = <T extends { id: string }>(lessons: readonly T[], done: CourseProgress): T | undefined => lessons.find((l) => !done[l.id]);
