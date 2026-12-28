import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './pianoRoll.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Piano roll',
  seekHint: 'Click the roll to jump there',
  editHint: 'Click a note to edit it',
  selected: (note) => `Selected: ${note}`,
  remove: 'Delete',
  undo: 'Undo all',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
};
export default en;
