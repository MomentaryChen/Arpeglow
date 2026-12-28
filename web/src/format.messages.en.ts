import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './format.messages.zh-TW';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

// 月份寫字：12/07 在英國是 7 月 12 日，在美國是 12 月 7 日。用 en-GB，跟文案的英式拼法一致
const DAY = { day: 'numeric', month: 'short' } as const;
const TIME = { hour: '2-digit', minute: '2-digit' } as const;
const date = (options: Intl.DateTimeFormatOptions) => (d: Date) => d.toLocaleString('en-GB', options);

const en: Catalog<typeof zh> = {
  justNow: 'just now',
  date: date({ ...DAY, year: 'numeric' }),
  dateTime: date({ ...DAY, year: 'numeric', ...TIME }),
  day: date({ ...DAY, year: 'numeric' }),
  dayTime: date({ ...DAY, ...TIME }),
  dateTime24: date({ ...DAY, year: 'numeric', ...TIME }),
  monthDay: date(DAY),
  weekday: date({ weekday: 'narrow' }),
  count: (n) => (n >= 1e4 ? compact.format(n) : n.toLocaleString('en')),
  list: (items) => items.join(', '),
};
export default en;
