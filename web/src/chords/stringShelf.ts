/**
 * 吉他、烏克麗麗練習頁（/chords）的卡片。曲子從這些地方來：
 * - 和弦譜（chordSheetStore）、TAB 指彈最近開過的檔案（tabFiles）、我的曲子（songStore，用 /tab 開）、入門課程
 * - 示範曲：練過才列（和弦的小星星、TAB 的歡樂頌）
 * 熟悉度與「從哪裡接著練」只看這把琴的成績：
 * - 和弦：練習紀錄裡最近一次有判定的準時率，加上弱點紀錄（weakSpots）裡最弱的換和弦；譜改過之後的位置對不上，不用
 * - TAB：節奏與等待模式整首的最近一輪，加上弱點紀錄裡每一段最近一次的成績
 * - 課程：上面兩種，再加上完成的紀錄
 */
import { useEffect, useMemo, useState } from 'react';
import type { ChordSheetRecord } from '@arpeglow/midi-core/chordSheetStore';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import { courseFor, lessonNumber } from '@arpeglow/midi-core/course';
import { nextLesson } from '@arpeglow/midi-core/courseProgress';
import { LESSON_SONG_KEYS } from '@arpeglow/midi-core/courseSongKeys';
import { demoChordSong } from '@arpeglow/midi-core/demoChordSongs';
import { demoTitle } from '@arpeglow/midi-core/demoSong.messages';
import { DEMO_SONG_KEY } from '@arpeglow/midi-core/demoSongKey';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { chordSpotKey, parseWeakSpots, weakestSpot, type WeakSpots } from '@arpeglow/midi-core/practiceFocus';
import { summarize } from '@arpeglow/midi-core/sheetText';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import type { SongMeta } from '@arpeglow/midi-core/songLibrary';
import { carryOn, familiarity, type PracticeTrace } from '@arpeglow/midi-core/songShelf';
import type { ShelfCard } from '../components/songShelf/cardParts';
import { songPracticeKeys } from '../components/songShelf/practiceKeys';
import { lessonHref, readProgress } from '../course/lessonLinks';
import { useStored, WEAK_SPOTS_KEY } from '../practiceDays';
import { spotSearch, type PracticeSpot } from '../practiceSpot';
import { useCloudSynced, useSyncRevision } from '../sync/status';
import type { TabFileMeta } from '../tab/tabFiles';
import { fmtTime } from '../transcribe/fmtTime';
import { groupRhythmScores, loadRhythmScores, onTimeRate, scoresFor } from '../transcribe/rhythmScores';
import { groupWaitScores, isFullRun, loadWaitScores } from '../transcribe/waitScores';
import { formatDay } from '../format';
import { useMessages } from '../i18n';
import { chordHubMessages } from './chordHub.messages';
import { sourceKey, type PracticeSession } from './practiceRecords';

type Kind = 'guitar' | 'ukulele';
type Way = Pick<PracticeSpot, 'part' | 'mode'>;
type Trace = PracticeTrace<Way>;
interface SongRecord {
  traces: Trace[];
  best?: number;
}

const better = (a: number | undefined, pct: number | null | undefined) => (pct == null ? a : Math.max(a ?? 0, Math.round(pct)));
const lastOf = (r: SongRecord | undefined, or: number | null = null) => (r?.traces ?? []).reduce<number | null>((m, t) => Math.max(m ?? 0, t.at), or);

/** 和弦跟彈：sheet:<id>／demo:<id> → 紀錄。sessions 新到舊，已經只剩這把琴的 */
function chordRecords(kind: Kind, sessions: readonly PracticeSession[], weak: WeakSpots, editedAt: ReadonlyMap<string, number>): Map<string, SongRecord> {
  const out = new Map<string, SongRecord>();
  for (const s of sessions) {
    const key = sourceKey(s);
    let r = out.get(key);
    if (!r) out.set(key, (r = { traces: [{ way: {}, at: s.startedAt, full: null }] }));
    const t = r.traces[0];
    t.at = Math.max(t.at, s.startedAt);
    if (s.onTimePct !== undefined) t.full ??= s.onTimePct / 100;
    r.best = better(r.best, s.onTimePct);
  }
  for (const [key, r] of out) {
    const spots = weak.chords[chordSpotKey(kind, key)];
    if (spots && spots.at >= (editedAt.get(key) ?? 0)) r.traces[0].change = weakestSpot(spots.changes);
  }
  return out;
}

/** TAB：成績的識別碼 → 每一種練法（旋律／和弦／照原譜 × 等待／節奏）的紀錄 */
function tabRecords(kind: Kind, weak: WeakSpots): Map<string, SongRecord> {
  const out = new Map<string, SongRecord>();
  const trace = (song: string, way: Way, at: number): { r: SongRecord; t: Trace } => {
    let r = out.get(song);
    if (!r) out.set(song, (r = { traces: [] }));
    let t = r.traces.find((x) => x.way.part === way.part && x.way.mode === way.mode);
    if (!t) r.traces.push((t = { way, at }));
    t.at = Math.max(t.at, at);
    return { r, t };
  };
  for (const g of groupRhythmScores(scoresFor(loadRhythmScores(), kind))) {
    if (!g.method) continue;
    const { r, t } = trace(g.songKey, { part: g.method, mode: 'rhythm' }, g.latest.at);
    t.full = onTimeRate(g.latest);
    r.best = better(r.best, (onTimeRate(g.best) ?? 0) * 100);
  }
  for (const g of groupWaitScores(loadWaitScores(), kind)) {
    const { r, t } = trace(g.songKey, { part: g.method, mode: 'wait' }, g.latest.at);
    const whole = g.runs.filter(isFullRun);
    t.full = whole[0]?.accuracy ?? null;
    for (const x of whole) r.best = better(r.best, x.accuracy === null ? null : x.accuracy * 100);
  }
  for (const [key, spots] of Object.entries(weak.tabs)) {
    const [inst, song, method, mode] = key.split('|');
    if (inst !== kind || (method !== 'melody' && method !== 'chords' && method !== 'original') || (mode !== 'wait' && mode !== 'rhythm')) continue;
    trace(song, { part: method, mode }, spots.at).t.sections = spots.s;
  }
  return out;
}

/** 第一句歌詞；沒有歌詞的譜是空字串 */
function firstLyric(text: string): string {
  for (const l of parseChordSheet(text).lines) {
    const line = l.kind === 'lyrics' ? l.segments.map((s) => s.text).join('').trim() : '';
    if (line) return line;
  }
  return '';
}

/** 譜上的一行：烏克麗麗是歌本，寫第一句歌詞；吉他（和沒有歌詞的譜）寫用到的和弦 */
function sayOf(kind: Kind, text: string, chords: readonly string[], none: string): ShelfCard['say'] {
  const lyric = kind === 'ukulele' ? firstLyric(text) : '';
  return lyric ? { text: lyric } : { text: chords.length ? chords.join(' ') : none, chords: true };
}

/** 多久以前編輯的（跟 formatEdited 一樣的分法），文字在 chordHub.messages */
function editedAgo(ts: number): ['now' | 'minute' | 'hour' | 'yesterday' | 'day' | 'date', number, string] {
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return ['now', 0, ''];
  if (sec < 3600) return ['minute', Math.floor(sec / 60), ''];
  if (sec < 86400) return ['hour', Math.floor(sec / 3600), ''];
  if (sec < 2 * 86400) return ['yesterday', 1, ''];
  if (sec < 7 * 86400) return ['day', Math.floor(sec / 86400), ''];
  return ['date', 0, formatDay(ts)];
}

/** 示範的和弦譜（小星星），空的練習頁用 */
export function demoSheet(kind: Kind) {
  const demo = demoChordSong('twinkle')!;
  return { title: demo.title, say: kind === 'ukulele' ? { text: firstLyric(demo.sheet) } : undefined };
}

const plain = (name: string) => name.replace(/\.(mid|midi|gp\d?|gpx|musicxml|xml|mxl)$/i, '');
const enc = encodeURIComponent;
const SYNCED = ['rhythmScore', 'waitScore', 'song'] as const;

/** TAB 檔的識別碼含音軌：看上次選的那一軌 */
const fileKey = (f: TabFileMeta) => (f.kind === 'tab' ? hashBytes(new TextEncoder().encode(`${f.id}:${f.track ?? 0}`)) : f.id);

export interface ShelfInput {
  /** 網站的樂器；null = 鋼琴模式打開分享的連結，照吉他排，兩把琴的紀錄都算 */
  kind: Kind | null;
  sheets: ChordSheetRecord[] | null;
  tabFiles: TabFileMeta[] | null;
  songs: SongMeta[];
  /** null = 還在確認能不能用我的曲子 */
  songsReady: boolean;
  sessions: PracticeSession[] | null;
  pins: Readonly<Record<string, number>>;
}

/** cards：null = 還在讀。started：有自己的譜、或練過什麼（沒有就顯示空的練習頁） */
export function useStringShelf({ kind: site, sheets, tabFiles, songs, songsReady, sessions, pins }: ShelfInput) {
  const T = useMessages(chordHubMessages);
  const kind = site ?? 'guitar';
  const raw = useStored(WEAK_SPOTS_KEY);
  const synced = useCloudSynced();
  const rev = useSyncRevision(SYNCED);
  const [tabs, setTabs] = useState<{ records: Map<string, SongRecord>; keys: ReadonlyMap<string, string>; songs: SongMeta[]; kind: Kind } | null>(null);
  const weak = useMemo(() => parseWeakSpots(raw), [raw]);

  useEffect(() => {
    if (!songsReady) return;
    let alive = true;
    const records = tabRecords(kind, weak);
    const own = new Set(records.keys());
    for (const k of [DEMO_SONG_KEY, ...Object.values(LESSON_SONG_KEYS)]) own.delete(k);
    songPracticeKeys(songs, own)
      .catch((e: unknown) => {
        console.warn('[songs] practice keys failed', e);
        return new Map<string, string>();
      })
      .then((keys) => alive && setTabs({ records, keys, songs, kind }));
    return () => {
      alive = false;
    };
  }, [kind, weak, songs, songsReady, rev]);

  const done = useMemo(() => (site ? readProgress() : {}), [site]);
  const lessons = useMemo(() => (site ? courseFor(site) : []), [site]);
  const nextId = nextLesson(lessons, done)?.id;

  const cards = useMemo((): ShelfCard[] | null => {
    if (!sheets || !tabFiles || !sessions || !tabs || tabs.kind !== kind) return null;
    const pinnedAt = (id: string) => pins[id] ?? null;
    const mine = site ? sessions.filter((s) => s.instrument === site) : sessions;
    const chords = chordRecords(kind, mine, weak, new Map(sheets.map((s) => [`sheet:${s.id}`, s.updatedAt])));

    const chordCard = (r: SongRecord | undefined, href: string) => {
      const traces = r?.traces ?? [];
      const carry = carryOn(traces);
      return { status: familiarity(traces), last: lastOf(r), best: r?.best, carry, href, carryHref: carry?.kind === 'change' ? `${href}&change=${carry.change.index + 1}` : undefined };
    };
    const tabCard = (r: SongRecord | undefined, href: string) => {
      const traces = r?.traces ?? [];
      const carry = carryOn(traces);
      return { status: familiarity(traces), best: r?.best, carry, href, carryHref: carry && carry.kind !== 'change' ? `${href}&${spotSearch({ section: carry.section, ...carry.way })}` : undefined };
    };

    const out: ShelfCard[] = sheets.map((s) => {
      const id = `sheet:${s.id}`;
      const { meta, chords: names } = summarize(s.text);
      const title = sheetName(s.title);
      const href = `/chords/play?id=${enc(s.id)}`;
      const facts = [meta.key && T.key(meta.key), meta.capo && T.capo(meta.capo), meta.tempo && T.bpm(meta.tempo), s.instrument && s.instrument !== site && T.madeFor(instrumentName(s.instrument))];
      return {
        id,
        title,
        source: 'file',
        kind: 'chords',
        pinnedAt: pinnedAt(id),
        facts: facts.filter((x): x is string => !!x),
        say: sayOf(kind, s.text, names, T.noChords),
        idle: T.edited(...editedAgo(s.updatedAt)),
        ...chordCard(chords.get(id), href),
        tools: [
          { text: T.listen, label: T.listenTo(title), href: `${href}&listen=1` },
          { text: T.edit, label: T.editSheet(title), href: `/chords/edit?id=${enc(s.id)}` },
        ],
        removeLabel: T.removeSheet(title),
        testId: 'sheet-item',
      };
    });

    for (const f of tabFiles) {
      if (f.cloud && !synced) continue; // 內容在雲端、現在沒登入：打不開
      const r = tabs.records.get(fileKey(f));
      out.push({
        id: `file:${f.id}`,
        title: plain(f.name),
        source: 'file',
        kind: 'tab',
        last: lastOf(r, f.openedAt),
        pinnedAt: pinnedAt(`file:${f.id}`),
        facts: [],
        ...tabCard(r, `/tab?file=${enc(f.id)}`),
        removeLabel: T.removeFile(plain(f.name)),
      });
    }
    for (const s of tabs.songs) {
      const r = tabs.records.get(tabs.keys.get(s.key) ?? '');
      out.push({
        id: `song:${s.key}`,
        title: plain(s.name),
        source: s.source,
        kind: 'tab',
        // 開啟時間跟鋼琴共用：只有吉他轉的譜才當成在這裡開的
        last: lastOf(r, kind === 'guitar' && s.sourceInstrument === 'guitar' ? s.openedAt : null),
        pinnedAt: s.pinned ? (s.pinnedAt ?? 0) : null,
        facts: [fmtTime(s.duration)],
        ...tabCard(r, `/tab?song=${enc(s.key)}`),
        removeLabel: T.removeFile(plain(s.name)),
      });
    }
    for (const l of lessons) {
      const chord = l.kind === 'chords';
      const played = chord ? chords.get(`demo:${l.id}`) : tabs.records.get(LESSON_SONG_KEYS[l.id]);
      const d = done[l.id];
      const r: SongRecord | undefined = d ? { traces: [...(played?.traces ?? []), { way: {}, at: d.at, full: d.score }], best: better(played?.best, d.score * 100) } : played;
      const base = {
        id: `lesson:${l.id}`,
        title: l.title,
        lesson: lessonNumber(l),
        source: 'lesson' as const,
        pinnedAt: pinnedAt(`lesson:${l.id}`),
      };
      if (chord) {
        out.push({ ...base, kind: 'chords', facts: [], say: sayOf(kind, l.sheet, l.chords, T.noChords), ...chordCard(r, lessonHref(l)) });
      } else {
        out.push({ ...base, kind: 'tab', facts: [], last: lastOf(r), ...tabCard(r, lessonHref(l)) });
      }
    }
    const lessonIds = new Set(lessons.map((l) => `demo:${l.id}`));
    for (const [key, r] of chords) {
      const demo = key.startsWith('demo:') && !lessonIds.has(key) ? demoChordSong(key.slice(5)) : undefined;
      if (!demo) continue;
      out.push({ id: key, title: demo.title, source: 'demo', kind: 'chords', pinnedAt: pinnedAt(key), facts: [], say: sayOf(kind, demo.sheet, summarize(demo.sheet).chords, T.noChords), ...chordCard(r, `/chords/play?demo=${enc(demo.id)}`) });
    }
    const tabDemo = tabs.records.get(DEMO_SONG_KEY);
    if (tabDemo) out.push({ id: 'demo:tab', title: demoTitle(), source: 'demo', kind: 'tab', last: lastOf(tabDemo), pinnedAt: pinnedAt('demo:tab'), facts: [], ...tabCard(tabDemo, '/tab?demo=1') });
    return out;
  }, [T, sheets, tabFiles, sessions, tabs, kind, site, weak, pins, synced, lessons, done]);

  return { cards, nextId: nextId && `lesson:${nextId}`, started: !!cards?.some((c) => c.last !== null || c.source !== 'lesson') };
}
