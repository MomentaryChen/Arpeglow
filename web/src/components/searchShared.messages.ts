import { defineMessages, getMessages } from '@arpeglow/midi-core/i18n';
import { ApiError } from '../api';
import zh from './searchShared.messages.zh-TW';

export const searchSharedMessages = defineMessages('components/searchShared', zh);

/** 搜尋、匯入失敗的說明，伺服器有給等待時間就一起寫 */
export function searchErrorText(e: unknown): string {
  const t = getMessages(searchSharedMessages);
  if (!(e instanceof ApiError)) return t.offline;
  return e.retryAfterSec ? t.errorWait(e.message, e.retryAfterSec) : e.message;
}
