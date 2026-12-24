import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  toc: 'On this page',
  sample: 'Example',
  faq: 'Questions and answers',
  clipFailed: (link) => ['The demo clip cannot be loaded right now. You can watch it on ', link('GitHub'), '.'],

  pianoStage: (right, left) =>
    `The piano practice screen with the demo song “Ode to Joy”: an enlarged grand staff stopped at the first group of notes, with ${right.join(', ')} in the right hand and ${left.join(', ')} in the left circled, waiting for you to play`,
  learnStrip: 'Illustration of Learn (wait mode): notes you have played correctly turn green, and the score stops at the next note and waits for you',
  testStrip: 'Illustration of Test (rhythm mode): the score does not stop, and the notes you have played are marked on time, early or late',
  loopStrip: (two) => `Illustration of looping: after dragging across ${two ? 'bars 2 and 3' : 'bar 2'} on the score, that part is shaded and has a handle at each end`,
  chordStageGuitar: (chord, next) =>
    `The big-letter screen of chord play-along with the demo song “Twinkle, Twinkle, Little Star”: the current chord ${chord} and its six-string shape on the left, and the next chord ${next} on pale blue on the right`,
  // The demo song has Chinese lyrics, so the words themselves are left out
  chordStageUkulele: (chord, _word, next) =>
    `The big-letter screen of chord play-along with the demo song “Twinkle, Twinkle, Little Star”: the words to sing now are the largest, with the chord ${chord} and its four-string shape beside them, and the next words with ${next} on pale blue below`,
  tabStage: {
    guitar:
      'The TAB fingerstyle screen with the demo song “Ode to Joy”: six strings run across the screen, large fret numbers slide left towards the line, small circles beside them show the finger, and the next bar is on pale blue',
    ukulele:
      'The TAB fingerstyle screen with the demo song “Ode to Joy”: four strings run across the screen, large fret numbers slide left towards the line, small circles beside them show the finger, and the next bar is on pale blue',
  },
  resultStage: (from, to) =>
    `An example result, not a real score: each chord of “Twinkle, Twinkle, Little Star” is marked on time, early or late, and the change from ${from} to ${to} is circled in red as the place to practise`,
  chordRow: (instrument, chords) => `${instrument} chords ${chords.join(', ')}`,
  shapeFull: 'full shape',
  shapeEasy: 'easy shape',

  thirdPartyName: 'Project',
  thirdPartyUse: 'Used for',
  thirdPartyLicense: 'Licence',
  nameBy: (name, author) => `${name} (${author})`,
  thirdParty: {
    basicPitch: 'Model and inference for Audio to MIDI',
    tensorflow: 'Running the model in the browser (WebGL / CPU)',
    react: 'User interface',
    vexflow: 'Engraving the staff and the full score',
    bravura: 'Outlines of the clefs, time signatures and noteheads in the demo score',
    toneMidi: 'Reading and writing MIDI files',
    alphaTab: 'Reading Guitar Pro and MusicXML files in TAB fingerstyle (import only, source code unmodified)',
    qrcode: 'QR code for two-step verification in the admin area',
    fastify: 'Back-end API server',
    postgres: 'PostgreSQL connection',
    salamander: 'Piano sound for listening (converted to mono, trimmed and recompressed)',
  },

  aiNames: { bailian: 'Alibaba Cloud Model Studio (Bailian)' },
};
export default en;
