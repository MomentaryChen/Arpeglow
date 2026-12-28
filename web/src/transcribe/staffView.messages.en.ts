import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './staffView.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Staff',
  hint: 'Play each note as it reaches the line; click the staff to jump there',
  bpmHint: 'This music has no tempo information, so the tempo is a guess from the notes. If it is wrong, set the real tempo to get the right note lengths',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  layoutFailed: 'Could not lay out this song as a staff',

  loopStart: 'Loop start',
  loopEnd: 'Loop end',
  bar: (n) => `Bar ${n}`,
  bars: (first, last) => (first === last ? `Bar ${first}` : `Bars ${first}–${last}`),
  clearLoop: 'Clear loop',
};
export default en;
