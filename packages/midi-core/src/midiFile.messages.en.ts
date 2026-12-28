import type { Catalog } from './i18n';
import type zh from './midiFile.messages.zh-TW';

const en: Catalog<typeof zh> = {
  tooLarge: (maxMb) => `This file is too large (the limit is ${maxMb} MB).`,
  unreadable: 'Could not read this file. Check that it is a standard MIDI file (.mid or .midi).',
  drumsOnly: 'This MIDI file only has drums, so there are no notes to play on the piano.',
  empty: 'This MIDI file has no notes.',
};
export default en;
