/**
 * 指法好不好按的檢查。純計算，用練習頁那一份指法（Fingering 的 unplaced、position、stretch）看，不另外再找一次指法。
 * 只報真的有問題的四種，門檻寧可寬：好按卻被標出來，使用者就不會再看。
 */
import { stringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { noteLabel } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import type { Note } from '../transcribe/engine';
import { noteGroups, type Fingering, type FingeredSpot } from '../transcribe/instrumentNotes';
import type { StringKind } from './tabFingering';

/** 種類與參數；說明的文字在 placeEditor.messages.ts 的 findingText */
export type FindingIssue =
  /** crowded：這把琴彈得到，但同時的音把弦佔滿了 */
  | { kind: 'unplaced'; params: { note: string; crowded: boolean } }
  /** string 是第幾弦（1 = 最細） */
  | { kind: 'clash'; params: { string: number; frets: [number, number] } }
  | { kind: 'stretch'; params: { from: number; to: number } }
  /** sec 寫到兩位小數；from、to 是把位 */
  | { kind: 'jump'; params: { sec: string; from: number; to: number } };
export type FindingKind = FindingIssue['kind'];

export interface Finding {
  issue: FindingIssue;
  /** 第幾組（fingering.groups 的索引） */
  group: number;
  /** 那一組開始的秒數 */
  start: number;
  /** 有問題的音（點進去先選它） */
  note: Note;
}

interface Options {
  instrument: StringKind;
  /** 播放速度：放慢了就來得及換把位 */
  rate?: number;
  /** 移調夾在第幾格：那一格等於空弦，不用按 */
  capo?: number;
}

/** 有效弦長（mm）：吉他 25.5 吋；烏克麗麗用中間的 concert 尺寸 */
const SCALE_MM: Record<StringKind, number> = { guitar: 648, ukulele: 380 };
/**
 * 食指到小指最多張多開（mm）。格子越往琴身越窄，所以看實際距離，不看差幾格。
 * 吉他 127：第 1 格到第 5 格（126 mm），也是程式編指法允許的最大跨距；第 5 格起可以差 5 格，第 7 格起差 6 格。
 * 烏克麗麗 100：琴小、弦距窄，第 1 格可以跨到第 6 格（90 mm），跨到第 7 格（105 mm）就太遠。
 */
const REACH_MM: Record<StringKind, number> = { guitar: 127, ukulele: 100 };
/** 移這麼少格不算跳：一根手指伸一下、滑一下就到 */
const JUMP_FREE = 3;
/** 換把位最少要多久：放開、重新按下 80 ms，每移一格再 20 ms。4 格 160 ms、7 格 220 ms、12 格 320 ms */
const JUMP_BASE_SEC = 0.08;
const JUMP_FRET_SEC = 0.02;
/** 開始時間差這麼少才算同一刻：一根弦上先後兩個快音彈得出來 */
const SAME_MOMENT_SEC = 0.02;

/** 同時按的格子，手張不張得開。空弦（和移調夾那一格）不算 */
export function handSpanTooWide(places: readonly { fret: number }[], instrument: StringKind, capo = 0): boolean {
  const frets = places.map((p) => p.fret).filter((f) => f > capo);
  if (frets.length < 2) return false;
  const at = (fret: number) => SCALE_MM[instrument] * (1 - 2 ** (-fret / 12));
  return at(Math.max(...frets)) - at(Math.min(...frets)) > REACH_MM[instrument];
}

/** 換把位 d 格至少要幾秒 */
export const jumpSeconds = (d: number) => JUMP_BASE_SEC + JUMP_FRET_SEC * d;

/** 手在第幾格（食指）；這一組沒有要按的是 null */
function handAt(spots: readonly FingeredSpot[], capo: number): number | null {
  const frets = spots.map((s) => s.fret).filter((f) => f > capo);
  if (!frets.length) return null;
  return capo ? Math.min(...frets) : spots[0].position;
}

/** 音名，升降的寫法跟指板一樣 */
const nameOf = (n: Note) => noteLabel(n.pitch, { spelling: 'common' });

/** 整首檢查一遍，依時間排序；同一組可能不只一個問題 */
export function checkFingering(notes: Note[], fingering: Fingering, { instrument, rate = 1, capo = 0 }: Options): Finding[] {
  const strings = stringInstrument(instrument)?.open.length ?? 6;
  const out: Finding[] = [];
  let last: { start: number; hand: number } | null = null;
  noteGroups(notes).forEach((group, i) => {
    const g = fingering.groups[i];
    if (!g) return;
    const add = (note: Note, issue: FindingIssue) => out.push({ issue, group: i, start: g.start, note });

    for (const n of group) {
      if (!fingering.unplaced.has(n)) continue;
      add(n, { kind: 'unplaced', params: { note: nameOf(n), crowded: g.spots.length > 0 } });
    }

    const placed = group.flatMap((n) => {
      const spot = fingering.spots.get(n);
      return spot ? [{ n, spot }] : [];
    });
    const clashed = new Set<number>();
    placed.forEach((a, k) => {
      const b = placed.slice(k + 1).find((x) => x.spot.string === a.spot.string && x.spot.fret !== a.spot.fret && Math.abs(x.n.start - a.n.start) <= SAME_MOMENT_SEC);
      if (!b || clashed.has(a.spot.string)) return;
      clashed.add(a.spot.string);
      add(b.n, { kind: 'clash', params: { string: strings - a.spot.string, frets: [a.spot.fret, b.spot.fret] } });
    });

    // stretch 是指法那邊說「四格放不下」，再看實際的距離是不是真的太遠
    if (g.spots.some((s) => s.stretch) && handSpanTooWide(g.spots, instrument, capo)) {
      const pressed = placed.filter((x) => x.spot.fret > capo).sort((a, b) => a.spot.fret - b.spot.fret);
      const far = pressed[pressed.length - 1];
      add(far.n, { kind: 'stretch', params: { from: pressed[0].spot.fret, to: far.spot.fret } });
    }

    const hand = handAt(g.spots, capo);
    if (hand === null) return;
    if (last) {
      const d = Math.abs(hand - last.hand);
      const sec = (g.start - last.start) / Math.max(0.1, rate);
      if (d > JUMP_FREE && sec < jumpSeconds(d)) {
        const n = placed.find((x) => x.spot.fret > capo)!.n;
        add(n, { kind: 'jump', params: { sec: sec.toFixed(2), from: last.hand, to: hand } });
      }
    }
    last = { start: g.start, hand };
  });
  return out;
}

export interface FindingGroup {
  kind: FindingKind;
  /** 參數一樣（說明就一樣）的收成一項，例如同一段重複好幾次，列出每一處 */
  items: { key: string; at: Finding[] }[];
  count: number;
}

const KINDS: FindingKind[] = ['unplaced', 'clash', 'stretch', 'jump'];

/** 依種類、說明收在一起，畫面上才不會一長串 */
export function groupFindings(findings: readonly Finding[]): FindingGroup[] {
  return KINDS.flatMap((kind) => {
    const mine = findings.filter((f) => f.issue.kind === kind);
    if (!mine.length) return [];
    const same = new Map<string, Finding[]>();
    for (const f of mine) {
      const key = JSON.stringify(f.issue.params);
      same.set(key, [...(same.get(key) ?? []), f]);
    }
    return [{ kind, items: [...same].map(([key, at]) => ({ key, at })), count: mine.length }];
  });
}
