import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordHome.messages.zh-TW';

const en: Catalog<typeof zh> = {
  guitarTitle: (instrument, em) => [`Pick up your ${instrument.toLowerCase()} and `, em('strum along')],
  guitarLead: 'Follow the chord diagrams and strum to the beat, or pick out the melody from TAB. Start with three of the most common chords.',
  ukuleleTitle: (em) => ['Pick up your ukulele and ', em('sing along')],
  ukuleleLead: 'Four strings and easy chords: follow the diagrams, change chords with the strumming pattern and sing as you play.',
  starterChords: (instrument) => `Starter chords for ${instrument.toLowerCase()}`,
  twinkle: 'Twinkle, Twinkle, Little Star',
  odeToJoy: 'Ode to Joy',
  demoSong: 'Demo song',
  tabDemoSong: 'TAB fingerstyle demo',
  melodyAsk: 'Want to play melodies?',
  melodyTry: 'Try TAB fingerstyle →',
  findSheets: 'Find sheets',
  findSheetsHint: 'Search chord sheets and TAB by song name',
  start: 'Start practising',
  startDemo: 'Practise the demo song',
  tuneGuitar: (note, link) => [note('First time? Get all 6 strings in tune before you start: '), link('Tune up')],
  tuneUkulele: (note, link) => [note('Strings drift easily, so check them every time you play: '), link('Tune up')],
  course: {
    title: 'Starter course',
    guitar: 'Begin with two chords, Em and D, then follow one path for strumming and another for TAB melodies.',
    ukulele: 'Begin with two chords, C and G7, and learn to sing and play a song in every lesson.',
    link: 'Start with lesson 1 →',
  },
  drills: {
    title: 'Mini drills',
    text: 'About two minutes each, no song needed: practise strumming rhythms or find notes on the fretboard.',
    link: 'Go to mini drills →',
  },
  chords: {
    title: 'Chords and strumming',
    text: 'The chord sheet moves with the beat, shows the next shape before each change and plays the strumming pattern for you. Paste in lyrics with chords, then sing and play.',
    link: 'Go to practice →',
  },
  find: {
    title: 'Find sheets',
    text: 'No chord sheet yet? Search by song name, bring one back and play along.',
    link: 'Find sheets →',
  },
  tuner: {
    title: 'Tuner',
    guitar: 'Listens to each string through the microphone and tells you whether to tighten or loosen it, so you start in tune.',
    ukulele: 'Listens to each string through the microphone and tells you whether to tighten or loosen it. String 4 can be high G or low G.',
    link: 'Open the tuner →',
  },
  history: {
    title: 'Practice history',
    text: 'Every play-along is saved on this device: how often you practised and how accurate your chord changes were, so you can see your progress.',
    link: 'View history →',
  },
};
export default en;
