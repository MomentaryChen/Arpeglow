/**
 * 「今天練什麼」：從已經有的成績挑出最該練的幾個地方（純計算）。
 * - 鋼琴：段落熟練度（sectionMastery）裡最弱的段落
 * - 吉他、烏克麗麗：麥克風判過的和弦跟彈裡最弱的換和弦，和分數低的 TAB
 *
 * 換和弦與 TAB 段落的弱點以前練完就沒了，所以另外留一份（WeakSpots，web 存成 yt2midi.weakSpots，只在這台裝置）。
 */

/** 0–1 的成績低於這個才建議 */
export const WEAK_LEVEL = 0.85;
/** 一次最多建議幾個 */
export const FOCUS_LIMIT = 3;
/** 超過這麼久沒碰的排到後面：先練最近在練的 */
export const STALE_MS = 60 * 24 * 60 * 60 * 1000;
/** 和弦、TAB 各最多記幾首，超過時最久沒練的先刪 */
export const MAX_WEAK_SONGS = 60;

// ---------- 弱點的紀錄 ----------

export interface ChangeSpot {
  from: string;
  to: string;
  /** 沒對上的第一個和弦事件（換到它的時候） */
  index: number;
  bad: number;
  total: number;
}

export interface ChordSpots {
  /** 和弦順序的簽名：譜改過（或簡化和弦開關不同）就重新記 */
  sig: string;
  at: number;
  changes: ChangeSpot[];
}

export interface TabSpots {
  /** 段落簽名（sections.ts 的 sectionSignature） */
  sig: string;
  at: number;
  /** 每一段最近一次的成績（0–1）；沒練過是 null */
  s: (number | null)[];
}

export interface WeakSpots {
  chords: Record<string, ChordSpots>;
  tabs: Record<string, TabSpots>;
}

export type StringInstrument = 'guitar' | 'ukulele';

/** source：sheet:<id> 或 demo:<id> */
export const chordSpotKey = (instrument: StringInstrument, source: string) => `${instrument}|${source}`;
export const tabSpotKey = (instrument: StringInstrument, songKey: string, method: string, mode: string) => `${instrument}|${songKey}|${method}|${mode}`;

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

function validChange(c: unknown): c is ChangeSpot {
  const o = obj(c);
  return typeof o.from === 'string' && typeof o.to === 'string' && num(o.index) && num(o.bad) && num(o.total) && o.bad >= 0 && o.total >= o.bad && o.total > 0;
}

export function parseWeakSpots(raw: string | null | undefined): WeakSpots {
  const out: WeakSpots = { chords: {}, tabs: {} };
  let v: Record<string, unknown>;
  try {
    v = obj(JSON.parse(raw ?? '{}'));
  } catch {
    return out;
  }
  for (const [k, e] of Object.entries(obj(v.chords))) {
    const o = obj(e);
    if (typeof o.sig === 'string' && num(o.at) && Array.isArray(o.changes) && o.changes.every(validChange)) out.chords[k] = { sig: o.sig, at: o.at, changes: o.changes };
  }
  for (const [k, e] of Object.entries(obj(v.tabs))) {
    const o = obj(e);
    if (typeof o.sig === 'string' && num(o.at) && Array.isArray(o.s) && o.s.every((x) => x === null || (num(x) && x >= 0 && x <= 1)))
      out.tabs[k] = { sig: o.sig, at: o.at, s: o.s as (number | null)[] };
  }
  return out;
}

function capped<T extends { at: number }>(map: Record<string, T>): Record<string, T> {
  const keys = Object.keys(map).sort((a, b) => map[b].at - map[a].at);
  return Object.fromEntries(keys.slice(0, MAX_WEAK_SONGS).map((k) => [k, map[k]]));
}

/** 一輪裡每一種換和弦（前後不同的和弦）判了幾次、沒對上幾次 */
export function changeSpots(chords: readonly string[], results: readonly { index: number; verdict: string }[]): ChangeSpot[] {
  const pairs = new Map<string, ChangeSpot>();
  for (const r of results) {
    const from = chords[r.index - 1];
    const to = chords[r.index];
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${from}\n${to}`;
    let p = pairs.get(key);
    if (!p) pairs.set(key, (p = { from, to, index: r.index, bad: 0, total: 0 }));
    p.total++;
    if (r.verdict === 'onTime') continue;
    // 要從沒對上的那一次開始練，不是第一次出現的地方
    p.index = p.bad ? Math.min(p.index, r.index) : r.index;
    p.bad++;
  }
  return [...pairs.values()];
}

/** 記下一輪和弦跟彈：這一輪練到的換和弦用新的結果，沒練到的留著（只循環一個轉換時，其他弱點不會不見） */
export function withChordRun(w: WeakSpots, key: string, sig: string, spots: readonly ChangeSpot[], at: number): WeakSpots {
  if (!spots.length) return w;
  const old = w.chords[key];
  const same = (a: ChangeSpot, b: ChangeSpot) => a.from === b.from && a.to === b.to;
  const kept = old && old.sig === sig ? old.changes.filter((c) => !spots.some((s) => same(s, c))) : [];
  return { ...w, chords: capped({ ...w.chords, [key]: { sig, at, changes: [...kept, ...spots] } }) };
}

/** 記下一輪 TAB：這一輪練到的段落換成新的成績 */
export function withTabRun(w: WeakSpots, key: string, sig: string, count: number, scores: readonly { index: number; score: number }[], at: number): WeakSpots {
  if (!scores.length) return w;
  const old = w.tabs[key];
  const s: (number | null)[] = old && old.sig === sig && old.s.length === count ? old.s.slice() : new Array<number | null>(count).fill(null);
  for (const x of scores) if (x.index >= 0 && x.index < count) s[x.index] = Math.round(Math.max(0, Math.min(1, x.score)) * 100) / 100;
  return { ...w, tabs: capped({ ...w.tabs, [key]: { sig, at, s } }) };
}

/** 最弱的一段；都練過而且夠好、或沒練過是 null */
export function weakestSection(levels: readonly (number | null)[]): { index: number; level: number } | null {
  let best: { index: number; level: number } | null = null;
  levels.forEach((level, index) => {
    if (level !== null && level < WEAK_LEVEL && (!best || level < best.level)) best = { index, level };
  });
  return best;
}

/** 換和弦的成績。判的次數少時往中間拉，只判一次就錯的不會排在十次錯八次的前面 */
const changeRank = (c: ChangeSpot) => (c.total - c.bad + 1) / (c.total + 2);

/** 最弱的換和弦；都夠準是 null */
export function weakestSpot(changes: readonly ChangeSpot[]): ChangeSpot | null {
  const weak = changes.filter((c) => c.bad > 0 && 1 - c.bad / c.total < WEAK_LEVEL);
  return weak.sort((a, b) => changeRank(a) - changeRank(b) || a.index - b.index)[0] ?? null;
}

// ---------- 挑今天要練的 ----------

export interface FocusCandidate {
  /** 同一首的先只挑一個 */
  song: string;
  /** 0–1，越低越該練 */
  level: number;
  /** 最後練的時間（epoch ms） */
  at: number;
  /** 種類；prefer 用 */
  kind: 'section' | 'chord' | 'tab';
}

/** 換和弦要用的 level（和段落的成績放在一起比） */
export const changeLevel = changeRank;

/**
 * 挑最多 limit 個：先看最近有在練的、再看成績低的；每一首先挑一個，還有空位才挑同一首的第二個。
 * prefer：這種排前面（烏克麗麗以彈唱為主，和弦先、TAB 後）
 */
export function pickFocus<T extends FocusCandidate>(list: readonly T[], now: number, prefer?: FocusCandidate['kind'], limit = FOCUS_LIMIT): T[] {
  const late = (c: T) => Number(now - c.at > STALE_MS);
  const other = (c: T) => Number(!!prefer && c.kind !== prefer);
  const sorted = list
    .filter((c) => c.level < WEAK_LEVEL)
    .sort((a, b) => late(a) - late(b) || other(a) - other(b) || a.level - b.level || b.at - a.at);
  const seen = new Set<string>();
  const first: T[] = [];
  const rest: T[] = [];
  for (const c of sorted) {
    if (seen.has(c.song)) rest.push(c);
    else first.push(c);
    seen.add(c.song);
  }
  return [...first, ...rest].slice(0, limit);
}
