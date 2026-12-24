import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordEditor.messages.zh-TW';

const en: Catalog<typeof zh> = {
  practice: 'Practice',
  newSheet: 'New chord sheet',
  editSheet: 'Edit chord sheet',
  notice: (synced) =>
    `Only paste chord sheets you have the right to use. ${synced ? 'They are saved on this device and synced privately to your account, where only you can see them.' : 'They stay on this device and are never uploaded.'}`,
  notPersistent: 'This browser cannot save chord sheets on the device (it may be in private mode). They will be lost when you reload the page.',
  loading: 'Loading chord sheet…',
  notFound: 'Chord sheet not found',
  notFoundHint: 'It may have been deleted, or saved in another browser or on another device.',
  backToPractice: 'Back to practice',
  leaveConfirm: 'Your unsaved changes will be lost. Leave this page?',
  replaceConfirm: 'Importing replaces what you have now. Continue?',

  songTitle: 'Song title',
  songTitleExample: 'e.g. Twinkle, Twinkle, Little Star',
  sheet: 'Chord sheet',
  sheetExample: '[C]Twinkle, twinkle, [F]little [C]star\n| C | F G | C |',

  convertOffer: (strong) => [
    strong('The chords in this sheet are written the way they often are online: on the line above the lyrics, or without square brackets.'),
    ' Convert it to the chord sheet format? The preview shows the converted version.',
  ],
  convert: 'Convert',
  keepOriginal: 'Keep as it is',

  tools: 'Transpose and files',
  transpose: 'Transpose',
  semitoneDown: 'Down a semitone',
  semitoneUp: 'Up a semitone',
  keyOf: (key) => `Key: ${key}`,
  keyMaybe: (keys) => `Key: ${keys.join(' or ')}?`,
  keyUnknown: 'Key unclear',
  shifted: (n) => ` (${n > 0 ? `+${n}` : n})`,
  importFile: 'Import file',
  exportFile: 'Export .txt',

  help: {
    title: 'How do I write a chord sheet?',
    inlineExample: '[C]Twinkle, twinkle, [F]little star',
    inline: 'Put each chord in square brackets, just before the word or syllable where it starts.',
    sharedExample: 'bells are ringing[C][G/B]',
    shared: (code) => [
      'Two chords side by side, with no words or space between them, share one bar and get half each. To give each a full bar, put a space between them: ',
      code('[C] [G/B]'),
      '.',
    ],
    bars: 'A line of bars starts with |, and each | begins a new bar. Two chords in a bar get half each; an empty bar holds the previous chord.',
    titleExample: '{title: Twinkle}',
    info: 'Title, key, capo, tempo (beats per minute) and time signature. They can go on any line.',
    beats: (code) => [
      'How many beats each chord in a lyric line lasts (one bar if you leave it out). Before the first chord, it sets the whole song; further down, it applies from that line on. For example, put ',
      code('{beats: 2}'),
      ' before the verse and ',
      code('{beats: 4}'),
      ' before the chorus. Lines of bars follow their bar lines and are not affected.',
    ],
    chordBeatsExample: 'rain is [C:2]falling [D:2]down',
    chordBeats: 'Sets the beats for this chord only: write the number after the chord and a colon. Use it when chords in one line have different lengths.',
    verseExample: 'Verse:',
    chorusExample: 'Chorus:',
    sections: 'Section labels, each on its own line.',
    commentExample: '# softly',
    comments: 'A comment. It does not affect the chords.',
    convert: (code) => [
      'Sheets copied from the web can be converted with one click after you paste them. Chords may be on the line above the lyrics (lower-case ',
      code('am em'),
      ' and full-width ',
      code('Ａｍ'),
      ' work too). In Chinese, Japanese and Korean lyrics, they may also sit between the words without brackets, on at least two lines. Section names such as ',
      code('Verse 1'),
      ' and details such as ',
      code('Capo 2'),
      ', ',
      code('Time: 3/4'),
      ' and ',
      code('BPM 72'),
      ' are converted as well.',
    ],
  },

  preview: 'Preview',
  previewConverted: 'Converted version (not applied yet)',

  errors: {
    tooLarge: 'This file is too large. A chord sheet is usually only a few KB.',
    saveFailed: 'Could not save. Please try again.',
  },
  saved: 'Saved on this device',
  unsaved: 'Unsaved changes',
  cancel: 'Cancel',
  save: 'Save',
  saveAndPlay: 'Save and practise',
};
export default en;
