import { defineMessages } from './i18n';
import zh from './courseLessons.messages.zh-TW';

export const courseLessonsMessages = defineMessages('core/courseLessons', zh);

/** 每一課都要有文字：課程檔案裡寫了目錄沒有的 id，型別檢查會擋下來 */
export type LessonId = keyof typeof zh.lessons;
