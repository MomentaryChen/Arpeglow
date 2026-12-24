/**
 * 「光軌」（吉他、烏克麗麗的節奏遊戲）：彈中的音浮上來，落在跑道上方一條往右上升的虛線弧上（品牌圖示那條弧），
 * 整首彈完就是這首歌自己的光軌；漏掉的音留一個暗的空位。純計算，Node 測試直接用，畫在 web 的 LightTrail.tsx。
 *
 * - 一組（buildSteps 的 Step）一個位置：判定是一組一組判的（和弦也是一組）。
 * - 弧照段落（sections.ts）切開：彈完的段縮得小小的、正在彈的段放大（大圓球寫品數）、還沒到的段只是淡淡的空位。
 * - 位置用 0–1 的弧長參數 u 表示（0 = 左下起點、1 = 右上終點），像素由畫的那一邊換算，窄螢幕也一樣用。
 */
import type { Practice, Step } from './practice';
import { RhythmPractice, type TimingVerdict } from './rhythm';
import { sectionIndexAt, type Section } from './sections';

/** 一個位置的狀態：亮（彈到了，早晚也算）、漏掉、還沒輪到（或這一輪沒練到） */
export type SlotState = 'pending' | 'lit' | 'missed';
/** 段落在光軌上的階段 */
export type SectionPhase = 'done' | 'current' | 'upcoming';

/** 弧的彎度：高度 = u 的這個次方（跟設計稿一樣，起頭平、往右上越翹越高） */
export const ARC_POWER = 1.7;
/** 段與段之間空多少（u） */
export const SECTION_GAP = 0.012;

/** 弧上 u 的位置：x、y 都是 0–1（y 往上算，0 = 最低） */
export function arcPoint(u: number): { x: number; y: number } {
  const t = Math.min(1, Math.max(0, u));
  return { x: t, y: Math.pow(t, ARC_POWER) };
}

/** 正在彈的段佔整條弧多少（其餘的段依組數分剩下的） */
export function currentShare(sectionCount: number): number {
  if (sectionCount <= 1) return 1;
  if (sectionCount === 2) return 0.65;
  return 0.55;
}

export interface TrailSlot {
  /** 第幾組（steps 的索引） */
  step: number;
  /** 在第幾段（sections 的索引） */
  section: number;
  /** 弧上的位置 0–1 */
  u: number;
  state: SlotState;
}

export interface TrailSection {
  index: number;
  phase: SectionPhase;
  /** 這一段在弧上的範圍 */
  u0: number;
  u1: number;
  /** 這一段有幾組 */
  total: number;
  lit: number;
  missed: number;
  /** 這一段第一組、最後一組的索引；沒有組是 -1 */
  first: number;
  last: number;
}

export interface TrailLayout {
  sections: TrailSection[];
  /** 依組的順序 */
  slots: TrailSlot[];
  /** 正在彈的段；整首練完（或沒有段落）是 -1 */
  current: number;
}

export interface TrailInput {
  steps: readonly Pick<Step, 'waitAt'>[];
  /** 這首曲子的段落；沒有就整首當一段 */
  sections: readonly Section[];
  /** 每一組的狀態（跟 steps 一樣長；少的當 pending） */
  states: readonly SlotState[];
  /** 正在彈的段（sections 的索引）。超出範圍（例如 sections.length）表示整首都彈完了 */
  current: number;
  /** 正在彈的段佔多少（不給就用 currentShare）：窄螢幕可以給大一點，圓球才不會擠成小點 */
  share?: number;
}

/** 第 i 組落在第幾段（沒有段落、或在第一段之前都算第 0 段） */
function sectionOfStep(sections: readonly Section[], waitAt: number): number {
  return Math.max(0, sectionIndexAt(sections, waitAt));
}

/**
 * 排出光軌：每一段在弧上的範圍、每一組的位置與狀態。
 * 正在彈的段固定佔 currentShare；其餘的段依組數分剩下的（沒有組的段也留一點點，看得出有這一段）。
 * 段內的組平均排開（不照時間），正在彈的那一段才不會兩個圓球疊在一起。
 */
export function layoutTrail({ steps, sections, states, current, share }: TrailInput): TrailLayout {
  const secs: readonly Pick<Section, 'index'>[] = sections.length ? sections : [{ index: 0 }];
  const n = secs.length;
  const cur = current >= 0 && current < n ? current : -1;
  const bySection: number[][] = secs.map(() => []);
  steps.forEach((s, i) => bySection[Math.min(n - 1, sections.length ? sectionOfStep(sections, s.waitAt) : 0)].push(i));

  // 每段的寬度
  const avail = 1 - SECTION_GAP * (n - 1);
  const curShare = cur < 0 ? 0 : n <= 1 ? 1 : Math.min(0.9, Math.max(0.3, share ?? currentShare(n)));
  const others = secs.map((_, k) => (k === cur ? 0 : Math.max(1, bySection[k].length)));
  const otherSum = others.reduce((a, b) => a + b, 0);
  const widths = secs.map((_, k) => {
    if (k === cur) return avail * (otherSum ? curShare : 1);
    return otherSum ? (avail * (1 - curShare) * others[k]) / otherSum : 0;
  });

  const outSections: TrailSection[] = [];
  const slots: TrailSlot[] = [];
  let u = 0;
  secs.forEach((_, k) => {
    const u0 = u;
    const u1 = u0 + widths[k];
    u = u1 + SECTION_GAP;
    const ids = bySection[k];
    let lit = 0;
    let missed = 0;
    ids.forEach((i, j) => {
      const state = states[i] ?? 'pending';
      if (state === 'lit') lit++;
      else if (state === 'missed') missed++;
      slots.push({ step: i, section: k, u: u0 + ((j + 0.5) / ids.length) * (u1 - u0), state });
    });
    const phase: SectionPhase = cur < 0 ? (current >= n ? 'done' : 'upcoming') : k < cur ? 'done' : k === cur ? 'current' : 'upcoming';
    outSections.push({ index: k, phase, u0, u1, total: ids.length, lit, missed, first: ids.length ? ids[0] : -1, last: ids.length ? ids[ids.length - 1] : -1 });
  });
  slots.sort((a, b) => a.step - b.step);
  return { sections: outSections, slots, current: cur };
}

export type SectionLabel =
  | { kind: 'current'; params: { n: number; practicing: boolean } }
  | { kind: 'done'; params: { n: number; lit: number; tried: number } }
  | { kind: 'plain'; params: { n: number } };

/**
 * 段落旁邊要寫什麼（n 從 1 數起），文字由畫的那一邊決定（web 的 LightTrail.tsx）。
 * - current 正在彈的段：第幾段、共幾段，正在彈還是正在播（沒有在練習、只是播放）。
 * - done 彈完的段：亮的／這一輪練到的組；這一段一組都沒練到（只是聽過、拖過去、循環沒包含）不寫數字，
 *   不然看起來像全部漏掉。分母只算練到的組：從段落中間開始練時，沒輪到的組不算漏掉。
 * - plain 還沒到的段：只有第幾段。
 */
export function sectionLabel(s: TrailSection, practicing: boolean): SectionLabel {
  const n = s.index + 1;
  if (s.phase === 'current') return { kind: 'current', params: { n, practicing } };
  const tried = s.lit + s.missed;
  if (s.phase === 'done' && tried > 0) return { kind: 'done', params: { n, lit: s.lit, tried } };
  return { kind: 'plain', params: { n } };
}

/**
 * 從練習讀出每一組的狀態。
 * - 節奏模式（RhythmPractice）：判過的組看結果，漏彈是 missed，準、早、晚（含和弦沒彈齊）都是 lit。
 * - 等待模式（Practice）：這一輪從開始的那一組到 idx 前一組都彈完了（彈完才會往下走），是 lit；其餘 pending。
 * 這一輪開始之前（拖動、從中間開始練）沒練到的組一律 pending，不算漏掉。
 */
export function practiceStates(p: Practice | null, count: number): SlotState[] {
  const out = new Array<SlotState>(count).fill('pending');
  if (!p) return out;
  if (p instanceof RhythmPractice) {
    for (let i = 0; i < count; i++) {
      const r = p.result(i);
      if (r) out[i] = r.verdict === 'missed' ? 'missed' : 'lit';
    }
    return out;
  }
  const first = p.stats(0).startStep;
  for (let i = Math.max(0, first); i < Math.min(p.idx, count); i++) out[i] = 'lit';
  return out;
}

/** 某一組的判定（節奏模式），給畫的那一邊決定亮度；等待模式或還沒判是 null */
export function stepVerdict(p: Practice | null, i: number): TimingVerdict | null {
  return p instanceof RhythmPractice ? (p.result(i)?.verdict ?? null) : null;
}

/**
 * 狀態有沒有變的便宜指紋（每一幀都會問，不能每次掃一遍所有組）：
 * 節奏模式每判一組都會多一個新的結果物件，等待模式看 idx 與這一輪的起點。
 * 長度固定是 3，可以直接攤開當 React 的 deps。
 */
export function practiceKey(p: Practice | null): [unknown, unknown, unknown] {
  if (!p) return [null, null, null];
  if (p instanceof RhythmPractice) return [p, p.idx, p.recent(1)[0] ?? null];
  return [p, p.idx, p.stats(0).startStep];
}

/**
 * 正在彈的段：有練習就看等你彈的那一組（idx）在哪一段，練完了是 sections.length（全部彈完）；
 * 沒有練習就看播放位置。
 */
export function currentSection(sections: readonly Section[], p: Practice | null, position: number): number {
  if (!sections.length) return p?.finished ? 1 : 0;
  if (p) {
    const step = p.current;
    if (!step) return sections.length;
    return sectionOfStep(sections, step.waitAt);
  }
  return Math.max(0, sectionIndexAt(sections, position));
}

/**
 * 跟上一次比，哪些組剛亮起來（給飛上去的動畫用）。
 * 一次亮太多（拖動、循環回到 A、練完一口氣定下剩下的組）就不飛，直接亮：回傳空陣列。
 */
export function newlyLit(prev: readonly SlotState[] | null, next: readonly SlotState[], max = 4): number[] {
  if (!prev || prev.length !== next.length) return [];
  const out: number[] = [];
  for (let i = 0; i < next.length; i++) {
    if (next[i] === 'lit' && prev[i] !== 'lit') {
      out.push(i);
      if (out.length > max) return [];
    }
  }
  return out;
}
