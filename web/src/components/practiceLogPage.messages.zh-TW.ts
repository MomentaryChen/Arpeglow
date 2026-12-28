type Link<T> = (text: string) => T;

const minutes = (sec: number) => Math.floor(sec / 60);
const time = (sec: number) => (sec > 0 && sec < 60 ? '不到 1 分鐘' : `${minutes(sec)} 分鐘`);
const rate = (rhythm: boolean, pct: string) => `${rhythm ? '準時率' : '正確率'} ${pct}`;

/** /practice：今天練什麼、每日目標、進步曲線、各種成績表 */
export default {
  pageTitle: '練習紀錄 — Arpeglow',
  title: '練習紀錄',
  loadingPage: '載入中…',
  loading: '讀取中…',

  // ---------- 今天練了多久 ----------
  goalTitle: '今天練了多久',
  dailyGoal: '每天目標',
  goalOption: (min: number) => (min ? `${min} 分鐘` : '關閉'),
  /** 練了多久（秒），只寫到分鐘 */
  time,
  goalMet: '今天達標了',
  goalLeft: (goal: number, left: number) => `目標 ${goal} 分鐘，還差 ${left} 分鐘`,
  goalProgress: '今天的進度',
  streak: <T>(n: number, metToday: boolean, bold: (text: string) => T) => ['連續 ', bold(String(n)), ` 天達標${metToday ? '' : '，今天練完就再加一天'}`],
  streakNone: '達標的第一天會從這裡開始算連續天數',
  week: '最近 7 天',
  today: '今天',
  monthDay: (month: number, day: number) => `${month}/${day}`,
  /** 長條圖一天的提示。day：「今天」或日期 */
  daySummary: (day: string, sec: number, runs: number, met: boolean) =>
    `${day}：${sec > 0 ? time(sec) : '沒有練'}${runs ? `，練完 ${runs} 輪` : ''}${met ? '，達標' : ''}`,
  /** met：達標幾天；null 是目標關閉 */
  weekSummary: (days: number, sec: number, runs: number, met: number | null) =>
    `最近 7 天練了 ${days} 天，共 ${time(sec)}${runs > 0 ? `，練完 ${runs} 輪` : ''}${met !== null ? `，達標 ${met} 天` : ''}。`,
  timeHow: '時間怎麼算',
  timeHowPiano:
    '跟彈中、沒有暫停的時間；超過 30 秒沒彈的部分和試聽不算。用螢幕鍵盤試玩不計分，但時間照算。小練習的時間不算。只存在這台裝置的瀏覽器，登入也不會同步。',
  timeHowString:
    '和弦跟彈：「練習」播放的時間，沒開麥克風也算，「試聽」不算。TAB：跟彈中、沒有暫停的時間；超過 30 秒沒彈的部分和「只看不判定」不算。小練習的時間不算。只存在這台裝置的瀏覽器，登入也不會同步。',

  // ---------- 今天練什麼 ----------
  focusTitle: '今天練什麼',
  focusLoop: '循環練',
  focusGo: '去練',
  untitledSheet: '未命名的和弦譜',
  chordChanges: '換和弦',
  lastRate: (rhythm: boolean, pct: string) => `上次${rate(rhythm, pct)}`,
  chordChange: (from: string, to: string) => `${from} 換 ${to}`,
  /** sing：烏克麗麗以彈唱為主 */
  chordChangeWhy: (total: number, bad: number, sing: boolean) => `${total} 次裡有 ${bad} 次沒對上${sing ? '，慢慢唱這一句' : ''}`,
  wholeTab: 'TAB 整首',
  section: (n: number, tab: boolean) => `${tab ? 'TAB ' : ''}第 ${n} 段`,
  /** part：哪隻手或練法，可能是空的。鋼琴的兩種模式叫「學」「考」 */
  sectionWhy: (part: string, piano: boolean, rhythm: boolean, pct: string) =>
    `${part && `${part}・`}${piano ? (rhythm ? '考' : '學') : rhythm ? '節奏' : '等待'}，${rate(rhythm, pct)}`,
  focusMissing: <T>(link: Link<T>) => ['之前練得比較不熟的曲子已經不在這台裝置上了。', link('去練習'), '，挑一首現在有的。'],
  focusSteady: <T>(link: Link<T>) => ['最近練的都很穩，沒有特別弱的地方。挑一首新的，或把速度加快一級：', link('去練習'), '。'],
  focusNonePiano: <T>(link: Link<T>) => [
    '接上鋼琴（或用麥克風）',
    link('練一首曲子'),
    '，這裡就會列出你最不熟的段落，點一下直接循環那一段。螢幕鍵盤的試玩不計分，不會列在這裡。',
  ],
  focusNoneGuitar: <T>(chords: Link<T>, tab: Link<T>) => [
    chords('和弦跟彈'),
    '時打開麥克風，這裡就會列出你最常換不過去的和弦，點一下直接重複那幾小節。練 ',
    tab('TAB 指彈'),
    ' 也會列出分數低的段落。',
  ],
  focusNoneUkulele: <T>(chords: Link<T>, tab: Link<T>) => [
    chords('和弦跟彈'),
    '時打開麥克風，這裡就會列出你最常換不過去的和弦，點一下直接重複那幾小節。也可以練 ',
    tab('TAB 指彈'),
    '。',
  ],

  // ---------- 進步曲線 ----------
  curveTitle: '進步曲線',
  curvePick: '看哪一首',
  curveEmpty: '同一首練完兩次，這裡就會畫出進步的曲線。',
  curveFailed: '讀不到這首的紀錄，稍後再試。',
  curveNone: '這首還沒有可以畫的成績。',
  curveGroups: { pianoRhythm: '「考」（節奏模式）', pianoWait: '「學」（等待模式）', tabRhythm: 'TAB 節奏模式', tabWait: 'TAB 等待模式', chords: '和弦跟彈' },
  metrics: { onTime: '準時率', accuracy: '正確率' },
  /** part：哪隻手或練法 */
  curveSong: (title: string, part: string) => `${title}・${part}`,
  /** latest：更早的沒有畫出來 */
  curveSummary: (group: string, metric: string, n: number, latest: boolean) =>
    `${group}的${metric}，${latest ? `最近 ${n} 次` : `共 ${n} 次`}${n === 1 ? '；再練一次就看得到變化' : ''}`,
  curveLabel: (song: string, metric: string, from: string, to: string, n: number) => `${song}的${metric}：從 ${from} 到 ${to}，共 ${n} 次。左右鍵看每一次`,
  curveValue: (metric: string, pct: string) => `${metric} ${pct}`,
  // 曲線提示的第三行
  pointRhythm: (level: string, speed: string) => `判定${level}，速度 ${speed}`,
  pointHand: (hand: string, full: boolean) => `${hand}${full ? '' : '，片段'}`,
  pointPartial: '片段',
  pointTempo: (bpm: number) => `${bpm} BPM`,

  // ---------- 成績表 ----------
  noTitle: '（沒有曲名）',
  colSong: '曲子',
  colHand: '哪隻手',
  colMethod: '練法',
  colRuns: '練習次數',
  colFullRuns: '完整彈完',
  colBestOnTime: '最佳準時率',
  colBestAccuracy: '最佳正確率',
  colLatest: '最近一次',
  colLastPractised: '最後練習',
  colDate: '時間',
  colSpeed: '速度',
  colTimings: '準／早／晚',
  colMissed: '漏彈',
  colWrong: '錯音',
  colClean: '一次就彈對',
  colCorrectWrong: '彈對／錯音',
  colElapsed: '用時',
  /** 對應 colTimings、colCorrectWrong 的數字 */
  counts: (ns: number[]) => ns.join('／'),
  cleanSteps: (clean: number, steps: number) => `${clean} / ${steps} 組`,
  levels: { loose: '寬鬆', standard: '標準', strict: '嚴格' },
  /** TAB 的練法（midi-core 的 instrument.ts） */
  methods: { melody: '旋律', chords: '和弦', original: '照原譜' },
  rateWithLevel: (pct: string, level: string) => `${pct}（${level}）`,
  partialRate: (pct: string) => `${pct}（片段）`,
  onlyRecent: (n: number) => `只列最近 ${n} 次。`,

  // ---------- 鋼琴 ----------
  consentLead: <T>(link: Link<T>) => ['到 ', link('練習'), ' 開一首曲子，按「學（等待）」，練完會記下分數，這裡可以看每首曲子的進步。'],
  consentNote: <T>(synced: boolean, link: Link<T>) => [
    `${synced ? '分數存在伺服器上，歸到你的帳號，在你登入的其他裝置上也看得到。' : '分數存在伺服器上，不需要登入，只用這個瀏覽器的匿名 ID 區分。'}要記錄分數請先同意`,
    link('隱私權政策'),
    '。',
  ],
  consentAgree: '同意並開始記錄',
  keptInAccount: '紀錄存在你的帳號，只有你看得到，在你登入的其他裝置上也看得到；會一直保留，直到你刪除練習人或帳號。',
  keptAnonymous: <T>(link: Link<T>) => [
    '紀錄存在伺服器上，以這個瀏覽器的匿名 ID 區分，換瀏覽器或清除瀏覽器資料就看不到；最後一次練習後保留 365 天。 可以在',
    link('隱私權政策'),
    '頁面刪除。',
  ],
  addPlayer: '＋ 新增練習人',
  deletePlayer: '刪除這個練習人',
  deleteAsk: (name: string) => `刪除「${name}」和他的所有練習紀錄？刪除後無法復原。`,
  playerEmpty: <T>(name: string, link: Link<T>) => [`「${name}」還沒有「學」的紀錄。到 `, link('練習'), ' 開一首曲子，按「學（等待）」，練完會記在這裡。'],
  sameSong: '同一首曲子以檔案內容辨認：同一個 MIDI 檔或音檔，改了檔名也算同一首；檔案內容不同就算另一首。',
  rhythmEmpty: <T>(link: Link<T>) => ['還沒有節奏模式的成績。到 ', link('練習'), ' 開一首曲子，按「考（節奏）」，練完會記在這裡。'],
  rhythmNote: (synced: boolean) =>
    `${synced ? '私人同步到你的帳號，在你登入的其他裝置上也看得到；每台裝置各留最近 100 筆。' : '只存在這台裝置的瀏覽器，不會上傳；留最近 100 筆。'}不分練習人。準時率是準的組數 ÷ 判到的組數，跟「學」的正確率是不同的數字；括號裡是當時的判定寬嚴。`,

  // ---------- 吉他、烏克麗麗（name：樂器名稱） ----------
  stringLead: <T>(name: string, synced: boolean, bold: (text: string) => T) => [
    '這裡是',
    bold(name),
    `的紀錄，${
      synced ? '私人同步到你的帳號（只有你看得到），在你登入的其他裝置上也看得到。' : '只存在這台裝置的瀏覽器，不會上傳；清除瀏覽器資料就沒了。'
    }鋼琴的紀錄分開放，切換成鋼琴才看得到。`,
  ],
  tabRhythmTitle: 'TAB 跟彈（節奏模式）',
  tabRhythmEmpty: <T>(name: string, link: Link<T>) => [`還沒有${name}的節奏成績。到 `, link('TAB 指彈'), ' 開一首曲子，跟彈選「節奏」模式，練完會記在這裡。'],
  tabRhythmNote: (name: string, synced: boolean) =>
    `準時率是準的組數 ÷ 判到的組數；最佳成績括號裡是當時的判定寬嚴，寬嚴不同的成績不好直接比。 節奏成績每一把琴${
      synced ? '在每台裝置上' : ''
    }各留最近 100 筆（鋼琴練得多也不會擠掉${name}的），超過時這把琴最舊的先刪。`,
  tabWaitTitle: 'TAB 跟彈（等待模式）',
  tabWaitEmpty: <T>(name: string, link: Link<T>) => [`還沒有${name}的等待模式成績。到 `, link('TAB 指彈'), ' 開一首曲子，跟彈選「等待」模式，練完會記在這裡。'],
  tabWaitNote: (synced: boolean) =>
    `正確率是彈對的音 ÷ 彈的所有音；標「片段」的是從中間開始或沒練完整首的一輪。等待模式的成績每一把琴${
      synced ? '在每台裝置上' : ''
    }各留最近 100 筆，段落熟練度目前只有鋼琴有。`,
  chordTitle: '和弦跟彈',
  chordSummary: <T>(songs: number, sessions: number, when: string, bestPct: number | undefined, link: Link<T>) => [
    `${songs} 首、${sessions} 次練習，上次 ${when}${bestPct !== undefined ? `，換和弦最佳 ${bestPct}% 準` : ''}。每首的紀錄在 `,
    link('練習'),
    '。',
  ],
  /** loading：還在讀，不知道有沒有 */
  chordEmpty: <T>(name: string, loading: boolean, link: Link<T>) => [
    `${loading ? '讀取中…' : `還沒有${name}的和弦跟彈紀錄。`}到 `,
    link('練習'),
    ' 挑一首跟著刷，練完會記在那裡。',
  ],
};
