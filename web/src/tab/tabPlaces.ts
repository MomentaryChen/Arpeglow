/**
 * 使用者自己改的「這個音彈在哪根弦、第幾格」。純計算與儲存，沒有 DOM，測試直接跑。
 *
 * 只換位置，不換音高、不換時間：open[string] + fret === pitch（跟 fileFingering 同一條規則）。
 * 使用者選的位置是固定的；沒改的音留在原本的弦與格，手指與把位整首重算（fingerNumbers）。
 *
 * 一個改過的音用「練法、移調、開始時間、音高」認（setKey、noteKey）：
 * 編成旋律或和弦、移調之後音會不一樣，只看時間和音高會接到別的音上，所以每一種練法與移調各記一份，切回來就回來。
 * 同一組裡同一個音高只會有一個音（arrangeForPractice 已經收掉重複的），所以不用再編號。
 *
 * 存在 localStorage（TAB_PLACES_KEY），只在這台裝置，不同步。
 */
import { fingerNumbers } from '@arpeglow/midi-core/fingerNumbers'; // pragma: allowlist secret
import { stringInstrument, type PracticeMethod, type StringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { ukuleleStringsFromOpen } from '@arpeglow/midi-core/tunings';
import type { Note } from '../transcribe/engine';
import { noteGroups, type FingeredSpot, type Fingering } from '../transcribe/instrumentNotes';
import { checkFingering, handSpanTooWide } from './playCheck';
import type { StringKind } from './tabFingering';

export interface Place {
  string: number;
  fret: number;
}
/** noteKey → 使用者選的位置 */
export type Places = ReadonlyMap<string, Place>;

export const noteKey = (n: Pick<Note, 'start' | 'pitch'>) => `${Math.round(n.start * 1000)}:${n.pitch}`;
export const setKey = (method: PracticeMethod, semitones: number) => `${method}:${semitones}`;

/** 哪一首、哪把琴、哪一種定弦 */
export function songPlacesKey(songKey: string, instrument: StringKind, open?: readonly number[]): string {
  const tuning = instrument === 'guitar' ? 'standard' : open && ukuleleStringsFromOpen(open) === 'low-g' ? 'low-g' : 'high-g';
  return `${songKey}|${instrument}|${tuning}`;
}

const same = (a: Place | undefined, b: Place | undefined) => !!a && !!b && a.string === b.string && a.fret === b.fret;

/** 這個位置在這把琴、這種定弦上剛好是這個音 */
export function placeFits(inst: StringInstrument, pitch: number, p: Place): boolean {
  return p.string >= 0 && p.string < inst.open.length && p.fret >= 0 && p.fret <= inst.frets && inst.open[p.string] + p.fret === pitch;
}

/**
 * 把使用者改的位置套到指法上。base 是檔案的指法或程式推算的，notes 是同一份音。
 * 對不上的（音高不合、超出指板、跟同時的音搶同一根弦）不套；一個都沒套就直接回傳 base。
 */
export function applyPlaces(base: Fingering, notes: Note[], places: Places, instrument: StringKind, open?: readonly number[]): Fingering {
  const inst = stringInstrument(instrument, open);
  if (!inst || !places.size) return base;
  const groups = noteGroups(notes);
  const edited = new Set<Note>();
  /** 有改的組：整組的位置 */
  const touched = new Map<number, Map<Note, Place>>();
  groups.forEach((group, i) => {
    const at = new Map<Note, Place>();
    const mine: Note[] = [];
    for (const n of group) {
      const was = base.spots.get(n);
      const pin = places.get(noteKey(n));
      if (pin && placeFits(inst, n.pitch, pin) && !same(pin, was)) {
        at.set(n, pin);
        mine.push(n);
      } else if (was) at.set(n, was);
    }
    if (!mine.length || mine.some((n) => clashes(at, n).length > 0)) return;
    mine.forEach((n) => edited.add(n));
    touched.set(i, at);
  });
  if (!edited.size) return base;

  const leads = groups.map((group, i): (Place & { pitch: number; keep?: FingeredSpot })[] => {
    const at = touched.get(i);
    // 沒改的組：檔案寫的手指照舊
    if (!at) return base.groups[i].spots.map((s) => ({ string: s.string, fret: s.fret, pitch: s.pitch, keep: s.fromFile ? s : undefined }));
    // 改過的組：檔案寫的手指是給原本的按法的，整組重算
    const seen = new Set<number>();
    return group
      .filter((n) => at.has(n) && !seen.has(n.pitch) && !!seen.add(n.pitch))
      .map((n) => ({ string: at.get(n)!.string, fret: at.get(n)!.fret, pitch: n.pitch }))
      .sort((a, b) => a.string - b.string);
  });
  const fingers = fingerNumbers(leads, instrument);
  const spots = new Map<Note, FingeredSpot>();
  const unplaced = new Set<Note>();
  let fileFingers = false;
  const out = leads.map((lead, i) => {
    const f = fingers[i];
    const make = (p: Place & { pitch: number; keep?: FingeredSpot }, finger: number): FingeredSpot => {
      const s: FingeredSpot = { string: p.string, fret: p.fret, pitch: p.pitch, finger: p.keep?.finger ?? finger, position: f.position };
      if (p.keep) s.fromFile = fileFingers = true;
      if (f.shiftTo !== undefined) s.shiftTo = f.shiftTo;
      if (f.stretch) s.stretch = true;
      return s;
    };
    const made = lead.map((p, k) => make(p, f.fingers[k]));
    for (const n of groups[i]) {
      const p = touched.get(i)?.get(n) ?? base.spots.get(n);
      if (!p) {
        unplaced.add(n);
        continue;
      }
      // 檔案的同音異弦：沒在 lead 裡的那個自己做一個，手指照把位估
      spots.set(n, made.find((s) => s.pitch === n.pitch && same(s, p)) ?? make({ ...p, pitch: n.pitch }, p.fret === 0 ? 0 : Math.min(4, Math.max(1, p.fret - f.position + 1))));
    }
    return { start: base.groups[i].start, spots: made };
  });
  return { spots, unplaced, groups: out, edited, ...(base.fileFingers !== undefined && { fileFingers }) };
}

/** 跟 n 在同一根弦、不同格的音 */
function clashes(at: ReadonlyMap<Note, Place>, n: Note): Note[] {
  const p = at.get(n);
  if (!p) return [];
  return [...at].filter(([m, q]) => m !== n && q.string === p.string && q.fret !== p.fret).map(([m]) => m);
}

/** 選了會不好按的原因：跟同時的音離太遠；前一個音、下一個音離太遠來不及移。文字在 placeEditor.messages 的 problems */
export type PlaceProblem = 'stretch' | 'jumpFrom' | 'jumpTo';

export interface PlaceOption extends Place {
  /** 現在就彈在這裡 */
  current: boolean;
  /** 檔案寫的、或程式推算的位置 */
  original: boolean;
  /** 這根弦上原本有別的音：那個音一起換到這裡 */
  swap: { note: Note; from: Place; to: Place } | null;
  /** 選了會不好按的原因；null = 按得到 */
  problem: PlaceProblem | null;
  /** 要按的話，手要移到第幾格附近；不用移是 null */
  move: number | null;
}

interface PlaceContext {
  notes: Note[];
  /** 沒套使用者修改的指法 */
  base: Fingering;
  /** 現在畫面上的指法 */
  fingering: Fingering;
  places: Places;
  instrument: StringKind;
  open?: readonly number[];
  /** 播放速度（跟檢查用同一個） */
  rate?: number;
  /** 移調夾在第幾格（檔案的指法才有）：夾子後面的格子不能按 */
  capo?: number;
}

/**
 * 同一個音高在這把琴上能彈的每一個位置：按得到的在前，再來是離手比較近的。
 * 弦上已經有同時的音時，只有那個音也有別的弦可以去才列出來（swap 寫清楚兩個音怎麼換）。
 */
export function placeOptions(ctx: PlaceContext, note: Note): PlaceOption[] {
  const { notes, base, fingering, places, instrument, open, rate = 1, capo = 0 } = ctx;
  const inst = stringInstrument(instrument, open);
  if (!inst) return [];
  const groups = noteGroups(notes);
  const g = groups.findIndex((group) => group.includes(note));
  if (g < 0) return [];
  const at = new Map<Note, Place>();
  for (const n of groups[g]) {
    const p = fingering.spots.get(n);
    if (p) at.set(n, p);
  }
  const now = at.get(note);
  const was = base.spots.get(note);
  let hand = 1;
  for (let i = g - 1; i >= 0; i--) {
    if (!fingering.groups[i].spots.some((s) => s.fret > capo)) continue;
    hand = fingering.groups[i].spots[0].position;
    break;
  }
  const away = (fret: number) => (fret <= capo ? 0 : Math.max(hand - fret, fret - hand - 3, 0));

  const out: PlaceOption[] = [];
  inst.open.forEach((openPitch, string) => {
    const here = { string, fret: note.pitch - openPitch };
    const current = same(now, here);
    if (!current && (!placeFits(inst, note.pitch, here) || here.fret < capo)) return;
    const next = new Map(at).set(note, here);
    let swap: PlaceOption['swap'] = null;
    const taken = current ? [] : clashes(next, note);
    if (taken.length > 1) return;
    if (taken.length === 1) {
      const other = taken[0];
      const used = new Set([...next].filter(([m]) => m !== other).map(([, p]) => p.string));
      const free = inst.open
        .map((o, s) => ({ string: s, fret: other.pitch - o }))
        .filter((p) => !used.has(p.string) && placeFits(inst, other.pitch, p) && p.fret >= capo)
        .sort((a, b) => spanWith(next, other, a, capo) - spanWith(next, other, b, capo) || a.fret - b.fret);
      if (!free.length) return;
      swap = { note: other, from: at.get(other)!, to: free[0] };
      next.set(other, free[0]);
    }
    let problem: PlaceProblem | null = null;
    if (handSpanTooWide([...next.values()], instrument, capo)) problem = 'stretch';
    else {
      const tried = applyPlaces(base, notes, withChoice(places, base, note, { ...here, swap }), instrument, open);
      const jump = checkFingering(notes, tried, { instrument, rate, capo }).find((f) => f.issue.kind === 'jump' && (f.group === g || f.group === g + 1));
      if (jump) problem = jump.group === g ? 'jumpFrom' : 'jumpTo';
    }
    out.push({ ...here, current, original: same(was, here), swap, problem, move: away(here.fret) > 0 ? here.fret : null });
  });
  return out.sort((a, b) => Number(!!a.problem) - Number(!!b.problem) || Number(!!a.swap) - Number(!!b.swap) || away(a.fret) - away(b.fret) || a.fret - b.fret);
}

function spanWith(at: ReadonlyMap<Note, Place>, note: Note, p: Place, capo: number): number {
  const frets = [...new Map(at).set(note, p).values()].map((x) => x.fret).filter((f) => f > capo);
  return frets.length ? Math.max(...frets) - Math.min(...frets) : 0;
}

/** 選了一個位置（換弦的話兩個音一起）。選回原本的位置就是不改 */
export function withChoice(places: Places, base: Fingering, note: Note, choice: Place & { swap: PlaceOption['swap'] }): Places {
  const next = new Map(places);
  const put = (n: Note, p: Place) => {
    if (same(base.spots.get(n), p)) next.delete(noteKey(n));
    else next.set(noteKey(n), { string: p.string, fret: p.fret });
  };
  put(note, choice);
  if (choice.swap) put(choice.swap.note, choice.swap.to);
  return next;
}

/** 這個音回到原本的位置。原本的弦上現在是另一個改過的音（一起換過弦）時，那個音也一起還原 */
export function withoutNote(places: Places, base: Fingering, group: readonly Note[], note: Note): Places {
  const next = new Map(places);
  next.delete(noteKey(note));
  for (let guard = 0; guard <= group.length; guard++) {
    const at = new Map<Note, Place>();
    for (const n of group) {
      const p = next.get(noteKey(n)) ?? base.spots.get(n);
      if (p) at.set(n, p);
    }
    const bad = group.filter((n) => next.has(noteKey(n)) && clashes(at, n).length > 0);
    if (!bad.length) break;
    bad.forEach((n) => next.delete(noteKey(n)));
  }
  return next;
}

// ── 儲存 ──────────────────────────────────────────────────────────────────────

/** 隱私權政策（Legal.tsx）列出這個 key */
export const TAB_PLACES_KEY = 'yt2midi.tabPlaces';
/** 最多幾首（同一首換琴、換定弦各算一份）、全部加起來幾個音；超過時最久沒改的那首先刪 */
export const MAX_PLACE_SONGS = 60;
export const MAX_PLACES = 6000;
/** 一首最多幾個音：到了就不再收新的，不會悄悄丟掉舊的 */
export const MAX_SONG_PLACES = 1000;

/** setKey → noteKey → [弦, 格] */
type Sets = Record<string, Record<string, [number, number]>>;
interface StoredSong {
  at: number;
  sets: Sets;
}
type Stored = Record<string, StoredSong>;
interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** 存不進去（隱私模式、配額滿了）時，這次開頁先記在這裡 */
let memory: Stored | null = null;
export function resetPlacesMemory() {
  memory = null;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 100;

function readAll(s: StorageLike | null): Stored {
  if (memory) return memory;
  const out: Stored = {};
  try {
    const raw: unknown = JSON.parse(s?.getItem(TAB_PLACES_KEY) ?? 'null');
    if (!isObject(raw)) return out;
    for (const [key, song] of Object.entries(raw)) {
      if (!isObject(song) || !isObject(song.sets)) continue;
      const sets: Sets = {};
      for (const [set, list] of Object.entries(song.sets)) {
        if (!isObject(list)) continue;
        const ok = Object.entries(list).filter((e): e is [string, [number, number]] => Array.isArray(e[1]) && isCount(e[1][0]) && isCount(e[1][1]));
        if (ok.length) sets[set] = Object.fromEntries(ok);
      }
      if (Object.keys(sets).length) out[key] = { at: typeof song.at === 'number' ? song.at : 0, sets };
    }
  } catch {
    /* 讀不到或壞掉：當成沒改過 */
  }
  return out;
}

const countSets = (sets: Sets) => Object.values(sets).reduce((n, list) => n + Object.keys(list).length, 0);

/** 這首、這把琴改過的位置；others 是其他練法、移調下改過幾個 */
export function loadPlaces(song: string, set: string, s: StorageLike | null = storage()): { places: Places; others: number } {
  const sets = readAll(s)[song]?.sets ?? {};
  const places = new Map(Object.entries(sets[set] ?? {}).map(([k, [string, fret]]) => [k, { string, fret }]));
  return { places, others: countSets(sets) - places.size };
}

/** saved：存進這個瀏覽器了；memory：存不進去，重新整理就不見；full：這首改太多了，沒有收 */
export type SaveResult = 'saved' | 'memory' | 'full';

export function savePlaces(song: string, set: string, places: Places, s: StorageLike | null = storage(), now = Date.now()): SaveResult {
  const all = { ...readAll(s) };
  const old = all[song]?.sets ?? {};
  const sets: Sets = { ...old };
  if (places.size) sets[set] = Object.fromEntries([...places].map(([k, p]) => [k, [p.string, p.fret]]));
  else delete sets[set];
  const count = countSets(sets);
  if (count > MAX_SONG_PLACES && count > countSets(old)) return 'full';
  if (count) all[song] = { at: now, sets };
  else delete all[song];
  const oldest = Object.keys(all).sort((a, b) => all[a].at - all[b].at);
  let total = oldest.reduce((n, k) => n + countSets(all[k].sets), 0);
  while (oldest.length > 1 && (oldest.length > MAX_PLACE_SONGS || total > MAX_PLACES)) {
    const k = oldest.shift()!;
    if (k === song) continue;
    total -= countSets(all[k].sets);
    delete all[k];
  }
  try {
    if (!s) throw new Error('no storage');
    s.setItem(TAB_PLACES_KEY, JSON.stringify(all));
    memory = null;
    return 'saved';
  } catch {
    memory = all;
    return 'memory';
  }
}
