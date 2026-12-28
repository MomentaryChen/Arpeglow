import type { LoopRange } from './pianoControls';

/** 例如「第 3–4 小節」：放進下面的句子裡 */
const loopText = (l: LoopRange) => ('time' in l ? l.time : l.from === l.to ? `第 ${l.from} 小節` : `第 ${l.from}–${l.to} 小節`);

/** 試聽與練習的舞台（MidiPreview.tsx）：鋼琴練習頁、轉譜頁、TAB 指彈頁共用 */
export default {
  /** key 是 View */
  views: { fall: '瀑布', staff: '五線譜', roll: '卷簾' },
  viewsLabel: '顯示方式（可以多選）',
  /** 練習的整頁畫面看什麼。key 是 transportPrefs.ts 的 PracticeView */
  practiceViews: { staff: '五線譜', fall: '瀑布', both: '兩個都要' },
  tabLane: 'TAB 捲軸',
  tabLaneHint: '音符沿著弦往左走，數字是第幾品',
  /** 播放用哪個音色。key 是 OutMode */
  outModes: { external: '接上的琴', internal: '內建鋼琴音色', both: '兩個一起' },
  output: '播放音色',
  /** 音名開關：按鈕上的字與給螢幕閱讀器的名字。key 是 transportPrefs.ts 的 NoteNames */
  noteNameOptions: {
    off: { text: '關', label: '不標音名' },
    letter: { text: 'C D E', label: '字母（C D E）' },
    solfege: { text: 'Do Re Mi', label: '唱名（Do Re Mi）' },
  },
  noteNames: '音名',
  noteNamesHint: '在琴鍵和瀑布的音符上標音名。移調後標的是實際要按的鍵；黑鍵的升降記號跟著曲子的調',
  fingers: '指法',
  fingersHint: '在瀑布、五線譜的音符上和「等你彈」的提示裡標手指：1 姆指、2 食指、3 中指、4 無名指、5 小指。這是程式推算的建議指法，左右手照樂譜分，移調後跟著重算',

  play: '播放',
  pause: '暫停',
  position: '播放位置',
  volume: '音量',
  pianoLoading: '鋼琴音色載入中，先用簡易音色…',
  pianoFailed: '鋼琴音色載入失敗，改用簡易音色',
  content: '播放內容',
  contentResult: '轉譜結果',
  contentOriginal: '原音',
  contentHint: '兩個都勾可以疊在一起比對',
  noOriginalAtSpeed: '變速不播原音',

  loop: '循環',
  /** mark 是 A 或 B */
  setMark: (mark: string) => `設 ${mark}`,
  clearLoop: '清除',
  practice: '練習',
  metronome: '節拍器',
  countIn: '預備拍',
  countInHint: '開始跟彈前先響一個小節',
  counting: '預備拍…',
  cancelCountIn: '取消預備拍',
  cancelCountInHint: '取消這次預備拍',
  transpose: '移調',
  transposeHint: '只改音高，調號維持原樣',
  transposed: '只改音高',
  semitoneDown: '降一個半音',
  semitoneUp: '升一個半音',

  speed: '速度',
  speedLabel: '播放速度',
  slower: '放慢',
  faster: '加快',
  speedingUp: '自動加速中',
  zoom: '畫面',
  zoomLabel: '譜面大小',
  zoomOut: '縮小',
  zoomIn: '放大',
  zoomNormal: '原大',
  sizeHint: '速度只改快慢，音高不變。畫面放大譜面和鍵盤',
  fullscreen: '滿版',
  exitFullscreen: '離開滿版',

  fallSpeed: '瀑布',
  fallSpeedLabel: '瀑布落下速度',
  fallSpeedHint: '瀑布在畫面上走的速度：越快音符間距越開、看得越細，越慢一次看得越遠。只改畫面，不改播放快慢（播放快慢請用「速度」）',
  laneSpeed: '捲軸',
  laneSpeedLabel: 'TAB 捲軸移動速度',
  laneSpeedHint: 'TAB 捲軸在畫面上走的速度：越快音符間距越開、看得越細，越慢一次看得越遠。只改畫面，不改播放快慢（播放快慢請用「速度」）',
  fallSlower: '走慢一點，看得更遠',
  fallFaster: '走快一點，看得更細',
  simpleFx: '簡潔特效',
  /** 接在「簡潔特效」後面的小字 */
  simpleFxAuto: '（自動）',
  simpleFxHint: '瀑布不放火花、閃光，音符不畫柔光。手機比較順、比較省電',
  simpleFxAutoHint: '這台裝置畫瀑布太吃力，已自動改用簡潔特效（不放火花、不畫柔光）。取消勾選可換回完整特效',

  playAlong: '跟彈練習',
  playAlongPianoHint: '播放會停在下一組音，等你在琴上（或用滑鼠點下方鍵盤）彈對才繼續',
  playAlongStringHint: '播放會停在下一組，等你在指板上彈對才繼續。',
  playAlongOptions: '跟彈練習選項',
  pausePractice: '暫停練習',
  resumePractice: '繼續練習',
  settings: '練習設定',
  settingsHint: '速度、循環、手、顯示方式…其他設定都收在這裡',
  close: '關閉',

  fullScore: '全譜',
  staffLoading: '載入五線譜…',
  scoreLoading: '載入樂譜…',
  /** 吉他、烏克麗麗的全譜標題；title 是曲名，沒有時是 null */
  scoreTitle: (title: string | null, instrument: string, method: string) => `${title ?? '樂譜'}（${instrument}${method}）`,
  /** 練哪一手、哪一種練法。key 是 midi-core instrument.ts 的 PracticeMethod */
  methods: { both: '雙手', right: '右手', left: '左手', melody: '旋律', chords: '和弦', original: '照原譜' },

  /** 專注版面（轉譜頁的整頁練習） */
  focus: '專注練習',
  focusHint: '滿版顯示：譜放大，鍵盤縮成一條，其他設定收進「練習設定」',
  leaveFocus: '離開專注版面',
  focusFixedView: '專注版面固定顯示五線譜、不顯示卷簾；按「離開專注版面」可以換',
  focusFallView: '專注版面要不要顯示瀑布，下次練習照這次的選擇',
  focusNote: '專注版面固定顯示五線譜，瀑布可以在上面開關（下次照這次的選擇）；卷簾與五線譜自己的速度、縮放，請按「離開專注版面」。',
  focusMode: (rhythm: boolean, hand: 'both' | 'right' | 'left') =>
    `${rhythm ? '節奏模式' : '等待模式'} · ${{ both: '雙手', right: '右手', left: '左手' }[hand]}`,

  /** 整頁練習上面那一列。一組是同時要彈的音 */
  progress: <T>(bold: (text: string) => T, n: number, total: number) => [bold(String(n)), ` / ${total} 組`],
  barOf: (n: number, total: number) => `第 ${n} / ${total} 小節`,
  /** 曲名下面一行：模式、手、速度（例如「原速」）、循環哪裡 */
  runSummary: (rhythm: boolean, hand: 'both' | 'right' | 'left', speed: string, loop: LoopRange | null) =>
    `${rhythm ? '考（節奏）' : '學（等待）'}，${{ both: '雙手', right: '右手', left: '左手' }[hand]}，${speed}${loop ? `，循環${loopText(loop)}` : ''}`,
  infoWithLoop: (info: string, loop: LoopRange) => `${info}，開始後會循環${loopText(loop)}`,
  trial: '試玩',
  trialLabel: '試玩，不計分',
  toSong: '回歌曲頁',
  toSongHint: '回歌曲頁（Esc）',
  changeSong: '換一首',

  /** 吉他、烏克麗麗的 TAB 指彈頁 */
  showFretboard: '顯示指板',
  fretboardOpen: '指板：格子可以直接點',
  fretboardFolded: '指板已收起：沒有麥克風或琴時，打開指板就能點格子彈',
  hardPlaces: (n: number) => `${n} 處不好按`,
  editPlaces: '改指法',
  fingeringFromFile: '弦、品和手指照檔案',
  placesFromFile: '弦與品照檔案，手指由程式推算',
  fingeringTransposed: '已移調，指法由程式推算',
  fingeringComputed: '指法由程式推算',
  unplaced: (n: number, instrument: string) => `有 ${n} 個音跟同時的音在${instrument}上一起按不下去，TAB 上用 ✕ 標出（照樣要彈，可以分開按）。`,
  moreSettings: '更多設定',
  lessSettings: '收起設定',
  restart: '重新開始',
  end: '結束練習',
  endHint: '結束練習（Esc）',
  startMode: (rhythm: boolean) => `開始練習（${rhythm ? '節奏' : '等待'}）`,
  startRhythmHint: '照速度往下走，用麥克風聽你彈，判早、準、晚',
  startWaitHint: '停在下一組，等你彈對才往下（麥克風聽，或點指板）',
  rhythmNote: '不停下來，照拍子往下走，用麥克風判早、準、晚',
  waitNote: '停在下一組，等你彈對才往下；沒有麥克風也能點指板',
  loopNote: <T>(from: string, to: string, link: (text: string) => T) => [`開始後會循環 ${from}–${to}。`, link('改練整首')],
  rhythmNeedsMic: <T>(link: (text: string) => T) => ['節奏模式要用麥克風聽你彈，現在是只看不判定。', link('開麥克風'), '，或改用「等待」模式（點指板也能彈）。'],
  paused: '已暫停',
};
