import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordEditor.messages.zh-TW';

const en: Catalog<typeof zh> = {
  back: 'Chord sheets',
  backToList: 'Back to chord sheets',
  newSheet: 'New chord sheet',
  editSheet: 'Edit chord sheet',
  save: 'Save',
  saveAndPlay: 'Save and play along',
  saved: 'Saved',
  errors: { empty: 'Paste or type a chord sheet first.', saveFailed: 'Could not save to this device. Please try again.' },

  unsaved: 'Unsaved changes',
  unsavedText: 'If you leave now, these changes will be lost.',
  keepEditing: 'Keep editing',
  discard: 'Discard',

  notFound: 'Chord sheet not found',
  notFoundText: 'It may have been deleted.',

  title: 'Title',
  titleExample: 'e.g. Twinkle, Twinkle, Little Star',
  titleLabel: 'Chord sheet title',
  sheet: 'Chord sheet',
  sheetExample: '[C]Twinkle, twinkle, [F]little [C]star\n| C | F G | C |',
  sheetLabel: 'Chord sheet text',
  convertOffer:
    'The chords in this sheet are written the way they often are online: on the line above the lyrics, or without square brackets. Convert it to the chord sheet format? The preview shows the converted version.',
  convert: 'Convert',
  keepOriginal: 'Keep as it is',
  help: 'Format: [C]lyrics puts a chord before a word; | C | G | is a line of bars; {key: G}, {tempo: 90} and {capo: 2} add details.',

  preview: 'Preview',
  previewConverted: 'Preview (converted version, not applied yet)',
  previewEmpty: 'Type or paste a chord sheet and it appears here as you go, with the chords above the lyrics.',
  invalid: (list) =>
    `${list.length === 1 ? '1 unrecognised chord' : `${list.length} unrecognised chords`}: ${list.map((x) => `“${x.chord}” on line ${x.lineNo}`).join(', ')}. Play-along skips ${list.length === 1 ? 'it' : 'them'}.`,
  chordsUsed: (chords) => (chords.length ? `${chords.length === 1 ? '1 chord' : `${chords.length} chords`} used: ${chords.join(' ')}` : 'No recognised chords yet'),
};
export default en;
