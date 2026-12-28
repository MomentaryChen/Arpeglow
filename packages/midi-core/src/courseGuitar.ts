/**
 * 吉他入門課程：兩個和弦、每拍往下刷 → Em、Am、G、C、D 五個和弦與華爾滋刷法；接著是三首開放把位的單音 TAB。
 * 編曲是本站自己寫的，規則見 course.ts；曲名等文字在 courseLessons.messages.*。和弦譜語法見 chordSheet.ts。
 */
import type { Lesson } from './course';
import { chordLesson, notesLesson } from './courseText';

const chords = (l: Omit<Parameters<typeof chordLesson>[0], 'instrument' | 'kind'>) => chordLesson({ instrument: 'guitar', kind: 'chords', ...l });
const tab = (l: Omit<Parameters<typeof notesLesson>[0], 'instrument' | 'kind'>) => notesLesson({ instrument: 'guitar', kind: 'tab', ...l });

export const GUITAR_COURSE: readonly Lesson[] = [
  chords({
    id: 'guitar-drunken-sailor',
    chords: ['Em', 'D'],
    strum: 'down',
    sheet: `{title}
{key: Em}
{tempo: 84}
{time: 4/4}

{verse}
[Em]What shall we do with a [Em]drunken sailor,
[D]what shall we do with a [D]drunken sailor,
[Em]what shall we do with a [Em]drunken sailor,
[D]early in the [Em]morning?

{chorus}
[Em]Way, hey, and [Em]up she rises,
[D]way, hey, and [D]up she rises,
[Em]way, hey, and [Em]up she rises,
[D]early in the [Em]morning!`,
  }),
  chords({
    id: 'guitar-london-bridge',
    chords: ['G', 'D'],
    strum: 'down',
    sheet: `{title}
{key: G}
{tempo: 80}
{time: 4/4}

[G]London Bridge is [G]falling down,
[D]falling down, [G]falling down,
[G]London Bridge is [G]falling down,
[D]my fair [G]lady.

[G]Build it up with [G]wood and clay,
[D]wood and clay, [G]wood and clay,
[G]build it up with [G]wood and clay,
[D]my fair [G]lady.`,
  }),
  chords({
    id: 'guitar-silent-night',
    chords: ['G', 'D', 'C'],
    strum: 'down',
    sheet: `{title}
{key: G}
{tempo: 92}
{time: 3/4}
{beats: 6}

[G]Silent night, [G]holy night,
[D]all is calm, [G]all is bright
[C]round yon virgin [G]mother and child,
[C]holy infant so [G]tender and mild,
[D]sleep in heavenly [G]peace,
[G:3]sleep in [D:3]heavenly [G]peace.`,
  }),
  chords({
    id: 'guitar-red-river-valley',
    chords: ['G', 'D', 'C'],
    strum: 'folk',
    sheet: `{title}
{key: G}
{tempo: 84}
{time: 4/4}

From this [G]valley they [D]say you are [G:8]going,
we will [G]miss your bright [G]eyes and sweet [D:8]smile,
for they [G]say you are [G]taking the [C:8]sunshine
that has [D]brightened our [D]pathway a-[G:8]while.`,
  }),
  chords({
    id: 'guitar-wayfaring-stranger',
    chords: ['Em', 'Am', 'C', 'G', 'D'],
    strum: 'waltz',
    sheet: `{title}
{key: Em}
{tempo: 96}
{time: 3/4}
{beats: 6}

{verse}
I am a [Em]poor way-[Em]faring stranger,
while journeying [Am]through this world of [Em]woe,
yet there's no [Em]sickness, toil nor [Em]danger
in that bright [Am]land to which I [Em]go.

{chorus}
I'm going [C]there to see my [G]father,
I'm going [C]there no more to [D]roam;
I'm only [Em]going over [Em]Jordan,
I'm only [Am]going over [Em]home.`,
  }),
  tab({
    id: 'guitar-tab-frere-jacques',
    bpm: 80,
    beatsPerBar: 4,
    fifths: 1,
    right:
      'G3:1 A3:1 B3:1 G3:1 | G3:1 A3:1 B3:1 G3:1 | B3:1 C4:1 D4:2 | B3:1 C4:1 D4:2 | D4:0.5 E4:0.5 D4:0.5 C4:0.5 B3:1 G3:1 | D4:0.5 E4:0.5 D4:0.5 C4:0.5 B3:1 G3:1 | G3:1 D3:1 G3:2 | G3:1 D3:1 G3:2',
  }),
  tab({
    id: 'guitar-tab-brahms-lullaby',
    bpm: 76,
    beatsPerBar: 3,
    fifths: 1,
    right: [
      'r:2 B3:0.5 B3:0.5 | D4:1.5 B3:0.5 B3:1 | D4:2 B3:0.5 D4:0.5 | G4:1 F#4:1.5 E4:0.5 | E4:1 D4:1 A3:0.5 B3:0.5',
      'C4:1 A3:1 A3:0.5 B3:0.5 | C4:2 A3:0.5 C4:0.5 | F#4:0.5 E4:0.5 D4:1 F#4:1 | G4:2 G3:0.5 G3:0.5',
      'G4:2 E4:0.5 C4:0.5 | D4:2 B3:0.5 G3:0.5 | C4:1 D4:1 E4:1 | D4:2 G3:0.5 G3:0.5',
      'G4:2 E4:0.5 C4:0.5 | D4:2 B3:0.5 G3:0.5 | C4:1 B3:1 A3:1 | G3:3',
    ].join(' | '),
  }),
  tab({
    id: 'guitar-tab-greensleeves',
    bpm: 96,
    beatsPerBar: 3,
    fifths: 0,
    accidentals: ['F#', 'G#'],
    right: [
      'r:2 A3:1 | C4:2 D4:1 | E4:1.5 F#4:0.5 E4:1 | D4:2 B3:1 | G3:1.5 A3:0.5 B3:1',
      'C4:2 A3:1 | A3:1.5 G#3:0.5 A3:1 | B3:2 G#3:1 | E3:2 A3:1',
      'C4:2 D4:1 | E4:1.5 F#4:0.5 E4:1 | D4:2 B3:1 | G3:1.5 A3:0.5 B3:1',
      'C4:1.5 B3:0.5 A3:1 | G#3:1.5 F#3:0.5 G#3:1 | A3:3',
    ].join(' | '),
  }),
];
