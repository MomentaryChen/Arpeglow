import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './findSongs.messages.zh-TW';

const en: Catalog<typeof zh> = {
  pageTitle: (query, site) => `${query ? `Results for “${query}” — ` : ''}Find songs — ${site}`,
  title: 'Find songs',
  lead: 'Find MIDI by song title: searches Synthesia videos, piano tutorials and the like, and marks the ones that come with a MIDI download link.',
  resultsTitle: (query) => `Results for “${query}”`,
  resultsMeta: (b, found, midi, offTopic, catalog) => [
    `${found} matching ${found === 1 ? 'video' : 'videos'}, `,
    b(`${midi} with MIDI links`),
    `${offTopic > 0 ? ` (and ${offTopic} that may not be relevant)` : ''} · Search results from YouTube${catalog ? ' (videos this site listed in the last 30 days)' : ''}`,
  ],

  sort: 'Sort by',
  sorts: {
    recommended: 'Recommended (relevance → licence stated → has MIDI → likes)',
    likes: 'Most likes',
    views: 'Most views',
    newest: 'Newest',
  },
  filter: 'Filter',
  filters: { all: 'All', midi: 'MIDI link', links: 'Any download link', license: 'Licence stated' },
  noneMatch: (filter) => `None of the videos loaded so far match “${filter}”`,
  noneMatchText: 'See all the results, or load more videos and filter again.',
  noMidi:
    'None of the matching videos loaded so far come with a MIDI link. Load more videos, or open one and record its sound to turn it into MIDI (Chrome and Edge on a computer record the tab; other browsers use the microphone to record the speakers).',
  moreFromYouTube: 'Search YouTube for more videos',
};
export default en;
