/* eslint-disable arpeglow/han-text -- 檔案的內容，不是介面文字：翻譯或改字都會改變雜湊 */
/**
 * 音符課程寫進 MIDI 檔標頭的曲名。畫面上顯示的曲名在 courseLessons.messages.*，跟這裡無關。
 * 不要改：檔案的雜湊是練習成績的 key（courseSongKeys.ts），改一個字舊成績就對不上。每種語言都用同一份。
 */
export const LESSON_FILE_TITLES: Readonly<Record<string, string>> = {
  'piano-hot-cross-buns': '熱十字麵包 Hot Cross Buns',
  'piano-mary': '瑪莉有隻小綿羊 Mary Had a Little Lamb',
  'piano-lightly-row': '小蜜蜂 Lightly Row',
  'piano-frere-jacques': '兩隻老虎 Frère Jacques',
  'piano-jingle-bells': '聖誕鈴聲 Jingle Bells（副歌）',
  'piano-twinkle': '小星星 Twinkle Twinkle Little Star',
  'piano-london-bridge': '倫敦鐵橋 London Bridge',
  'piano-au-clair': '在月光下 Au clair de la lune',
  'piano-augustin': '當我們同在一起 O du lieber Augustin',
  'piano-minuet-g': 'G 大調小步舞曲 Minuet in G（前半）',
  'guitar-tab-frere-jacques': '兩隻老虎 Frère Jacques',
  'guitar-tab-brahms-lullaby': '布拉姆斯搖籃曲 Wiegenlied',
  'guitar-tab-greensleeves': '綠袖子 Greensleeves',
  'ukulele-tab-lightly-row': '小蜜蜂 Lightly Row',
  'ukulele-tab-auld-lang-syne': '友誼萬歲 Auld Lang Syne',
};
