import { defineMessages, getMessages } from '@arpeglow/midi-core/i18n';
import { formatDay } from '../format';
import zh from './practiceHistory.messages.zh-TW';

export const practiceHistoryMessages = defineMessages('chords/practiceHistory', zh);

/** 「剛剛」「5 分鐘前」「3 小時前」「昨天」「2026/12/1」：跟 midi-core 的 formatEdited 同樣的分法 */
export function agoText(at: number, now: number = Date.now()): string {
  const t = getMessages(practiceHistoryMessages);
  const sec = Math.max(0, Math.round((now - at) / 1000));
  if (sec < 60) return t.justNow;
  if (sec < 3600) return t.minutesAgo(Math.floor(sec / 60));
  if (sec < 86400) return t.hoursAgo(Math.floor(sec / 3600));
  if (sec < 2 * 86400) return t.yesterday;
  if (sec < 7 * 86400) return t.daysAgo(Math.floor(sec / 86400));
  return formatDay(at);
}
