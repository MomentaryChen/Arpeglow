import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './home.messages.zh-TW';

const en: Catalog<typeof zh> = {
  brand: 'Arpeglow',
  lead: 'Open a MIDI file and play along with the waterfall',
  openFile: 'Open MIDI file…',
  playDemo: 'Try the demo song (Ode to Joy)',
  credit: 'Piano sound: Salamander Grand Piano V3 (Alexander Holm, CC BY 3.0). Arpeglow (formerly yt2MIDI) · FSL-1.1-ALv2',
};
export default en;
