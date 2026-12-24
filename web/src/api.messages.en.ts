import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './api.messages.zh-TW';

const en: Catalog<typeof zh> = {
  errors: {
    INTERNAL: 'Something went wrong on the server',
    RATE_LIMITED: 'Too many requests. Please try again later.',
    RATE_LIMITED_NEW_SEARCH: 'You have searched too many times. Please try again later.',
    QUERY_REQUIRED: 'Enter a song title or keyword',
    QUERY_TOO_LONG: 'That search is too long (100 characters at most)',
    YOUTUBE_UNREACHABLE: 'YouTube cannot be reached right now. Please try again later.',
    DATABASE_UNAVAILABLE: 'The database is not set up or cannot be reached',
  },
  failed: (status) => `Request failed (${status})`,
  dashboardFailed: (status) => `Could not load the dashboard (${status})`,
};
export default en;
