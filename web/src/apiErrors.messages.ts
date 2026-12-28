import { defineMessages, getMessages } from '@arpeglow/midi-core/i18n';
import { codeText, type Coded } from './codeText';
import zh from './apiErrors.messages.zh-TW';

export const apiErrorsMessages = defineMessages('apiErrors', zh);

export const errorText = (code?: string, extra?: Coded) => codeText(getMessages(apiErrorsMessages), code, extra);
