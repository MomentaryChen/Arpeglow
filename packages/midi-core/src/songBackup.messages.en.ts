import type { Catalog } from './i18n';
import type zh from './songBackup.messages.zh-TW';

const en: Catalog<typeof zh> = {
  filename: 'Arpeglow-my-songs.json', // pragma: allowlist secret
  errors: {
    json: 'Could not read the backup file: it is not valid JSON.',
    format: 'This is not an Arpeglow song backup (it must be arpeglow-songs version 1).', // pragma: allowlist secret
    song: 'Some songs in the backup file are incomplete, so it cannot be imported.',
  },
  imported: (imported, duplicate, full) =>
    `Imported ${imported === 1 ? '1 song' : `${imported} songs`}. Skipped: ${duplicate} already here, ${full} because your library is full.`,
};
export default en;
