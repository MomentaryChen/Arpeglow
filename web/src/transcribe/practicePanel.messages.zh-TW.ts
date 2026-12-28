import type { LoopRange, StagePlace } from './pianoControls';

const LEVELS = { loose: '寬鬆', standard: '標準', strict: '嚴格' };
const VERDICTS = { onTime: '準', early: '早了', late: '晚了', missed: '漏彈' };
/** key 是 midi-core instrument.ts 的 PracticeMethod */
const METHODS = {
  both: { label: '雙手', hint: '左右手都要彈' },
  right: { label: '右手', hint: '只彈高音那一手' },
  left: { label: '左手', hint: '只彈低音那一手' },
  melody: { label: '旋律', hint: '每個時間點只彈最高的那個音' },
  chords: { label: '和弦', hint: '收成這把琴一個把位按得下去的音' },
  original: { label: '照原譜', hint: '音照檔案彈，只把超出音域的音移八度。原本就是這把琴的譜用這個' },
};
const HEADPHONES = '麥克風會把喇叭放出來的聲音也當成你彈的，伴奏請戴耳機聽';
const TRIAL = '這一輪用了螢幕鍵盤或電腦鍵盤，成績只顯示在這裡，不存分數、段落熟練度與練習紀錄。接上琴或用麥克風彈才會記錄。';

export default {
  // ── 練習的設定：手或練法、模式、判定、伴奏、延遲（窄，標籤要短） ──
  hand: '手',
  handGroup: '練習哪隻手',
  method: '練法',
  methodGroup: '練習方式',
  methods: METHODS,
  mode: '模式',
  modeGroup: '跟彈模式',
  modeWait: '等待',
  modeWaitHint: '播放停在下一組，等你彈對才繼續',
  modeRhythm: '節奏',
  modeRhythmHint: '不停下來，照速度往下播；每一組判彈得早、準、晚，或漏彈',
  modeRhythmMicHint: '不停下來，照速度往下播；用麥克風聽，每一組判彈得早、準、晚，或漏彈。單音要音高對，和弦只聽刷下去的時間',
  judging: '判定',
  judgingGroup: '節奏判定',
  levels: LEVELS,
  levelHint: (ms: number) => `差 ±${ms} ms 以內算準`,
  backing: '伴奏',
  backingGroup: '節奏伴奏',
  /** 琴若開著 MIDI thru，送出去的伴奏會傳回來被當成你按的鍵 */
  backingOutHint: '伴奏只從這台裝置的喇叭出聲，不送到外接的琴（琴若會把收到的音再送回來，伴奏會被當成你按的鍵）',
  backingOff: '不播',
  backingOffHint: '只有節拍器（有開的話）',
  backingOther: '另一隻手',
  backingOtherHint: '播你沒在練的那隻手，判斷只看你的按鍵',
  backingAll: '整首',
  backingAllHint: '兩手都播（你彈的音也會一起響），判斷只看你的按鍵',
  backingAllMicHint: `用內建音色播整首。${HEADPHONES}`,
  headphones: HEADPHONES,
  /** 接在「在聽」後面 */
  headphonesAside: `（${HEADPHONES}）`,

  latency: '延遲',
  latencyMic: '麥克風延遲',
  latencyGroup: '節奏延遲校準',
  latencyHint: '按鍵的時間會先減掉這段，再跟拍子比。藍牙耳機的延遲通常比較大，換了喇叭或耳機請重新校準',
  latencyMicHint: '麥克風聽到的時間會先減掉這段，再跟拍子比。跟和弦「聽我彈」用同一份校準；換了喇叭、耳機或麥克風請重新校準',
  latencyValue: (ms: number, calibrated: boolean) => `${ms} ms${calibrated ? '' : '（裝置估計，未校準）'}`,
  /** 接在 latencyValue 後面 */
  latencyUnused: '（節拍器、伴奏都沒有出聲：照畫面彈，不扣延遲）',
  calibrate: '校準延遲',
  recalibrate: '重新校準',
  calibrateCancel: '取消校準',
  calibrating: (lead: number, taps: number, total: number) => `跟著嘀嗒在琴上按任一個鍵（前 ${lead} 下先聽）：${taps} / ${total}`,
  calibratingMic: (lead: number, taps: number, total: number) => `跟著嗶聲撥一下弦或刷一下（前 ${lead} 下先聽）：${taps} / ${total}`,
  calibrated: (ms: number) => `校準完成：${ms} ms`,
  calibrateTooFew: '按到的太少，請再試一次',
  calibrateTooFewMic: '聽到的太少，請靠近麥克風再試一次',
  calibrateUnsteady: '每一下差太多，請跟著嘀嗒再試一次',

  // ── 練習中。「組」是同時要彈的一個音或和弦 ──
  playAlong: '跟彈練習',
  playAlongTitle: (rhythm: boolean) => `跟彈練習${rhythm ? '（節奏）' : ''}`,
  steps: (n: number) => `${n} 組`,
  stepOf: (n: number, total: number) => `${n} / ${total} 組`,
  /** 一次就彈對幾組 */
  cleanOf: (n: number, total: number) => `${n} / ${total} 組`,
  /** 同 stepOf，第幾組是粗體 */
  stepOfBold: <T>(bold: (n: string) => T, n: number, total: number) => [bold(`${n}`), ` / ${total} 組`],
  /** 音名後面標建議的手指（1 拇指到 5 小指） */
  noteFinger: (note: string, finger: number) => `${note}（${finger}）`,
  toPlay: (notes: string) => `等你彈：${notes}`,
  toPlayBold: <T>(bold: (notes: string) => T, notes: string) => ['等你彈：', bold(notes)],
  stillToPlayBold: <T>(bold: (notes: string) => T, notes: string) => ['還差：', bold(notes)],
  nextUp: (notes: string) => `下一組：${notes}`,
  wrongNotes: (notes: string) => `${notes} 不對`,
  rightNotes: (notes: string) => `彈對 ${notes}`,
  finished: '練習完成',
  finishedRhythm: '練習完成（節奏）',
  /** 接在 toPlay 後面 */
  noPiano: '（沒接琴時可以開麥克風；點下方鍵盤是試玩）',
  noPianoTrial: '（沒接琴時可以開麥克風，或用滑鼠點下方鍵盤）',
  noInstrument: '沒接琴時可以開麥克風，或點指板。音高對了就過。',
  noInstrumentNoFretboard: '沒接琴時可以開麥克風，或按「顯示指板」點格子。音高對了就過。',
  restart: '重新開始',
  end: '結束練習',
  keepUp: '跟著拍子彈，不會停下來等',
  /** delta 例如「+35 ms」 */
  verdict: (v: keyof typeof VERDICTS, delta: string, missing: number) =>
    v === 'missed' ? VERDICTS.missed : `${VERDICTS[v]} ${delta}${missing > 0 ? `（少 ${missing} 個音）` : ''}`,
  tally: (s: { onTime: number; early: number; late: number; missed: number; wrong: number }) =>
    `準 ${s.onTime}・早 ${s.early}・晚 ${s.late}・漏 ${s.missed}${s.wrong > 0 ? `・錯音 ${s.wrong}` : ''}`,
  micIgnored: '（麥克風聽到的音不判節奏，請用琴；螢幕鍵盤、電腦鍵盤可以試玩，不計分）',
  micListening: '在聽',
  micStarting: '開啟麥克風…',
  /** error 是麥克風的錯誤說明 */
  micNeeded: (error: string) => `${error}（節奏模式要用麥克風聽你彈）`,

  // ── 練完 ──
  trial: '試玩',
  trialLabel: '試玩，不計分',
  trialTitle: `試玩：${TRIAL}`,
  trialNote: TRIAL,
  again: '再練一次',
  slower: (rate: string) => `放慢再練（${rate}）`,
  slowest: '已經是最慢的速度',
  accuracy: '正確率',
  firstTry: '一次就彈對',
  rightCount: '彈對的音',
  wrongCount: '錯音',
  timeTaken: '用時',
  onTimeRate: '準時率',
  verdicts: VERDICTS,
  meanOffset: '平均偏差',
  /** delta 例如「+35 ms」 */
  offset: (delta: string, late: boolean) => `${delta}（偏${late ? '晚' : '早'}）`,
  meanGap: '平均差距',
  partial: (n: number) => `其中 ${n} 組和弦沒彈齊（照有彈到的音判早晚）。`,
  chordTiming: '和弦只聽刷下去的時間（麥克風分不出每一根弦），單音要音高對。',
  /** restarts：點了直接從那裡重練（鋼琴練習頁）；不然只設好循環 */
  misses: (restarts: boolean) => `這次彈錯的地方${restarts ? '（點一下就只循環那裡，直接重練）' : '（點一下就從那裡循環，可以按播放聽，或開始跟彈）'}`,
  waitSaved: <T>(synced: boolean, link: (text: string) => T) => [
    `${synced ? '等待模式的成績會私人同步到你的帳號' : '等待模式的成績只記在這台裝置的瀏覽器'}，可以在`,
    link('練習紀錄'),
    '看每首的進步。',
  ],
  waitNotSaved: <T>(link: (text: string) => T) => ['這首沒有曲子的識別碼，這次成績只留在畫面上；其他曲子的成績記在', link('練習紀錄'), '。'],
  /** strings：吉他、烏克麗麗（沒有「分開列」的說明） */
  rhythmSaved: <T>(synced: boolean, strings: boolean, link: (text: string) => T) => [
    `${synced ? '節奏模式的成績會私人同步到你的帳號' : '節奏模式的成績只記在這台裝置的瀏覽器'}，可以在`,
    link('練習紀錄'),
    `看每首的進步${strings ? '。' : '（跟等待模式的正確率分開列）。'}`,
  ],
  /** instrument：吉他、烏克麗麗的名稱；鋼琴是 null */
  rhythmBest: (instrument: string | null, method: keyof typeof METHODS, level: keyof typeof LEVELS, rate: string) =>
    `這首（${instrument ? `${instrument}・` : ''}${METHODS[method].label}、判定${LEVELS[level]}）之前最好的準時率 ${rate}。`,

  // ── 循環：自動加速、段落熟練度 ──
  originalSpeed: '原速',
  coach: '自動加速',
  coachHint: (passes: number) =>
    `跟彈循環 A–B 時，每一輪都判：連續 ${passes} 輪沒錯就快 5%，到原速為止；彈錯一輪就慢回 5%（不低於開始的速度）。只改快慢，音高不變`,
  coachIdle: '自動加速：設好 A–B 循環（或點進度條下面的段落）就開始',
  coachRule: { wait: '沒錯 = 一輪裡沒有錯音', rhythm: '沒錯 = 每一組都準（早晚只差一點也算），沒有漏彈、錯音' },
  coachRate: (rate: string) => `自動加速 ${rate}`,
  coachFrom: (rate: string) => `（從 ${rate} 開始）`,
  coachMastered: (rate: string, streak: number) => `這段練好了！${rate}連續 ${streak} 輪都沒錯`,
  coachStreak: (n: number, passes: number) => `連續 ${n} / ${passes} 輪沒錯`,
  coachUp: (rate: string) => `加快到 ${rate}`,
  coachDown: (rate: string) => `彈錯了，放慢到 ${rate}`,
  coachStay: '彈錯了，再來一次',
  mastery: { wait: '段落熟練度（等待模式的正確率）', rhythm: '段落熟練度（節奏模式的準時率）' },
  /** score 是最近 recent 次的平均，例如「80%」；還沒練過是 null */
  section: (s: { n: number; bars: readonly [number, number] | null; from: string; to: string; mode: 'wait' | 'rhythm'; score: string | null; recent: number }) =>
    `第 ${s.n} 段（${s.bars ? `第 ${s.bars[0]}–${s.bars[1]} 小節，` : ''}${s.from}–${s.to}）：${
      s.score === null ? '還沒練過' : `${s.mode === 'rhythm' ? '準時率' : '正確率'} ${s.score}（最近 ${s.recent} 次平均）`
    }`,
  /** section 是上面那一句 */
  sectionPick: (section: string) => `${section}。點一下循環這一段`,

  // ── 暫停選單 ──
  paused: '暫停',
  resume: '繼續練習',
  /** 「停在第 3 / 16 小節」；沒有小節線是「停在0:12」 */
  stoppedAt: (at: StagePlace) => `停在${'time' in at ? at.time : `第 ${at.bar} / ${at.bars} 小節`}`,
  dragToLoop: '在譜上左右拖，可以循環那幾小節',
  speed: '速度',
  slowDown: '放慢',
  speedUp: '加快',
  loopBar: '循環這一小節',
  /** 「取消循環（第 3–4 小節）」 */
  clearLoop: (l: LoopRange) => `取消循環（${'time' in l ? l.time : l.from === l.to ? `第 ${l.from} 小節` : `第 ${l.from}–${l.to} 小節`}）`,
  fromTop: '從頭',
  settings: '設定',
  toSong: '回歌曲頁',
  toSongHint: '結束練習，回歌曲頁（Esc）',
  changeSong: '換一首',

  close: '關閉',
};
