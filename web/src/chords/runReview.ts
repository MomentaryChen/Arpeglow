/**
 * 剛彈完的這一輪：每次換和弦的判定（只在記憶體裡，不存）→ 每個和弦標什麼、最該練的是哪個轉換。純計算。
 */
import type { ChordEvent } from '@arpeglow/midi-core/chordSheet';
import type { ChangeResult, TimingTally, TimingVerdict } from './listenTiming';

export interface RunReview {
  tally: TimingTally;
  results: readonly ChangeResult[];
}

export interface WeakChange {
  from: string;
  to: string;
  /** 沒對上的是第幾個和弦事件（換到它的時候），照譜的順序，不重複 */
  events: number[];
  /** 這個轉換判定了幾次、沒對上幾次 */
  total: number;
  bad: number;
  early: number;
  late: number;
  missed: number;
}

const SEVERITY: Record<TimingVerdict, number> = { onTime: 0, early: 1, late: 2, missed: 3 };

/** 每個和弦事件標哪個判定：重複彈過好幾次時標最常出現的，一樣多就標比較差的 */
export function verdictByEvent(results: readonly ChangeResult[]): Map<number, TimingVerdict> {
  const counts = new Map<number, Map<TimingVerdict, number>>();
  for (const r of results) {
    const c = counts.get(r.index) ?? new Map<TimingVerdict, number>();
    c.set(r.verdict, (c.get(r.verdict) ?? 0) + 1);
    counts.set(r.index, c);
  }
  const out = new Map<number, TimingVerdict>();
  for (const [index, c] of counts) {
    out.set(index, [...c].sort((a, b) => b[1] - a[1] || SEVERITY[b[0]] - SEVERITY[a[0]])[0][0]);
  }
  return out;
}

/**
 * 最弱的轉換：沒對上的次數最多的那一組（C 換 G），一樣多時看比例、再看先出現的。
 * 第一個和弦（前面沒有和弦）、前後同一個和弦的不算轉換。全部都準就是 null。
 */
export function weakestChange(events: readonly ChordEvent[], results: readonly ChangeResult[]): WeakChange | null {
  const pairs = new Map<string, WeakChange>();
  for (const r of results) {
    const to = events[r.index];
    const from = events[r.index - 1];
    if (!to || !from || from.chord === to.chord) continue;
    const key = `${from.chord}\n${to.chord}`;
    let p = pairs.get(key);
    if (!p) pairs.set(key, (p = { from: from.chord, to: to.chord, events: [], total: 0, bad: 0, early: 0, late: 0, missed: 0 }));
    p.total++;
    if (r.verdict === 'onTime') continue;
    p.bad++;
    p[r.verdict]++;
    if (!p.events.includes(r.index)) p.events.push(r.index);
  }
  let best: WeakChange | null = null;
  for (const p of pairs.values()) {
    p.events.sort((a, b) => a - b);
    if (p.bad && (!best || p.bad > best.bad || (p.bad === best.bad && p.bad / p.total > best.bad / best.total))) best = p;
  }
  return best;
}
