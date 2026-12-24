/**
 * 烏克麗麗入門課程：以邊彈邊唱為主，C、G7 兩個和弦開始，加上 F、Am，再換拍子與刷法；最後兩首單音旋律。
 * 旋律最低只到 C4（3 弦空弦），4 弦是高音 G 或低音 G 都彈得到。編曲是本站自己寫的，規則見 course.ts。
 */
import type { ChordLesson, Lesson, NotesLesson } from './course';

const chords = (l: Omit<ChordLesson, 'instrument' | 'kind'>): ChordLesson => ({ instrument: 'ukulele', kind: 'chords', ...l });
const tab = (l: Omit<NotesLesson, 'instrument' | 'kind'>): NotesLesson => ({ instrument: 'ukulele', kind: 'tab', ...l });

export const UKULELE_COURSE: readonly Lesson[] = [
  chords({
    id: 'ukulele-mary',
    title: '瑪莉有隻小綿羊 Mary Had a Little Lamb',
    teaches: '兩個和弦 C、G7，每拍往下刷一下，邊刷邊唱',
    source: '美國傳統童謠；詞 Sarah Josepha Hale（1788–1879），1830 年',
    chords: ['C', 'G7'],
    strum: 'down',
    sheet: `{title: 瑪莉有隻小綿羊 Mary Had a Little Lamb}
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
    title: '聖誕鈴聲 Jingle Bells（副歌）',
    teaches: '新和弦 F，三個和弦唱完一整段副歌',
    source: 'James Lord Pierpont（1822–1893）詞曲，1857 年',
    chords: ['C', 'F', 'G7'],
    strum: 'down',
    sheet: `{title: 聖誕鈴聲 Jingle Bells}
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
    title: '友誼萬歲 Auld Lang Syne',
    teaches: '新和弦 Am，一小節裡換兩個和弦',
    source: '蘇格蘭傳統曲調；詞 Robert Burns（1759–1796）',
    chords: ['C', 'G7', 'Am', 'F'],
    strum: 'down',
    sheet: `{title: 友誼萬歲 Auld Lang Syne}
{key: C}
{tempo: 80}
{time: 4/4}

主歌：
Should [C]auld acquaintance [G7]be forgot,
and [Am]never brought to [F]mind?
Should [C]auld acquaintance [G7]be forgot,
and [F:2]days o' [G7:2]auld lang [C]syne?

副歌：
For [C]auld lang syne, my [G7]dear,
for [Am]auld lang [F]syne,
we'll [C]tak a cup o' [G7]kindness yet,
for [F:2]days o' [G7:2]auld lang [C]syne.`,
  }),
  chords({
    id: 'ukulele-amazing-grace',
    title: '奇異恩典 Amazing Grace',
    teaches: '三拍子的華爾滋刷法，把長音唱滿',
    source: '曲調〈New Britain〉（1829 年刊行）；詞 John Newton（1725–1807）',
    chords: ['C', 'F', 'G7', 'Am'],
    strum: 'waltz',
    sheet: `{title: 奇異恩典 Amazing Grace}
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
    title: "她將翻山越嶺而來 She'll Be Coming 'Round the Mountain",
    teaches: '「民謠」刷法：下、下上、上下上，速度也快一點',
    source: '美國傳統民謠（19 世紀）',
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
    title: '小蜜蜂 Lightly Row',
    teaches: '第一首單音旋律：只用 2、3 弦也彈得完',
    source: '德國傳統民謠〈Hänschen klein〉的曲調',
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
    title: '友誼萬歲 Auld Lang Syne',
    teaches: '會唱的歌改用旋律彈：附點節奏，到 1 弦第 5 格',
    source: '蘇格蘭傳統曲調（18 世紀）',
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
