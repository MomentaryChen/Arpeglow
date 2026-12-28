import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './signOut.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Sign out',
  question: 'What should happen to the practice history, chord sheets and songs on this device?',
  keep: 'Sign out and keep the data on this device',
  keepDetail: 'It stays here without belonging to any account, and joins your account the next time you sign in.',
  clear: 'Sign out and clear the data on this device',
  clearDetail: 'Best on a shared computer. Your cloud data is not affected and syncs back when you sign in.',
  cancel: 'Cancel',
  errors: {
    clearFailed: 'You are signed out, but some data on this device could not be cleared. Press “Sign out and clear” again, or clear the site data in your browser settings.',
    signOutFailed: 'Could not sign you out. Check your connection and try again.',
  },
};
export default en;
