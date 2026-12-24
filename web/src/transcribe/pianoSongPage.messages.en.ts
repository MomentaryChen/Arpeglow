import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './pianoSongPage.messages.zh-TW';

const en: Catalog<typeof zh> = {
  toLibrary: 'Back to library',
  start: 'Start practising',
  speed: 'Speed',
  startSpeed: 'Starting speed',
  slower: 'Slower',
  faster: 'Faster',
  learn: 'Learn (wait mode)',
  learnHint: 'Stops at the next notes until you play them right',
  test: 'Test (rhythm mode)',
  testHint: 'Keeps going in time and marks you on time, early or late',
  testNeedsPiano: 'A microphone can’t tell early from late. Connect a MIDI piano to take the test.',
  trial: 'Trial',
  trialNote: 'You used the screen or computer keyboard this time, so the result is only shown here. No score, section mastery or practice history is saved. Connect a piano or use the microphone to keep records.',
  listen: 'Listen',
  fullScore: 'Full score',
  settings: 'Practice settings',
};
export default en;
