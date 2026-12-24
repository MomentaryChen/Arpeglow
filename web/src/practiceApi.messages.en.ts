import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './practiceApi.messages.zh-TW';

const en: Catalog<typeof zh> = {
  hands: { both: 'Both hands', right: 'Right hand', left: 'Left hand' },
  me: 'Me',
};
export default en;
