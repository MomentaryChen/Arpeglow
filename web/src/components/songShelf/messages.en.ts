import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const songs = (n: number) => (n === 1 ? '1 song' : `${n} songs`);

const en: Catalog<typeof zh> = {
  carry: 'Carry on',
  all: 'All songs',
  count: (n) => String(n),
  pilePrev: 'Carry on: previous sheet',
  pileNext: 'Carry on: next sheet',
  stripPrev: 'All songs: back',
  stripNext: 'All songs: forward',
  jump: 'Jump to',
  divideBy: 'Group by',
  by: { status: 'Progress', source: 'Source', kind: 'Type' },
  group: {
    new: 'New',
    learning: 'Learning',
    known: 'Known',
    file: 'File',
    recording: 'Recording',
    transcription: 'Transcription',
    lesson: 'Course',
    demo: 'Demo song',
    chords: 'Chords',
    tab: 'TAB',
  },
  groupLabel: (name, n) => `${name}, ${songs(n)}`,
  lesson: (n) => `Starter course ${n}`,
  best: (pct) => `Best ${pct}%`,
  today: 'Today',
  yesterday: 'Yesterday',
  daysAgo: (n) => (n === 1 ? '1 day ago' : `${n} days ago`),

  nextLesson: 'Next lesson of the course',
  fromSection: (n, how) => `${{ play: 'Play', strum: 'Strum', sing: 'Sing' }[how]} on from section ${n}`,
  weakSection: (n) => `Work on section ${n}`,
  weakChange: (from, to) => `Work on ${from} → ${to}`,
  wholeAgain: 'Play it all again',
  fromStart: 'New to you: from the top',
  go: { lesson: 'Start lesson', new: 'Start', learning: 'Continue', known: 'Play again' },
  cardLabel: (title, facts) => [`“${title}”`, ...facts].join(', '),
  openTitle: (name) => `Open ${name}`,

  pin: (name) => `Pin ${name}`,
  unpin: (name) => `Unpin ${name}`,
  pinHint: 'Pin to the front of this group',
  unpinHint: 'Unpin',
  pinned: 'Pinned',
  remove: 'Delete',
  more: (name) => `More actions for ${name}`,

  filter: 'Find my songs',
  filterPlaceholder: 'Song title',
  noMatch: (q) => `No song title contains “${q}”.`,

  emptyTitle: 'No songs yet. Start here',
  emptyDemo: 'Demo song',
  emptyDemoGo: { piano: 'Play it', guitar: 'Strum it', ukulele: 'Sing and play' },
  emptyLessonGo: 'Start lesson',
};
export default en;
