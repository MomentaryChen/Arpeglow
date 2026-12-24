/** 小練習的清單，與每個練習共用的外框、結果 */
const BEST = { best: '最佳', screen: '試玩最佳', slow: '慢速最佳', fast: '快速最佳' };
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;

export default {
  title: '小練習',
  loading: '載入練習…',
  /** 樂器 → 練習 → 等級。levels 的 key 是 midi-core noteDrill.ts、tapDrill.ts、fretDrill.ts 的等級 id */
  instruments: {
    piano: {
      lead: '不用先找曲子，坐下來兩分鐘就能練一個。',
      notes: {
        title: '認音',
        lead: '譜上出現一個音，在琴上按出來。看錯的音會多出現幾次。',
        levels: {
          treble: { label: '高音譜，中央 C 附近', detail: 'C4 到 C5 的白鍵' },
          bass: { label: '低音譜', detail: 'C3 到 C4 的白鍵' },
          both: { label: '高音譜＋低音譜', detail: '兩行譜裡的所有白鍵' },
          ledger: { label: '加線', detail: '譜表上面、下面加線的音' },
          accidentals: { label: '升降記號', detail: '黑鍵與容易看錯的白鍵' },
        },
      },
      tap: {
        title: '打拍子',
        lead: '看著音符與休止符，跟節拍器把節奏拍出來。',
        levels: {
          quarters: { label: '四分音符', detail: '四分與二分音符' },
          eighths: { label: '八分音符', detail: '一拍兩下' },
          rests: { label: '休止符', detail: '四分與八分休止' },
          syncopation: { label: '切分與附點', detail: '重音落在反拍' },
          sixteenths: { label: '十六分音符', detail: '一拍四下' },
        },
      },
    },
    guitar: {
      lead: '還沒決定彈哪首，也能先練兩分鐘的右手和指板。',
      tap: {
        title: '刷弦拍子',
        lead: '看著上下刷的箭頭，跟節拍器把刷法拍穩，再拿起吉他刷。',
        levels: {
          quarters: { label: '每拍下刷', detail: '跟著拍子往下刷，有時讓和弦多響一拍' },
          eighths: { label: '上下刷', detail: '反拍往上刷' },
          rests: { label: '空一拍', detail: '有一拍不刷，手照樣擺' },
          syncopation: { label: '民謠刷法', detail: '第 3 拍往下空刷，只有往上刷到弦' },
          sixteenths: { label: '十六分刷法', detail: '一拍上下兩次' },
        },
      },
      frets: {
        title: '指板找音',
        lead: '說出哪根弦、哪個音，在指板上按出那一格。',
        levels: {
          roots: { label: '6、5 弦的根音', detail: '封閉和弦的根音，0 到 5 格' },
          open: { label: '開放把位', detail: '六根弦，0 到 4 格' },
          middle: { label: '第 5 到 9 格', detail: '六根弦的中段把位' },
          accidentals: { label: '升降音', detail: '六根弦，0 到 5 格，加上升降記號' },
        },
      },
    },
    ukulele: {
      lead: '唱歌之前，先用兩分鐘把刷法練順。',
      tap: {
        title: '刷法拍子',
        lead: '下、上、切音：跟著節拍器拍出刷法，手穩了就能邊彈邊唱。',
        levels: {
          quarters: { label: '每拍下刷', detail: '用食指跟著拍子往下刷' },
          eighths: { label: '上下刷', detail: '反拍往上刷' },
          syncopation: { label: '島嶼刷法', detail: '下、下上、上下上：邊彈邊唱最常用' },
          chuck: { label: '切音', detail: '第 2、4 拍用手掌悶住弦，刷出「嚓」' },
          rests: { label: '空一拍', detail: '有一拍不刷，留給歌聲' },
          sixteenths: { label: '十六分刷法', detail: '慢歌裡一拍上下兩次' },
        },
      },
      frets: {
        title: '四根弦找音',
        lead: '想自己找旋律？先記住每根弦上的音在哪一格。',
        levels: {
          melody: { label: '1、2 弦的旋律音', detail: '彈旋律最常用，0 到 5 格' },
          all: { label: '四根弦', detail: '0 到 5 格' },
          accidentals: { label: '升降音', detail: '四根弦，0 到 5 格，加上升降記號' },
        },
      },
    },
  },

  /** 清單右邊的最佳成績。screen：螢幕鍵盤；slow、fast：調過速度 */
  best: (kind: 'best' | 'screen' | 'slow' | 'fast', score: number, avgMs?: number) =>
    `${BEST[kind]} ${score} 分${avgMs !== undefined ? `・${seconds(avgMs)}` : ''}`,
  notYet: '還沒練過',
  footnote: '成績只存在這台裝置的瀏覽器。小練習不會打開麥克風。',

  back: '← 小練習',
  progress: (n: number, total: number) => `第 ${n} / ${total} 題`,
  start: '開始',
  seconds,

  /** 接在大字的分數後面 */
  points: (_score: number) => '分',
  firstTime: '第一次練這一級，記下來了',
  newBest: (previous: number) => `新的最佳成績！之前是 ${previous} 分`,
  stillBest: (previous: number) => `最佳 ${previous} 分`,
  correct: '答對',
  average: '平均',
  nextLevel: (label: string) => `下一級：${label}`,
  again: '再練一次',
  another: '換一個練習',
};
