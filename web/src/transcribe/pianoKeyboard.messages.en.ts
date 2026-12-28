import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './pianoKeyboard.messages.zh-TW';

const en: Catalog<typeof zh> = {
  keyboard: 'Piano keyboard. Hold down keys with the mouse or by touch to play',
  key: (pitch, note, computerKey) => `MIDI ${pitch}${note ? `, ${note}` : ''}${computerKey ? `, computer key ${computerKey}` : ''}`,
  computerKeys: (bold, range) => ['Computer keyboard: press the letters shown on the keys (middle row for white keys, the row above for black keys). Range: ', bold(range)],
  computerKeysOff: 'Computer keyboard playing is off',
  computerKeysToggle: 'Show letters and play with the computer keyboard',
  octaveDown: 'Z: octave down',
  octaveDownHint: 'Octave down (Z)',
  octaveUp: 'X: octave up',
  octaveUpHint: 'Octave up (X)',
};
export default en;
