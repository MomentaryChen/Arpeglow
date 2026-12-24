import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const BEST = { best: 'Best', screen: 'Trial best', slow: 'Slow best', fast: 'Fast best' };
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const en: Catalog<typeof zh> = {
  title: 'Mini drills',
  loading: 'Loading drill…',
  instruments: {
    piano: {
      lead: 'No need to choose a song first. Sit down and finish one in two minutes.',
      notes: {
        title: 'Note reading',
        lead: 'A note appears on the staff; play it on your piano. Notes you misread come up more often.',
        levels: {
          treble: { label: 'Treble clef, around middle C', detail: 'White keys from C4 to C5' },
          bass: { label: 'Bass clef', detail: 'White keys from C3 to C4' },
          both: { label: 'Treble and bass clefs', detail: 'All the white keys on both staves' },
          ledger: { label: 'Ledger lines', detail: 'Notes on ledger lines above and below the staff' },
          accidentals: { label: 'Sharps and flats', detail: 'Black keys, and white keys that are easy to misread' },
        },
      },
      tap: {
        title: 'Rhythm tapping',
        lead: 'Read the notes and rests, and tap the rhythm along with the metronome.',
        levels: {
          quarters: { label: 'Quarter notes', detail: 'Quarter and half notes' },
          eighths: { label: 'Eighth notes', detail: 'Two to a beat' },
          rests: { label: 'Rests', detail: 'Quarter and eighth rests' },
          syncopation: { label: 'Syncopation and dotted notes', detail: 'Accents on the off-beat' },
          sixteenths: { label: 'Sixteenth notes', detail: 'Four to a beat' },
        },
      },
    },
    guitar: {
      lead: 'Not sure what to play yet? Spend two minutes on your strumming hand and the fretboard.',
      tap: {
        title: 'Strumming rhythm',
        lead: 'Follow the up and down arrows and tap the pattern steadily with the metronome, then pick up your guitar and strum it.',
        levels: {
          quarters: { label: 'Down on every beat', detail: 'Strum down with the beat, sometimes letting the chord ring for one more' },
          eighths: { label: 'Down and up', detail: 'Strum up on the off-beat' },
          rests: { label: 'Skip a beat', detail: 'One beat without a strum, but your hand keeps moving' },
          syncopation: { label: 'Folk strum', detail: 'On beat 3 the downstroke misses the strings and only the upstroke sounds' },
          sixteenths: { label: 'Sixteenth-note strums', detail: 'Down and up twice in each beat' },
        },
      },
      frets: {
        title: 'Fretboard notes',
        lead: 'You are given a string and a note; find its fret on the fretboard.',
        levels: {
          roots: { label: 'Root notes on strings 6 and 5', detail: 'Roots of barre chords, frets 0 to 5' },
          open: { label: 'Open position', detail: 'All six strings, frets 0 to 4' },
          middle: { label: 'Frets 5 to 9', detail: 'All six strings, middle of the neck' },
          accidentals: { label: 'Sharps and flats', detail: 'All six strings, frets 0 to 5, with sharps and flats' },
        },
      },
    },
    ukulele: {
      lead: 'Before you sing, take two minutes to get your strumming flowing.',
      tap: {
        title: 'Strumming rhythm',
        lead: 'Down, up, chuck: tap the pattern with the metronome. Once your hand is steady, you can sing over it.',
        levels: {
          quarters: { label: 'Down on every beat', detail: 'Strum down with the beat, using your index finger' },
          eighths: { label: 'Down and up', detail: 'Strum up on the off-beat' },
          syncopation: { label: 'Island strum', detail: 'Down, down-up, up-down-up: the favourite for singing along' },
          chuck: { label: 'Chuck', detail: 'Mute the strings with your palm on beats 2 and 4 for a percussive “chk”' },
          rests: { label: 'Skip a beat', detail: 'One beat without a strum, to leave room for the voice' },
          sixteenths: { label: 'Sixteenth-note strums', detail: 'Down and up twice in each beat, for slow songs' },
        },
      },
      frets: {
        title: 'Notes on four strings',
        lead: 'Want to work out melodies yourself? Learn where the notes are on each string first.',
        levels: {
          melody: { label: 'Melody notes on strings 1 and 2', detail: 'The ones melodies use most, frets 0 to 5' },
          all: { label: 'All four strings', detail: 'Frets 0 to 5' },
          accidentals: { label: 'Sharps and flats', detail: 'All four strings, frets 0 to 5, with sharps and flats' },
        },
      },
    },
  },

  best: (kind, score, avgMs) => `${BEST[kind]} ${score}${avgMs !== undefined ? ` · ${seconds(avgMs)}` : ''}`,
  notYet: 'Not tried yet',
  footnote: 'Scores are kept only in this browser on this device. Mini drills never turn on the microphone.',

  back: '← Mini drills',
  progress: (n, total) => `Question ${n} of ${total}`,
  start: 'Start',
  seconds,

  points: (score) => (score === 1 ? 'point' : 'points'),
  firstTime: 'Your first score at this level is saved',
  newBest: (previous) => `New best score. It was ${previous} before`,
  stillBest: (previous) => `Best ${previous}`,
  correct: 'Correct',
  average: 'Average',
  nextLevel: (label) => `Next level: ${label}`,
  again: 'Practise again',
  another: 'Choose another drill',
};
export default en;
