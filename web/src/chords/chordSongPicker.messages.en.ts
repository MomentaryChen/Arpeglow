import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordSongPicker.messages.zh-TW';

const en: Catalog<typeof zh> = {
  untitled: 'Untitled chord sheet',
  keyOf: (key) => `Key of ${key}`,
  capo: (fret) => `Capo ${fret}`,
  noChords: 'No chords yet',
  sheetFor: (instrument) => `For ${instrument.toLowerCase()}`,
  demo: 'Demo song',
  mine: 'My chord sheets',
  mineEmpty: 'Paste a chord sheet and save it, and it will appear here.',
  readFailed: 'Could not read the chord sheets on this device. You can still play the demo song.',
  paste: 'Paste a chord sheet',
  find: 'Find sheets',
  all: 'All chord sheets',
};
export default en;
