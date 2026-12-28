/**
 * 鋼琴曲庫的卡片：我的曲子（songStore）＋入門課程，熟悉度與「從哪裡接著練」從這台裝置的成績來：
 * - 段落熟練度（sectionMastery：等待與節奏，每一段最近 3 次的平均）
 * - 節奏模式整首的成績（rhythmScores，最近一輪）
 * - 課程完成的紀錄（courseProgress）
 * 等待模式存在伺服器的分數不讀：同一輪的每一段已經在段落熟練度裡，伺服器的摘要也分不出是哪隻手。
 */
import { useEffect, useMemo, useState } from 'react';
import { courseFor, lessonNumber, type Lesson, type NotesLesson } from '@arpeglow/midi-core/course';
import { nextLesson } from '@arpeglow/midi-core/courseProgress';
import { LESSON_SONG_KEYS } from '@arpeglow/midi-core/courseSongKeys';
import { demoTitle } from '@arpeglow/midi-core/demoSong.messages';
import { DEMO_SONG_KEY } from '@arpeglow/midi-core/demoSongKey';
import type { SongMeta } from '@arpeglow/midi-core/songLibrary';
import { carryOn, familiarity, type PracticeTrace } from '@arpeglow/midi-core/songShelf';
import type { ShelfCard } from '../components/songShelf/cardParts';
import { songPracticeKeys } from '../components/songShelf/practiceKeys';
import { useShelfPins } from '../components/songShelf/shelfPins';
import { readProgress } from '../course/lessonLinks';
import type { PracticeSpot } from '../practiceSpot';
import { useSyncRevision } from '../sync/status';
import { fmtTime } from './fmtTime';
import { formatNumber } from '../format';
import { useMessages } from '../i18n';
import { pianoLibraryMessages } from './pianoLibrary.messages';
import { groupRhythmScores, loadRhythmScores, onTimeRate, scoresFor } from './rhythmScores';
import { listMastery, masteryLevel } from './sectionMastery';

type Way = Pick<PracticeSpot, 'part' | 'mode'>;
type Trace = PracticeTrace<Way>;
interface SongRecord {
  traces: Trace[];
  best?: number;
}

/** 成績的識別碼 → 每一種練法（手 × 模式）的紀錄 */
function pianoRecords(): Map<string, SongRecord> {
  const out = new Map<string, SongRecord>();
  const of = (song: string) => {
    let r = out.get(song);
    if (!r) out.set(song, (r = { traces: [] }));
    return r;
  };
  for (const m of listMastery()) {
    const [song, hand, mode] = m.key.split('|');
    if ((hand !== 'both' && hand !== 'right' && hand !== 'left') || (mode !== 'wait' && mode !== 'rhythm')) continue;
    of(song).traces.push({ way: { part: hand, mode }, at: m.at, sections: m.s.map(masteryLevel), partial: hand !== 'both' });
  }
  for (const g of groupRhythmScores(scoresFor(loadRhythmScores(), 'piano'))) {
    const r = of(g.songKey);
    const full = onTimeRate(g.latest);
    const same = r.traces.find((t) => t.way.part === g.hand && t.way.mode === 'rhythm');
    if (same) Object.assign(same, { full, at: Math.max(same.at, g.latest.at) });
    else r.traces.push({ way: { part: g.hand, mode: 'rhythm' }, at: g.latest.at, full, partial: g.hand !== 'both' });
    const best = onTimeRate(g.best);
    if (best !== null) r.best = Math.max(r.best ?? 0, Math.round(best * 100));
  }
  return out;
}

const plainName = (name: string) => name.replace(/\.midi?$/i, '');
const latest = (traces: readonly Trace[], opened: number | null) => traces.reduce<number | null>((m, t) => Math.max(m ?? 0, t.at), opened);

function spotOf(traces: readonly Trace[]) {
  const carry = carryOn(traces);
  const spot: PracticeSpot | undefined = carry && carry.kind !== 'change' ? { section: carry.section, ...carry.way } : undefined;
  return { carry, spot };
}

const handsOf = (l: NotesLesson) => (l.right && l.left ? 'both' : l.right ? 'right' : 'left');
/** 一隻手的課：練那隻手就是整首 */
const wholeHand = (l: NotesLesson, part: Way['part']) => part === 'both' || part === handsOf(l);

const DEMO_ID = 'demo';
const demoCard = (traces: readonly Trace[], open: () => void): ShelfCard => ({
  id: DEMO_ID,
  title: demoTitle(),
  status: familiarity(traces),
  source: 'demo',
  last: latest(traces, null),
  pinnedAt: null,
  facts: [],
  carry: null,
  onOpen: open,
});

const SYNCED = ['rhythmScore', 'sectionMastery'] as const;

interface Open {
  onDemo: () => void;
  onOpen: (key: string, spot?: PracticeSpot) => void;
  onLesson: (l: Lesson, spot?: PracticeSpot) => void;
}

/** 課的卡片多帶一行「這一課學什麼」：空的曲庫用 */
type LessonCard = ShelfCard & { teaches?: string };

/** cards：null = 還在讀。示範曲練過才放進來。started：練過課或有自己的曲子（沒有就顯示空的曲庫） */
export function usePianoShelf(songs: readonly SongMeta[], songsReady: boolean, { onDemo, onOpen, onLesson }: Open) {
  const T = useMessages(pianoLibraryMessages);
  const rev = useSyncRevision(SYNCED);
  const { pins, toggle } = useShelfPins();
  const [read, setRead] = useState<{ records: Map<string, SongRecord>; keys: ReadonlyMap<string, string>; songs: readonly SongMeta[] } | null>(null);
  useEffect(() => {
    if (!songsReady) return;
    let alive = true;
    const records = pianoRecords();
    const own = new Set(records.keys());
    for (const k of [DEMO_SONG_KEY, ...Object.values(LESSON_SONG_KEYS)]) own.delete(k);
    songPracticeKeys(songs, own)
      .catch((e: unknown) => {
        console.warn('[songs] practice keys failed', e);
        return new Map<string, string>();
      })
      .then((keys) => alive && setRead({ records, keys, songs }));
    return () => {
      alive = false;
    };
  }, [songs, songsReady, rev]);

  const lessons = courseFor('piano');
  const [done] = useState(readProgress);
  const nextId = nextLesson(lessons, done)?.id;
  const cards = useMemo((): LessonCard[] | null => {
    if (!read) return null;
    const mine = read.songs.map((s): ShelfCard => {
      const r = read.records.get(read.keys.get(s.key) ?? '');
      const traces = r?.traces ?? [];
      const { carry, spot } = spotOf(traces);
      return {
        id: s.key,
        title: plainName(s.name),
        name: s.name,
        status: familiarity(traces),
        source: s.source,
        last: latest(traces, s.openedAt),
        pinnedAt: s.pinned ? (s.pinnedAt ?? 0) : null,
        facts: [fmtTime(s.duration), T.notes(formatNumber(s.noteCount), s.noteCount === 1)],
        best: r?.best,
        carry,
        onOpen: (c) => onOpen(s.key, c ? spot : undefined),
        removeLabel: T.removeSong(s.name),
      };
    });
    const course = lessons.map((l): LessonCard => {
      const r = read.records.get(LESSON_SONG_KEYS[l.id]);
      const traces: Trace[] = (r?.traces ?? []).map((t) => ({ ...t, partial: !wholeHand(l as NotesLesson, t.way.part) }));
      const d = done[l.id];
      const { carry, spot } = spotOf(d ? [...traces, { way: {}, at: d.at, full: d.score }] : traces);
      return {
        id: l.id,
        title: l.title,
        teaches: l.teaches,
        lesson: lessonNumber(l),
        status: familiarity(d ? [...traces, { way: {}, at: d.at, full: d.score }] : traces),
        source: 'lesson',
        last: latest(traces, d?.at ?? null),
        pinnedAt: pins[l.id] ?? null,
        facts: [T.hands[handsOf(l as NotesLesson)]],
        best: d ? Math.max(Math.round(d.score * 100), r?.best ?? 0) : r?.best,
        carry,
        onOpen: (c) => onLesson(l, c ? spot : undefined),
      };
    });
    const r = read.records.get(DEMO_SONG_KEY);
    const played = r ? [{ ...demoCard(r.traces, onDemo), best: r.best, pinnedAt: pins[DEMO_ID] ?? null }] : [];
    return [...mine, ...course, ...played];
  }, [T, read, lessons, done, pins, onDemo, onOpen, onLesson]);
  return { cards, demo: demoCard([], onDemo), nextId, togglePin: toggle, started: songs.length > 0 || !!cards?.some((c) => c.last !== null) };
}
