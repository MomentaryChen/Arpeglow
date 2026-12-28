import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './practiceHistory.messages.zh-TW';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const en: Catalog<typeof zh> = {
  justNow: 'just now',
  minutesAgo: (n) => `${count(n, 'minute')} ago`,
  hoursAgo: (n) => `${count(n, 'hour')} ago`,
  yesterday: 'yesterday',
  daysAgo: (n) => `${count(n, 'day')} ago`,

  recent: 'Recent practice',
  best: (pct) => `Best: ${pct}% of chord changes on time`,
  session: ({ min, sec, tempo, mic, judged }) =>
    `${min ? `${min} min ${sec} s` : `${sec} s`} · ${tempo} BPM · ${
      judged
        ? `${judged.pct}% on time (${judged.onTime} on time, ${judged.early} early, ${judged.late} late)`
        : mic
          ? 'no on-time rate: too few chord changes heard, or latency not calibrated yet'
          : 'microphone off'
    }`,
  remove: 'Delete',
  removeLabel: (when) => `Delete practice record: ${when}`,
  notPersistent: 'This browser cannot store your history on the device (perhaps you are in private browsing). It will be gone when you reload.',

  lastPractice: (when, bestPct) => `Last practised ${when}${bestPct !== undefined ? ` · best ${bestPct}% of chord changes on time` : ''}`,

  records: 'Practice history',
  recordCount: (n, synced) =>
    `${count(n, 'chord practice record')} on this device ${synced ? '(synced privately to your account; only you can see them)' : '(kept in this browser only, never uploaded)'}.`,
  clearAll: 'Clear all',
  clearAsk: (n, synced) =>
    synced
      ? `Clear all ${count(n, 'chord practice record')}? The synced copies in your account are deleted too. This cannot be undone.`
      : `Clear all ${count(n, 'chord practice record')} on this device? This cannot be undone.`,
};
export default en;
