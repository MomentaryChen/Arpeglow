import type { Lesson } from '@arpeglow/midi-core/course';
import { loadCourseProgress, saveLessonDone, type CourseProgress, type LessonOutcome } from '@arpeglow/midi-core/courseProgress';

const PAGE = { piano: '/midi', tab: '/tab', chords: '/chords/play' } as const;

/** 這一課在哪一頁彈 */
export const lessonHref = (l: Pick<Lesson, 'id' | 'kind'>) => `${PAGE[l.kind]}?lesson=${encodeURIComponent(l.id)}`;

function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export const readProgress = (): CourseProgress => loadCourseProgress(storage());
export const recordLesson = (id: string, o: LessonOutcome) => saveLessonDone(id, o, storage(), Date.now());
