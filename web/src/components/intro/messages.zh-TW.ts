/** 介紹頁的共用零件與示意圖。內文在 PianoIntro / StringIntro / Common.<語言>.tsx */
export default {
  toc: '本頁目錄',
  /** 掛在編出來的成績、判定旁邊的標籤 */
  sample: '示意',
  faq: '常見問題',
  clipFailed: <T,>(link: (text: string) => T) => ['示範影片暫時載入不到，可以到 ', link('GitHub'), ' 觀看。'],

  // ───── 示意圖給螢幕閱讀器的說明 ─────
  pianoStage: (right: readonly string[], left: readonly string[]) =>
    `鋼琴的練習畫面，示範曲〈歡樂頌〉：放大的大譜表停在第一組音，右手 ${right.join('、')}、左手 ${left.join('、')} 亮著圈，等你彈`,
  learnStrip: '學（等待）的示意：前面彈對的音變成綠色，譜停在下一個音等你彈',
  testStrip: '考（節奏）的示意：譜不停下來，彈過的音下面標著準、早、晚',
  /** two：循環第 2、3 小節，否則只有第 2 小節 */
  loopStrip: (two: boolean) => `循環的示意：在譜上拖過第 2${two ? '、3' : ''} 小節，那一段鋪上底色，兩頭有把手`,
  chordStageGuitar: (chord: string, next: string) =>
    `和弦跟彈的大字畫面，示範曲〈小星星〉：左邊是現在的和弦 ${chord} 和六弦按法，右邊淡藍底是下一個和弦 ${next}`,
  /** word、nextWord：示範曲的歌詞 */
  chordStageUkulele: (chord: string, word: string, next: string, nextWord: string) =>
    `和弦跟彈的大字畫面，示範曲〈小星星〉：現在要唱的「${word}」最大，旁邊是和弦 ${chord} 和四弦按法，下面淡藍底是下一句「${nextWord}」和 ${next}`,
  tabStage: {
    guitar: 'TAB 指彈的畫面，示範曲〈歡樂頌〉：六條弦橫過畫面，大字的格數往左滑向判定線，旁邊的小圓是手指，淡藍底是下一小節',
    ukulele: 'TAB 指彈的畫面，示範曲〈歡樂頌〉：四條弦橫過畫面，大字的格數往左滑向判定線，旁邊的小圓是手指，淡藍底是下一小節',
  },
  resultStage: (from: string, to: string) =>
    `示意的結果，不是真的成績：〈小星星〉每個和弦旁邊標著準、早、晚，${from} 換 ${to} 的地方用紅筆圈起來，寫著「練這裡」`,
  chordRow: (instrument: string, chords: readonly string[]) => `${instrument}的 ${chords.join('、')} 和弦`,
  shapeFull: '原本的按法',
  shapeEasy: '簡單的按法',

  // ───── 致謝與第三方元件 ─────
  thirdPartyName: '專案',
  thirdPartyUse: '用途',
  thirdPartyLicense: '授權',
  nameBy: (name: string, author: string) => `${name}（${author}）`,
  thirdParty: {
    basicPitch: '音檔轉 MIDI 的模型與推論',
    tensorflow: '在瀏覽器執行模型（WebGL / CPU）',
    react: '前端介面',
    vexflow: '五線譜與全譜排版',
    bravura: '示範譜的譜號、拍號與符頭的外框',
    toneMidi: '讀寫 MIDI 檔',
    alphaTab: 'TAB 指彈讀取 Guitar Pro 與 MusicXML 檔（只用匯入功能，未修改原始碼）',
    qrcode: '管理後台兩步驟驗證的 QR Code',
    fastify: '後端 API 伺服器',
    postgres: 'PostgreSQL 連線',
    salamander: '試聽用的鋼琴音色（已轉單聲道、裁短並重新壓縮）',
  },

  /** AI 服務的名稱。本身是中文的才寫在這裡，其他的用 aiProviders.ts 的 */
  aiNames: { bailian: '阿里雲百煉' },
};
