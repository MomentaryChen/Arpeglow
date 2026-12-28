import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './songInfo.messages.zh-TW';

const en: Catalog<typeof zh> = {
  item: (label, value) => `${label} ${value}`,
  length: 'Length',
  notes: 'Notes',
  tracks: 'Tracks',
  tempo: 'Tempo',
  bpm: (bpm, varies, assumed) => `${bpm} BPM${varies ? ' (varies)' : ''}${assumed ? ' (assumed)' : ''}`,
  meter: 'Time signature',
  key: 'Key',
  majorKey: (key) => `${key} major`,
  range: 'Range',
  drumsSkipped: 'Drums skipped',
};
export default en;
