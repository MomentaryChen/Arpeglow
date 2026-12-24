import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordHub.messages.zh-TW';

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;

const en: Catalog<typeof zh> = {
  title: 'Practice',
  paste: 'Paste chord sheet',
  openTab: 'Open TAB file',
  find: 'Find sheets',
  reading: 'Loading…',

  key: (k) => `Key of ${k}`,
  capo: (n) => `Capo ${n}`,
  bpm: (n) => `${n} BPM`,
  madeFor: (name) => `For ${name.toLowerCase()}`,
  noChords: '(no chords yet)',
  edited: (unit, n, date) => `Edited ${{ now: 'just now', minute: ago(n, 'minute'), hour: ago(n, 'hour'), yesterday: 'yesterday', day: ago(n, 'day'), date }[unit]}`,
  untitled: 'Untitled chord sheet',
  listen: 'Listen',
  edit: 'Edit',
  listenTo: (title) => `Listen to “${title}”`,
  editSheet: (title) => `Edit “${title}”`,
  removeSheet: (title) => `Delete “${title}”`,
  removeFile: (name) => `Delete ${name}`,
  confirmFile: (name) => `Delete “${name}” from recently opened files?`,
  confirmSong: (name) => `Delete “${name}” from My songs? It will also disappear from the practice pages of the other instruments.`,
  deleted: (title) => `Deleted “${title}”`,
  undo: 'Undo',

  notPersistent: 'This browser cannot save chord sheets on this device (perhaps a private window). They disappear when you reload, and you cannot start playing along from the list.',
  errors: {
    list: 'Could not read the chord sheets on this device.',
    remove: 'Could not delete it. Reload the page and try again.',
    pin: 'Could not pin it. Reload the page and try again.',
  },

  demoText: { guitar: 'Three chords. Strum through the sheet once to see how practice works.', ukulele: 'Twinkle, twinkle, little star: three chords, your first song to sing and play.' },
  noSheets: 'No chord sheets yet',
  whatIsASheet: (code) => ['A chord sheet is lyrics with chords, such as ', code('[C]Twinkle, twinkle, [F]little [C]star'), ': each chord goes just before the word where it starts. Paste one you copied or wrote, and play along.'],
  addSheet: 'New chord sheet',

  chordsTitle: 'Chord play-along',
  chordsText: { guitar: 'Follow the chord diagrams and strum the pattern while the sheet moves with the beat.', ukulele: 'Follow the four-string chord diagrams, change chords with the strumming pattern, and sing along.' },
  chordsDemo: 'Practise the demo song',
  listenDemo: (title) => `Listen to the demo song “${title}”`,
  tabTitle: 'TAB fingerstyle',
  tabText: { guitar: 'Play from the fretboard and TAB; right notes light up the trail. Open Guitar Pro or MusicXML files, or transcribe a recording.', ukulele: 'Want to play the melody? Follow the TAB note by note; right notes light up.' },
  tabDemo: 'Try the demo song',
  tabOpen: 'Open your own sheet',
  drillsTitle: 'Mini drills',
  drillsText: { guitar: 'Not sure what to play? Warm up for two minutes with strumming rhythms, or find notes on the fretboard.', ukulele: 'Two minutes before you sing: steady your strumming and learn the notes on the four strings.' },
  drillsGo: 'Choose a drill',

  findHint: (title, byName, byTitle) =>
    title ? ['No sheet yet? ', byName('Search by song title'), ', or ', byTitle(`find sheets for “${title}”`), '.'] : ['No sheet yet? ', byName('Search by song title'), '.'],
  records: (link) => [link('Practice history →'), ' shows your TAB fingerstyle scores and a summary of chord play-along.'],
};
export default en;
