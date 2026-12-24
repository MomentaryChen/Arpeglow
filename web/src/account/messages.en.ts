import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Account',
  signinClosed: 'Sign-in is not available on this site at the moment. Everything works without it.',
  offline: 'You are offline. Connect to the internet to sign in or see your account.',
  notSignedIn: 'You are not signed in.',
  loading: 'Loading…',
  loadFailed: 'Could not load your account. Please reload the page later.',

  methods: 'Sign-in methods',
  createdOn: (date) =>
    `Account created on ${date}. We only receive an ID from the sign-in service, never your email address, name or photo. Your avatar is a pattern generated from your account ID.`,
  linkedOn: (date) => `Linked on ${date}`,
  notLinked: 'Not linked',
  link: 'Link',
  linkLabel: (provider) => `Link ${provider}`,
  unlink: 'Unlink',
  unlinkLabel: (provider) => `Unlink ${provider}`,
  onlyMethod: 'This is your only sign-in method, so it cannot be unlinked. Link another one first.',
  linkHelp: 'Once you link another sign-in method, either one opens this same account. A method that already has its own account here cannot be linked, because accounts are not merged.',
  unlinkText: (provider) =>
    `You will no longer be able to sign in to this account with this ${provider} account. Your cloud data is not affected, and devices that are signed in stay signed in.`,
  unlinkNote: (provider) => `Signing in with this ${provider} account later will create a new, empty account.`,
  working: 'Working…',
  unlinked: (provider) => `${provider} is no longer linked.`,
  unlinkErrors: {
    last: 'This is your only sign-in method, so it cannot be unlinked.',
    signedOut: 'Your session has expired. Sign in again and retry.',
    gone: 'This sign-in method is no longer on your account.',
    network: 'Could not unlink. Check your connection and try again.',
    other: (status) => `Could not unlink (${status}). Please try again later.`,
  },

  storage: 'Cloud storage',
  usage: (used, quota) => `${used} of ${quota} used.`,

  notices: 'Notifications',
  noticesFailed: 'Could not load your notifications. Please reload the page later.',
  noNotices: 'No notifications.',
  noticeTitles: {
    takedown: 'Removed from the cloud at the rights holder’s request',
    takedown_lifted: 'Removal lifted; it can sync again',
    account_closed: 'Account closed',
  },
  otherNotice: 'Notification',
  noticeItems: {
    chordSheet: (title) => `Chord sheet “${title}”`,
    song: (title) => `Song “${title}”`,
    tabFile: (title) => `TAB file “${title}”`,
  },
  otherNoticeItem: (title) => `Item “${title}”`,
  noticeReason: (reason) => `Reason: ${reason}`,
  takedownHelp:
    'These items were deleted from the cloud and will be deleted from your other devices when they sync. Any copy left on this device is no longer uploaded. If you think this is a mistake, write to the contact address on the About page and include your account ID.',
  noticeRead: 'Got it',

  accountId: 'Account ID',
  copy: 'Copy',
  copied: 'Copied',
  accountIdHelp: 'Include this ID when you contact us about your account, for example to dispute a removal. It contains no personal data, and nobody can use it to sign in to your account.',

  exportTitle: 'Export data',
  exportText: 'Download everything this account keeps in the cloud (synced chord sheets, songs, practice history and so on) as NDJSON.',
  exportButton: 'Export my data',
  signOutTitle: 'Sign out',
  signOutText: 'When you sign out, you can keep or clear the data on this device.',
  signOutButton: 'Sign out…',

  deleteTitle: 'Delete account',
  deleteText: 'Deleting your account permanently deletes all of its data in the cloud, including synced data and the account’s practice history. This cannot be undone.',
  deleteButton: 'Delete account…',
  deleteWarning: (strong) => [
    'This ',
    strong('permanently deletes'),
    ' all of this account’s data in the cloud and clears the data on this device. Data still on your other devices stays there.',
  ],
  confirmWord: 'DELETE',
  confirmLabel: (word) => `Type “${word}” to confirm`,
  deleteForever: 'Delete permanently',
  deleting: 'Deleting…',
  deleteErrors: {
    network: 'Could not delete the account. Check your connection and try again.',
    signedOut: 'Your session has expired. Sign in again to delete the account.',
    unavailable: 'Accounts cannot be deleted at the moment. Please try again later.',
    other: (status) => `Could not delete the account (${status}). Please try again later.`,
  },
  cancel: 'Cancel',
};
export default en;
