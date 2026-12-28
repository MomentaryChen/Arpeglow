import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './reportDialog.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: (link) => (link ? 'Report this link' : 'Report this video'),
  reasons: {
    copyright: 'Copyright infringement / I hold the rights and request removal',
    broken: 'The link is broken or leads to something else',
    inappropriate: 'Inappropriate or malicious content (such as scams or malware)',
    other: 'Other',
  },
  message: 'Details (optional)',
  messageHint: 'Describe your rights (for example, the title of the work and your relationship to it)',
  contact: 'Contact (optional, so we can reply)',
  contactHint: 'Email',
  privacy: (link) => ['Your contact details are used only to handle this report. See the ', link('privacy policy'), '.'],
  cancel: 'Cancel',
  send: 'Send report',
  sending: 'Sending…',
  failed: 'The report could not be sent. Please try again later.',
  doneTitle: 'Report received',
  doneText: 'We will review it as soon as we can. If it is confirmed, the entry will be removed from this site.',
  close: 'Close',
};
export default en;
