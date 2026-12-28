/**
 * 曲名要不要翻譯，在顯示的時候決定：使用者取的名字照原樣，沒取名字的和弦譜、內建示範曲用目前的語言。
 * 存檔與練習紀錄裡的名字是存的當下那個語言，換了語言也要認得出來（舊紀錄不用改）。
 */
import { DEMO_SONG_KEY } from './demoSongKey';
import { demoTitle } from './demoSong.messages';
import { getMessages } from './i18n';
import { sheetTextMessages } from './sheetText.messages';

/**
 * 沒取名字時存下來的標題 → 顯示用的 key。這些是使用者資料裡的字，不能跟著文字目錄改；
 * 加一種語言時，把它的 untitled 也加進來（songTitles.test.ts 會檢查）
 */
const SAVED_UNTITLED: Readonly<Record<string, 'untitled' | 'untitledSheet'>> = {
  未命名和弦譜: 'untitled',
  未命名的和弦譜: 'untitledSheet',
  'Untitled chord sheet': 'untitledSheet',
};

/** 和弦譜顯示的名字（目前的語言）。title 是存檔、練習紀錄裡的，空的也可以 */
export function sheetName(title: string | null | undefined): string {
  if (!title) return getMessages(sheetTextMessages).untitledSheet;
  return Object.hasOwn(SAVED_UNTITLED, title) ? getMessages(sheetTextMessages)[SAVED_UNTITLED[title]] : title;
}

/** 練習成績裡的曲名：示範曲用目前的語言，其他照存下來的 */
export const scoreTitle = <T extends string | null | undefined>(songKey: string, title: T): T | string => (songKey === DEMO_SONG_KEY ? demoTitle() : title);
