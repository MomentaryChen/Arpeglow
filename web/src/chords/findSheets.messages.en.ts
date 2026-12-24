import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './findSheets.messages.zh-TW';

const en: Catalog<typeof zh> = {
  pageTitle: (query, instrument) =>
    query ? `${instrument} sheets for “${query}” — Find sheets — Arpeglow` : `Find ${instrument.toLowerCase()} sheets — Arpeglow`,
  back: '← Practice',
  title: (instrument) => `Find ${instrument.toLowerCase()} sheets`,
  lead: (instrument) =>
    `Enter a song title to find ${instrument.toLowerCase()} lessons on YouTube that come with a sheet. Videos with the chords in the description come first and can be imported straight into practice, followed by videos that link to free chord sheets or TAB.`,
  searchHint: 'Song title, e.g. Wonderwall',
  searchLabel: (instrument) => `Search for ${instrument.toLowerCase()} sheets by song title`,
  search: 'Find sheets',
  searchTip: 'For a common title, add the artist, e.g. “Hello Adele”',
  examples: () => ['Wonderwall', 'Hallelujah', 'Perfect', 'Let It Be'],

  tiers: { import: 'Chords in description, ready to import', chords: 'Free chord sheet', tab: 'Free TAB', paid: 'Paid', none: 'No sheet' },
  legend: 'What the labels mean',
  legendImport: 'Save to My chord sheets in one tap and play along',
  legendFree: 'The description links to a free sheet',
  legendPaid: 'You have to pay or sign up to get the sheet',

  resultsTitle: (query, instrument) => `${instrument} sheets for “${query}”`,
  resultsMeta: (b, found, free, offTopic) => [
    `${found} matching ${found === 1 ? 'video' : 'videos'}, `,
    b(`${free} with free sheets`),
    `${offTopic > 0 ? ` (and ${offTopic} that may not be relevant)` : ''} · Search results from YouTube`,
  ],
  onlyFree: 'Free sheets only',
  otherInstrument: (instrument) => `These results are for ${instrument.toLowerCase()}.`,
  searchAgain: (instrument) => `Search again for ${instrument.toLowerCase()}`,
  noneFree: 'None of the videos loaded so far come with a free sheet',
  noneFreeText: 'See all the results (some have paid sheets, or you can learn from the video), or load more videos.',
  noneFreeNote: 'None of the matching videos loaded so far come with a free sheet. Load more videos, or note down the chords as you watch.',
  linkCountHint: 'Sheet links in the description',
  linkCount: (n) => `${n} sheet ${n === 1 ? 'link' : 'links'}`,

  side: 'Sheets',
  importTitle: 'Chords in the description',
  importText: 'The description contains the chords of this song. Save them to “My chord sheets” and play along.',
  import: 'Import and practise',
  importing: 'Reading the chords…',
  noChords: 'No chords to import were found in this video’s description. Try the sheet links below, or see the description and comments on YouTube.',
  links: 'Sheet links',
  linksText: (n) => `${n} ${n === 1 ? 'link' : 'links'} from the video description. Each one is safety-checked before you leave.`,
  kinds: { chords: 'Chord sheet', tab: 'TAB', pdf: 'PDF', cloud: 'Cloud file', site: 'Website', unknown: 'Link' },
  caution: 'The destination is hidden. You will see where it really goes before you leave',
  noOtherLinks: 'There are no other sheet links in the description.',
  noLinks: 'There are no sheet links in the description. The sheet may be in the comments or on the creator’s channel page, or you can note down the chords as you watch.',
  rights: 'This content comes from the video description, which is public third-party information; the copyright belongs to its authors. This site stores no sheets and cannot vouch for their licensing. Only use sheets you have the right to use.',

  previewLabel: 'Import chord sheet',
  previewTitle: (title) => `Import “${title}”`,
  previewText: (converted, chords, clean) =>
    [
      converted ? 'Converted from a common web layout (such as chords on the line above the lyrics) to a chord sheet.' : 'These are the chords from the video description.',
      chords > 0 ? `${chords} ${chords === 1 ? 'chord' : 'chords'} used.` : 'No readable chords were found; you can save the sheet and edit it.',
      ...(clean ? ['Have a look before you save. You can still edit it afterwards.'] : []),
    ].join(' '),
  previewCheck: (n) => `${n} ${n === 1 ? 'chord' : 'chords'} may be wrong. Press “Save and edit” to see which.`,
  saveNote: (synced) =>
    `${synced ? 'Saved in this device’s browser and synced privately to your account; only you can see it.' : 'Saved only in this device’s browser and never uploaded.'} The copyright of the sheet belongs to its author. Only use sheets you have the right to use, for example for your own practice.`,
  notPersistent:
    'This browser cannot keep chord sheets on the device (it may be in private mode). The sheet will be gone after a reload and cannot be played from the list, but you can still “Save and edit”.',
  saveFailed: 'The sheet could not be saved. Please try again.',
  cancel: 'Cancel',
  saveEdit: 'Save and edit',
  savePlay: 'Save and start practising',
  sheetSource: (channel) => `Source: ${channel ? `${channel}, ` : ''}YouTube`,
  untitled: 'Untitled chord sheet',
};
export default en;
