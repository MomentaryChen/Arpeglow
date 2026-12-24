import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './api.messages.zh-TW';

const en: Catalog<typeof zh> = {
  failed: (status) => `Request failed (${status})`,
};
export default en;
