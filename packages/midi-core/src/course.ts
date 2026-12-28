/**
 * 入門課程：每種樂器一份由淺到深的內建曲目。純資料與查詢，不碰畫面。
 *
 * 內容規則：只放公有領域的曲子（傳統曲調，或作者過世超過 70 年），由本站自己編寫，不用別人的 MIDI 或譜；
 * 有歌詞的也只放公有領域的原文。每一課寫明曲子從哪裡來（source）。
 *
 * - 課程的 id 會出現在網址（?lesson=<id>）、進度（courseProgress.ts）與和弦跟彈的練習紀錄裡，不要改。
 * - 音符課程的內容也不要改：檔案的雜湊是練習成績的 key（course.test.ts 有釘住），改了舊成績就對不上。
 * - 給人看的文字（曲名、學什麼、來源、段落名稱）在 courseLessons.messages.*，可以翻譯、可以改。
 *   雜湊用的曲名是另一份（courseFileTitles.ts），換語言時檔案內容不變。
 */
import { GUITAR_COURSE } from './courseGuitar';
import { PIANO_COURSE } from './coursePiano';
import { UKULELE_COURSE } from './courseUkulele';

export type CourseInstrument = 'piano' | 'guitar' | 'ukulele';

interface LessonBase {
  id: string;
  instrument: CourseInstrument;
  /** 曲名。跟 teaches、source 一樣照目前的語言（courseText.ts）；MIDI 檔裡的曲名不是這個 */
  title: string;
  /** 這一課學什麼（一行） */
  teaches: string;
  /** 曲子從哪裡來 */
  source: string;
}

/** 照音符彈的課：鋼琴（/midi），吉他、烏克麗麗的 TAB 旋律（/tab）。寫法見 courseNotation.ts */
export interface NotesLesson extends LessonBase {
  kind: 'piano' | 'tab';
  bpm: number;
  /** 每小節幾個四分音符 */
  beatsPerBar: 3 | 4;
  /** 調號：升記號數，負的是降記號 */
  fifths: number;
  /** 調號以外、刻意用到的音名（例如 A 小調升高的 G#） */
  accidentals?: readonly string[];
  /** 鋼琴的右手；吉他、烏克麗麗的旋律 */
  right?: string;
  /** 鋼琴的左手 */
  left?: string;
}

/** 照和弦譜刷的課（/chords/play） */
export interface ChordLesson extends LessonBase {
  kind: 'chords';
  /** 用到的和弦，照出現的順序 */
  chords: readonly string[];
  /** 建議的刷法（playAlong.ts 的 strumPatterns 的 id） */
  strum: string;
  /** 和弦譜原文；段落名稱照目前的語言，和弦與歌詞每種語言都一樣 */
  sheet: string;
}

export type Lesson = NotesLesson | ChordLesson;

const COURSES: Record<CourseInstrument, readonly Lesson[]> = { piano: PIANO_COURSE, guitar: GUITAR_COURSE, ukulele: UKULELE_COURSE };

export const courseFor = (instrument: CourseInstrument): readonly Lesson[] => COURSES[instrument];

export function lessonById(id: string | null | undefined): Lesson | undefined {
  if (!id) return undefined;
  for (const list of Object.values(COURSES)) {
    const found = list.find((l) => l.id === id);
    if (found) return found;
  }
  return undefined;
}

/** 第幾課（從 1 開始） */
export const lessonNumber = (lesson: Lesson): number => courseFor(lesson.instrument).indexOf(lesson) + 1;

/** 照順序的下一課；最後一課沒有 */
export const lessonAfter = (lesson: Lesson): Lesson | undefined => courseFor(lesson.instrument)[lessonNumber(lesson)];
