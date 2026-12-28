import type { ChordLesson } from '@arpeglow/midi-core/course';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import { strumArrows, strumPattern } from '@arpeglow/midi-core/playAlong';
import { CourseSection } from './CourseSection';

function strum(l: ChordLesson): string {
  const { num, den } = parseChordSheet(l.sheet).meta.time ?? { num: 4, den: 4 };
  return strumArrows(strumPattern(l.strum, num, den));
}

/** 吉他、烏克麗麗的課程目錄：和弦課旁邊畫刷法。跟 CourseSection 分開，鋼琴曲庫才不用下載和弦譜的程式 */
export const ChordCourseSection = ({ instrument }: { instrument: 'guitar' | 'ukulele' }) => <CourseSection instrument={instrument} strum={strum} />;
