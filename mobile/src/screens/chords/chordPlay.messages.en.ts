import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordPlay.messages.zh-TW';

const beats = (n: number) => (n === 1 ? '1 beat' : `${n} beats`);

const en: Catalog<typeof zh> = {
  back: 'Chord sheets',
  backToList: 'Back to chord sheets',
  untitled: 'Chord sheet',
  keyOf: (key) => `Key of ${key}`,
  capoAt: (fret) => `Capo ${fret}`,
  modeGroup: 'Practise or listen',
  practise: 'Practise',
  listen: 'Listen',

  play: 'Play',
  pause: 'Pause',
  fromTop: 'From the top',
  looping: 'Looping',
  loopLine: 'Loop this line',
  cancelLoop: 'Stop looping',
  loopLineLabel: 'Loop the current line',
  tempo: 'Tempo',
  slower: 'Slower',
  faster: 'Faster',
  settings: 'Settings',
  hideSettings: 'Hide settings',

  ready: 'Get ready',
  now: 'Now',
  next: 'Next',
  last: 'Last one',
  noShape: 'No diagram for this chord',
  beatNo: (n) => `Beat ${n}`,
  strumLabel: (arrows) => `Strumming pattern ${arrows}`,

  noChords: 'This sheet has no chords that can be read. Go back and edit it.',
  finished: 'That’s the end. Press “Play” to go again.',
  countIn: (left) => `Count-in… ${left}`,
  statusListening: 'Listening',
  statusPlaying: 'Playing',
  paused: 'Paused',
  pressToListen: 'Press “Play” to listen.',
  pressToPlay: 'Press “Play” to start with a count-in and strummed chords. To hear it first, choose “Listen”.',
  warming: (n) => `Preparing the chord sound… (${n === 1 ? '1 note' : `${n} notes`} left)`,
  invalidChords: (chords) => `Unrecognised chords are skipped: ${chords.join(', ')}`,

  countInToggle: (n) => `Count-in (${beats(n)})`,
  metronome: 'Metronome',
  chordSound: 'Chord sound',
  simplify: 'Simplify chords',
  toggleState: (label, on) => `${label}: ${on ? 'on' : 'off'}`,
  transpose: 'Transpose',
  semitoneDown: 'Down a semitone',
  semitoneUp: 'Up a semitone',
  capo: 'Capo',
  capoDown: 'Move the capo down a fret',
  capoUp: 'Move the capo up a fret',
  capoValue: (fret, shapeKey, rank) =>
    `${fret === 0 ? 'No capo' : `Fret ${fret}`}${shapeKey ? ` · ${shapeKey} shapes` : ''}${rank === 1 ? ' ★ easiest' : rank ? ' ☆ easy' : ''}`,
  strum: 'Strumming pattern',
  instrument: 'Instrument',

  sectionBeats: 'Each chord in this section',
  sectionBeatsLabel: 'Beats for each chord in this section',
  sectionBeatsOption: (length, current) => `Each chord: ${length}${current ? ', current' : ''}`,
  byBarLines: 'This section is written with bar lines, so they set the beats',
  sectionBeatsHint: 'Changes the current section (sections are split by blank lines or headings). Tap a chord on the sheet to move to another one',
  beatsSaveFailed: 'Could not save to your chord sheet. This session still uses the new beats.',
  lineBeats: 'Single chords in this line',
  chordBeats: (chord, n) => `${chord} ${beats(n)}`,
  chordBeatsLabel: (n, chord, length) => `Chord ${n}, ${chord}, ${beats(length)}. Tap to change the beats`,
};
export default en;
