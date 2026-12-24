import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './midiAccess.messages.zh-TW';

const en: Catalog<typeof zh> = {
  blocked: 'MIDI access is blocked. Allow MIDI devices in the browser’s site settings, then reload the page.',
  failed: (detail) => `Could not connect to the MIDI device: ${detail}`,
};
export default en;
