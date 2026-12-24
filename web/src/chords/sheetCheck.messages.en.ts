import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './sheetCheck.messages.zh-TW';

const en: Catalog<typeof zh> = {
  tempo: {
    title: 'No tempo given',
    detail: (bpm) => `Play-along starts at ${bpm} BPM, and you can change it while you practise. If you know the tempo, add a line such as {tempo: 72}.`,
  },
};
export default en;
