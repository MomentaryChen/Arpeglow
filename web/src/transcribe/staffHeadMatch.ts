/**
 * 五線譜上的跟彈回饋（純邏輯，可在 Node 測試）：把跟彈的每一組（Step）對到譜上畫出來的符頭。
 *
 * 譜上的音對齊到十六分音符格，開始時間和實際的音可以差一點；同一個 VexFlow 音符可以有好幾個符頭（和弦），
 * 所以一個一個符頭對：同音高、離這一組最近的那個，而且不能比較靠近下一個有同一個音的組。
 */
import type { Hand, Step } from '@arpeglow/midi-core/practice';
import { staffStep, vexKey } from '@arpeglow/midi-core/score';
import type { NoteNameStyle } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret

export type StaffName = 'treble' | 'bass';

export interface HeadLike {
  pitch: number;
}

export interface EventLike<H extends HeadLike> {
  /** 譜上的開始時間（秒） */
  start: number;
  staff: StaffName;
  heads: readonly H[];
}

export interface HeadMatch<H> {
  /** stepHeads[i]：第 i 組對到的符頭（可能比這一組的音少：被連結線接著的音、對不到的音） */
  stepHeads: H[][];
  /** 符頭 → 第幾組 */
  stepOf: Map<H, number>;
}

/** 量化最多可以讓一個音離開它的組這麼多秒（很慢的曲子，十六分音符格很寬） */
export const MATCH_MAX_SEC = 0.5;

/** 跟這一組的距離（秒）：落在 time–waitAt 之間算 0 */
function gapTo(step: Step, t: number): number {
  return t < step.time ? step.time - t : t > step.waitAt ? t - step.waitAt : 0;
}

/**
 * 每一組的每個音找一個符頭。
 * events 依開始時間排序；只練一隻手時只找那隻手的譜（右手高音譜、左手低音譜，跟 buildSteps 同一套 splitHands）。
 */
export function matchHeads<H extends HeadLike>(events: readonly EventLike<H>[], steps: readonly Step[], hand: Hand): HeadMatch<H> {
  // 每一行譜、每個音高的符頭，依時間排序。雙手時兩隻手可以同時彈同一個音高（高音譜、低音譜各一個符頭），
  // Step 的 pitches 卻不重複，所以兩行譜各自對：同一組的同一個音高兩個符頭都算
  const lists = new Map<StaffName, Map<number, { t: number; head: H }[]>>([
    ['treble', new Map()],
    ['bass', new Map()],
  ]);
  for (const ev of events) {
    if (hand === 'right' && ev.staff !== 'treble') continue;
    if (hand === 'left' && ev.staff !== 'bass') continue;
    const byPitch = lists.get(ev.staff)!;
    for (const head of ev.heads) {
      let list = byPitch.get(head.pitch);
      if (!list) byPitch.set(head.pitch, (list = []));
      list.push({ t: ev.start, head });
    }
  }
  // 每一組的每個音：下一個也有這個音的組（對到的符頭不能比較靠近它）
  const nextSame: (Step | null)[][] = steps.map(() => []);
  const seen = new Map<number, Step>();
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    nextSame[i] = s.pitches.map((p) => seen.get(p) ?? null);
    for (const p of s.pitches) seen.set(p, s);
  }

  const ptrs = new Map<StaffName, Map<number, number>>([
    ['treble', new Map()],
    ['bass', new Map()],
  ]);
  const stepHeads: H[][] = [];
  const stepOf = new Map<H, number>();
  steps.forEach((s, i) => {
    const mine: H[] = [];
    s.pitches.forEach((p, k) => {
      for (const [staff, byPitch] of lists) {
        const list = byPitch.get(p);
        if (!list) continue;
        const ptr = ptrs.get(staff)!;
        let j = ptr.get(p) ?? 0;
        // 太早的符頭（比這一組早超過 MATCH_MAX_SEC）以後也用不到了
        while (j < list.length && list[j].t < s.time - MATCH_MAX_SEC) j++;
        ptr.set(p, j);
        // 往後找最靠近這一組的
        let best = -1;
        let bestGap = Infinity;
        for (let q = j; q < list.length && list[q].t <= s.waitAt + MATCH_MAX_SEC; q++) {
          const g = gapTo(s, list[q].t);
          if (g < bestGap) {
            best = q;
            bestGap = g;
          }
        }
        if (best < 0) continue;
        const next = nextSame[i][k];
        if (next && gapTo(next, list[best].t) < bestGap) continue;
        const head = list[best].head;
        mine.push(head);
        stepOf.set(head, i);
        ptr.set(p, best + 1);
      }
    });
    stepHeads.push(mine);
  });
  return { stepHeads, stepOf };
}

const SOLFEGE: Record<string, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

/**
 * 譜上這個音的寫法（跟符頭一樣照調號拼），例如 F♯3、B♭4。
 * style = solfege（「音名」選了唱名）：字母換成固定唱名，升降和八度照舊，例如 Fa♯3、Si♭4
 */
export function staffNoteName(pitch: number, fifths: number, style: NoteNameStyle = 'letter'): string {
  const [name, octave] = vexKey(pitch, fifths).split('/');
  const letter = name[0].toUpperCase();
  return (style === 'solfege' ? SOLFEGE[letter] : letter) + name.slice(1).replace(/#/g, '♯').replace(/b/g, '♭') + octave;
}

/**
 * 錯音畫在哪一行譜：只練一隻手就是那隻手的譜；雙手時跟這一組最接近的音同一行，這一組沒有音就用中央 C 分。
 */
export function staffForWrong(pitch: number, hand: Hand, current: readonly { pitch: number; staff: StaffName }[]): StaffName {
  if (hand === 'right') return 'treble';
  if (hand === 'left') return 'bass';
  let best: StaffName | null = null;
  let dist = Infinity;
  for (const h of current) {
    const d = Math.abs(h.pitch - pitch);
    if (d < dist || (d === dist && h.staff === (pitch >= 60 ? 'treble' : 'bass'))) {
      dist = d;
      best = h.staff;
    }
  }
  return best ?? (pitch >= 60 ? 'treble' : 'bass');
}

/** 這個音在這一行譜上的 VexFlow line（1 = 最下面那條線、5 = 最上面那條，半格是線和線之間） */
export function staffLine(pitch: number, staff: StaffName, fifths: number): number {
  // 最下面那條線：高音譜 E4、低音譜 G2（staffStep 以一級為單位，C4 = 28）
  return (staffStep(pitch, fifths) - (staff === 'treble' ? 30 : 18)) / 2 + 1;
}

/**
 * 譜表外的音要畫的加線（VexFlow 的 line：1–5 是五條線，0 是下加一線，6 是上加一線）。
 * 回傳要畫的 line。
 */
export function ledgerLines(line: number): number[] {
  const out: number[] = [];
  if (line < 0.5) for (let l = 0; l >= Math.ceil(line - 1e-6); l--) out.push(l);
  if (line > 5.5) for (let l = 6; l <= Math.floor(line + 1e-6); l++) out.push(l);
  return out;
}
