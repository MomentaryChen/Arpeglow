/** 鋼琴曲庫（/midi 第一個畫面）的字。共用的在 components/songShelf/shelfText.ts */
import type { NotesLesson } from '@arpeglow/midi-core/course';

export const libraryText = {
  title: '練習',
  openMidi: '開 MIDI 檔',
  devices: '接琴與錄音',
  recording: '錄音中',
  find: '找曲子',
  drop: '放開就開啟這個 MIDI 檔',
  notes: (n: number) => `${n.toLocaleString()} 個音符`,
  hands: (l: Pick<NotesLesson, 'right' | 'left'>) => (l.right && l.left ? '兩手' : l.right ? '右手' : '左手'),
  removeSong: (name: string) => `刪除 ${name}`,
  notSaved: '還沒存進我的曲子',

  demoText: '內建的曲子，右手旋律加左手伴奏。不用接琴也能先看譜、聽一次。',
  reading: '正在讀取我的曲子…',
  unavailable: '這個瀏覽器現在不能存曲子（可能是無痕視窗，或擋住了網站資料）。還是可以開 MIDI 檔來練，只是下次要再選一次檔案。',
  noSongs: '這裡還沒有曲子。開過的 MIDI 檔和錄音會留在這裡，下次點一下就能練。',
  full: (max: number) => `已經存滿 ${max} 首，新開的曲子存不進來。刪掉一些不練的，再開一次就會存。`,

  more: '更多',
  backup: '備份檔存在你的裝置上，不會上傳。換瀏覽器或清除資料之前先匯出，之後再匯入就找得回來。',
  synced: '曲子在你的瀏覽器裡讀取，私人同步到你的帳號，只有你看得到。',
  local: '曲子只在這個瀏覽器裡讀取與儲存，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。',
  maxSize: (mb: number) => `MIDI 檔最大 ${mb} MB。想把錄音轉成 MIDI，用`,
  transcribe: '音檔轉 MIDI',
  credit: '。鋼琴音色：Salamander Grand Piano（Alexander Holm，CC BY 3.0）。',
};
