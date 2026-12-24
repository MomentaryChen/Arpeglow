import { createContext, type ComponentType } from 'react';
import type { Lesson } from '@arpeglow/midi-core/course';
import type { PracticeState } from '../transcribe/PracticePanel';

export interface CurrentLesson {
  lesson: Lesson;
  /** 在同一頁直接打開另一課；回傳 false 就照一般連結過去 */
  open?: (next: Lesson) => boolean;
}

/**
 * /midi、/tab 正在練的那一課；不是課程的曲子是 null。
 * 成績元件（LessonRun）由打開課程的頁面一起給：這個檔案不載入課程內容，不練課程的人不用下載。
 */
export const LessonContext = createContext<(CurrentLesson & { Run: ComponentType<{ practice: PracticeState }> }) | null>(null);
