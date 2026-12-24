/** 鋼琴入門課程：右手五指位置 → 左手 → 兩手輪流 → 兩手合奏。編曲是本站自己寫的，規則見 course.ts */
import type { NotesLesson } from './course';

const lesson = (l: Omit<NotesLesson, 'instrument' | 'kind'>): NotesLesson => ({ instrument: 'piano', kind: 'piano', ...l });
const bars = (...lines: string[]) => lines.join(' | ');

const MARY = 'E4:1 D4:1 C4:1 D4:1 | E4:1 E4:1 E4:2 | D4:1 D4:1 D4:2 | E4:1 G4:1 G4:2 | E4:1 D4:1 C4:1 D4:1 | E4:1 E4:1 E4:1 E4:1 | D4:1 D4:1 E4:1 D4:1 | C4:4';

const BEE_A = 'G3:1 E3:1 E3:2 | F3:1 D3:1 D3:2';

const JINGLE_A = 'E4:1 E4:1 E4:2 | E4:1 E4:1 E4:2 | E4:1 G4:1 C4:1.5 D4:0.5 | E4:4 | F4:1 F4:1 F4:1.5 F4:0.5 | F4:1 E4:1 E4:1 E4:0.5 E4:0.5';

const TWINKLE_A = 'C4:1 C4:1 G4:1 G4:1 | A4:1 A4:1 G4:2 | F4:1 F4:1 E4:1 E4:1 | D4:1 D4:1 C4:2';
const TWINKLE_B = 'G4:1 G4:1 F4:1 F4:1 | E4:1 E4:1 D4:2';
const TWINKLE_A_LEFT = 'C3:4 | F3:2 C3:2 | F3:2 C3:2 | G3:2 C3:2';
const TWINKLE_B_LEFT = 'C3:2 F3:2 | C3:2 G3:2';

const CLAIR_A = 'G4:1 G4:1 G4:1 A4:1 | B4:2 A4:2 | G4:1 B4:1 A4:1 A4:1 | G4:4';
const CLAIR_A_LEFT = 'G2:1 D3:1 B2:1 D3:1 | G2:1 D3:1 F#2:1 D3:1 | G2:1 D3:1 F#2:1 D3:1';

const AUGUSTIN = 'D5:1.5 E5:0.5 D5:0.5 C5:0.5 | B4:1 G4:1 G4:1 | A4:1 D4:1 D4:1 | B4:1 G4:1 G4:1 | D5:1.5 E5:0.5 D5:0.5 C5:0.5 | B4:1 G4:1 G4:1 | A4:1 D4:1 D4:1 | G4:3';
const WALTZ_G = 'G2:1 B2+D3:1 B2+D3:1';
const WALTZ_D = 'D3:1 F#3+A3:1 F#3+A3:1';

export const PIANO_COURSE: readonly NotesLesson[] = [
  lesson({
    id: 'piano-hot-cross-buns',
    title: '熱十字麵包 Hot Cross Buns',
    teaches: '右手三個音：Do、Re、Mi，用大拇指、食指、中指',
    source: '英國傳統童謠（18 世紀街頭叫賣歌）',
    bpm: 72,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(
      'E4:1 D4:1 C4:2 | E4:1 D4:1 C4:2 | C4:0.5 C4:0.5 C4:0.5 C4:0.5 D4:0.5 D4:0.5 D4:0.5 D4:0.5 | E4:1 D4:1 C4:2',
      'E4:1 D4:1 C4:2 | E4:1 D4:1 C4:2 | C4:0.5 C4:0.5 C4:0.5 C4:0.5 D4:0.5 D4:0.5 D4:0.5 D4:0.5 | E4:1 D4:1 C4:2',
    ),
  }),
  lesson({
    id: 'piano-mary',
    title: '瑪莉有隻小綿羊 Mary Had a Little Lamb',
    teaches: '右手五指位置：手不動，小指彈到 Sol',
    source: '美國傳統童謠（19 世紀）',
    bpm: 84,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(MARY, MARY),
  }),
  lesson({
    id: 'piano-lightly-row',
    title: '小蜜蜂 Lightly Row',
    teaches: '換左手：五根手指各管一個音，從小指 Do 到大拇指 Sol',
    source: '德國傳統民謠〈Hänschen klein〉的曲調',
    bpm: 84,
    beatsPerBar: 4,
    fifths: 0,
    left: bars(
      BEE_A,
      'C3:1 D3:1 E3:1 F3:1 | G3:1 G3:1 G3:2',
      BEE_A,
      'C3:1 E3:1 G3:1 G3:1 | C3:4',
      'D3:1 D3:1 D3:1 D3:1 | D3:1 E3:1 F3:2 | E3:1 E3:1 E3:1 E3:1 | E3:1 F3:1 G3:2',
      BEE_A,
      'C3:1 E3:1 G3:1 G3:1 | C3:4',
    ),
  }),
  lesson({
    id: 'piano-frere-jacques',
    title: '兩隻老虎 Frère Jacques',
    teaches: '兩手輪流：右手彈一句，左手低八度回一句',
    source: '法國傳統輪唱曲（18 世紀）',
    bpm: 88,
    beatsPerBar: 4,
    fifths: 0,
    right: 'C4:1 D4:1 E4:1 C4:1 | r:4 | E4:1 F4:1 G4:2 | r:4 | G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4:1 C4:1 | r:4 | r:4 | r:2 C4:2',
    left: 'r:4 | C3:1 D3:1 E3:1 C3:1 | r:4 | E3:1 F3:1 G3:2 | r:4 | G3:0.5 A3:0.5 G3:0.5 F3:0.5 E3:1 C3:1 | C3:1 G2:1 C3:2 | C3:1 G2:1 C3:2',
  }),
  lesson({
    id: 'piano-jingle-bells',
    title: '聖誕鈴聲 Jingle Bells（副歌）',
    teaches: '兩手一起：右手旋律，左手每小節只按一個長音',
    source: 'James Lord Pierpont（1822–1893），1857 年',
    bpm: 88,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(JINGLE_A, 'E4:1 D4:1 D4:1 E4:1 | D4:2 G4:2', JINGLE_A, 'G4:1 G4:1 F4:1 D4:1 | C4:4'),
    left: 'C3:4 | C3:4 | C3:4 | C3:4 | F3:4 | C3:4 | G3:4 | G3:4 | C3:4 | C3:4 | C3:4 | C3:4 | F3:4 | C3:4 | G3:4 | C3:4',
  }),
  lesson({
    id: 'piano-twinkle',
    title: '小星星 Twinkle Twinkle Little Star',
    teaches: '左手換得更快：一小節兩個音；右手小指伸到 La',
    source: '法國傳統曲調〈Ah ! vous dirai-je, maman〉（1761 年刊行）',
    bpm: 88,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(TWINKLE_A, TWINKLE_B, TWINKLE_B, TWINKLE_A),
    left: bars(TWINKLE_A_LEFT, TWINKLE_B_LEFT, TWINKLE_B_LEFT, TWINKLE_A_LEFT),
  }),
  lesson({
    id: 'piano-london-bridge',
    title: '倫敦鐵橋 London Bridge',
    teaches: '附點節奏，左手一次按兩個音',
    source: '英國傳統童謠（18 世紀）',
    bpm: 92,
    beatsPerBar: 4,
    fifths: 0,
    right:
      'G4:1.5 A4:0.5 G4:1 F4:1 | E4:1 F4:1 G4:2 | D4:1 E4:1 F4:2 | E4:1 F4:1 G4:2 | G4:1.5 A4:0.5 G4:1 F4:1 | E4:1 F4:1 G4:2 | D4:2 G4:2 | E4:1 C4:3',
    left: 'C3+G3:4 | C3+G3:4 | B2+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | B2+G3:4 | C3+G3:4',
  }),
  lesson({
    id: 'piano-au-clair',
    title: '在月光下 Au clair de la lune',
    teaches: 'G 大調的第一個黑鍵 Fa♯，左手把和弦拆開一個一個彈',
    source: '法國傳統民謠（18 世紀）',
    bpm: 84,
    beatsPerBar: 4,
    fifths: 1,
    right: bars(CLAIR_A, CLAIR_A, 'A4:1 A4:1 A4:1 A4:1 | E4:2 E4:2 | A4:1 G4:1 F#4:1 E4:1 | D4:4', CLAIR_A),
    left: bars(
      CLAIR_A_LEFT,
      'G2:1 D3:1 B2:1 D3:1',
      CLAIR_A_LEFT,
      'G2:1 D3:1 B2:1 D3:1',
      'F#2:1 D3:1 A2:1 D3:1 | A2:1 E3:1 C3:1 E3:1 | A2:1 E3:1 F#2:1 D3:1 | F#2:1 D3:1 A2:1 D3:1',
      CLAIR_A_LEFT,
      'G2:1 D3:1 G2:2',
    ),
  }),
  lesson({
    id: 'piano-augustin',
    title: '當我們同在一起 O du lieber Augustin',
    teaches: '三拍子：左手「蹦、恰、恰」，右手要移位',
    source: '奧地利傳統民謠（17–18 世紀，維也納）',
    bpm: 104,
    beatsPerBar: 3,
    fifths: 1,
    right: bars(AUGUSTIN, AUGUSTIN),
    left: bars(WALTZ_G, WALTZ_G, WALTZ_D, WALTZ_G, WALTZ_G, WALTZ_G, WALTZ_D, 'G2:1 B2+D3:2', WALTZ_G, WALTZ_G, WALTZ_D, WALTZ_G, WALTZ_G, WALTZ_G, WALTZ_D, 'G2+D3:3'),
  }),
  lesson({
    id: 'piano-minuet-g',
    title: 'G 大調小步舞曲 Minuet in G（前半）',
    teaches: '第一首真正的古典小品：左手也有自己的旋律',
    source: 'Christian Petzold（1677–1733），收在《安娜・瑪格達萊娜・巴哈的音樂筆記》（1725 年）',
    bpm: 96,
    beatsPerBar: 3,
    fifths: 1,
    right: bars(
      'D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5 | D5:1 G4:1 G4:1 | E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5 | G5:1 G4:1 G4:1',
      'C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5 | B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5 | F#4:1 G4:0.5 A4:0.5 B4:0.5 G4:0.5 | A4:3',
      'D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5 | D5:1 G4:1 G4:1 | E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5 | G5:1 G4:1 G4:1',
      'C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5 | B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5 | A4:1 B4:0.5 A4:0.5 G4:0.5 F#4:0.5 | G4:3',
    ),
    left: bars(
      'G3+B3:2 A3:1 | B3:3 | C4:3 | B3:3 | A3:3 | G3:3 | D4:1 B3:1 G3:1 | D4:1 D3:0.5 C4:0.5 B3:0.5 A3:0.5',
      'B3:2 A3:1 | G3:1 B3:1 G3:1 | C4:3 | B3:1 C4:0.5 B3:0.5 A3:0.5 G3:0.5 | A3:2 F#3:1 | G3:2 B3:1 | C4:1 D4:1 D3:1 | G3:2 G2:1',
    ),
  }),
];
