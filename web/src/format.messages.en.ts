import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './format.messages.zh-TW';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

const en: Catalog<typeof zh> = {
  justNow: 'just now',
  count: (n) => (n >= 1e4 ? compact.format(n) : n.toLocaleString('en')),
  list: (items) => items.join(', '),
};
export default en;
