import { defineMessages, type Catalog } from '@arpeglow/midi-core/i18n';
import zh from './lessonRun.messages.zh-TW';

export const lessonRunMessages = defineMessages('course/lessonRun', zh);
export type LessonRunText = Catalog<typeof zh>;
