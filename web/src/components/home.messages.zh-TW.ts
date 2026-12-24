export default {
  title: <T>(em: (text: string) => T) => ['打開琴，', em('跟著彈')],
  lead: '看著五線譜或瀑布音符，用螢幕鍵盤、電腦鍵盤、麥克風或 MIDI 琴跟著彈。沒有檔案，就從這一頁開始。',
  song: '歡樂頌',
  demo: '示範曲',
  /** 大譜表的圖（讀螢幕軟體用） */
  score: '示範曲〈歡樂頌〉的大譜表：右手旋律、左手和弦，附指法',

  find: '找曲子',
  findBy: '用歌名找 MIDI',
  transcribe: '音檔轉 MIDI',
  intro: '功能介紹',

  start: '開始練習',
  history: '練習紀錄',
  drills: '小練習',
  own: '自己的曲子也能練：',
  ownLink: '把音檔轉成 MIDI',

  noteFollow: '跟著彈',
  noteFollowText: '彈對彈錯直接標在譜上，並記下每次的正確率，練完在練習紀錄看進步。',
  noteFind: 'yt2MIDI 找曲子',
  noteFindText: '只做搜尋與導連，不儲存任何檔案，並提示每首的授權資訊。',
  noteTranscribeText: '上傳你有權使用的音檔，或錄下 YouTube 影片的聲音（Beta），在瀏覽器裡用 AI 轉成 MIDI。聲音不會上傳到伺服器。',
  more: '看完整功能介紹與操作說明 →',
};
