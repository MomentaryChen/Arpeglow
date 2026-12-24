import { defineMessages } from '@arpeglow/midi-core/i18n';
import zh from './messages.zh-TW';

/** 整個後台是一個 lazy chunk，所以只有一個目錄；前台任何地方都不要 import */
export const adminMessages = defineMessages('admin', zh);
