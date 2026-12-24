import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './mySongs.messages.zh-TW';

const songs = (n: number) => (n === 1 ? '1 song' : `${n} songs`);

const en: Catalog<typeof zh> = {
  title: 'My songs',
  songs,
  sources: { file: 'MIDI file', recording: 'My recording', transcription: 'Transcription' },
  notes: (n, shown) => (n === 1 ? '1 note' : `${shown} notes`),
  open: (name) => `Open ${name}`,
  pin: 'Pin',
  unpin: 'Unpin',
  pinSong: (name) => `Pin ${name}`,
  unpinSong: (name) => `Unpin ${name}`,
  remove: 'Delete from my songs',
  removeSong: (name) => `Delete ${name}`,
  empty: 'MIDI files and recordings you open are kept in this browser, so next time you can play them from here without choosing the file again.',
  synced: 'Kept in this browser and synced privately to your account (only you can see them). Sign in on another device to find them there.',
  localOnly: 'Kept only in this browser and never uploaded. They are gone if you clear the browser’s data or switch browsers.',

  exportBackup: 'Export backup',
  exportHint: 'Download the songs in this browser. The file stays on your device and is not uploaded.',
  importBackup: 'Import backup',
  importHint: 'Put songs from a backup file back into this browser',
  chooseBackup: 'Choose a song backup file',
  exported: (n) => `Exported ${songs(n)}.`,
  exportUnavailable: 'My songs is not available in this browser, so there is nothing to export.',
  exportFailed: 'Export failed. Please try again later.',
  importUnavailable: 'My songs is not available in this browser, so the backup cannot be imported.',
  importFailed: 'Import failed. Please try again later.',
};
export default en;
