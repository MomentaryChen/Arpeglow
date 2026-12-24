import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './songPicker.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Change song',
  close: 'Close',
  nowPractising: 'Now practising',
  filter: 'Filter by title',
  noMatch: (query) => `No song titles contain “${query}”.`,
  loading: 'Loading…',
  pin: 'Pin',
  unpin: 'Unpin',
  pinSong: (title) => `Pin “${title}”`,
  delete: 'Delete',
  deleteSong: (title) => `Delete “${title}”`,
  dropHere: 'Drop to open this file',
};
export default en;
