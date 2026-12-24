import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  effectiveDate: (date) => ['Effective date: ', date],
  backHome: '← Back to home',
  missing: {
    contactEmail: '[Contact email CONTACT_EMAIL: not set]',
    operatorName: '[Operator name OPERATOR_NAME: not set]',
    effectiveDate: '[Effective date LEGAL_EFFECTIVE_DATE: not set]',
    governingLaw: '[Governing law GOVERNING_LAW: not set]',
  },
  translationNotice: (link) => [
    'This English version is a translation provided for convenience only. The Traditional Chinese version is the authoritative one and prevails if there is any difference between the two. ',
    link('Read the Traditional Chinese version'),
  ],

  deleteMine: 'Delete my usage records',
  deleteConfirm:
    'Delete this browser’s anonymous usage records on this site, including play-along scores made while signed out?\nData in a signed-in account is not deleted. To delete account data, delete the account on the account page.',
  deleteDone: (events, players) =>
    `Deleted ${events === 1 ? '1 record' : `${events} records`}${players ? ` and the scores of ${players === 1 ? '1 player' : `${players} players`}` : ''}, and removed this browser’s anonymous ID. Account data has not changed.`,
  deleteFailed: 'The records could not be deleted. Please try again later, or email us.',

  aiNames: {
    bailian: { label: 'Alibaba Cloud Model Studio (Bailian)', company: 'Alibaba Cloud' },
    deepseek: { label: 'DeepSeek', company: 'DeepSeek' },
  },
  aiService: (label, company) => `${label} (${company})`,
};
export default en;
