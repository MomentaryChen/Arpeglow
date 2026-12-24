import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './noteDrill.messages.zh-TW';

const en: Catalog<typeof zh> = {
  intro: 'One note at a time appears on the staff; play the same note on your piano. There are 20 questions. If you get one wrong, you see the answer and play it once to move on.',
  noPiano: 'No piano? Try it with the on-screen or computer keyboard; those scores are kept separately.',
  question: (staff) => `A note on the ${staff} staff`,
  ask: 'Which note is this?',
  wrong: (pressed, name, strong) => [`You played ${pressed}, but the note is `, strong(name), `. Play ${name} to continue`],
  right: (name, strong) => ['Yes, ', strong(name)],

  adviceMissed: 'These notes will come up more often the next time you practise this level.',
  adviceSlow: 'All correct. Go again, and try to play each note on sight instead of counting up from middle C.',
  adviceFast: 'All correct, and quick too.',
  screenNote: 'You used the on-screen or computer keyboard, so this run counts as a trial: its best score is kept apart from those on a connected piano.',
  missed: 'Notes you misread',
  staff: { treble: 'Treble', bass: 'Bass' },
};
export default en;
