import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './sheetView.messages.zh-TW';

const en: Catalog<typeof zh> = {
  beatsFromHere: (n) => `From here, ${n === 1 ? '1 beat' : `${n} beats`} per chord`,
};
export default en;
