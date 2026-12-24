/**
 * 小練習（/drills）裡「一題一題問」的共用邏輯：出題、答錯的題多出現、算分。
 * 認音（noteDrill.ts）與指板找音（fretDrill.ts）共用。純計算，不碰 DOM；亂數由外面給，測試才能重現。
 */

/** 0（含）到 1（不含）的亂數 */
export type Rng = () => number;

/** 給一個整數種子，回傳固定的亂數序列（mulberry32） */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 照權重挑一個；權重全是 0 時平均挑 */
export function pickWeighted<T>(items: readonly T[], weight: (x: T) => number, rng: Rng): T {
  const ws = items.map((x) => Math.max(0, weight(x)));
  const total = ws.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

export interface QuizItem {
  id: string;
  /** 平常出現的機會，預設 1 */
  weight?: number;
}

/** 每一題「還不熟」的程度：答錯加、答對減，0 是熟了。跨次保留（drillRecords.ts） */
export type MissMap = Readonly<Record<string, number>>;

/** 答錯一次加多少、最多到多少 */
export const MISS_STEP = 2;
export const MISS_MAX = 6;
/** 答錯的題隔幾題一定再問一次 */
export const RETURN_AFTER = 3;
/** 這一輪已經問過（而且沒有不熟）的題，再出現的機會變成幾倍 */
const SEEN_FACTOR = 0.35;

/** 出題的牌堆 */
export class QuizDeck<T extends QuizItem> {
  private readonly misses: Map<string, number>;
  private readonly seen = new Set<string>();
  /** 答錯、等著再問的題：第幾題（含）之後要問 */
  private due: { id: string; at: number }[] = [];
  private asked = 0;
  private last: string | null = null;

  constructor(
    private readonly items: readonly T[],
    private readonly rng: Rng,
    misses: MissMap = {},
  ) {
    if (!items.length) throw new Error('QuizDeck: no items');
    this.misses = new Map(items.filter((i) => misses[i.id] > 0).map((i) => [i.id, Math.min(MISS_MAX, misses[i.id])]));
  }

  weightOf(item: T): number {
    const miss = this.misses.get(item.id) ?? 0;
    const base = item.weight ?? 1;
    return miss > 0 ? base * (1 + miss) : base * (this.seen.has(item.id) ? SEEN_FACTOR : 1);
  }

  /** 下一題：到期的錯題優先，其他照權重；不會連續兩題一樣（只有一題可問時除外） */
  next(): T {
    const n = this.asked++;
    const i = this.due.findIndex((d) => d.at <= n && d.id !== this.last);
    let item: T | undefined;
    if (i >= 0) {
      const [d] = this.due.splice(i, 1);
      item = this.items.find((x) => x.id === d.id);
    }
    if (!item) {
      const pool = this.items.filter((x) => x.id !== this.last);
      item = pickWeighted(pool.length ? pool : this.items, (x) => this.weightOf(x), this.rng);
      // 剛好抽到還在等的錯題：這次就算再問過了
      this.due = this.due.filter((d) => d.id !== item!.id);
    }
    this.last = item.id;
    this.seen.add(item.id);
    return item;
  }

  /** 記下剛才那一題第一次答的結果 */
  record(id: string, correct: boolean) {
    const m = this.misses.get(id) ?? 0;
    if (correct) {
      if (m > 1) this.misses.set(id, m - 1);
      else this.misses.delete(id);
      return;
    }
    this.misses.set(id, Math.min(MISS_MAX, m + MISS_STEP));
    this.due = this.due.filter((d) => d.id !== id);
    this.due.push({ id, at: this.asked + RETURN_AFTER - 1 });
  }

  missMap(): Record<string, number> {
    return Object.fromEntries(this.misses);
  }
}

/** 一題想太久（離開座位、接電話）只算這麼多毫秒，平均時間才有意義 */
export const MAX_ANSWER_MS = 15_000;

export interface QuizAnswer {
  id: string;
  /** 第一次就答對 */
  correct: boolean;
  /** 出題到第一次作答的毫秒 */
  ms: number;
}

export interface QuizSummary {
  total: number;
  correct: number;
  /** 0–100 的整數 */
  score: number;
  /** 平均作答時間（毫秒）；沒有作答是 null */
  avgMs: number | null;
  /** 答錯過的題，錯最多次的在前面 */
  missed: { id: string; times: number }[];
}

export function summarizeQuiz(answers: readonly QuizAnswer[]): QuizSummary {
  const total = answers.length;
  const correct = answers.filter((a) => a.correct).length;
  const times = new Map<string, number>();
  for (const a of answers) if (!a.correct) times.set(a.id, (times.get(a.id) ?? 0) + 1);
  return {
    total,
    correct,
    score: total ? Math.round((correct / total) * 100) : 0,
    avgMs: total ? Math.round(answers.reduce((s, a) => s + a.ms, 0) / total) : null,
    missed: [...times].map(([id, n]) => ({ id, times: n })).sort((a, b) => b.times - a.times),
  };
}

/** 一輪幾題：約兩分鐘 */
export const QUIZ_LENGTH = 20;

/**
 * right = 第一次就答對；wrong = 第一次答錯（顯示答案，等使用者照著按一次）；
 * again = 看了答案還是按錯；fixed = 答錯之後按到了對的
 */
export type AttemptResult = 'right' | 'wrong' | 'again' | 'fixed';

/** 一輪問答：每題只算第一次的答案，答錯要按到對的才會到下一題 */
export class QuizSession<T extends QuizItem> {
  private readonly deck: QuizDeck<T>;
  readonly answers: QuizAnswer[] = [];
  current: T;
  /** ask = 等第一次作答；fix = 答錯了，等按到對的；shown = 這題結束，等 advance() */
  phase: 'ask' | 'fix' | 'shown' = 'ask';
  finished = false;

  constructor(
    items: readonly T[],
    rng: Rng,
    readonly length = QUIZ_LENGTH,
    misses: MissMap = {},
  ) {
    this.deck = new QuizDeck(items, rng, misses);
    this.current = this.deck.next();
  }

  /** 現在第幾題（1 開始） */
  get number(): number {
    return this.answers.length + (this.phase === 'ask' ? 1 : 0);
  }

  /** 作答。這題已經結束（等下一題）時回傳 null */
  attempt(correct: boolean, ms: number): AttemptResult | null {
    if (this.finished || this.phase === 'shown') return null;
    if (this.phase === 'fix') {
      if (!correct) return 'again';
      this.phase = 'shown';
      return 'fixed';
    }
    this.answers.push({ id: this.current.id, correct, ms: Math.min(MAX_ANSWER_MS, Math.max(0, Math.round(ms))) });
    this.deck.record(this.current.id, correct);
    this.phase = correct ? 'shown' : 'fix';
    return correct ? 'right' : 'wrong';
  }

  /** 到下一題；全部問完時 finished 變成 true，回傳 false */
  advance(): boolean {
    if (this.finished || this.phase !== 'shown') return false;
    if (this.answers.length >= this.length) {
      this.finished = true;
      return false;
    }
    this.current = this.deck.next();
    this.phase = 'ask';
    return true;
  }

  summary(): QuizSummary {
    return summarizeQuiz(this.answers);
  }

  missMap(): Record<string, number> {
    return this.deck.missMap();
  }
}
