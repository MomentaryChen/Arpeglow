/**
 * 把一課的內容（course*.ts）接上文字目錄。title、teaches、source 與和弦譜的段落名稱是 getter：
 * 讀的時候才查目前的語言，所以用到課程的地方照常寫 lesson.title，不用知道有目錄。
 * 不要用 {...lesson} 複製，也不要存在模組變數：會停在當時的語言。
 */
import type { ChordLesson, NotesLesson } from './course';
import { courseLessonsMessages, type LessonId } from './courseLessons.messages';
import { getMessages } from './i18n';

type Text = 'title' | 'teaches' | 'source';
type Data<L> = Omit<L, Text | 'id'> & { id: LessonId };

const text = (id: LessonId) => getMessages(courseLessonsMessages).lessons[id];

export const notesLesson = (l: Data<NotesLesson>): NotesLesson => ({
  ...l,
  get title() {
    return text(l.id).title;
  },
  get teaches() {
    return text(l.id).teaches;
  },
  get source() {
    return text(l.id).source;
  },
});

/** sheet 裡單獨一行的 {title}、{verse}、{chorus} 換成目前語言的曲名（不含括號裡的說明）與段落標籤 */
export const chordLesson = (l: Data<ChordLesson>): ChordLesson => ({
  ...l,
  get title() {
    return text(l.id).title;
  },
  get teaches() {
    return text(l.id).teaches;
  },
  get source() {
    return text(l.id).source;
  },
  get sheet() {
    const t = getMessages(courseLessonsMessages);
    return l.sheet
      .replace('{title}', () => `{title: ${t.lessons[l.id].title.replace(/\s*[（(].*$/, '')}}`)
      .replaceAll('{verse}', () => `${t.verse}：`)
      .replaceAll('{chorus}', () => `${t.chorus}：`);
  },
});
