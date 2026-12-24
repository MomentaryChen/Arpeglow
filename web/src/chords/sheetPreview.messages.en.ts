import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './sheetPreview.messages.zh-TW';

const en: Catalog<typeof zh> = {
  metaTitle: 'Title',
  metaArtist: 'Artist',
  metaKey: 'Key',
  metaCapo: 'Capo',
  metaTempo: 'Tempo',
  metaTime: 'Time signature',
  metaBeatsPerChord: 'Each chord',
  beats: (n) => (n === 1 ? '1 beat' : `${n} beats`),
  beatsFromHere: (n) => `From here, ${n === 1 ? '1 beat' : `${n} beats`} per chord`,
  empty: 'Type or paste a chord sheet and it appears here as you go, with the chords above the lyrics.',
  invalidCount: (n) => (n === 1 ? '1 unrecognised chord' : `${n} unrecognised chords`),
  invalidAt: (line, chord) => `Line ${line}: “${chord}”`,
  invalidHelp: 'Check the spelling, for example Am, G7, C/E or F#m. If it is not a chord, remove the square brackets. Play-along skips chords it cannot read.',
  invalidChord: 'Unrecognised chord',
  invalidChordNote: ' (unrecognised chord)',
  chordCount: (n) => (n === 0 ? 'No recognised chords yet' : n === 1 ? '1 chord used' : `${n} chords used`),
  holdBar: 'Hold the previous chord',
};
export default en;
