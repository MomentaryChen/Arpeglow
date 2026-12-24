import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const items = (n: number) => (n === 1 ? '1 item' : `${n} items`);

const en: Catalog<typeof zh> = {
  syncing: 'Syncing',
  progress: (done, total) => `Syncing ${done} of ${total}`,
  synced: 'Synced',
  paused: 'Sync paused (cannot reach the server)',
  failed: 'Sync failed; it will try again later',
  takenDown: (n) => `${items(n)} cannot sync (removed from the cloud at the rights holder’s request; see the notifications on your account page)`,
  notYet: (n) => `${items(n)} not synced yet; reload later to try again`,
  refused: (n) => `${items(n)} cannot sync (not enough storage, or the file is too large)`,
  conflictCopy: (title) => `${title} (conflict copy)`,
};
export default en;
