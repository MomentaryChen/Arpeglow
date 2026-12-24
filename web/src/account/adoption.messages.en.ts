import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './adoption.messages.zh-TW';

const count = (one: string, many: string) => (n: number) => `${n} ${n === 1 ? one : many}`;

const en: Catalog<typeof zh> = {
  title: 'Add the data on this device to your account?',
  lead: (added) =>
    added ? 'Play-along scores can now sync with your account too. This device has some that were only saved here:' : 'This device has data that is not synced yet:',
  counts: {
    chordSheet: count('chord sheet', 'chord sheets'),
    chordPractice: count('chord practice record', 'chord practice records'),
    song: count('song in My songs', 'songs in My songs'),
    tabFile: count('TAB file', 'TAB files'),
    history: count('viewing history entry', 'viewing history entries'),
    rhythmScore: count('play-along score (rhythm mode)', 'play-along scores (rhythm mode)'),
    waitScore: count('guitar or ukulele play-along score (wait mode)', 'guitar and ukulele play-along scores (wait mode)'),
    sectionMastery: count('song with section mastery', 'songs with section mastery'),
  },
  merge: 'Add to this account',
  mergeDetail: 'Uploads it to your account, where only you can see it, and shows it on your other signed-in devices.',
  localOnly: 'Keep on this device only',
  localOnlyDetail: (mastery) =>
    `The data above stays here and is not uploaded. Data in your account still syncs to this device, and so does anything new${mastery ? ' (except mastery for songs that already have it, which stays on this device)' : ''}. To add it later, sign out, choose to keep the data, and sign in again.`,
  later: 'Decide later',
  laterDetail: (added) =>
    added
      ? 'If you choose “Decide later”, these scores stay on this device without being uploaded and we ask again on your next visit. Everything else syncs as usual.'
      : 'If you choose “Decide later”, nothing syncs this time and we ask again on your next visit.',
};
export default en;
