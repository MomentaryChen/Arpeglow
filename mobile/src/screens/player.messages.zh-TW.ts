/** 播放與跟彈（PlayerScreen） */
export default {
  songs: '曲目',
  toSongs: '回到曲目',
  play: '播放',
  pause: '暫停',
  speed: '速度',

  practise: '跟彈練習',
  hand: '練習哪隻手',
  /** key 是 midi-core 的 PracticeMethod。按鈕，要短 */
  methods: { both: '雙手', right: '右手', left: '左手', melody: '旋律', chords: '和弦', original: '照原譜' },
  demoPlayer: (on: boolean) => `示範彈奏：${on ? '開' : '關'}`,
  demoPlayerHint: '讓虛擬鋼琴自動彈出要彈的音',
  end: '結束練習',
  instrument: '樂器',
  method: '練法',
  /** 一組是同時要彈的音。accuracy 例如「90%」，還沒有是 null；waiting：停下來等使用者彈 */
  progress: (steps: number, total: number, accuracy: string | null, waiting: boolean) =>
    `${steps}/${total} 組 · 正確率 ${accuracy ?? '—'}${waiting ? ' · 等你彈' : ''}`,
  octaveDown: '鍵盤往低音移一個八度',
  octaveUp: '鍵盤往高音移一個八度',

  // 麥克風按鈕，要短；後三個是給螢幕閱讀器的
  mic: '麥克風',
  micClose: '關閉',
  micStarting: '開啟中',
  micTurnOff: '關閉麥克風',
  micTurnOn: '開啟麥克風，用哼唱或吹奏彈奏',
  /** 聽到這個音，還沒穩定到算數 */
  micChecking: (note: string) => `${note} 確認中`,
  micListening: '在聽',
  /** 音準：正的偏高，負的偏低 */
  cents: (n: number) => (n === 0 ? '準' : n > 0 ? `高 ${n}` : `低 ${-n}`),
  micMonitor: (on: boolean) => `鋼琴聲：${on ? '開' : '關'}`,
  micMonitorHint: '麥克風聽到的音要不要用內建鋼琴發聲',
  headphones: '戴耳機，避免鋼琴被麥克風再聽一次',
  micDenied: '沒有麥克風權限',
  /** key 是 micPitch.ts 的 MicProblem。系統有給原因時顯示系統的 */
  micErrors: { interrupted: '麥克風中斷', listenFailed: '無法聽麥克風', openFailed: '無法開啟麥克風' },

  done: '練完了！',
  accuracy: (accuracy: string | null) => `正確率 ${accuracy ?? '—'}`,
  /** clean：一次就彈對的組數；time 例如 1:05 */
  summary: (r: { correct: number; wrong: number; clean: number; steps: number; time: string }) =>
    `彈對 ${r.correct} 個音 · 錯 ${r.wrong} 次 · 一次就對 ${r.clean}/${r.steps} 組 · ${r.time}`,
  again: '再練一次',
};
