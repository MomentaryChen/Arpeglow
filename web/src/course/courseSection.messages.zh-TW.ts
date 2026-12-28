/** 入門課程的目錄（曲庫、練習頁）。每一課的曲名、學什麼、來源在 midi-core 的 courseLessons.messages */
export default {
  title: '入門課程',
  count: (done: number, total: number) => (done === total ? `${done} 課全部完成` : `完成 ${done}／${total} 課`),
  lead: {
    piano: '還沒有譜就從這裡開始：先右手、再左手，最後兩手一起。',
    guitar: '刷和弦和彈旋律各走一條，可以同時進行。',
    ukulele: '兩個和弦就能唱一首，每一課多學一點。會唱了再彈旋律。',
  },
  /** 吉他的兩欄標題 */
  strumming: '刷和弦',
  melodies: 'TAB 旋律',
  /** 烏克麗麗：彈唱的課之後的小標題 */
  melodiesNext: '再來彈旋律',
  /** 每一份清單給螢幕閱讀器的名稱 */
  lists: { piano: '鋼琴入門課程', strumming: '刷和弦的課', singing: '彈唱的課', melodies: 'TAB 旋律的課' },
  /** 這一課用哪隻手 */
  hands: { both: '兩手', right: '右手', left: '左手' },
  /** 每一課右邊的狀態，位置很窄 */
  state: { done: '完成', next: '接著練' },
  aboutTitle: '曲子從哪裡來、怎樣算完成',
  rules: (piano: boolean) =>
    `從頭到尾彈完一次就算完成一課：等待模式正確率 80%、節奏模式準時率 70%${
      piano
        ? '以上，兩手的曲子要兩手一起彈；螢幕鍵盤和電腦鍵盤是試玩，不算。'
        : '以上；和弦跟彈要開麥克風，換和弦六成準時。麥克風只聽得出刷弦的時間，聽不出和弦按得對不對。'
    }放慢速度也算。進度只記在這台裝置。`,
  sources: '都是公有領域的曲子，由本站編寫：',
  sourceOf: (title: string, source: string) => `${title}：${source}`,
};
