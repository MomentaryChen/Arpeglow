/**
 * 入門課程裡照音符彈的課 → 練習成績用的曲子識別碼（hashBytes(lessonSong(...).bytes)）。
 * 跟 demoSongKey.ts 一樣直接寫成常數：選歌畫面只要對識別碼，不用載入 MIDI 的程式。
 * course.test.ts 會檢查跟算出來的一樣；已經放出去的課不能改內容，所以這些也不會變。
 */
export const LESSON_SONG_KEYS: Readonly<Record<string, string>> = {
  'piano-hot-cross-buns': '14e1c4091d0c62fc8e0ab2867d612ff5',
  'piano-mary': 'bf3385ca866ed4e612a592cdb4c08552',
  'piano-lightly-row': '3be4638e62d172fb7eb862179eeb2ed0',
  'piano-frere-jacques': 'efbc8e24819c629d62a99012b05867c6',
  'piano-jingle-bells': 'b8df69c81ee34b6dd8aaf50484c1c04a',
  'piano-twinkle': 'ecabfd893c1e017f006d48af5b6d3656',
  'piano-london-bridge': '5bdce38e63e1e618b86075cc858de24b',
  'piano-au-clair': 'd0ef7994493aac6b2ae0eae26df4c11a',
  'piano-augustin': 'fc4c16db2bf054876157485b72246d9f',
  'piano-minuet-g': '405f25a226af6bbf54d601df33fffecf',
  'guitar-tab-frere-jacques': 'e78dcfba7f67dd65b2485adeacd45802',
  'guitar-tab-brahms-lullaby': '0e1de8eb5b516fbd1dff517f07fe1077',
  'guitar-tab-greensleeves': '558ed45ec4c98ba3b878b72580666934',
  'ukulele-tab-lightly-row': 'd1754226262eaec30fe54e5b87709fed',
  'ukulele-tab-auld-lang-syne': 'e9d35e0ee95e7d53b03850f4deeec8cb',
};
