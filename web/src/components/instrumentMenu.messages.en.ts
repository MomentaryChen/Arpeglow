import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './instrumentMenu.messages.zh-TW';

const en: Catalog<typeof zh> = {
  button: 'Switch instrument',
  buttonLabel: (instrument) => `Instrument: ${instrument}. Switch instrument`,
  title: 'Choose an instrument',
  hint: 'Pick what you play. The whole site changes to suit it.',
  families: { keyboard: 'Keyboard', fretted: 'Plucked strings', melodic: 'Melody instruments', percussion: 'Percussion' },
};
export default en;
