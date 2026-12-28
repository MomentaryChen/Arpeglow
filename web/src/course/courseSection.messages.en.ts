import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './courseSection.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Starter course',
  count: (done, total) => (done === total ? `All ${total} lessons done` : `${done} of ${total} lessons done`),
  lead: {
    piano: 'No sheet music yet? Start here: right hand first, then left, then both together.',
    guitar: 'Strumming chords and playing melodies are separate paths. You can follow both at the same time.',
    ukulele: 'Two chords are enough to sing a song, and each lesson adds a little more. Once you can sing and strum, move on to melodies.',
  },
  strumming: 'Strumming chords',
  melodies: 'TAB melodies',
  melodiesNext: 'Then play melodies',
  lists: { piano: 'Piano starter course', strumming: 'Strumming lessons', singing: 'Sing and play lessons', melodies: 'TAB melody lessons' },
  hands: { both: 'Both hands', right: 'Right hand', left: 'Left hand' },
  state: { done: 'Done', next: 'Carry on' },
  aboutTitle: 'Where the songs come from, and what counts as done',
  rules: (piano) =>
    `Play a lesson once from start to finish to complete it, with at least 80% accuracy in wait mode or a 70% on-time rate in rhythm mode. ${
      piano
        ? 'Songs for both hands need both hands together. The screen and computer keyboards are for trying things out and do not count.'
        : 'Chord play-along needs the microphone on and 60% of your chord changes on time. The microphone hears when you strum, not whether you are holding the right chord.'
    } Playing slowly counts too. Progress is kept on this device only.`,
  sources: 'All songs are in the public domain, in our own arrangements:',
  sourceOf: (title, source) => `${title}: ${source}`,
};
export default en;
