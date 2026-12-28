import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import type { Midi as MidiType } from '@tonejs/midi';
import { chordShape } from './chordShapes.ts';
import { chordTimeline, parseChordSheet, sheetChords } from './chordSheet.ts';
import { courseFor, lessonAfter, lessonById, lessonNumber, type ChordLesson, type NotesLesson } from './course.ts';
import { lessonSong, parsePart, pitchOf } from './courseNotation.ts';
import { LESSON_SONG_KEYS } from './courseSongKeys.ts';
import { fingerSequence } from './instrument.ts';
import { UKULELE_LOW_G_OPEN, UKULELE_OPEN } from './openStrings.ts';
import { buildSteps } from './practice.ts';
import { strumPatterns } from './playAlong.ts';
import { hashBytes } from './songKey.ts';
import en from './courseLessons.messages.en.ts';
import zh from './courseLessons.messages.zh-TW.ts';
import { DEFAULT_LOCALE, setCatalogLoader, setLocale } from './i18n.ts';

const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

const INSTRUMENTS = ['piano', 'guitar', 'ukulele'] as const;
const all = INSTRUMENTS.flatMap((i) => courseFor(i));
const notes = all.filter((l): l is NotesLesson => l.kind !== 'chords');
const chords = all.filter((l): l is ChordLesson => l.kind === 'chords');
const parts = (l: NotesLesson) => [l.right, l.left].filter((p): p is string => !!p);

/** 調裡的七個音（0–11） */
function scale(fifths: number): Set<number> {
  const tonic = (((fifths * 7) % 12) + 12) % 12;
  return new Set([0, 2, 4, 5, 7, 9, 11].map((s) => (s + tonic) % 12));
}

describe('入門課程的目錄', () => {
  test('課數、id 不重複、每課都有標題、學什麼與來源', () => {
    assert.deepEqual(INSTRUMENTS.map((i) => courseFor(i).length), [10, 8, 7]);
    assert.equal(new Set(all.map((l) => l.id)).size, all.length);
    for (const l of all) {
      assert.ok(l.title && l.teaches && l.source, l.id);
      assert.ok(l.id.startsWith(`${l.instrument}-`), l.id);
      assert.equal(lessonById(l.id), l);
    }
    assert.equal(lessonById('nope'), undefined);
    assert.equal(lessonById(null), undefined);
  });

  test('第幾課、下一課', () => {
    const piano = courseFor('piano');
    assert.equal(lessonNumber(piano[2]), 3);
    assert.equal(lessonAfter(piano[2]), piano[3]);
    assert.equal(lessonAfter(piano[9]), undefined);
  });
});

describe('音符課程', () => {
  test('每小節的拍數剛好，兩手一樣長', () => {
    for (const l of notes) {
      const lengths = parts(l).map((p) => parsePart(p).bars);
      for (const bars of lengths) bars.forEach((b, i) => assert.equal(b, l.beatsPerBar, `${l.id} 第 ${i + 1} 小節`));
      assert.equal(new Set(lengths.map((b) => b.length)).size, 1, l.id);
    }
  });

  test('音都在標明的調裡（刻意的臨時記號要列出來，而且真的用到）', () => {
    for (const l of notes) {
      const extra = (l.accidentals ?? []).map((n) => pitchOf(`${n}4`) % 12);
      const used = new Set(parts(l).flatMap((p) => parsePart(p).notes.map((n) => n.pitch % 12)));
      const ok = scale(l.fifths);
      for (const pc of used) assert.ok(ok.has(pc) || extra.includes(pc), `${l.id}: ${pc}`);
      for (const pc of extra) assert.ok(used.has(pc) && !ok.has(pc), `${l.id}: ${pc}`);
    }
  });

  test('鋼琴：左手永遠在右手下面，一隻手同時按的不超過八度，同一隻手的音不重疊', () => {
    for (const l of notes.filter((x) => x.kind === 'piano')) {
      const [right, left] = [l.right, l.left].map((p) => (p ? parsePart(p).notes : []));
      if (right.length && left.length) assert.ok(Math.max(...left.map((n) => n.pitch)) < Math.min(...right.map((n) => n.pitch)), l.id);
      for (const hand of [right, left])
        for (const a of hand)
          for (const b of hand) {
            if (a === b || a.beat > b.beat || b.beat >= a.beat + a.beats) continue;
            assert.equal(a.beat, b.beat, l.id);
            assert.ok(Math.abs(a.pitch - b.pitch) <= 12, l.id);
          }
    }
  });

  test('鋼琴的難度：前兩課右手、第三課左手都在五指位置裡，第四課兩手輪流，之後兩手一起', () => {
    const piano = courseFor('piano') as NotesLesson[];
    assert.deepEqual(piano.map((l) => (l.right && l.left ? 'both' : l.right ? 'right' : 'left')), ['right', 'right', 'left', ...Array(7).fill('both')]);
    const span = (p: string) => {
      const ps = parsePart(p).notes.map((n) => n.pitch);
      return Math.max(...ps) - Math.min(...ps);
    };
    for (const p of [piano[0].right!, piano[1].right!, piano[2].left!, piano[4].right!]) assert.ok(span(p) <= 7);
    const together = (l: NotesLesson) => {
      const left = parsePart(l.left!).notes;
      return parsePart(l.right!).notes.filter((r) => left.some((n) => n.beat < r.beat + r.beats && r.beat < n.beat + n.beats)).length;
    };
    assert.ok(together(piano[3]) <= 1);
    for (const l of piano.slice(4)) assert.ok(together(l) > 10, l.id);
  });

  test('寫成 MIDI 再讀回來：音數、拍號、速度、調號都對；鋼琴的手照軌分', () => {
    for (const l of notes) {
      const { parsed } = lessonSong(l, Midi);
      const src = parts(l).flatMap((p) => parsePart(p).notes);
      assert.equal(parsed.notes.length, src.length, l.id);
      assert.deepEqual([parsed.timing.meters[0].num, parsed.timing.meters[0].den], [l.beatsPerBar, 4]);
      assert.equal(Math.round(parsed.timing.tempos[0].bpm), l.bpm);
      assert.deepEqual([parsed.timing.fifths, parsed.timing.keyAssumed], [l.fifths, false]);
      if (l.kind !== 'piano') continue;
      const starts = (p?: string) => new Set((p ? parsePart(p).notes : []).map((n) => n.beat)).size;
      assert.equal(buildSteps(parsed.notes, 'right').length, starts(l.right), l.id);
      assert.equal(buildSteps(parsed.notes, 'left').length, starts(l.left), l.id);
    }
  });

  test('TAB：單音，音域裡每個音都按得到，前五格以內；烏克麗麗高音 G、低音 G 都行', () => {
    for (const l of notes.filter((x) => x.kind === 'tab')) {
      const seq = parsePart(l.right!).notes;
      assert.equal(new Set(seq.map((n) => n.beat)).size, seq.length, `${l.id} 有兩個音同時`);
      const id = l.instrument as 'guitar' | 'ukulele';
      for (const open of id === 'ukulele' ? [UKULELE_OPEN, UKULELE_LOW_G_OPEN] : [undefined]) {
        for (const g of fingerSequence(seq.map((n) => [n.pitch]), id, open)) {
          assert.deepEqual(g.missing, [], l.id);
          assert.ok(g.spots[0].fret <= 5, `${l.id}: 第 ${g.spots[0].fret} 格`);
        }
      }
    }
  });

  test('檔案內容不變：雜湊是練習成績的 key，變了舊成績就對不上', () => {
    assert.deepEqual(Object.fromEntries(notes.map((l) => [l.id, hashBytes(lessonSong(l, Midi).bytes)])), LESSON_SONG_KEYS);
  });
});

describe('和弦課程', () => {
  test('只用寫明的和弦、都看得懂也有按法，刷法是這個拍號有的', () => {
    for (const l of chords) {
      const sheet = parseChordSheet(l.sheet);
      for (const line of sheet.lines) if (line.kind === 'lyrics' || line.kind === 'bars') for (const s of line.segments) assert.ok(!s.invalid, `${l.id}: ${s.chord}`);
      assert.deepEqual([...new Set(sheetChords(sheet))], [...l.chords], l.id);
      for (const c of l.chords) assert.equal(chordShape(c, l.instrument as 'guitar' | 'ukulele')?.difficulty, 'open', `${l.id}: ${c}`);
      const { num, den } = sheet.meta.time!;
      assert.ok(strumPatterns(num, den).some((p) => p.id === l.strum), l.id);
    }
  });

  test('長度是整數小節，跟曲子的小節數一樣', () => {
    const bars = Object.fromEntries(chords.map((l) => {
      const tl = chordTimeline(parseChordSheet(l.sheet));
      return [l.id, tl.totalBeats / tl.beatsPerBar];
    }));
    assert.deepEqual(bars, {
      'guitar-drunken-sailor': 16,
      'guitar-london-bridge': 16,
      'guitar-silent-night': 24,
      'guitar-red-river-valley': 16,
      'guitar-wayfaring-stranger': 32,
      'ukulele-mary': 8,
      'ukulele-jingle-bells': 16,
      'ukulele-auld-lang-syne': 16,
      'ukulele-amazing-grace': 16,
      'ukulele-mountain': 16,
    });
  });

  test('難度：第一課兩個和弦、每拍往下刷；烏克麗麗用 C、Am、F、G7，吉他用 Em、Am、G、C、D', () => {
    for (const [i, set] of [['guitar', ['Am', 'C', 'D', 'Em', 'G']], ['ukulele', ['Am', 'C', 'F', 'G7']]] as const) {
      const list = chords.filter((l) => l.instrument === i);
      assert.equal(list[0].chords.length, 2);
      assert.equal(list[0].strum, 'down');
      assert.deepEqual([...new Set(list.flatMap((l) => l.chords))].sort(), set);
    }
  });
});

describe('換語言', () => {
  test('文字目錄剛好就是這些課', () => assert.deepEqual(Object.keys(zh.lessons), all.map((l) => l.id)));

  test('英文：曲名、說明、段落名稱是英文；成績的識別碼、和弦、歌詞與長度都不變', async () => {
    const chinese = chords.map((l) => parseChordSheet(l.sheet));
    setCatalogLoader(async (ns) => (ns === 'core/courseLessons' ? en : Promise.reject(new Error(ns))));
    await setLocale('en');
    try {
      assert.equal(lessonById('piano-twinkle')!.title, 'Twinkle, Twinkle, Little Star');
      for (const l of all) assert.ok(!/\p{Script=Han}/u.test(l.title + l.teaches + l.source), l.id);
      assert.deepEqual(Object.fromEntries(notes.map((l) => [l.id, hashBytes(lessonSong(l, Midi).bytes)])), LESSON_SONG_KEYS);
      chords.forEach((l, i) => {
        const sheet = parseChordSheet(l.sheet);
        assert.ok(!/\p{Script=Han}/u.test(l.sheet), l.id);
        const music = (s: typeof sheet) => s.lines.map((x) => ('segments' in x ? x.segments : x.kind));
        assert.deepEqual(music(sheet), music(chinese[i]), l.id);
        assert.deepEqual(chordTimeline(sheet).totalBeats, chordTimeline(chinese[i]).totalBeats, l.id);
      });
      const sections = parseChordSheet((lessonById('guitar-drunken-sailor') as ChordLesson).sheet).lines.flatMap((x) => (x.kind === 'section' ? [x.label] : []));
      assert.deepEqual(sections, ['Verse', 'Chorus']);
    } finally {
      await setLocale(DEFAULT_LOCALE);
    }
    assert.equal(lessonById('piano-twinkle')!.title, zh.lessons['piano-twinkle'].title);
  });
});
