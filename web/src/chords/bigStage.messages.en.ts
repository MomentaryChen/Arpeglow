import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './bigStage.messages.zh-TW';

const beats = (n: number) => (n === 1 ? '1 beat' : `${n} beats`);

const en: Catalog<typeof zh> = {
  startsIn: (n) => `Starts in ${n}`,
  changesIn: (n) => `In ${beats(n)}`,
  sameChord: (chord) => `Stay on ${chord}`,
  same: 'Stay on',
  toTheEnd: 'To the end',
  lastChord: 'Last chord: let it ring',
  nowAndNext: 'Now and next',
  strumLabel: (n, strum) => `${beats(n)} per bar, strumming pattern: ${strum}`,

  sheet: 'Chord sheet',
  chordBeats: beats,
  beatsFromHere: (n) => `From here, ${beats(n)} per chord`,
  startHere: 'Start from this line',
  circled: 'The circled changes need more practice',
  practiseHere: 'Work on this',
};
export default en;
