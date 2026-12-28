import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './pianoConnect.messages.zh-TW';

const en: Catalog<typeof zh> = {
  monitor: 'Play the piano sound on this computer',
  connect: 'Connect piano',
  waiting: 'Waiting for permission…',
  which: 'Which piano',
  choose: 'Choose one',
  notFound: (fallback) => `No piano found. It appears here once you plug it in. ${fallback}`,
  unsupported: (fallback) => `This browser cannot connect to a MIDI piano (Safari, iPhone and iPad do not support it). ${fallback}`,
};
export default en;
