import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordDiagram.messages.zh-TW';

const fingers = ['', 'index', 'middle', 'ring', 'little'];
const withFinger = (finger: number | null) => (finger && fingers[finger] ? ` with ${fingers[finger]} finger` : '');

const en: Catalog<typeof zh> = {
  baseFret: (fret) => `${fret}fr`,
  shape: (instrument, chord, baseFret, barre, strings) =>
    `${instrument} chord ${chord}: ${baseFret > 1 ? `starts at fret ${baseFret}; ` : ''}${barre ? `${barre}; ` : ''}${strings}`,
  barre: (finger, fret, from, to) => `barre at fret ${fret}${withFinger(finger)} (strings ${from} to ${to})`,
  muted: (string) => `string ${string} muted`,
  open: (string) => `string ${string} open`,
  fretted: (string, fret, finger) => `string ${string} at fret ${fret}${withFinger(finger)}`,
};
export default en;
