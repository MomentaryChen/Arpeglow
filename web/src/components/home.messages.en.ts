import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './home.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: (em) => ['Sit down and ', em('play along')],
  lead: 'Follow the staff or the waterfall with the on-screen keys, your computer keyboard, a microphone or a MIDI piano. No file of your own? Start with this page.',
  song: 'Ode to Joy',
  demo: 'Demo song',
  score: 'Grand staff of the demo song, “Ode to Joy”: melody in the right hand, chords in the left, with fingering',

  find: 'Find songs',
  findBy: 'MIDI by song title',
  transcribe: 'Audio to MIDI',
  intro: 'Features',

  start: 'Start practising',
  history: 'Practice history',
  drills: 'Mini drills',
  /** 後面緊接連結，所以句尾有空格 */
  own: 'Practise your own songs too: ',
  ownLink: 'turn audio into MIDI',

  noteFollow: 'Play along',
  noteFollowText: 'Right and wrong notes are marked on the score, and the accuracy of every run is saved. See your progress in Practice history.',
  noteFind: 'Find songs with yt2MIDI',
  noteFindText: 'Search and links only: no files are stored, and each result shows the licence information it comes with.',
  noteTranscribeText: 'Upload audio you have the right to use, or record the sound of a YouTube video (beta), and AI turns it into MIDI in your browser. The sound is never uploaded to the server.',
  more: 'All features and how to use them →',
};
export default en;
