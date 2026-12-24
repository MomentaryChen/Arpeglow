/**
 * 吉他入門課程：兩個和弦、每拍往下刷 → Em、Am、G、C、D 五個和弦與華爾滋刷法；接著是三首開放把位的單音 TAB。
 * 編曲是本站自己寫的，規則見 course.ts。和弦譜語法見 chordSheet.ts。
 */
import type { ChordLesson, Lesson, NotesLesson } from './course';

const chords = (l: Omit<ChordLesson, 'instrument' | 'kind'>): ChordLesson => ({ instrument: 'guitar', kind: 'chords', ...l });
const tab = (l: Omit<NotesLesson, 'instrument' | 'kind'>): NotesLesson => ({ instrument: 'guitar', kind: 'tab', ...l });

export const GUITAR_COURSE: readonly Lesson[] = [
  chords({
    id: 'guitar-drunken-sailor',
    title: '醉水手 Drunken Sailor',
    teaches: '兩個和弦 Em、D，每拍往下刷一下，大多兩小節才換一次',
    source: '英國與愛爾蘭傳統水手歌（19 世紀初）',
    chords: ['Em', 'D'],
    strum: 'down',
    sheet: `{title: 醉水手 Drunken Sailor}
{key: Em}
{tempo: 84}
{time: 4/4}

主歌：
[Em]What shall we do with a [Em]drunken sailor,
[D]what shall we do with a [D]drunken sailor,
[Em]what shall we do with a [Em]drunken sailor,
[D]early in the [Em]morning?

副歌：
[Em]Way, hey, and [Em]up she rises,
[D]way, hey, and [D]up she rises,
[Em]way, hey, and [Em]up she rises,
[D]early in the [Em]morning!`,
  }),
  chords({
    id: 'guitar-london-bridge',
    title: '倫敦鐵橋 London Bridge',
    teaches: '新和弦 G，和 D 互換，每小節都可能要換',
    source: '英國傳統童謠（18 世紀）',
    chords: ['G', 'D'],
    strum: 'down',
    sheet: `{title: 倫敦鐵橋 London Bridge}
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
    title: '平安夜 Silent Night',
    teaches: '新和弦 C，三拍子慢慢刷',
    source: 'Franz Xaver Gruber（1787–1863）曲，1818 年；英文詞 John Freeman Young（1820–1885）',
    chords: ['G', 'D', 'C'],
    strum: 'down',
    sheet: `{title: 平安夜 Silent Night}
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
    title: '紅河谷 Red River Valley',
    teaches: 'G、C、D 加上「民謠」刷法：下、下上、上下上',
    source: '北美傳統民謠（19 世紀）',
    chords: ['G', 'D', 'C'],
    strum: 'folk',
    sheet: `{title: 紅河谷 Red River Valley}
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
    title: '流浪的異鄉人 Wayfaring Stranger',
    teaches: '新和弦 Am，五個和弦都用上，換成華爾滋刷法',
    source: '美國傳統民謠（19 世紀）',
    chords: ['Em', 'Am', 'C', 'G', 'D'],
    strum: 'waltz',
    sheet: `{title: 流浪的異鄉人 Wayfaring Stranger}
{key: Em}
{tempo: 96}
{time: 3/4}
{beats: 6}

主歌：
I am a [Em]poor way-[Em]faring stranger,
while journeying [Am]through this world of [Em]woe,
yet there's no [Em]sickness, toil nor [Em]danger
in that bright [Am]land to which I [Em]go.

副歌：
I'm going [C]there to see my [G]father,
I'm going [C]there no more to [D]roam;
I'm only [Em]going over [Em]Jordan,
I'm only [Am]going over [Em]home.`,
  }),
  tab({
    id: 'guitar-tab-frere-jacques',
    title: '兩隻老虎 Frère Jacques',
    teaches: '第一首單音旋律：1 到 4 弦，前三格就夠',
    source: '法國傳統輪唱曲（18 世紀）',
    bpm: 80,
    beatsPerBar: 4,
    fifths: 1,
    right:
      'G3:1 A3:1 B3:1 G3:1 | G3:1 A3:1 B3:1 G3:1 | B3:1 C4:1 D4:2 | B3:1 C4:1 D4:2 | D4:0.5 E4:0.5 D4:0.5 C4:0.5 B3:1 G3:1 | D4:0.5 E4:0.5 D4:0.5 C4:0.5 B3:1 G3:1 | G3:1 D3:1 G3:2 | G3:1 D3:1 G3:2',
  }),
  tab({
    id: 'guitar-tab-brahms-lullaby',
    title: '布拉姆斯搖籃曲 Wiegenlied',
    teaches: '三拍子的長旋律，跨到 1 弦第 3 格',
    source: 'Johannes Brahms（1833–1897），作品 49 之 4，1868 年',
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
    title: '綠袖子 Greensleeves',
    teaches: '附點節奏與小調的升記號，低到 4 弦第 2 格',
    source: '英國傳統民謠（16 世紀）',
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
