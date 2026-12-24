import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './searchShared.messages.zh-TW';

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const videos = (n: number) => count(n, 'video');

const en: Catalog<typeof zh> = {
  consentLabel: 'Please agree before you start',
  consentTitle: 'Before you search, please agree',
  consentQuery: (b, query) => ['About to search for: ', b(query)],
  consentSongs: (site) => `${site} uses YouTube API Services to search for videos. Before you start, please read and agree to:`,
  consentSheets: 'Finding sheets uses YouTube API Services to search for videos. Before you start, please read and agree to:',
  agree: 'I agree, start searching',
  cancel: 'Cancel',

  tryThese: 'Try:',
  searching: 'Searching…',
  loading: 'Loading…',
  loadMore: 'Load more videos',
  allLoaded: 'That is everything',
  showAll: (n) => `Show all ${n}`,
  emptyTitle: 'No matching videos',
  emptyText: 'Try the original title or its English name, or add the composer or artist.',
  offTopicTitle: (query) => `No videos mention “${query}” in the title or description`,
  offTopicText: 'Below are the other results YouTube returned, which may have nothing to do with this song. Try the original title or its English name, or add the artist.',
  offTopicToggle: (open, n, query) => `${open ? 'Hide' : 'Show'} ${videos(n)} that may not be about “${query}”`,
  fallback: (link) => ['No MIDI? ', link('Turn audio into MIDI'), ' (beta, limited accuracy)'],

  offline: 'The server cannot be reached. Please try again later.',
  errorWait: (message, sec) => {
    const wait = sec < 90 ? count(sec, 'second') : sec < 5400 ? count(Math.ceil(sec / 60), 'minute') : count(Math.ceil(sec / 3600), 'hour');
    return `${message.replace(/\.$/, '')} (in about ${wait}).`;
  },

  switchLabel: 'Search for another instrument',
  switchLead: 'Search for another instrument:',
  switchNote: 'Searches for the same title only when you press it',
  switchModeNote: (results, site) => `These are ${results.toLowerCase()} results, but the site is still in ${site.toLowerCase()} mode.`,
  switchMode: (instrument) => `Switch to ${instrument.toLowerCase()} mode`,

  afterTitle: 'Downloaded it? Open it to practise',
  practice: {
    midi: { open: 'Open in Practice →', hint: 'Open the downloaded .mid file in “Practice”, or drag it in, and play along with the waterfall.' },
    tab: { open: 'Open in TAB fingerstyle →', hint: 'Open the downloaded TAB file (Guitar Pro, MusicXML or MIDI) in “TAB fingerstyle”.' },
    chordSheet: { open: 'Paste into My chord sheets →', hint: 'Copy the chord sheet from the web page and paste it into “My chord sheets” to strum along.' },
  },

  likes: 'Likes',
  views: 'Views',
  videoDetails: 'Video details',
  back: '← Back',
  backLabel: 'Back to the list',
  close: 'Close',
  source: 'Source: YouTube',
  watchOnYouTube: 'Watch and read the full description on YouTube ↗',
  readOnYouTube: 'See the description and comments on YouTube ↗',
  reportLink: 'Report this link',
  reportVideo: 'Report this video / request removal',
};
export default en;
