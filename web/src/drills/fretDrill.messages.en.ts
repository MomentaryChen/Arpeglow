import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './fretDrill.messages.zh-TW';

const fretName = (f: number) => (f === 0 ? 'open' : `fret ${f}`);
const where = (f: number) => (f === 0 ? 'the open string' : `fret ${f}`);

const en: Catalog<typeof zh> = {
  intro: 'You are given a string and a note; tap its fret on the fretboard. There are 20 questions. The thinnest string, string 1, is at the top, just as in TAB.',
  string4: (lowG) => `String 4 is set to ${lowG ? 'low G' : 'high G'}. You can change it in the tuner.`,
  ask: (n, open, name, big) => [`On string ${n} (${open}), find`, big(name)],
  board: { guitar: 'Guitar fretboard', ukulele: 'Ukulele fretboard' },
  openColumn: 'Open',
  cell: (n, fret) => `String ${n}, ${fretName(fret)}`,

  prompt: 'Tap the fret',
  wrong: (n, tapped, name, fret, strong) => [`You tapped ${tapped} on string ${n}. `, strong(name), ` is ${fret === 0 ? '' : 'at '}${where(fret)}; tap it to continue`],
  right: (name, n, fret, strong) => ['Yes, ', strong(name), fret === 0 ? ` is string ${n} open` : ` is on string ${n}, fret ${fret}`],

  adviceMissed: 'Pick up your instrument and play each of these once, saying the name as you play. They will come up more often next time.',
  adviceGood: {
    guitar: 'All correct. Pick up your guitar and find them again without looking at the fretboard.',
    ukulele: 'All correct. Pick up your ukulele and try to work out the melody of a song.',
  },
  missed: 'Notes you missed',
};
export default en;
