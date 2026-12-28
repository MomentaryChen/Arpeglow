/** 對照圖上每一種音的數量 */
export interface CompareCounts {
  expected: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  extra: number;
}

/** 練完的「看對照」與力度回饋、踏板標記 */
export default {
  pedalTitle: '琴上的延音踏板（CC64）',
  pedal: (down: boolean) => `踏板${down ? '踩著' : '放開'}`,

  show: '看對照',
  hide: '收起對照',
  // 圖例：後面是幾個音
  legend: {
    onTime: (n: number) => `準 ${n}`,
    early: (n: number) => `早了 ${n}`,
    late: (n: number) => `晚了 ${n}`,
    missed: (n: number) => `漏彈 ${n}`,
    hit: (n: number) => `彈對 ${n}`,
    extra: (n: number) => `多彈 ${n}`,
  },
  pedalCounts: (song: number, you: number) => `踏板：原曲 ${song} 段・你 ${you} 段`,
  /** dyn：下面有沒有力度；compared：力度有沒有跟原曲比 */
  hint: (rhythm: boolean, dyn: boolean, compared: boolean) =>
    `框是原曲、中間的實心條是你彈的（${rhythm ? '照每一組的判定上色' : '等待模式沒有早晚，彈對的都是綠色'}）。點一下就從那一組循環。${
      dyn ? `最下面是你的力度，越高越大聲：紫色右手、藍色左手${compared ? '，灰線是原曲' : ''}。` : ''
    }`,
  chartRhythm: (c: CompareCounts) =>
    `彈完對照：原曲 ${c.expected} 個音：準 ${c.onTime}、早了 ${c.early}、晚了 ${c.late}、漏彈 ${c.missed}；多彈 ${c.extra} 個`,
  chartWait: (c: CompareCounts) => `彈完對照：原曲 ${c.expected} 個音都彈對；多彈 ${c.extra} 個`,
  // canvas 左邊的窄欄：最寬 31px（10px 的字），英文四、五個字母
  rowSong: '原曲',
  rowYou: '你',
  rowDynamics: '力度',

  // 力度回饋
  dynamics: '力度',
  fixed: (velocity: number) =>
    `這台琴每個音送來的力度都是 ${velocity}，看來沒有回報彈得多用力，所以這裡沒有力度回饋。有些琴可以在琴上的觸鍵（Touch）設定打開。`,
  overall: '整體',
  overallVerdict: { louder: '比原曲大聲', softer: '比原曲小聲', same: '跟原曲差不多' },
  about: (level: number) => `大約 ${level}`,
  youAndSong: (you: number, song: number) => `你 ${you}，原曲 ${song}`,
  outOf: '最大是 127',
  evenness: { right: '右手平均度', left: '左手平均度' },
  evennessVerdict: { even: '很平均', fair: '還算平均', uneven: '忽大忽小' },
  spread: (n: number) => `前後的音大約差 ${n}`,
  balance: '兩手',
  balanceVerdict: { same: '差不多大聲', right: '右手比較大聲', left: '左手比較大聲' },
  /** diff、song：帶正負號，例如 +12；song 是 null 就沒有原曲可以比 */
  balanceDiff: (diff: string, song: string | null) => `右手比左手 ${diff}${song !== null ? `，原曲 ${song}` : ''}`,
  spots: (compared: boolean) => `${compared ? '強弱跟原曲不一樣' : '跟其他地方不一樣'}的小節（點一下就循環那裡）`,
  spot: (from: number, to: number, louder: boolean) => `${from === to ? `第 ${from} 小節` : `第 ${from}–${to} 小節`} ${louder ? '比較大聲' : '比較小聲'}`,
  /** guessed：力度是轉譜估的；evenness：有說平均度 */
  note: (compared: boolean, guessed: boolean, evenness: boolean) =>
    `${compared ? '' : guessed ? '轉譜的力度是估的，所以沒有跟原曲比。' : '這首 MIDI 檔沒有明顯的強弱，所以沒有跟原曲比。'}${
      evenness ? '刻意彈的重音也會算進平均度。' : ''
    }每台琴的觸鍵不同，數字只供參考，不影響成績。`,
};
