import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  open: 'Open',
  cell: (name, fret) => (fret === 0 ? `${name} string, open` : `${name} string, fret ${fret}`),
};
export default en;
