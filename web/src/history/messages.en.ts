import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Recently viewed',
  onlyYou: 'Only you can see this',
  settings: 'Settings',
  clear: 'Clear history',
  clearConfirm: 'Clear everything in Recently viewed?\nIf you are signed in, it is also cleared on your other devices.',
  kinds: { video: 'Video', chordSheet: 'Chord sheet', demo: 'Demo song', song: 'My song', tab: 'TAB' },
  untitled: '(untitled)',
  searchFor: (title) => `Search for “${title}”`,
  remove: (title) => `Remove “${title}” from Recently viewed`,
  less: 'Show less',
  more: (total) => `Show more (${total} in total)`,

  keep: 'Keep “Recently viewed”',
  clearCount: (n) => `Clear history${n ? ` (${n})` : ''}`,
  offConfirm: 'Turning this off clears everything in Recently viewed (on your other devices too, if you are signed in), and nothing more is recorded. Turn it off?',
  notes: { on: 'Recently viewed is on.', off: 'Recently viewed is off and has been cleared.', cleared: 'Recently viewed has been cleared.' },
};
export default en;
