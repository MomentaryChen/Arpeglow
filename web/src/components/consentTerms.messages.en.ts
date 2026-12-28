import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './consentTerms.messages.zh-TW';

const en: Catalog<typeof zh> = {
  terms: (site, youtube) => ['This site’s ', site('terms of service'), ' and the ', youtube('YouTube Terms of Service')],
  privacy: (site, google) => ['This site’s ', site('privacy policy'), ' and the ', google('Google Privacy Policy')],
  records: 'This site stores an anonymous ID in your browser and records searches and clicks for usage statistics. You only need to make this choice once.',
};
export default en;
