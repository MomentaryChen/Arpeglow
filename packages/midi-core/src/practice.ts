/**
 * 跟彈練習：播放會停在下一組要彈的音，等使用者在實體琴上彈對（和弦要整組彈對）才繼續。純邏輯，可在 Node 測試。
 *
 * 規則：
 * - 同時開始（50 ms 內）的音為一組。左右手跟樂譜一樣（score.ts 的 splitHands：MIDI 檔的分軌看得出左右手就照分軌，
 *   看不出來才依兩手的音域猜，不是固定切在中央 C）。
 *   只練一隻手時，另一隻手的音不用彈。只出現在另一隻手的音高按了不算錯（可以順便彈伴奏）；
 *   這隻手有用到的音、兩手都有的音，或曲子裡沒有的音，不在這一組裡就算錯。
 * - 一組裡的每個音都要在這一組輪到之後「按下」過才算彈對；不必同時按住，順序不限。
 *   前一組就按著沒放的鍵不算（同音連彈要重新按）。
 * - 按到這一組沒有的鍵算一次錯音，那個鍵標紅直到放開；錯音不會清掉已經彈對的音。
 * - 正確率 = 彈對的按鍵數 ÷（彈對的按鍵數 + 錯音數）。
 */
import type { Note } from './note';
import { splitHands } from './score';

export type Hand = 'both' | 'right' | 'left';
/** 60 以上右手。只有 Practice 沒拿到整首音符時的退路；畫面的左右手顏色跟 splitHands */
export const HAND_SPLIT = 60;
/** 開始時間相差這麼多以內的音算同一組 */
export const CHORD_WINDOW_SEC = 0.05;

export interface Step {
  /** 這一組第一個音的開始時間（秒） */
  time: number;
  /** 這一組最後一個音的開始時間：播放停在這裡等，這一組的音才會全部亮起 */
  waitAt: number;
  /** 由低到高、不重複 */
  pitches: number[];
}

export const inHand = (pitch: number, hand: Hand) => hand === 'both' || (hand === 'right' ? pitch >= HAND_SPLIT : pitch < HAND_SPLIT);

/** 右手＝高音譜、左手＝低音譜，跟 splitHands 同一批音符物件。維持呼叫端原來的順序。 */
function notesOf(notes: Note[], hand: 'right' | 'left'): Note[] {
  const { treble, bass } = splitHands(notes);
  const mine = new Set(hand === 'right' ? treble : bass);
  return notes.filter((n) => mine.has(n));
}

/** notes 依開始時間排序 */
export function buildSteps(notes: Note[], hand: Hand, window = CHORD_WINDOW_SEC): Step[] {
  const steps: Step[] = [];
  let cur: { time: number; waitAt: number; set: Set<number> } | null = null;
  const list = hand === 'both' ? notes : notesOf(notes, hand);
  for (const n of list) {
    if (cur && n.start - cur.time <= window) {
      cur.set.add(n.pitch);
      cur.waitAt = Math.max(cur.waitAt, n.start);
      continue;
    }
    if (cur) steps.push({ time: cur.time, waitAt: cur.waitAt, pitches: [...cur.set].sort((a, b) => a - b) });
    cur = { time: n.start, waitAt: n.start, set: new Set([n.pitch]) };
  }
  if (cur) steps.push({ time: cur.time, waitAt: cur.waitAt, pitches: [...cur.set].sort((a, b) => a - b) });
  return steps;
}

export interface PracticeStats {
  /** 從第幾組開始練（0 = 從頭） */
  startStep: number;
  /** 這首曲子（這隻手）總共幾組 */
  totalSteps: number;
  /** 這次練習經過的組數（從開始練的位置算起） */
  steps: number;
  /** 一次就彈對（期間沒有錯音）的組數 */
  cleanSteps: number;
  correct: number;
  wrong: number;
  /** 0–1；還沒按任何鍵時是 null */
  accuracy: number | null;
  /** 從第一次按鍵到彈完最後一組（毫秒）；還沒按鍵時是 0 */
  elapsedMs: number;
  /** 按錯的音（MIDI 音高），依按下的順序，最多 400 個。不含時間，歷史紀錄仍是音高計數 */
  misses: number[];
}

/** 這次練習按錯的一個音，和它發生在哪一組。只留在記憶體，不進 stats，也不上傳 */
export interface MissSpot {
  pitch: number;
  /** 那一組的 waitAt（歌曲秒） */
  at: number;
}

export type PressResult = 'hit' | 'step' | 'wrong' | 'ignored';

export class Practice {
  idx = 0;
  /** 這一組已經彈對的音 */
  readonly hit = new Set<number>();
  /** 按著的錯音（標紅） */
  readonly wrong = new Set<number>();
  /** 按著、而且彈對了（hit / step）的鍵，放開才拿掉。五線譜的長音光帶只在按著時填色 */
  protected readonly down = new Set<number>();
  private first = 0;
  private correct = 0;
  private wrongCount = 0;
  private stepHadWrong = false;
  private cleanSteps = 0;
  private startMs: number | null = null;
  private endMs: number | null = null;
  /** 這次練習按錯的音高（seek 歸零） */
  private missPitches: number[] = [];
  /** 和 missPitches 同一個順序，多記這一組的 waitAt。seek 歸零 */
  private missSpotList: MissSpot[] = [];
  /** 只出現在另一隻手的音高。null = 沒給音符，退回中央 C 的 inHand */
  private accompaniment: Set<number> | null = null;
  /** 正在練的這隻手的音符（同一物件）。雙手或沒給音符時是 null */
  private handNotes: Set<Note> | null = null;

  constructor(
    readonly steps: Step[],
    readonly hand: Hand,
    /** 整首的音符。有給才跟樂譜的 splitHands 判錯音；沒給就沿用中央 C */
    notes?: Note[],
  ) {
    if (notes && hand !== 'both') {
      const { treble, bass } = splitHands(notes);
      const mine = hand === 'right' ? treble : bass;
      const other = hand === 'right' ? bass : treble;
      this.handNotes = new Set(mine);
      const minePitch = new Set(mine.map((n) => n.pitch));
      const acc = new Set<number>();
      for (const n of other) if (!minePitch.has(n.pitch)) acc.add(n.pitch);
      this.accompaniment = acc;
    }
  }

  /**
   * 這個音符是不是正在練的手要彈的。
   * 跟 buildSteps 同一套分法、同一批物件：瀑布把另一隻手變淡用這個，顏色也是同一套分法（score.ts 的 leftHandNotes）。
   */
  plays(note: Note): boolean {
    if (this.hand === 'both') return true;
    if (!this.handNotes) return inHand(note.pitch, this.hand);
    return this.handNotes.has(note);
  }

  /** 只屬於另一隻手的音：可以跟著彈伴奏，不算錯 */
  protected foreign(pitch: number): boolean {
    if (this.hand === 'both') return false;
    if (this.accompaniment) return this.accompaniment.has(pitch);
    return !inHand(pitch, this.hand);
  }

  /** 現在按著、而且按下時彈對了的鍵（唯讀） */
  get held(): ReadonlySet<number> {
    return this.down;
  }

  get current(): Step | null {
    return this.steps[this.idx] ?? null;
  }

  /** 這一輪從第幾組開始練（seek 設定）。五線譜用來只把這一輪彈過的音標成彈過 */
  get startStep(): number {
    return this.first;
  }

  get finished(): boolean {
    return this.idx >= this.steps.length;
  }

  /**
   * 最近一次 idx 前進是彈完那一組（等待模式一定是）。節奏模式漏彈過去時是 false：
   * 瀑布、五線譜看這個，不替漏掉的組放「彈對了」的火花。
   */
  get advancedByPlaying(): boolean {
    return true;
  }

  /**
   * 第 i 組實際彈到的音。等待模式一定整組彈齊才前進，所以是整組；
   * 節奏模式和弦沒彈齊也會往下走，只回彈到的那幾個。瀑布、五線譜只替這些音放「彈對了」的火花。
   */
  playedIn(i: number): readonly number[] {
    return this.steps[i]?.pitches ?? [];
  }

  /** 從 sec 秒開始練（拖動進度、重新開始）：統計歸零 */
  seek(sec: number) {
    this.idx = this.steps.findIndex((s) => s.waitAt >= sec - 1e-6);
    if (this.idx < 0) this.idx = this.steps.length;
    this.first = this.idx;
    this.hit.clear();
    this.wrong.clear();
    this.down.clear();
    this.correct = 0;
    this.wrongCount = 0;
    this.cleanSteps = 0;
    this.stepHadWrong = false;
    this.startMs = null;
    this.endMs = null;
    this.missPitches = [];
    this.missSpotList = [];
  }

  /**
   * 使用者按下一個鍵。
   * @returns hit：彈對這一組的一個音；step：這一組彈完了（idx 已前進）；wrong：錯音；ignored：不算（只屬於另一隻手、重複按、已經練完）
   */
  press(pitch: number, nowMs: number): PressResult {
    const step = this.current;
    if (!step || this.foreign(pitch)) return 'ignored';
    this.startMs ??= nowMs;
    if (!step.pitches.includes(pitch)) {
      this.wrong.add(pitch);
      this.wrongCount++;
      this.stepHadWrong = true;
      this.missPitches.push(pitch);
      this.missSpotList.push({ pitch, at: step.waitAt });
      return 'wrong';
    }
    if (this.hit.has(pitch)) return 'ignored';
    this.hit.add(pitch);
    this.down.add(pitch);
    this.correct++;
    if (this.hit.size < step.pitches.length) return 'hit';
    if (!this.stepHadWrong) this.cleanSteps++;
    this.idx++;
    this.hit.clear();
    this.stepHadWrong = false;
    if (this.finished) this.endMs = nowMs;
    return 'step';
  }

  /** 使用者放開一個鍵：錯音的紅色拿掉。回傳有沒有拿掉錯音（按著的鍵另外看 held） */
  release(pitch: number): boolean {
    this.down.delete(pitch);
    return this.wrong.delete(pitch);
  }

  /** 播放位置往前走 dt 秒，但不超過目前這一組（等使用者彈） */
  advance(position: number, dt: number): number {
    const step = this.current;
    const next = position + dt;
    return step ? Math.min(next, Math.max(position, step.waitAt)) : next;
  }

  stats(nowMs: number): PracticeStats {
    const total = this.correct + this.wrongCount;
    return {
      startStep: this.first,
      totalSteps: this.steps.length,
      steps: this.idx - this.first,
      cleanSteps: this.cleanSteps,
      correct: this.correct,
      wrong: this.wrongCount,
      accuracy: total ? this.correct / total : null,
      elapsedMs: this.startMs === null ? 0 : (this.endMs ?? nowMs) - this.startMs,
      misses: this.missPitches.slice(0, 400),
    };
  }

  /**
   * 這次練習按錯的時間點，順序和 stats().misses 的前 400 個相同。
   * 只給剛結束的這一輪用，不放進 stats，伺服器的 misses 欄位仍是音高。
   */
  missSpots(): MissSpot[] {
    return this.missSpotList.slice(0, 400);
  }
}
