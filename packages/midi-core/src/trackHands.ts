/**
 * 從 MIDI 的軌判斷左右手（和 Synthesia 一樣照檔案的分軌），看不出來就不判斷，交給 score.ts 的 splitHands 依音高猜。
 * 寧可猜，也不要很有把握地分錯：猜錯只錯幾個音，軌認錯會整隻手都錯。
 *
 * 只看有音符、不是鼓組的軌（@tonejs/midi 會把同一軌裡不同聲道或音色的音拆成不同軌，
 * 所以 format 0 的檔案左右手放不同聲道時也算兩軌）。依序：
 * 1. 名稱寫明左右手，而且兩邊都有：照名稱，不管音高。其他沒寫明的軌（例如弦樂墊底）不標，由 splitHands 猜。
 *    只寫「Right」「Left」的要是鍵盤類音色才算（吉他常用 L／R 分左右聲道）。
 * 2. 只有一軌、名稱寫明是哪隻手，音也像一隻手彈的：整軌算那隻手（本站匯出只有一隻手的曲子時，另一軌是空的）。
 * 3. 剛好兩軌、名稱看不出來：平均音高較高的是右手。以下全部成立才算：
 *    - 同一個鋼琴類音色（GM 0–7），名稱沒有寫是別的聲部（主旋律、人聲、小提琴、貝斯…）；
 *    - 兩軌都不是只有幾個音（至少 8 個，而且至少佔全部的 10%）；
 *    - 平均音高差一個八度以上；
 *    - 兩軌各自都像一隻手彈的：同時按下的音很少超過 16 個半音（擋掉「旋律 + 雙手鋼琴」、四手聯彈）；
 *    - 其中一軌的名稱寫了左右手時，不能和音高矛盾。
 * 4. 其他（只有一軌、三軌以上又沒寫明）：不判斷。
 * 聲道不看：常見的檔案兩手都在同一個聲道。
 */
import type { Note } from './note';

export type NoteHand = NonNullable<Note['hand']>;

export interface HandTrack {
  /** 檔案裡的軌名（@tonejs/midi 給的，每個字元是一個 byte） */
  name: string;
  /** GM 音色 0–127 */
  program: number;
  notes: readonly Pick<Note, 'pitch' | 'start'>[];
}

const MIN_NOTES = 8;
const MIN_SHARE = 0.1;
const MIN_MEAN_GAP = 12;
/** 一隻手同時按得到的跨度（大十度） */
const MAX_SPAN = 16;
const MAX_WIDE_SHARE = 0.1;
/** 和 splitHands 一樣：開始時間差這麼多以內算同時按下 */
const TOGETHER_SEC = 0.035;

const RIGHT = /(^| )(right ?hand|r ?h|main droite|mano (derecha|destra)|rechte hand)( |$)|右手/;
const LEFT = /(^| )(left ?hand|l ?h|main gauche|mano (izquierda|sinistra)|linke hand)( |$)|左手/;
const BARE = /^(?:piano )?(right|left)(?: piano)?$/;
const OTHER_PART =
  /melod|vocal|voice|violin|viola|cello|string|flute|oboe|clarinet|sax|trumpet|trombone|horn|brass|guitar|ukulele|drum|choir|synth|(^| )bass(?! (clef|staff))( |$)|(^| )pad( |$)|旋律|人聲|人声|吉他|貝斯|贝斯|提琴/;

/** 軌名轉成好比對的樣子：UTF-8 解回來（解析器一個 byte 給一個字元）、小寫，數字、標點與結尾的 NUL 都當空白 */
function normalizeName(name: string): string {
  let s = name;
  try {
    // 不用 TextDecoder：App 的 JS 引擎不一定有
    // 有超過一個 byte 的字元就是已經解好的字串，不用再解
    if (!/[^\u0000-\u00ff]/.test(name)) s = decodeURIComponent(Array.from(name, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
  } catch {
    /* 不是 UTF-8：照原樣比對 */
  }
  return s.toLowerCase().replace(/[\u0000-\u0060\u007b-\u00bf]+/g, ' ').trim();
}

function handFromName(name: string, program: number): NoteHand | null {
  const right = RIGHT.test(name);
  const left = LEFT.test(name);
  if (right !== left) return right ? 'right' : 'left';
  if (right) return null; // 兩手都寫了
  const bare = program < 24 ? BARE.exec(name) : null;
  return bare ? (bare[1] as NoteHand) : null;
}

/** 這一軌像不像一隻手彈的：同時按下的音很少超過一隻手的跨度 */
function fitsOneHand(notes: HandTrack['notes']): boolean {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  let groups = 0;
  let wide = 0;
  for (let i = 0; i < sorted.length; ) {
    let lo = sorted[i].pitch;
    let hi = lo;
    let j = i + 1;
    for (; j < sorted.length && sorted[j].start - sorted[i].start < TOGETHER_SEC; j++) {
      lo = Math.min(lo, sorted[j].pitch);
      hi = Math.max(hi, sorted[j].pitch);
    }
    groups++;
    if (hi - lo > MAX_SPAN) wide++;
    i = j;
  }
  return wide <= groups * MAX_WIDE_SHARE;
}

/** 每一軌是哪隻手（和 tracks 同順序）；null = 看不出來。規則見檔案開頭 */
export function handsFromTracks(tracks: readonly HandTrack[]): (NoteHand | null)[] {
  const unknown = tracks.map(() => null);
  const used = tracks.filter((t) => t.notes.length > 0);
  const names = new Map(used.map((t) => [t, normalizeName(t.name)]));
  const named = new Map(used.map((t) => [t, handFromName(names.get(t)!, t.program)]));
  const sides = new Set(named.values());

  if (sides.has('right') && sides.has('left')) return tracks.map((t) => named.get(t) ?? null);
  if (used.length === 1) return fitsOneHand(used[0].notes) ? tracks.map((t) => named.get(t) ?? null) : unknown;
  if (used.length !== 2) return unknown;

  const [a, b] = used;
  if (a.program !== b.program || a.program > 7) return unknown;
  if (used.some((t) => OTHER_PART.test(names.get(t)!))) return unknown;
  if (Math.min(a.notes.length, b.notes.length) < Math.max(MIN_NOTES, (a.notes.length + b.notes.length) * MIN_SHARE)) return unknown;
  const mean = (t: HandTrack) => t.notes.reduce((s, n) => s + n.pitch, 0) / t.notes.length;
  const gap = mean(a) - mean(b);
  if (Math.abs(gap) < MIN_MEAN_GAP || !used.every((t) => fitsOneHand(t.notes))) return unknown;
  const right = gap > 0 ? a : b;
  const left = gap > 0 ? b : a;
  if (named.get(right) === 'left' || named.get(left) === 'right') return unknown;
  return tracks.map((t) => (t === right ? 'right' : t === left ? 'left' : null));
}
