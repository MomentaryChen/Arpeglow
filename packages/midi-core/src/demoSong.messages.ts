import { defineMessages, getMessages } from './i18n';
import zh from './demoSong.messages.zh-TW';

export const demoSongMessages = defineMessages('core/demoSong', zh);

/** 示範曲的名稱（目前的語言）。DEMO_NAME 寫在 MIDI 檔裡、用來認出示範曲，不能跟著語言變 */
export const demoTitle = (): string => getMessages(demoSongMessages).title;
