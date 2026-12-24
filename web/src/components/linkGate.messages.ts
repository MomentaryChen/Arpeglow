import { defineMessages, getMessages } from '@arpeglow/midi-core/i18n';
import { codeText, type Coded } from '../codeText';
import type { LinkWarning } from '../types';
import zh from './linkGate.messages.zh-TW';

export const linkGateMessages = defineMessages('components/linkGate', zh);

/** 連結警告的說明；認不得的代碼用伺服器給的（中文） */
export const warningText = (w: LinkWarning & Coded): string => codeText(getMessages(linkGateMessages).warnings, w.code, w) ?? w.message;
