import { defineMessages, type Catalog } from '@arpeglow/midi-core/i18n';
import zh from './messages.zh-TW';

/** 選歌的兩列譜（SongShelf）的字，三種樂器共用 */
export const songShelfMessages = defineMessages('components/songShelf', zh);
export type SongShelfText = Catalog<typeof zh>;
