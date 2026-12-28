import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './dashboardView.messages.zh-TW';

const en: Catalog<typeof zh> = {
  sections: {
    featured: { title: 'Featured', hint: 'Picked by the site owner' },
    trending: { title: 'Popular in the last 7 days', hint: 'Opened and downloaded most' },
    recent: { title: 'Just viewed by others', hint: 'Opened recently' },
    searchedMidi: { title: 'MIDI others have searched for', hint: 'With MIDI links, most likes first' },
  },
  failed: 'Suggested videos cannot be loaded right now. You can still search by song title above.',
  loading: 'Loading…',
  empty: 'Enter a song title to search YouTube for MIDI and piano tutorial videos. MIDI download links are picked out of the creators’ descriptions.',
  opened: (n) => (n === 1 ? 'Opened once' : `Opened ${n} times`),
  updated: (time) => `Updated ${time}`,
  prev: 'Scroll left',
  next: 'Scroll right',
};
export default en;
