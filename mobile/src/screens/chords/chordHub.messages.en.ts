import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordHub.messages.zh-TW';

const en: Catalog<typeof zh> = {
  brand: 'Arpeglow',
  lead: (instrument) => `Play along with chord sheets on ${instrument.toLowerCase()}: follow the diagrams and strum in time`,

  demo: 'Demo song',
  songTitle: (title) => `“${title}”`,
  demoText: 'Only three chords, so it suits your first play-along.',
  startDemo: 'Play along',
  listenDemo: 'Listen to the chord backing of the demo song',

  mySheets: 'My chord sheets',
  addSheet: '+ New chord sheet',
  notPersistent: 'This device cannot save files at the moment. Your chord sheets are kept only until you close the app.',
  listFailed: 'Could not read the chord sheets on this device.',
  deleted: (title) => `Deleted “${title}”`,
  undo: 'Undo',
  noSheets: 'No chord sheets yet',
  whatIsASheet:
    'A chord sheet is lyrics with chords, such as [C]Twinkle, twinkle, [F]little [C]star. If you paste one copied from the web with the chords on the line above the lyrics, you can convert it with one tap.',
  credit: 'Arpeglow · FSL-1.1-ALv2. Chord sheets stay on this device and are never uploaded.',

  keyOf: (key) => `Key of ${key}`,
  moreChords: (n) => ` … +${n}`,
  edited: (when) => `Edited ${when}`,
  play: 'Play along',
  listen: 'Listen',
  edit: 'Edit',
  remove: 'Delete',
  playSheet: (title) => `Play along with “${title}”`,
  listenSheet: (title) => `Listen to “${title}”`,
  editSheet: (title) => `Edit “${title}”`,
  removeSheet: (title) => `Delete “${title}”`,
};
export default en;
