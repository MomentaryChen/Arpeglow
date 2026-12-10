/**
 * TAB 檔自己的指法：把檔案裡每個音的「哪根弦、第幾品（、哪根手指）」接到練習頁的 TAB 捲軸與指板。
 * 純計算，沒有 DOM，也不載入 alphaTab：MIDI 檔的頁面也能用，測試直接跑。
 *
 * 弦的編號跟 midi-core instrument.ts 一樣：index 0 是指板圖最上面那一列（吉他 6 弦 E2、烏克麗麗 4 弦高音 G）。
 * 品數一律從琴頭算（有移調夾時已經加上移調夾），因為指板跟 TAB 捲軸畫的是沒有夾移調夾的標準定弦。
 */
import { GUITAR, UKULELE, type FretSpot } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Note } from '../transcribe/engine';
import { noteGroups, type Fingering } from '../transcribe/instrumentNotes';

export type StringKind = 'guitar' | 'ukulele';

/** 從 TAB 檔讀進來的音：MIDI 檔或沒有 TAB 的譜不會有 string / fret */
export interface TabNote extends Note {
  /** 第幾根弦（0 = 指板圖最上面那一列，最粗的那根；烏克麗麗是 4 弦） */
  string?: number;
  /** 從琴頭算的品（已經加上移調夾） */
  fret?: number;
  /** 左手手指：1 食指、2 中指、3 無名指、4 小指、0 拇指。檔案沒寫就沒有 */
  finger?: number;
}

/** 指板上一個位置，加上檔案寫的手指（FretSpot 之外多一個欄位，指板與 TAB 會不會顯示要看它們支不支援） */
export type TabSpot = FretSpot & { finger?: number };

export interface TuningInfo {
  /** 這組定弦是哪種樂器；認不出來（貝斯、七弦…）是 null */
  kind: StringKind | null;
  /** 跟網站的指板一樣（吉他 EADGBE、烏克麗麗高音 G GCEA） */
  standard: boolean;
  /** 給人看的定弦，例如 D2 A2 D3 G3 B3 E4 */
  label: string;
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const name = (p: number) => `${NAMES[((p % 12) + 12) % 12]}${Math.floor(p / 12) - 1}`;

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * 認定弦。open 依 index 0 = 最上面那一列（吉他 6 弦、烏克麗麗 4 弦）。
 * 6 弦是吉他；4 弦而且最高的弦在 C4 以上是烏克麗麗（貝斯的 4 弦都很低）。
 */
export function classifyTuning(open: readonly number[]): TuningInfo {
  const label = open.map(name).join(' ');
  if (open.length === 6) return { kind: 'guitar', standard: same(open, GUITAR.open), label };
  if (open.length === 4 && Math.max(...open) >= 60) return { kind: 'ukulele', standard: same(open, UKULELE.open), label };
  return { kind: null, standard: false, label };
}

function openStrings(instrument: StringKind): readonly number[] {
  return instrument === 'guitar' ? GUITAR.open : UKULELE.open;
}

/**
 * 用檔案的弦與品組成整首的指法（跟 fingerSong 同一個形狀，TAB 捲軸、指板、「等你彈」都用它）。
 * 每個音都要有弦、品，而且在這把琴的標準定弦上按下去剛好是那個音高；有一個對不上
 * （例如移調了、或不是這把琴的譜）就回 null，讓練習頁改用程式推算的指法。
 */
export function fileFingering(notes: readonly TabNote[], instrument: StringKind): Fingering | null {
  if (!notes.length) return null;
  const open = openStrings(instrument);
  const spots = new Map<Note, FretSpot>();
  for (const n of notes) {
    if (n.string === undefined || n.fret === undefined) return null;
    if (n.string < 0 || n.string >= open.length || n.fret < 0) return null;
    if (open[n.string] + n.fret !== n.pitch) return null;
    const spot: TabSpot = { string: n.string, fret: n.fret, pitch: n.pitch };
    if (n.finger !== undefined) spot.finger = n.finger;
    spots.set(n, spot);
  }
  const groups = noteGroups(notes as Note[]).map((g) => {
    // 同一組裡同一個音高只留一個位置（指板上一個音亮一格）
    const seen = new Set<number>();
    const out: FretSpot[] = [];
    for (const n of g) {
      if (seen.has(n.pitch)) continue;
      seen.add(n.pitch);
      out.push(spots.get(n)!);
    }
    return { start: g[0].start, spots: out };
  });
  return { spots, unplaced: new Set(), groups };
}

/** 有沒有任何音帶著弦與品 */
export function hasFrets(notes: readonly TabNote[]): boolean {
  return notes.some((n) => n.string !== undefined && n.fret !== undefined);
}

/** 拿掉弦、品、手指，只留音（不用檔案指法時給練習頁，避免半套的資料） */
export function stripFrets(notes: readonly TabNote[]): Note[] {
  return notes.map(({ pitch, start, duration, velocity }) => ({ pitch, start, duration, velocity }));
}
