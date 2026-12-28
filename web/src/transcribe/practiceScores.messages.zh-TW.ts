/** 練習人選單、練完存分數、一首曲子的歷史與趨勢圖 */
export default {
  // 練習人
  player: '練習人',
  addPlayer: '＋ 新增練習人…',
  rename: '改暱稱',
  renameTitle: '設定這個練習人的暱稱',
  nickname: '練習人暱稱',
  nicknamePlaceholder: '暱稱（可留空，勿填真實姓名）',
  add: '新增',
  save: '儲存',
  cancel: '取消',

  // 存分數
  consentAsk: <T>(link: (text: string) => T) => ['想記錄每次的分數、看進步嗎？分數會存在伺服器上（不需要登入），請先同意', link('隱私權政策'), '。'],
  consentAgree: '同意並記錄',
  nothingPlayed: '這次沒有彈到任何一組，不記錄。',
  preparing: '準備記錄…',
  saving: '記錄中…',
  /** partial：只彈了一段，note 把後面的說明變成比較淡的字 */
  saved: <T>(name: string, partial: boolean, note: (text: string) => T) =>
    partial ? [`已記錄到「${name}」`, note('（只彈了一段，不列入最佳成績與趨勢）')] : [`已記錄到「${name}」`],
  saveFailed: (reason: string) => `記錄失敗：${reason}`,
  retry: '重試',
  allHistory: '所有練習紀錄 →',

  // 一首曲子的歷史
  loadFailed: (reason: string) => `讀取紀錄失敗：${reason}`,
  loading: '讀取紀錄…',
  empty: '還沒有紀錄。',
  handGroup: '看哪隻手的紀錄',
  /** 三個選項排成一列，手機上也要放得下：英文只寫 Both、Right、Left */
  hands: { both: '雙手', right: '右手', left: '左手' },
  /** 接在「右手」後面的次數 */
  handCount: (n: number) => `（${n}）`,
  handEmpty: { both: '雙手還沒有紀錄。', right: '右手還沒有紀錄。', left: '左手還沒有紀錄。' },
  bestAccuracy: '最佳正確率',
  fastest: '最快彈完',
  fullRuns: '完整彈完',
  runs: '練習次數',
  times: (n: number) => `${n} 次`,
  accuracy: '正確率',
  timeTrend: '用時（越低越快）',
  trendHint: '從頭到尾完整彈完兩次以上，就會畫出正確率與用時的進步趨勢。',
  recentCaption: (n: number) => `最近 ${n} 次練習`,
  date: '時間',
  clean: '一次彈對',
  wrong: '錯音',
  elapsed: '用時',
  range: '範圍',
  best: '最佳成績',
  wholeSong: '整首',
  steps: (from: number, to: number) => `第 ${from}–${to} 組`,
  missedNotes: '常錯的音',

  // 趨勢圖
  trendLabel: (title: string, from: string, to: string, n: number) => `${title}：從 ${from} 到 ${to}，共 ${n} 次`,
  /** 橫軸兩端與提示：要短 */
  runNumber: (n: number) => `第 ${n} 次`,
  runDetail: (date: string, accuracy: string, elapsed: string) => `${date} · 正確率 ${accuracy} · 用時 ${elapsed}`,
};
