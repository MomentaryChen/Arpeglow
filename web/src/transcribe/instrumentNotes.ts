import type { Note } from './engine';
import {
  arrangeForPractice,
  fingerSequence,
  placeOnFretboard,
  type FretSpot,
  type InstrumentId,
  type PracticeMethod,
} from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { fingerNumbers } from '@arpeglow/midi-core/fingerNumbers'; // pragma: allowlist secret
import { CHORD_WINDOW_SEC } from '@arpeglow/midi-core/practice';
import { notesForHand } from './listenHand';
import type { ListenHand } from './transportPrefs';

/**
 * 換樂器後整頁用同一份音符：譜面、瀑布、卷簾、鍵盤、指板、全譜、跟彈判定。
 * 鋼琴是原曲（已移調）；吉他、烏克麗麗是移調後再編成這把琴的旋律、和弦，或照原譜。
 */
export function stageNotesFor(heard: Note[], instrument: InstrumentId, method: PracticeMethod): Note[] {
  return instrument === 'piano' ? heard : arrangeForPractice(heard, instrument, method);
}

/** 試聽要出聲的音。鋼琴可以只聽一隻手；吉他、烏克麗麗沒有左右手，聽編好的那一份 */
export function soundingNotesFor(stage: Note[], instrument: InstrumentId, listenHand: ListenHand): Note[] {
  return instrument === 'piano' ? notesForHand(stage, listenHand) : stage;
}

/** position 之後下一組（同時按下）第一個音的開始時間；沒有了是 null */
export function nextGroupStart(notes: Note[], position: number): number | null {
  let first = Infinity;
  for (const n of notes) if (n.start > position + 1e-3 && n.start < first) first = n.start;
  return first === Infinity ? null : first;
}

/** position 之後下一組（同時按下）的音高，由低到高、不重複。指板拿來標「下一個」 */
export function nextPitches(notes: Note[], position: number): number[] {
  const first = nextGroupStart(notes, position);
  if (first === null) return [];
  const out = new Set<number>();
  for (const n of notes) if (n.start >= first && n.start - first <= CHORD_WINDOW_SEC) out.add(n.pitch);
  return [...out].sort((a, b) => a - b);
}

/** 依 buildSteps 的分法把同時按下的音分成一組（以組裡第一個音為準）。notes 依開始時間排序 */
export function noteGroups(notes: Note[]): Note[][] {
  const out: Note[][] = [];
  let i = 0;
  while (i < notes.length) {
    const first = notes[i].start;
    let j = i;
    while (j < notes.length && notes[j].start - first <= CHORD_WINDOW_SEC) j++;
    out.push(notes.slice(i, j));
    i = j;
  }
  return out;
}

/**
 * 弦與品再加上程式推算的左手手指（fingerNumbers）。
 * 把位資訊每個音都帶一份，指板只拿到這一組的 spots 也畫得出「第 n 把位」。
 */
export interface FingeredSpot extends FretSpot {
  /** 1 食指、2 中指、3 無名指、4 小指；空弦 0 */
  finger: number;
  /** 這一組的把位（食指在第幾品） */
  position: number;
  /** 這一組要換把位：移到第幾把位 */
  shiftTo?: number;
  /** 小指要多伸一格 */
  stretch?: boolean;
  /** 手指是 TAB 檔寫的（不是程式推算） */
  fromFile?: boolean;
}

/** 指板、TAB 可能拿到有手指的位置，也可能是單獨找的（沒有手指） */
export type SpotLike = FretSpot & Partial<Pick<FingeredSpot, 'finger' | 'position' | 'shiftTo' | 'stretch' | 'fromFile'>>;

/** 整首曲子在這把琴上的指法。TAB 捲軸、指板、「等你彈」的文字都用這一份，位置才會一致 */
export interface Fingering {
  /** 每個音符在哪根弦、第幾品、哪根手指 */
  spots: Map<Note, FingeredSpot>;
  /** 跟同一組其他音同時按不下去（或超出音域）的音：照樣留在譜上、照樣要彈，TAB 另外標出來 */
  unplaced: Set<Note>;
  /** 每一組：第一個音的開始時間與整組的按法，依時間排序 */
  groups: { start: number; spots: FingeredSpot[] }[];
  /** TAB 檔的指法裡有檔案自己寫的手指（沒寫的由程式推算） */
  fileFingers?: boolean;
}

/**
 * 整首一起找指法（fingerSequence）：手盡量待在同一個把位，不會一組一組各自跳回低把位。
 * 同時按下的音（noteGroups，跟 buildSteps 同一種分法）一起找。
 */
export function fingerSong(notes: Note[], instrument: 'guitar' | 'ukulele'): Fingering {
  const groups = noteGroups(notes);
  const plan = fingerSequence(
    groups.map((g) => g.map((n) => n.pitch)),
    instrument,
  );
  // 手指：每組新做一份位置物件（fingerSequence 對同樣的音會回傳同一個快取的物件，不能直接改）
  const fingers = fingerNumbers(
    plan.map((g) => g.spots),
    instrument,
  );
  const fingered = plan.map((g, i) =>
    g.spots.map((s, k): FingeredSpot => {
      const f = fingers[i];
      const out: FingeredSpot = { ...s, finger: f.fingers[k], position: f.position };
      if (f.shiftTo !== undefined) out.shiftTo = f.shiftTo;
      if (f.stretch) out.stretch = true;
      return out;
    }),
  );
  const spots = new Map<Note, FingeredSpot>();
  const unplaced = new Set<Note>();
  groups.forEach((group, i) => {
    for (const n of group) {
      const spot = fingered[i].find((s) => s.pitch === n.pitch);
      if (spot) spots.set(n, spot);
      else unplaced.add(n);
    }
  });
  return { spots, unplaced, groups: groups.map((g, i) => ({ start: g[0].start, spots: fingered[i] })) };
}

/**
 * 每個音符在指板上的位置，給 TAB 捲軸畫「哪根弦、第幾品」。
 * 整首一起找指法，跟指板上亮的那組一致。找不到位置的音（同時按不下去或超出音域）不放進來。
 */
export function fingerNotes(notes: Note[], instrument: 'guitar' | 'ukulele'): Map<Note, FingeredSpot> {
  return fingerSong(notes, instrument).spots;
}

/**
 * 指板要亮的格子：start 開始的那一組，用整首的指法（跟 TAB 捲軸同一個位置），只留 pitches 裡的音。
 * 找不到那一組（例如還沒算好）才單獨找。
 */
export function fretSpotsFor(fingering: Fingering | null, start: number | null, pitches: number[], instrument: 'guitar' | 'ukulele'): SpotLike[] {
  if (!pitches.length) return [];
  const groups = fingering?.groups ?? [];
  if (start !== null && groups.length) {
    // 依開始時間二分搜尋
    let lo = 0;
    let hi = groups.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (groups[mid].start <= start + 1e-6) lo = mid;
      else hi = mid - 1;
    }
    const g = groups[lo];
    if (Math.abs(g.start - start) <= 1e-6) {
      const want = new Set(pitches);
      return g.spots.filter((s) => want.has(s.pitch));
    }
  }
  return placeOnFretboard(pitches, instrument);
}

/**
 * position 之後下一組的按法（整首的指法裡第一個在 position 之後開始的組）。
 * 用組的開始時間找，照原譜刷弦（同一組的音稍微錯開）時，播放線停在兩個音中間也不會把後半當成下一組。
 */
export function nextGroupSpots(fingering: Fingering, position: number): FingeredSpot[] {
  const groups = fingering.groups;
  let lo = 0;
  let hi = groups.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (groups[mid].start > position + 1e-3) hi = mid;
    else lo = mid + 1;
  }
  return lo < groups.length ? groups[lo].spots : [];
}

/**
 * 沒跟彈時指板亮的音：最近開始、還有音在響的那一組（整組）。
 * 不把前一組還在延音的音混進來，指板上的位置才會跟 TAB 捲軸一樣。
 */
export function soundingGroupPitches(notes: Note[], position: number): number[] {
  const group = soundingGroup(notes, position);
  return group ? [...new Set(group.map((n) => n.pitch))].sort((a, b) => a - b) : [];
}

/** 最近開始、還有音在響的那一組；沒有就是 null */
export function soundingGroup(notes: Note[], position: number): Note[] | null {
  const groups = noteGroups(notes);
  for (let g = groups.length - 1; g >= 0; g--) {
    const group = groups[g];
    if (group[0].start > position) continue;
    if (!group.some((n) => n.start + n.duration > position)) return null;
    return group;
  }
  return null;
}

/** 吉他、烏克麗麗的練法 */
export type StringMethod = 'melody' | 'chords' | 'original';

/**
 * 一開始用哪個樂器、哪種練法。使用者自己選過的一律照舊；沒選過才看這首曲子：
 * 原本就是吉他譜（MIDI 的音色是吉他）就用吉他照原譜，不重新編。
 */
export function initialSetup(
  stored: { instrument: InstrumentId | null; method: StringMethod | null },
  source: InstrumentId | null,
): { instrument: InstrumentId; stringMethod: StringMethod; suggested: boolean } {
  const fromSource = source === 'guitar' || source === 'ukulele';
  const instrument = stored.instrument ?? (fromSource ? source : 'piano');
  const stringMethod = stored.method ?? (fromSource && instrument === source ? 'original' : 'melody');
  return { instrument, stringMethod, suggested: fromSource && stored.instrument === null };
}

const SHOW_FINGERS_KEY = 'yt2midi.tabFingers';

/** 使用者按過「顯示手指」的選擇；沒按過（或讀不到）是 null */
export function storedShowFingers(): boolean | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SHOW_FINGERS_KEY);
  } catch {
    /* 沒有 localStorage（無痕、測試環境）：當成沒選過 */
  }
  return raw === '1' ? true : raw === '0' ? false : null;
}

/** 沒按過「顯示手指」時：旋律練法預設顯示，和弦與照原譜預設不顯示 */
export function defaultShowFingers(method: PracticeMethod | undefined): boolean {
  return method === undefined || method === 'melody';
}

/** TAB 捲軸要不要顯示手指：使用者按過就照他的選擇（這個瀏覽器記住），沒按過看練法 */
export function loadShowFingers(method: PracticeMethod | undefined): boolean {
  return storedShowFingers() ?? defaultShowFingers(method);
}

export function saveShowFingers(on: boolean) {
  try {
    localStorage.setItem(SHOW_FINGERS_KEY, on ? '1' : '0');
  } catch {
    /* 無痕模式或配額滿了：這次還是用記憶體裡的值 */
  }
}
