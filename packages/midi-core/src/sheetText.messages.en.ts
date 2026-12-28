import type { Catalog } from './i18n';
import type zh from './sheetText.messages.zh-TW';

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;

const en: Catalog<typeof zh> = {
  untitled: 'Untitled chord sheet',
  untitledSheet: 'Untitled chord sheet',
  exportName: 'Chord sheet',
  justNow: 'just now',
  minutesAgo: (n) => ago(n, 'minute'),
  hoursAgo: (n) => ago(n, 'hour'),
  yesterday: 'yesterday',
  daysAgo: (n) => ago(n, 'day'),
  date: (d) => d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
};
export default en;
