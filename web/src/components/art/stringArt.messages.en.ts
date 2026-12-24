import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './stringArt.messages.zh-TW';

const en: Catalog<typeof zh> = {
  chordChart: 'Chord sheet of the demo song “Twinkle, Twinkle, Little Star”: four beats to the bar, chords C, F and G',
  songLines: (lines) => `Lyrics and chords of the demo song “Twinkle, Twinkle, Little Star”: ${lines.join(', ')}`,
  tab: (strings) => `TAB of the demo song “Ode to Joy” for ${strings} strings`,
};
export default en;
