/**
 * 吉他、烏克麗麗「節奏遊戲」的分數、連擊、這一段的準確率（純邏輯，不碰畫面）。
 *
 * 輸入是一串判定結果，照判定的先後排：
 * - 節奏模式：RhythmPractice.recent() 的結果（verdict 是 onTime / early / late / missed，deltaMs 漏彈是 null）。
 * - 等待模式：彈完一組就是一個 hit（彈對才走，沒有時間差）；那一組按錯過音時 wrong = true。
 * 只看 verdict 字串：之後多了別的判定（例如錯音）不認得時當成「有彈到、不準」，不會壞掉。
 */

export interface GameJudgement {
  /** 第幾組（steps 的索引） */
  index: number;
  /** 那一組的歌曲時間（秒） */
  time: number;
  /** onTime / early / late / missed（節奏模式）或 hit（等待模式） */
  verdict: string;
  deltaMs?: number | null;
  /** 等待模式：這一組按錯過音 */
  wrong?: boolean;
}

/** 每一組的基本分 */
export const GAME_POINTS = { perfect: 100, good: 60, missed: 0 } as const;
/** 連擊每滿幾組，倍率加一級 */
export const COMBO_STEP = 10;
/** 每一級加多少倍率，最多幾級（1 + 4 × 0.25 = 2 倍） */
export const COMBO_BONUS = 0.25;
export const COMBO_MAX_LEVEL = 4;

export type GameGrade = 'perfect' | 'good' | 'missed';

/** 一組的等級：準（或等待模式乾淨彈完）= perfect；早、晚、按錯過 = good；漏掉 = missed */
export function gradeOf(j: Pick<GameJudgement, 'verdict' | 'wrong'>): GameGrade {
  if (j.verdict === 'missed') return 'missed';
  if (j.verdict === 'onTime' || (j.verdict === 'hit' && !j.wrong)) return 'perfect';
  return 'good';
}

/** 連擊 n 組時的倍率 */
export function comboMultiplier(combo: number): number {
  return 1 + Math.min(COMBO_MAX_LEVEL, Math.floor(Math.max(0, combo) / COMBO_STEP)) * COMBO_BONUS;
}

export interface GameScore {
  score: number;
  /** 現在連續幾組沒漏掉 */
  combo: number;
  maxCombo: number;
  /** 判完幾組（含漏掉） */
  judged: number;
  perfect: number;
  good: number;
  missed: number;
}

/**
 * 整串判定的分數：每一組基本分 × 判這一組時的連擊倍率（含這一組），四捨五入成整數。
 * 漏掉一組連擊歸零。
 */
export function gameScore(js: readonly Pick<GameJudgement, 'verdict' | 'wrong'>[]): GameScore {
  const out: GameScore = { score: 0, combo: 0, maxCombo: 0, judged: 0, perfect: 0, good: 0, missed: 0 };
  for (const j of js) {
    const grade = gradeOf(j);
    out.judged++;
    out[grade]++;
    if (grade === 'missed') {
      out.combo = 0;
      continue;
    }
    out.combo++;
    if (out.combo > out.maxCombo) out.maxCombo = out.combo;
    out.score += Math.round(GAME_POINTS[grade] * comboMultiplier(out.combo));
  }
  return out;
}

/**
 * 某一段（start ≤ time < end）的準確率：準（等待模式乾淨彈完）的組 ÷ 這一段判完的組（漏掉也算分母）。
 * 跟節奏模式的「準時率」同一個算法。這一段還沒判任何一組是 null。
 */
export function sectionAccuracy(js: readonly Pick<GameJudgement, 'time' | 'verdict' | 'wrong'>[], range: { start: number; end: number }): number | null {
  let n = 0;
  let good = 0;
  for (const j of js) {
    if (j.time < range.start - 1e-6 || j.time >= range.end - 1e-6) continue;
    n++;
    if (gradeOf(j) === 'perfect') good++;
  }
  return n ? good / n : null;
}

/**
 * 等待模式的判定：從 first 組到 idx − 1 組都彈完了，每一組是一個 hit。
 * wrongAt 是按錯時那一組的 waitAt（Practice.missSpots 的 at），對得上的那組記 wrong。
 */
export function waitJudgements(
  steps: readonly { time: number; waitAt: number }[],
  first: number,
  idx: number,
  wrongAt: readonly number[] = [],
): GameJudgement[] {
  const wrong = new Set(wrongAt.map((t) => Math.round(t * 1000)));
  const out: GameJudgement[] = [];
  for (let i = Math.max(0, first); i < Math.min(idx, steps.length); i++) {
    out.push({ index: i, time: steps[i].time, verdict: 'hit', deltaMs: null, wrong: wrong.has(Math.round(steps[i].waitAt * 1000)) });
  }
  return out;
}
