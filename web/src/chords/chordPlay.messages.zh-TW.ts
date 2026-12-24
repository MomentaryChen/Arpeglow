/** 和弦跟彈頁（ChordPlayPage、PlayDialog）。練習舞台在 bigStage.messages，聽我彈的設定在 listenPanel.messages */

/** 控制列上的麥克風狀態。位子很窄，要短 */
const micStates = {
  uncalibrated: '還沒校準',
  outOfTune: '音不準',
  hearing: '聽得到',
  listening: '聽著',
  starting: '開啟中',
  watchOnly: '只看不判定',
  off: '麥克風關著',
};
/** 重複第幾小節到第幾小節 */
const loopBars = (from: number, to: number) => `重複第 ${from === to ? from : `${from}–${to}`} 小節`;

export default {
  loading: '載入和弦譜…',
  /** title 是曲名；沒有曲名是空字串 */
  songPageTitle: (title: string) => `${title || '和弦譜'} — 和弦跟彈 — Arpeglow`,
  pageTitle: '和弦跟彈 — Arpeglow',
  untitled: '未命名的和弦譜',

  // 打不開譜
  unknownDemo: '找不到這首示範曲',
  unknownDemoBody: (id: string) => `網址裡的示範曲「${id}」不存在，可能是連結打錯了。`,
  lessonOffline: '這一課下載不了',
  lessonOfflineBody: '請檢查網路，再重新整理頁面。',
  sheetMissing: '找不到這份和弦譜',
  sheetMissingBody: '這台裝置上沒有這份和弦譜。和弦譜只存在當初貼上它的瀏覽器裡，可能已經刪掉，或是在別的裝置上。',
  storageUnavailable: '這個瀏覽器讀不到存下的和弦譜',
  storageUnavailableBody: '可能是無痕 / 隱私模式，或瀏覽器關掉了網站資料儲存。示範曲還是可以彈。',
  nothingChosen: '還沒選要彈哪一首',
  nothingChosenBody: '從和弦譜清單挑一首，或先彈示範曲〈小星星〉。',
  toSheets: '回和弦譜清單',
  playDemo: '彈示範曲〈小星星〉',
  noChords: '這份和弦譜裡沒有可以跟彈的和弦',
  noChordsHelp: <T>(code: (text: string) => T) => ['和弦要寫在方括號裡，例如 ', code('[C]一閃一閃[F]亮晶晶'), '，或寫成小節 ', code('| C | F G |'), '。'],

  // 紙上的標題
  back: '← 和弦譜',
  changeSong: '換一首',
  lesson: '入門課程',
  demo: '示範曲',
  /** 調，例如「C 調」。也用在移調的格子裡，要短 */
  keyOf: (key: string) => `${key} 調`,
  meter: (beats: number, unit: number) => `${beats}/${unit} 拍`,
  /** shapeKey：夾了以後按哪個調的和弦；沒有寫調的譜是 null */
  capoAt: (fret: number, shapeKey: string | null) => `移調夾第 ${fret} 格${shapeKey ? `（按 ${shapeKey} 調）` : ''}`,
  edit: '編輯',
  editSheet: '編輯和弦譜',
  editThisSheet: '編輯這份和弦譜',
  sheet: '和弦譜',
  chordsUsed: '這首用到的和弦',
  noShape: '沒有按法圖',
  /** more：後面還有，沒有全部列出來 */
  invalidChords: (chords: string, more: boolean) => `有看不懂的和弦：${chords}${more ? ' 等' : ''}。照原樣顯示在譜上，跟彈時跳過。`,
  listenNote: <T>(strong: (text: string) => T) => [strong('試聽中'), '：只會彈出和弦伴奏，沒有旋律'],

  // 目前的狀態（紙上的一行，也報讀）
  finishedNext: '彈完了！再來一次，或換一首。',
  finished: '彈完了',
  runNotes: {
    unheard: '這一輪沒有聽到你刷弦，所以沒有判定。靠近麥克風一點再試一次。',
    uncalibrated: '還沒校準延遲，所以這一輪沒有判定。',
  },
  countIn: (left: number) => `預備…${left}`,
  statusListening: '試聽中',
  statusPlaying: '播放中',
  paused: '已暫停',
  pressToListen: '按開始（或空白鍵）試聽。',
  pressToPlay: '按開始（或空白鍵），先數預備拍再彈；只想聽聽看就按「試聽」。',
  pressToLoop: (from: number, to: number) => `按開始就只${loopBars(from, to)}。`,

  // 控制列
  modeGroup: '練習或試聽',
  practise: '練習',
  listen: '試聽',
  tempo: '速度',
  slower: '慢一點',
  faster: '快一點',
  settings: '設定',
  /** 這三個是主要按鈕，手機上跟速度、設定排在同一排，要短 */
  startListening: '開始試聽',
  startPractising: '開始練習',
  resumePractising: '繼續練習',
  barNo: (bar: number) => `第 ${bar} 小節`,
  loopBars,
  cancelLoop: (from: number, to: number) => `取消${loopBars(from, to)}`,
  fromTop: '從頭開始',
  toLoopStart: '回到這段開頭',
  loopLine: '重複這一行',
  again: '再練一次',
  practiseSlower: '放慢再練',
  /** 「放慢再練」後面的速度，窄的時候不顯示 */
  slowerTempo: (bpm: number) => `（${bpm} BPM）`,
  practiseSlowerLabel: (bpm: number) => `放慢再練（${bpm} BPM）`,
  backToSheet: '回到譜',

  // 練習畫面
  stage: '練習畫面',
  leave: '離開',
  leaveTitle: '離開練習（Esc）',
  play: '播放',
  pause: '暫停',
  micStates,
  micLabel: (state: keyof typeof micStates) => `麥克風：${micStates[state]}`,
  position: '位置',
  barOf: (bar: number, bars: number) => `第 ${bar} 小節，共 ${bars}`,
  barOfSpoken: (bar: number, bars: number) => `第 ${bar} 小節，共 ${bars} 小節`,
  viewGroup: '畫面',
  /** key 是 stageView.ts 的 StageView */
  views: { big: '大字', full: '整頁譜' },

  // 結果
  result: '這一輪的結果',
  /** 從 from 換到 to 沒對上最多次。guitar：吉他，不是的話是烏克麗麗 */
  weakChange: (w: { from: string; to: string; total: number; bad: number; early: number; late: number; missed: number }, guitar: boolean) =>
    `${w.from} 換 ${w.to}，${w.total} 次裡有 ${w.bad} 次沒對上（${[w.early && `早 ${w.early}`, w.late && `晚 ${w.late}`, w.missed && `漏掉 ${w.missed}`].filter(Boolean).join('、')}）。${guitar ? '單獨練這個轉換。' : '慢慢唱這一句，再練一次。'}`,
  allOnTime: '每個和弦都準時換到了。',
  changesOnTime: '換和弦都對上了，只有同一個和弦再刷的時候差一點。',
  stoppedAt: (bar: number) => `這一輪停在第 ${bar} 小節。`,
  loopChange: (from: string, to: string) => `只練 ${from}→${to}`,

  // 設定
  micDialog: '麥克風與判定',
  close: '關閉',
  fullScreen: '滿版',
  strum: '刷法',
  /** 選單的一項：刷法的名稱與箭頭 */
  strumOption: (name: string, arrows: string) => `${name}\u3000${arrows}`,
  countInToggle: (beats: number) => `預備拍（${beats} 拍）`,
  countInListening: '試聽不數預備拍',
  metronome: '節拍器聲音',
  chordSound: '和弦聲',
  chordSoundListening: '試聽時一定開著',
  chordSoundMuted: '聽你彈的時候先關掉（沒戴耳機）',
  chordSoundHint: '照刷法刷出目前的和弦',
  simplify: '簡化和弦',
  simplifyHint: '只彈三和弦、用簡單按法',
  transpose: '移調',
  semitoneDown: '降半音',
  semitoneUp: '升半音',
  capo: '移調夾',
  /** 選單的一項。best：最好彈的那一格；good：也好彈 */
  capoOption: (fret: number, shapeKey: string | null, advice: 'best' | 'good' | null) =>
    `${fret === 0 ? '不夾' : `第 ${fret} 格`}${shapeKey ? `・按 ${shapeKey} 調` : ''}${advice === 'best' ? '（最好彈）' : advice ? '（建議）' : ''}`,
  sectionBeats: '這一段每個和弦',
  byBarLines: '照小節線',
  beatsSaveFailed: '沒辦法存回我的和弦譜，這次練習仍然照新的拍數。',
  byBarLinesHint: '這一段是用小節線寫的，拍數照小節線',
  sectionBeatsHint: '改的是現在這一段（用空行或段落標題分段），點譜上的一行可以換段',
  lineBeats: '這一行各別的和弦',
  chordBeatsLabel: (n: number, chord: string) => `第 ${n} 個和弦 ${chord} 幾拍`,
  lineBeatsHint: (half: number) => `同一行有的和弦比較短時改這裡，例如兩個和弦合成一小節就各選 ${half} 拍`,
  diagrams: '和弦圖',
};
