import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  titleNotes: (site) => `${site} — practise piano, find MIDI, transcribe`,
  titleChords: (site, instrument) => `${site} — ${instrument.toLowerCase()} chords and strumming`,

  navLabel: 'Main',
  practice: 'Practice',
  findSongs: 'Find songs',
  findSheets: 'Find sheets',
  tuner: 'Tuner',
  historyShort: 'History',
  history: 'Practice history',
  transcribe: 'Audio to MIDI',
  intro: 'Features',

  toLight: 'Switch to light theme',
  toDark: 'Switch to dark theme',
  sourceCode: 'Source code on GitHub',
  signIn: 'Sign in',
  signInOptional: 'Sign in (optional)',
  account: 'Account',
  accountMenu: 'Account menu',
  unread: 'Unread notifications',

  search: 'Search',
  searching: 'Searching…',
  searchLabel: 'Search by song title',
  searchHint: 'Song title…',
  searchHintLarge: 'Enter a song or piece title',
  clear: 'Clear',

  instrument: 'Instrument',
  switchTo: (instrument) => `Switch to ${instrument.toLowerCase()}`,
  pickTitle: 'What do you play?',
  pickText: 'The whole site changes to suit your instrument. You can switch at the top right at any time.',
  pickSkip: 'Not now',

  loading: 'Loading…',
  loadingPage: (page) => `Loading ${page}…`,
  page: {
    intro: 'features',
    terms: 'the terms of service',
    privacy: 'the privacy policy',
    transcribe: 'the transcription tool',
    find: 'song search',
    practice: 'practice',
    history: 'your practice history',
    chordPlay: 'chord play-along',
    chordEdit: 'the chord sheet editor',
    findSheets: 'sheet search',
    tab: 'TAB fingerstyle',
    tuner: 'the tuner',
    drills: 'mini drills',
    account: 'your account',
  },

  failTitle: 'Something went wrong on this page',
  failText: 'Reloading usually fixes it.',
  offlineTitle: 'You are offline and this page is not available yet',
  offlineText: 'Pages you have opened once while online also work offline.',
  updatedTitle: 'The site has been updated. Please reload.',
  updatedText: 'This page did not load, most likely because the site was just updated. If reloading does not help, check your connection.',
  reload: 'Reload',

  footChords: 'This site stores no music files. Chord diagrams and practice run entirely in your browser.',
  footChordsSync:
    'Chord diagrams and practice run entirely in your browser. Your sheets stay on this device; they sync to your account only if you sign in, and only you can see them.',
  footNotes:
    'This site is a search and link tool and stores no MIDI or music files. Links come from public third-party information, and we cannot vouch for their licensing. Videos and search results are provided by YouTube.',
  footNotesSync:
    'This site is a search and link tool and does not host or redistribute MIDI or music files. Your files stay on this device; they sync to your account only if you sign in, and only you can see them. Links come from public third-party information, and we cannot vouch for their licensing. Videos and search results are provided by YouTube.',
  footIntro: 'Features',
  footAbout: 'About',
  footSource: 'Source code',
  footTerms: 'Terms of service',
  footPrivacy: 'Privacy policy',
  footYouTube: 'YouTube Terms of Service',
  footGoogle: 'Google Privacy Policy',
  language: 'Language',
};
export default en;
