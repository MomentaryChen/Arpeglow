import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './signin.messages.zh-TW';

const en: Catalog<typeof zh> = {
  testProviders: { stub: 'Test account', stub2: 'Another test account' },
  signInWith: (provider) => `Sign in with ${provider}`,
  offline: 'You are offline. Connect to the internet to sign in.',
  optional: 'Signing in is optional and only syncs your data between devices. Everything works without it.',

  signedInNow: 'Signed in',
  syncs: 'Your data syncs between your devices.',
  unread: (n) => (n === 1 ? '1 unread notification' : `${n} unread notifications`),
  accountAndData: 'Account and data',
  signOut: 'Sign out…',

  closeNotice: 'Close message',
  done: 'You are signed in.',
  failed: 'Could not sign you in. Please try again.',
  errors: {
    FLOW_EXPIRED: 'This sign-in timed out or was already used. Please try again.',
    STATE_MISMATCH: 'The sign-in could not be verified. Please sign in again.',
    ACCESS_DENIED: 'Sign-in cancelled.',
    PROVIDER_ERROR: 'The sign-in service is not available right now. Please try again later.',
    TOKEN_INVALID: 'We could not confirm who you are. Please try again.',
    SERVER_ERROR: 'Something went wrong on the server. Please try again later.',
    IDENTITY_IN_USE: 'This sign-in method is already linked to another account.',
    ALREADY_LINKED: 'This account is already linked to a different login of the same kind.',
    SESSION_EXPIRED: 'Your session has expired. Sign in again and retry.',
    ACCOUNT_CLOSED: 'This account was closed for repeated copyright infringement and its cloud data was deleted. If you have questions, write to the contact address on the About page.',
  },

  linked: (provider) => `${provider} is linked. You can now use it to sign in to this account.`,
  linkFailed: (provider, reason) => `Could not link ${provider}. ${reason}`,
  linkRetry: 'Please try again.',
  linkErrors: {
    IDENTITY_IN_USE: (p) => `This ${p} account is already linked to another account here. Sign in to that account and delete it first, or use a different ${p} account.`,
    ALREADY_LINKED: (p) => `This account is already linked to a different ${p} account. To change it, unlink the current one first.`,
    SESSION_EXPIRED: () => 'Your session has expired. Sign in again, then link.',
    ACCESS_DENIED: () => 'Linking cancelled.',
  },
};
export default en;
