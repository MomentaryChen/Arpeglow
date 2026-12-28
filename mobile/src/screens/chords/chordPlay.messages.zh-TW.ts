/** 和弦跟彈 */
export default {
  back: '和弦譜',
  backToList: '回和弦譜清單',
  untitled: '和弦譜',
  keyOf: (key: string) => `${key} 調`,
  capoAt: (fret: number) => `移調夾 ${fret}`,
  modeGroup: '練習或試聽',
  practise: '練習',
  listen: '試聽',

  play: '播放',
  pause: '暫停',
  fromTop: '從頭開始',
  looping: '重複中',
  loopLine: '重複這一行',
  cancelLoop: '取消重複',
  loopLineLabel: '重複目前這一行',
  tempo: '速度',
  slower: '慢一點',
  faster: '快一點',
  settings: '設定',
  hideSettings: '收起設定',

  // 和弦圖上面的小標題
  ready: '準備',
  now: '現在',
  next: '下一個',
  last: '最後一個',
  noShape: '沒有這個和弦的按法',
  beatNo: (n: number) => `第 ${n} 拍`,
  strumLabel: (arrows: string) => `刷法 ${arrows}`,

  noChords: '這份譜沒有看得懂的和弦，回去編輯看看。',
  finished: '彈完了！按播放再來一次。',
  countIn: (left: number) => `預備…${left}`,
  statusListening: '試聽中',
  statusPlaying: '播放中',
  paused: '已暫停',
  pressToListen: '按播放開始試聽。',
  pressToPlay: '按播放開始，會先數預備拍、刷出和弦聲；只想聽聽看就選「試聽」。',
  warming: (n: number) => `和弦聲準備中…（還有 ${n} 個音）`,
  invalidChords: (chords: readonly string[]) => `看不懂的和弦會跳過：${chords.join('、')}`,

  // 設定
  countInToggle: (beats: number) => `預備拍（${beats} 拍）`,
  metronome: '節拍器',
  chordSound: '和弦聲',
  simplify: '簡化和弦',
  /** 開關的報讀文字，label 是上面四個之一 */
  toggleState: (label: string, on: boolean) => `${label}：${on ? '開' : '關'}`,
  transpose: '移調',
  semitoneDown: '降半音',
  semitoneUp: '升半音',
  capo: '移調夾',
  capoDown: '移調夾往下一格',
  capoUp: '移調夾往上一格',
  /** shapeKey：夾了以後按哪個調的和弦，沒有是 null；rank：1 是最好按的位置，其他名次是好按，沒上榜是 null */
  capoValue: (fret: number, shapeKey: string | null, rank: number | null) =>
    `${fret === 0 ? '不夾' : `第 ${fret} 格`}${shapeKey ? ` · 按 ${shapeKey} 調` : ''}${rank === 1 ? ' ★最好按' : rank ? ' ☆好按' : ''}`,
  strum: '刷法',
  instrument: '樂器',

  sectionBeats: '這一段每個和弦',
  sectionBeatsLabel: '這一段每個和弦幾拍',
  /** beats 是 midi-core 的 chordBeatsText()：「4 拍（一小節）」 */
  sectionBeatsOption: (beats: string, current: boolean) => `每個和弦 ${beats}${current ? '，目前' : ''}`,
  byBarLines: '這一段是用小節線寫的，拍數照小節線',
  sectionBeatsHint: '改的是現在這一段（用空行或段落標題分段），點譜上的和弦可以換段',
  beatsSaveFailed: '沒辦法存回我的和弦譜，這次練習仍然照新的拍數。',
  lineBeats: '這一行各別的和弦',
  chordBeats: (chord: string, beats: number) => `${chord} ${beats} 拍`,
  chordBeatsLabel: (n: number, chord: string, beats: number) => `第 ${n} 個和弦 ${chord}，${beats} 拍，按一下換拍數`,
};
