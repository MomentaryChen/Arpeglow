/** 鋼琴入門課程：右手五指位置 → 左手 → 兩手輪流 → 兩手合奏。編曲是本站自己寫的，規則見 course.ts；曲名等文字在 courseLessons.messages.* */
import type { NotesLesson } from './course';
import { notesLesson } from './courseText';

const lesson = (l: Omit<Parameters<typeof notesLesson>[0], 'instrument' | 'kind'>) => notesLesson({ instrument: 'piano', kind: 'piano', ...l });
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
    bpm: 84,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(MARY, MARY),
  }),
  lesson({
    id: 'piano-lightly-row',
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
    bpm: 88,
    beatsPerBar: 4,
    fifths: 0,
    right: 'C4:1 D4:1 E4:1 C4:1 | r:4 | E4:1 F4:1 G4:2 | r:4 | G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4:1 C4:1 | r:4 | r:4 | r:2 C4:2',
    left: 'r:4 | C3:1 D3:1 E3:1 C3:1 | r:4 | E3:1 F3:1 G3:2 | r:4 | G3:0.5 A3:0.5 G3:0.5 F3:0.5 E3:1 C3:1 | C3:1 G2:1 C3:2 | C3:1 G2:1 C3:2',
  }),
  lesson({
    id: 'piano-jingle-bells',
    bpm: 88,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(JINGLE_A, 'E4:1 D4:1 D4:1 E4:1 | D4:2 G4:2', JINGLE_A, 'G4:1 G4:1 F4:1 D4:1 | C4:4'),
    left: 'C3:4 | C3:4 | C3:4 | C3:4 | F3:4 | C3:4 | G3:4 | G3:4 | C3:4 | C3:4 | C3:4 | C3:4 | F3:4 | C3:4 | G3:4 | C3:4',
  }),
  lesson({
    id: 'piano-twinkle',
    bpm: 88,
    beatsPerBar: 4,
    fifths: 0,
    right: bars(TWINKLE_A, TWINKLE_B, TWINKLE_B, TWINKLE_A),
    left: bars(TWINKLE_A_LEFT, TWINKLE_B_LEFT, TWINKLE_B_LEFT, TWINKLE_A_LEFT),
  }),
  lesson({
    id: 'piano-london-bridge',
    bpm: 92,
    beatsPerBar: 4,
    fifths: 0,
    right:
      'G4:1.5 A4:0.5 G4:1 F4:1 | E4:1 F4:1 G4:2 | D4:1 E4:1 F4:2 | E4:1 F4:1 G4:2 | G4:1.5 A4:0.5 G4:1 F4:1 | E4:1 F4:1 G4:2 | D4:2 G4:2 | E4:1 C4:3',
    left: 'C3+G3:4 | C3+G3:4 | B2+G3:4 | C3+G3:4 | C3+G3:4 | C3+G3:4 | B2+G3:4 | C3+G3:4',
  }),
  lesson({
    id: 'piano-au-clair',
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
    bpm: 104,
    beatsPerBar: 3,
    fifths: 1,
    right: bars(AUGUSTIN, AUGUSTIN),
    left: bars(WALTZ_G, WALTZ_G, WALTZ_D, WALTZ_G, WALTZ_G, WALTZ_G, WALTZ_D, 'G2:1 B2+D3:2', WALTZ_G, WALTZ_G, WALTZ_D, WALTZ_G, WALTZ_G, WALTZ_G, WALTZ_D, 'G2+D3:3'),
  }),
  lesson({
    id: 'piano-minuet-g',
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
