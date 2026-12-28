/**
 * 「今天練什麼」的資料：從這台裝置上的成績找出弱點，再對到現在還打得開的曲子。
 * 曲子已經從我的曲子、最近開過的檔案或和弦譜刪掉的不列，所以每個連結都打得開。挑選規則在 @arpeglow/midi-core/practiceFocus。
 */
import { useEffect, useState } from 'react';
import { demoChordSong } from '@arpeglow/midi-core/demoChordSongs';
import { demoTitle } from '@arpeglow/midi-core/demoSong.messages';
import { DEMO_SONG_KEY } from '@arpeglow/midi-core/demoSongKey';
import type { PracticeInstrument } from '@arpeglow/midi-core/practiceDays';
import {
  changeLevel,
  chordSpotKey,
  parseWeakSpots,
  pickFocus,
  tabSpotKey,
  weakestSection,
  weakestSpot,
  type FocusCandidate,
  type StringInstrument,
  type WeakSpots,
} from '@arpeglow/midi-core/practiceFocus';
import { hashBytes, notesSongKey } from '@arpeglow/midi-core/songKey';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { sourceKey, type PracticeSession } from '../chords/practiceRecords';
import { sheetStore } from '../chords/sheetStore';
import { useStored, WEAK_SPOTS_KEY } from '../practiceDays';
import { spotSearch, type PracticeSpot, type SpotPart } from '../practiceSpot';
import { useCloudSynced, useSyncRevision } from '../sync/status';
import { tabFileStore } from '../tab/tabFiles';
import { groupRhythmScores, loadRhythmScores, onTimeRate, scoresFor } from '../transcribe/rhythmScores';
import { listMastery, masteryLevel } from '../transcribe/sectionMastery';
import { songLibrary } from '../transcribe/songStore';
import { groupWaitScores, loadWaitScores } from '../transcribe/waitScores';

export interface FocusItem {
  id: string;
  kind: FocusCandidate['kind'];
  /** 顯示時才呼叫：示範曲、沒取名字的和弦譜照目前的語言 */
  title: () => string;
  href: string;
  /** 準時率（節奏、和弦）或正確率（等待），0–1 */
  rate: number;
  rhythm: boolean;
  /** 第幾段（從 0 開始）；沒有段落資料是 null */
  section: number | null;
  part?: SpotPart;
  change?: { from: string; to: string; bad: number; total: number };
  /** 打開時已經設好循環 */
  loops: boolean;
}

/** 候選：source 是 practice key（鋼琴、TAB）或 sheet:／demo:（和弦） */
interface Candidate extends FocusCandidate {
  item: Omit<FocusItem, 'title' | 'href' | 'loops'>;
  spot?: PracticeSpot;
}

function pianoCandidates(): Candidate[] {
  const out: Candidate[] = [];
  for (const m of listMastery()) {
    const [song, hand, mode] = m.key.split('|');
    if ((hand !== 'both' && hand !== 'right' && hand !== 'left') || (mode !== 'wait' && mode !== 'rhythm')) continue;
    m.s.forEach((recent, section) => {
      const level = masteryLevel(recent);
      if (level === null) return;
      out.push({
        song,
        level,
        at: m.at,
        kind: 'section',
        item: { id: `${m.key}|${section}`, kind: 'section', rate: level, rhythm: mode === 'rhythm', section, part: hand },
        spot: { section, part: hand, mode },
      });
    });
  }
  return out;
}

function tabCandidates(instrument: StringInstrument, weak: WeakSpots): Candidate[] {
  const out: Candidate[] = [];
  const add = (song: string, method: SpotPart | null | undefined, mode: 'wait' | 'rhythm', score: number | null, at: number) => {
    if (score === null || !method) return;
    const spots = weak.tabs[tabSpotKey(instrument, song, method, mode)];
    // 有每一段的成績就看最弱的一段；以前練的只有整首的分數
    const section = spots ? weakestSection(spots.s) : null;
    if (spots && !section) return;
    const level = section?.level ?? score;
    out.push({
      song,
      level,
      at,
      kind: 'tab',
      item: { id: `${song}|${method}|${mode}`, kind: 'tab', rate: level, rhythm: mode === 'rhythm', section: section?.index ?? null, part: method },
      spot: section ? { section: section.index, part: method, mode } : undefined,
    });
  };
  for (const g of groupRhythmScores(scoresFor(loadRhythmScores(), instrument))) add(g.songKey, g.method, 'rhythm', onTimeRate(g.latest), g.latest.at);
  for (const g of groupWaitScores(loadWaitScores(), instrument)) add(g.songKey, g.method, 'wait', g.latest.accuracy, g.latest.at);
  return out;
}

function chordCandidates(instrument: StringInstrument, weak: WeakSpots, sessions: readonly PracticeSession[]): Candidate[] {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  // sessions 新到舊：每一首看最近一次有判定的
  for (const s of sessions) {
    const song = sourceKey(s);
    if (s.instrument !== instrument || s.onTimePct === undefined || seen.has(song)) continue;
    seen.add(song);
    if (weak.chords[chordSpotKey(instrument, song)]) continue;
    const rate = s.onTimePct / 100;
    out.push({ song, level: rate, at: s.startedAt, kind: 'chord', item: { id: song, kind: 'chord', rate, rhythm: true, section: null } });
  }
  for (const [key, spots] of Object.entries(weak.chords)) {
    const cut = key.indexOf('|');
    const change = weakestSpot(spots.changes);
    if (key.slice(0, cut) !== instrument || !change) continue;
    const song = key.slice(cut + 1);
    out.push({
      song,
      level: changeLevel(change),
      at: spots.at,
      kind: 'chord',
      item: { id: song, kind: 'chord', rate: 1 - change.bad / change.total, rhythm: true, section: null, change },
      spot: { section: change.index },
    });
  }
  return out;
}

interface Target {
  title: () => string;
  /** 不含弱點參數 */
  href: string;
  /** 練完之後改過（和弦譜）：位置可能對不上，只打開那一首 */
  editedAt?: number;
}

const plain = (name: string) => name.replace(/\.(mid|midi|gp\d?|gpx|musicxml|xml|mxl)$/i, '');

/**
 * 成績裡的曲子識別碼（檔案內容、錄音的雜湊）→ 現在打得開的曲子。
 * 跟我的曲子的 key 是不同的雜湊，要讀內容才對得起來，所以找齊了就停
 */
async function findSongs(keys: ReadonlySet<string>, tab: boolean, synced: boolean): Promise<Map<string, Target>> {
  const out = new Map<string, Target>();
  if (!keys.size) return out;
  const page = tab ? '/tab' : '/midi';
  const lib = await songLibrary();
  for (const meta of (await lib?.list()) ?? []) {
    if (out.size === keys.size) return out;
    const row = await lib!.read(meta.key);
    if (!row) continue;
    const key = row.data.recording ? notesSongKey(row.data.recording.rec.notes) : hashBytes(row.data.bytes);
    if (keys.has(key) && !out.has(key)) out.set(key, { title: () => plain(meta.name), href: `${page}?song=${encodeURIComponent(meta.key)}` });
  }
  if (tab) {
    for (const f of await (await tabFileStore()).list()) {
      if (f.cloud && !synced) continue;
      // TAB 檔的識別碼含音軌，打開時是上次選的那一軌
      const key = f.kind === 'tab' ? hashBytes(new TextEncoder().encode(`${f.id}:${f.track ?? 0}`)) : f.id;
      if (keys.has(key) && !out.has(key)) out.set(key, { title: () => plain(f.name), href: `/tab?file=${encodeURIComponent(f.id)}` });
    }
  }
  if (keys.has(DEMO_SONG_KEY) && !out.has(DEMO_SONG_KEY)) out.set(DEMO_SONG_KEY, { title: demoTitle, href: `${page}?demo=1` });
  return out;
}

async function findSheets(sources: ReadonlySet<string>): Promise<Map<string, Target>> {
  const out = new Map<string, Target>();
  if (!sources.size) return out;
  for (const s of await (await sheetStore()).list()) {
    if (sources.has(`sheet:${s.id}`)) out.set(`sheet:${s.id}`, { title: () => sheetName(s.title), href: `/chords/play?id=${encodeURIComponent(s.id)}`, editedAt: s.updatedAt });
  }
  for (const source of sources) {
    const demo = source.startsWith('demo:') ? demoChordSong(source.slice(5)) : undefined;
    if (demo) out.set(source, { title: () => demo.title, href: `/chords/play?demo=${encodeURIComponent(demo.id)}` });
  }
  return out;
}

export interface FocusList {
  items: FocusItem[];
  /** 沒有建議的原因：還沒有成績、都練得不錯、有弱點但曲子已經不在這台裝置 */
  empty: 'none' | 'steady' | 'missing';
}

async function loadFocus(instrument: PracticeInstrument, weak: WeakSpots, sessions: readonly PracticeSession[], synced: boolean): Promise<FocusList> {
  const all = instrument === 'piano' ? pianoCandidates() : [...chordCandidates(instrument, weak, sessions), ...tabCandidates(instrument, weak)];
  const low = pickFocus(all, Date.now(), undefined, all.length);
  const keys = (chord: boolean) => new Set(low.filter((c) => (c.kind === 'chord') === chord).map((c) => c.song));
  const [songs, sheets] = await Promise.all([findSongs(keys(false), instrument !== 'piano', synced), findSheets(keys(true))]);
  const target = (c: Candidate) => (c.kind === 'chord' ? sheets : songs).get(c.song);
  // 烏克麗麗以彈唱為主：和弦先、TAB 後
  const picked = pickFocus(low.filter(target), Date.now(), instrument === 'ukulele' ? 'chord' : undefined);
  const items = picked.map((c): FocusItem => {
    const t = target(c)!;
    const spot = c.spot && !(t.editedAt !== undefined && t.editedAt > c.at) ? c.spot : undefined;
    const extra = !spot ? '' : c.kind === 'chord' ? `&change=${spot.section + 1}` : `&${spotSearch(spot)}`;
    return { ...c.item, title: t.title, href: t.href + extra, loops: !!spot };
  });
  const practised = all.length > 0 || [weak.chords, weak.tabs].some((m) => Object.keys(m).some((k) => k.startsWith(`${instrument}|`)));
  return { items, empty: low.length ? 'missing' : practised ? 'steady' : 'none' };
}

const SYNCED = ['rhythmScore', 'waitScore', 'sectionMastery', 'song', 'tabFile', 'chordSheet'] as const;

/** null = 讀取中。sessions：和弦跟彈的紀錄（鋼琴給空的） */
export function useFocusList(instrument: PracticeInstrument, sessions: readonly PracticeSession[] | null): FocusList | null {
  const raw = useStored(WEAK_SPOTS_KEY);
  const synced = useCloudSynced();
  const rev = useSyncRevision(SYNCED);
  const [list, setList] = useState<FocusList | null>(null);
  useEffect(() => {
    if (!sessions) return;
    let alive = true;
    loadFocus(instrument, parseWeakSpots(raw), sessions, synced).then(
      (l) => alive && setList(l),
      (e) => {
        console.warn('[practice] focus list failed', e);
        if (alive) setList({ items: [], empty: 'none' });
      },
    );
    return () => {
      alive = false;
    };
  }, [instrument, raw, sessions, synced, rev]);
  return list;
}
