/**
 * 選歌畫面（/midi 的曲庫、/chords 的練習頁）的規則：一首練得多熟、從哪裡接著練、怎麼分組與排序。純計算，不碰儲存。
 *
 * 熟悉度只看已經有的練習紀錄，每一種練法（鋼琴：手 × 模式；TAB：練法 × 模式；和弦跟彈）是一份 PracticeTrace：
 * - 還沒練：沒有任何練習紀錄。只是打開過不算
 * - 熟了：至少有一種練法夠好，而且那種練法沒有留下弱點。
 *     夠好 ＝ 最近一次整首的成績，或每一段的成績，都在 WEAK_LEVEL（85%）以上。
 *     弱點 ＝ 練過的段落低於 85%，或有換和弦低於 85%
 *     只練一隻手（partial）再好也不算熟：那不是整首
 * - 練習中：其他有紀錄的
 * 85% 跟「今天練什麼」用同一條線，兩個地方說的才不會不一樣。
 */
import { WEAK_LEVEL, weakestSection, type ChangeSpot } from './practiceFocus';

export type Familiarity = 'new' | 'learning' | 'known';

/** 一種練法的紀錄。way 是呼叫的人自己的資料（哪隻手、哪個模式），原樣帶回來 */
export interface PracticeTrace<W = unknown> {
  way: W;
  /** 最後練的時間（epoch ms） */
  at: number;
  /** 最近一次整首的成績（0–1）；沒有判定是 null */
  full?: number | null;
  /** 每一段的成績（0–1）；沒練過的段落是 null */
  sections?: readonly (number | null)[];
  /** 最弱的換和弦；都夠準是 null */
  change?: ChangeSpot | null;
  /** 只是曲子的一部分（例如只練右手） */
  partial?: boolean;
}

const hasWeakSpot = (t: PracticeTrace) => !!t.change || !!weakestSection(t.sections ?? []);

function solid(t: PracticeTrace): boolean {
  if (t.partial || hasWeakSpot(t)) return false;
  const all = !!t.sections?.length && t.sections.every((x) => x !== null);
  return all || (t.full ?? 0) >= WEAK_LEVEL;
}

export function familiarity(traces: readonly PracticeTrace[]): Familiarity {
  if (!traces.length) return 'new';
  return traces.some(solid) ? 'known' : 'learning';
}

/** 從哪裡接著練 */
export type CarryOn<W = unknown> =
  /** 最弱的換和弦 */
  | { kind: 'change'; way: W; change: ChangeSpot }
  /** 最弱的一段（從 0 開始） */
  | { kind: 'weak'; way: W; section: number }
  /** 還沒練到的第一段（從 0 開始） */
  | { kind: 'next'; way: W; section: number };

/** 看最近練的那種練法：先弱點，再還沒練到的段落。已經熟了、或紀錄裡沒有位置就是 null */
export function carryOn<W>(traces: readonly PracticeTrace<W>[]): CarryOn<W> | null {
  if (familiarity(traces) !== 'learning') return null;
  for (const t of [...traces].sort((a, b) => b.at - a.at)) {
    if (t.change) return { kind: 'change', way: t.way, change: t.change };
    const s = t.sections ?? [];
    const weak = weakestSection(s);
    if (weak) return { kind: 'weak', way: t.way, section: weak.index };
    const next = s.indexOf(null);
    if (next >= 0 && s.some((x) => x !== null)) return { kind: 'next', way: t.way, section: next };
  }
  return null;
}

export type ShelfSource = 'file' | 'recording' | 'transcription' | 'lesson' | 'demo';
export type ShelfKind = 'chords' | 'tab';
export type ShelfBy = 'status' | 'source' | 'kind';

export interface ShelfItem {
  id: string;
  status: Familiarity;
  source: ShelfSource;
  /** 吉他、烏克麗麗才有 */
  kind?: ShelfKind;
  /** 最後練習或開啟（epoch ms）；沒有是 null */
  last: number | null;
  /** 釘選的時間；沒釘是 null */
  pinnedAt: number | null;
}

const ORDER = {
  status: ['new', 'learning', 'known'],
  source: ['file', 'recording', 'transcription', 'lesson', 'demo'],
  kind: ['chords', 'tab'],
} as const;

export type GroupKey = (typeof ORDER)[ShelfBy][number];

export interface ShelfGroup<T> {
  key: GroupKey;
  items: T[];
}

/**
 * 分組，一首都不少；空的組不列。組裡面：釘選的在前（最近釘的優先），再來最近練的，
 * 沒練過的照原來的順序（課程就是第幾課）。chordsFirst：和弦譜排在 TAB 前面（烏克麗麗以彈唱為主）
 */
export function groupShelf<T extends ShelfItem>(items: readonly T[], by: ShelfBy, chordsFirst = false): ShelfGroup<T>[] {
  const tab = (x: T) => Number(chordsFirst && x.kind === 'tab');
  const sorted = [...items].sort(
    (a, b) =>
      Number(b.pinnedAt !== null) - Number(a.pinnedAt !== null) ||
      (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0) ||
      tab(a) - tab(b) ||
      (b.last ?? -1) - (a.last ?? -1),
  );
  return ORDER[by].map((key) => ({ key, items: sorted.filter((x) => x[by] === key) })).filter((g) => g.items.length > 0);
}

/** 「接著練」那一疊最多幾張 */
export const PILE_LIMIT = 5;

/**
 * 「接著練」的順序：最近練的在最上面，下一課夾在前三張裡（一定看得到露出來的邊）。
 * - first：一定放最上面的那一張（剛開著、還沒有紀錄的曲子）
 * - alternate：第二張換成另一種（吉他的和弦與 TAB 一樣重）
 * 什麼都沒練過時從下一課開始；連課都練完了就照原來的順序
 */
export function carryQueue<T extends ShelfItem>(items: readonly T[], opts: { next?: string; first?: string; alternate?: boolean } = {}): T[] {
  const top = items.find((x) => x.id === opts.first);
  const recent = items.filter((x) => x.last !== null && x !== top).sort((a, b) => b.last! - a.last!);
  if (top) recent.unshift(top);
  if (opts.alternate && recent.length > 2) {
    const other = recent.findIndex((x) => x.kind !== recent[0].kind);
    if (other > 1) recent.splice(1, 0, ...recent.splice(other, 1));
  }
  const lesson = items.find((x) => x.id === opts.next);
  const at = lesson ? recent.indexOf(lesson) : -1;
  if (lesson && (at < 0 || at > 2)) {
    if (at > 2) recent.splice(at, 1);
    recent.splice(Math.min(2, recent.length), 0, lesson);
  }
  return (recent.length ? recent : [...items]).slice(0, PILE_LIMIT);
}

/** 差幾個日曆天（今天是 0）；時鐘往回調過也不會是負的 */
export function daysAgo(at: number, now: number): number {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  return Math.max(0, day(now) - day(at));
}

/** 曲名拆成兩行排版，字一個都不少：「小星星 Twinkle Twinkle」、「歡樂頌（示範）」。拆不開就整個是 main */
export function splitTitle(title: string): { main: string; tail: string } {
  const t = title.trim();
  const m = /^([\u3400-\u9fff]{2,})\s+(.+)$/.exec(t) ?? /^([^（]+)(（.+）)$/.exec(t);
  return m ? { main: m[1].trim(), tail: m[2] } : { main: t, tail: '' };
}

/** 字寬的估計（單位 em）：整行，和最長、不能斷開的一個字。用來決定標題的字級，不用真的去量 */
export function titleEm(text: string): { line: number; word: number } {
  let line = 0;
  let run = 0;
  let word = 1;
  for (const c of text) {
    const wide = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(c);
    const w = wide ? 1 : /[A-Z0-9MWmw_@#%&]/.test(c) ? 0.68 : c === ' ' ? 0.28 : /[iljtfr.,'’!|:;()-]/.test(c) ? 0.36 : 0.54;
    line += w;
    run = wide || c === ' ' ? 0 : run + w;
    word = Math.max(word, run);
  }
  return { line, word };
}
