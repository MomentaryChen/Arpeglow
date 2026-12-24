import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './tabLane.messages.zh-TW';

const place = ({ string, fret }: { string: number; fret: number }, comma: string) => `string ${string}${comma} ${fret ? `fret ${fret}` : 'open'}`;
const cell = (name: string, fret: number) => (fret === 0 ? `${name} string, open` : `${name} string, fret ${fret}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const en: Catalog<typeof zh> = {
  wrongNote: 'Wrong note',
  laneLabel: (instrument, fingers) =>
    `${instrument} TAB lane: string 1 is at the top, the large numbers are frets and 0 is an open string${fingers ? '; the small circles show the finger (1 index, 2 middle, 3 ring, 4 little)' : ''}. Play each number when it slides left to the line. The pale blue area is the next bar.`,
  laneString4: (note, low) => `${low ? 'Lo' : 'Hi'} ${note}`,
  places: (list) => (list.length === 1 ? place(list[0], ',') : list.map((p) => place(p, '')).join(' + ')),
  chord: (name) => `${name} chord`,
  manyStrings: (n) => `${n} strings together`,
  fingers: { 0: 'open string', 1: 'index finger', 2: 'middle finger', 3: 'ring finger', 4: 'little finger' },
  sayNow: (what, finger, aside) => [cap(what), finger && aside(`, ${finger}`)],
  sayNext: (what, finger, aside) => [`Next: ${what}`, finger && aside(`, ${finger}`)],
  sayLast: 'Last one, let it ring',
  stats: 'Results for this practice',
  score: 'Score',
  combo: 'Combo',
  accuracy: 'Accuracy',
  accuracySection: 'Section accuracy',
  hint: (canPick, fingers) => `${canPick ? 'Tap a number to move it, ◆ = moved. ' : ''}${fingers ? 'Small circle = finger (suggested)' : 'Number = fret, 0 = open string'}`,
  showFingers: 'Show fingers',

  trailTitle: 'This song’s light trail',
  trailDetail: 'Notes you hit float up and join into an arc. Missed notes leave a dark gap.',
  trailShow: 'Show light trail',
  trailHidden: 'Light trail hidden',
  trailLabel: (instrument, current, sections, lit, missed) =>
    `${instrument} light trail: ${current === null ? 'song finished' : `playing section ${current} of ${sections}`}, ${lit} hit, ${missed} missed`,
  section: (n) => `Section ${n}`,
  sectionOf: (n, count) => `Section ${n} of ${count}`,
  sectionPlaying: 'Playing',
  sectionListening: 'Listening',
  sectionScore: (lit, tried) => `${lit}/${tried}`,

  fretboard: (instrument, lowG) => `${instrument} fretboard${lowG ? ' (low G)' : ''}`,
  position: (n) => `Position ${n}`,
  positionShift: (n) => `Move to position ${n}`,
  open: 'Open',
  lowG: 'Low G: string 4 is lower than string 3',
  cell,
  cellFinger: (name, fret, finger, fromFile) => `${cell(name, fret)}, ${finger} (${fromFile ? 'from the file' : 'suggested'})`,
  legendNow: 'Play now',
  legendNext: 'Next (move your hand there early)',
  legendHit: 'Right',
  legendWrong: 'Wrong',
  legendFingers: (fromFile) =>
    `Number in a dot = finger: 1 index, 2 middle, 3 ring, 4 little (${fromFile ? 'from the file, suggested where the file has none' : 'suggested fingering'})`,
  legendHelp: 'The thinnest string is at the top, as in TAB. You can tap the frets',
};
export default en;
