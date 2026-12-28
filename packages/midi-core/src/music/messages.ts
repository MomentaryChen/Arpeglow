import { defineMessages, getMessages } from '../i18n';
import zh from './messages.zh-TW';

export const musicMessages = defineMessages('core/music', zh);

/** 樂器的名稱（目前的語言）；不認得的 id 原樣顯示 */
export function instrumentName(id: string): string {
  const names: Record<string, string> = getMessages(musicMessages).instruments;
  return names[id] ?? id;
}
