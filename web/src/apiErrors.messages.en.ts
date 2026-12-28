import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './apiErrors.messages.zh-TW';

const en: Catalog<typeof zh> = {
  INTERNAL: 'Something went wrong on the server',
  RATE_LIMITED: 'Too many requests. Please try again later.',
  RATE_LIMITED_SEARCH: 'Too many searches at once. Please wait a moment and try again.',
  RATE_LIMITED_LINK_CHECK: 'Too many link checks. Please try again later.',
  RATE_LIMITED_REPORT: 'Too many reports. Please try again later.',
  RATE_LIMITED_NEW_SEARCH: 'You have searched too many times. Please try again later.',
  RATE_LIMITED_NEW_SONG: 'You have searched for too many new songs. Songs that someone has already searched for still work; for new ones, please try again later.',
  DAILY_BUDGET_EXHAUSTED:
    'Today’s searches are used up. Songs that someone has already searched for still work, and “Find songs” lists popular videos. For new songs, please come back tomorrow.',
  MODERATION_UNAVAILABLE: 'Search is not available right now. Please try again later.',
  QUERY_REQUIRED: 'Enter a song title or keyword',
  QUERY_TOO_LONG: 'That search is too long (100 characters at most)',
  BAD_INSTRUMENT: 'That instrument is not supported',
  INVALID_VIDEO: 'The video ID is not valid',
  VIDEO_NOT_FOUND: 'That video cannot be found',
  NO_CHORDS: 'This video’s description has no chords to import',
  INVALID_URL: 'The link is not valid',
  INVALID_REASON: 'Choose a reason for the report',
  YOUTUBE_API_KEY_MISSING: 'YOUTUBE_API_KEY is not set on the server. Add it to server/.env and restart.',
  API_KEY_INVALID: 'The YouTube API key is not valid. Check server/.env.',
  YOUTUBE_UNREACHABLE: 'YouTube cannot be reached right now. Please try again later.',
  YOUTUBE_QUOTA_EXCEEDED: 'Today’s YouTube API quota is used up. Please try again tomorrow.',
  YOUTUBE_ERROR: (p) => `YouTube API error: ${p.reason}`,
  DATABASE_UNAVAILABLE: 'The database is not set up or cannot be reached',
  DATABASE_DISABLED: 'The database is not set up or cannot be reached',
  INVALID_PRACTICE: 'The data is not valid',
  PLAYER_NOT_FOUND: 'That player cannot be found',
  TOO_MANY_PLAYERS: (p) => `${p.max} players at most`,
};
export default en;
