/**
 * 烏克麗麗入門課程：以邊彈邊唱為主，C、G7 兩個和弦開始，加上 F、Am，再換拍子與刷法；最後兩首單音旋律。
 * 旋律最低只到 C4（3 弦空弦），4 弦是高音 G 或低音 G 都彈得到。編曲是本站自己寫的，規則見 course.ts；曲名等文字在 courseLessons.messages.*。
 */
import type { Lesson } from './course';
import { chordLesson, notesLesson } from './courseText';

const chords = (l: Omit<Parameters<typeof chordLesson>[0], 'instrument' | 'kind'>) => chordLesson({ instrument: 'ukulele', kind: 'chords', ...l });
const tab = (l: Omit<Parameters<typeof notesLesson>[0], 'instrument' | 'kind'>) => notesLesson({ instrument: 'ukulele', kind: 'tab', ...l });

export const UKULELE_COURSE: readonly Lesson[] = [
  chords({
    id: 'ukulele-mary',
    chords: ['C', 'G7'],
    strum: 'down',
    sheet: `{title}
{key: C}
{tempo: 76}
{time: 4/4}

[C]Mary had a [C]little lamb,
[G7]little lamb, [C]little lamb,
[C]Mary had a [C]little lamb, its
[G7]fleece was white as [C]snow.`,
  }),
  chords({
    id: 'ukulele-jingle-bells',
    chords: ['C', 'F', 'G7'],
    strum: 'down',
    sheet: `{title}
{key: C}
{tempo: 88}
{time: 4/4}

[C]Jingle bells, [C]jingle bells,
[C]jingle all the [C]way;
[F]oh, what fun it [C]is to ride in a
[G7]one-horse open [G7]sleigh, hey!
[C]Jingle bells, [C]jingle bells,
[C]jingle all the [C]way;
[F]oh, what fun it [C]is to ride in a
[G7]one-horse open [C]sleigh!`,
  }),
  chords({
    id: 'ukulele-auld-lang-syne',
    chords: ['C', 'G7', 'Am', 'F'],
    strum: 'down',
    sheet: `{title}
{key: C}
{tempo: 80}
{time: 4/4}

{verse}
Should [C]auld acquaintance [G7]be forgot,
and [Am]never brought to [F]mind?
Should [C]auld acquaintance [G7]be forgot,
and [F:2]days o' [G7:2]auld lang [C]syne?

{chorus}
For [C]auld lang syne, my [G7]dear,
for [Am]auld lang [F]syne,
we'll [C]tak a cup o' [G7]kindness yet,
for [F:2]days o' [G7:2]auld lang [C]syne.`,
  }),
  chords({
    id: 'ukulele-amazing-grace',
    chords: ['C', 'F', 'G7', 'Am'],
    strum: 'waltz',
    sheet: `{title}
{key: C}
{tempo: 84}
{time: 3/4}

A-[C]mazing [C]grace, how [F]sweet the [C]sound
that [C]saved a [C]wretch like [G7:6]me.
I [C]once was [C]lost, but [F]now am [C]found,
was [Am]blind, but [G7]now I [C:6]see.`,
  }),
  chords({
    id: 'ukulele-mountain',
    chords: ['C', 'G7', 'F'],
    strum: 'folk',
    sheet: `{title: She'll Be Coming 'Round the Mountain}
{key: C}
{tempo: 100}
{time: 4/4}

She'll be [C]coming 'round the [C]mountain when she [C:8]comes,
she'll be [C]coming 'round the [C]mountain when she [G7:8]comes,
she'll be [C]coming 'round the [C]mountain, she'll be
[F]coming 'round the [F]mountain, she'll be
[G7]coming 'round the [G7]mountain when she [C:8]comes.`,
  }),
  tab({
    id: 'ukulele-tab-lightly-row',
    bpm: 80,
    beatsPerBar: 4,
    fifths: 0,
    right: [
      'G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 D4:1 E4:1 F4:1 | G4:1 G4:1 G4:2',
      'G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 E4:1 G4:1 G4:1 | C4:4',
      'D4:1 D4:1 D4:1 D4:1 | D4:1 E4:1 F4:2 | E4:1 E4:1 E4:1 E4:1 | E4:1 F4:1 G4:2',
      'G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 E4:1 G4:1 G4:1 | C4:4',
    ].join(' | '),
  }),
  tab({
    id: 'ukulele-tab-auld-lang-syne',
    bpm: 80,
    beatsPerBar: 4,
    fifths: -1,
    right: [
      'r:3 C4:1 | F4:1.5 F4:0.5 F4:1 A4:1 | G4:1.5 F4:0.5 G4:1 A4:1 | F4:1.5 F4:0.5 A4:1 C5:1 | D5:3 D5:1',
      'C5:1.5 A4:0.5 A4:1 F4:1 | G4:1.5 F4:0.5 G4:1 A4:1 | F4:1.5 D4:0.5 D4:1 C4:1 | F4:3 D5:1',
      'C5:1.5 A4:0.5 A4:1 F4:1 | G4:1.5 F4:0.5 G4:1 D5:1 | C5:1.5 A4:0.5 A4:1 C5:1 | D5:3 D5:1',
      'C5:1.5 A4:0.5 A4:1 F4:1 | G4:1.5 F4:0.5 G4:1 A4:1 | F4:1.5 D4:0.5 D4:1 C4:1 | F4:4',
    ].join(' | '),
  }),
];
