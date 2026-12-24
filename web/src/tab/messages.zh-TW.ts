type Link = 'alphaTab' | 'chords' | 'tuner' | 'history';
type UkuleleStrings = 'high-g' | 'low-g';

/** 4 弦的選擇；key 是 tunings.ts 的 UkuleleStrings */
const strings: Record<UkuleleStrings, string> = { 'high-g': '高音 G', 'low-g': '低音 G' };

/** TAB 指彈（/tab）。instrument 參數都是樂器名稱（instrumentName） */
export default {
  title: 'TAB 指彈',
  lead: (instrument: string | null) => `${instrument ? `${instrument}照著 TAB 一個音一個音彈。` : ''}數字沿著弦滑過來，到線上時彈。`,
  whichInstrument: 'TAB 指彈是吉他、烏克麗麗的練習。你彈哪一種？',
  ukuleleFirst: <T>(link: (text: string) => T) => ['烏克麗麗先從和弦彈唱開始比較快上手。', link('去練和弦')],
  reading: '讀取中…',

  // ── 示範曲 ──
  demoTitle: '歡樂頌 Ode to Joy（示範）',
  demoStart: '先玩示範曲',
  demoDetail: (instrument: string) =>
    `歡樂頌，編成${instrument}的旋律。先讓麥克風聽得到你的琴，再按「開始練習」；沒有麥克風也能點指板上亮的格子。`,
  demoArranged: (instrument: string) => `編成${instrument}的旋律`,

  // ── 開檔案 ──
  openOwn: '開自己的譜',
  drop: <T>(underline: (text: string) => T) => ['拖曳 TAB 檔到這裡，或', underline('點此選擇檔案')],
  dropFormats: 'Guitar Pro（.gp、.gp3–.gp5、.gpx）、MusicXML（.musicxml、.xml、.mxl）或 MIDI 檔',
  dropFingering: '檔案有寫弦、品和手指就照檔案，沒寫的由程式推算',
  openFile: '開檔案',
  openFileHint: 'TAB 檔（Guitar Pro、MusicXML）或 MIDI 檔，也可以直接拖進來。',
  recent: '最近開過的檔案',
  recentKind: (kind: 'midi' | 'tab', cloud: boolean) => `${kind === 'midi' ? 'MIDI 檔' : 'TAB'}${cloud ? '・雲端' : ''}`,
  fileDetail: (kind: 'midi' | 'tab', cloud: boolean) => `${kind === 'midi' ? 'MIDI 檔' : 'TAB 檔'}${cloud ? '・雲端' : ''}`,
  recentOpen: (name: string) => `開啟「${name}」`,
  recentDelete: (name: string) => `刪除「${name}」`,
  recentDeleteConfirm: (name: string) => `從最近開過的檔案刪除「${name}」？`,
  notSaved: '這個瀏覽器不能把檔案存在裝置上（可能是隱私模式），重新整理後清單就會不見。',
  privacySynced: '檔案在這台裝置上讀取；最近開過的檔案私人同步到你的帳號，只有你看得到。',
  privacyLocal: '檔案只在這台裝置上讀取與儲存，不會上傳。',
  rights: '請只開你有權使用的檔案（自己寫的、或作者允許你使用的譜）。',

  // ── 我的曲子、找譜、轉譜 ──
  mySongs: '我的曲子',
  mySongsEmpty: '轉好的曲子、在鋼琴模式開過的 MIDI 檔和錄音會出現在這裡。',
  mySongsHint: (instrument: string) => `在「從音檔或 YouTube 轉譜」轉好的曲子、開過的 MIDI 檔和錄音會存在「我的曲子」，點一首就用${instrument}練。`,
  mySongsSynced: '私人同步到你的帳號，只有你看得到。',
  mySongsLocal: '只存在這個瀏覽器，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。',
  songDeleteConfirm: (name: string) => `從我的曲子刪除「${name}」？`,
  /** 一首曲子從哪裡來：檔案、錄音、哪種樂器的轉譜 */
  songFrom: { file: 'MIDI 檔', recording: '我的錄音', piano: '鋼琴轉譜', guitar: '吉他轉譜', other: '轉譜結果' },
  /** time 是 m:ss；shown 是寫好的 notes（1,234） */
  songDetail: (from: string, time: string, notes: number, shown: string) => `${from}・${time}・${shown} 個音`,
  transcribe: '從音檔或 YouTube 轉譜',
  transcribeDetail: (instrument: string) => `沒有譜？用 AI 把錄音轉成譜，存到我的曲子後直接在這裡用${instrument}練。`,
  find: '找譜',
  findLead: <T>(instrument: string, link: (text: string) => T, muted: (text: string) => T) => [
    link('還沒有譜？找譜'),
    muted(`：輸入歌名，找${instrument}的教學影片與譜`),
  ],

  // ── 練習台 ──
  changeSong: '換一首',
  /** 正在練的曲子是哪一種 */
  kinds: { demo: '示範曲', lesson: '入門課程', song: '我的曲子', tab: 'TAB 檔', midi: 'MIDI 檔' },
  /** shown 是寫好的 n（1,234） */
  notes: (n: number, shown: string) => `${shown} 個音`,
  capo: (fret: number) => `移調夾第 ${fret} 格（品數從琴頭算）`,
  lesson: (n: number, teaches: string) => `入門課程第 ${n} 課：${teaches}`,
  track: '音軌',
  /** 檔案沒有寫名稱的音軌 */
  trackName: (n: number) => `第 ${n} 軌`,
  trackKind: { drums: '鼓', noTab: '沒有 TAB' },
  trackStrings: (n: number) => `${n} 弦`,
  /** kind 是樂器、trackStrings 或 trackKind */
  trackOption: (name: string, kind: string, lowG: boolean, oddTuning: boolean, notes: number) =>
    `${name}（${kind}${lowG ? '・低音 G' : ''}${oddTuning ? '・非標準定弦' : ''}，${notes} 個音）`,
  fileFingers: '檔案有寫左手手指（1 食指、2 中指、3 無名指、4 小指）：指板圓點和 TAB 的手指照檔案，沒寫的由程式推算。',
  /** problem 是下面 problem… 的一句；samePitches：音還是照檔案 */
  fingeringFallback: (problem: string, samePitches: boolean) => `${problem}這一軌改用程式推算的指法${samePitches ? '，音照檔案' : ''}。`,
  problemNoFrets: '這一軌沒有寫弦與品。',
  problemOtherStrings: (n: number, tuning: string) => `這一軌是 ${n} 弦的樂器（${tuning}），不是吉他或烏克麗麗。`,
  problemOtherInstrument: (track: string, yours: string) => `這一軌是${track}譜，你目前選的是${yours}。`,
  problemTuning: (tuning: string, instrument: string, ukulele: boolean) =>
    `這一軌用的定弦是 ${tuning}，網站的指板只有${instrument}的標準定弦（${ukulele ? 'G C E A，高音 G 或低音 G' : 'E A D G B E'}）。`,
  problemTooHigh: (fret: number, frets: number, instrument: string, capo: boolean) =>
    `這一軌有音按在第 ${fret} 品${capo ? '（從琴頭算，含移調夾）' : ''}，網站的${instrument}指板只畫到第 ${frets} 品。`,
  micMonitor: '把聽到的音用鋼琴音色彈出來（請戴耳機，不然麥克風會把喇叭的鋼琴聲也當成你彈的）',

  // ── 烏克麗麗 4 弦 ──
  string4: '4 弦',
  strings,
  stringsChip: (s: UkuleleStrings, fromFile: boolean) => `4 弦：${strings[s]}${fromFile ? '（照檔案）' : ''}`,
  /** source：照使用者的設定；照檔案，剛好跟設定一樣；照檔案，跟設定不同（下面另外說明） */
  stringsDetail: (s: UkuleleStrings, source: 'setting' | 'file' | 'override') =>
    `${s === 'low-g' ? '4 弦 G3，比 3 弦低' : '4 弦 G4，比 3 弦高'}${{ setting: '・記住你最後選的烏克麗麗定弦', file: '・照檔案的定弦', override: '' }[source]}`,
  stringsOverride: (file: UkuleleStrings, yours: UkuleleStrings) =>
    `這個檔案寫的是${strings[file]} 烏克麗麗，照檔案用${strings[file]} 練；你的設定（${strings[yours]}）沒有改。`,

  // ── 錯誤 ──
  /** key 是 importTab.ts 的 TabErrorCode（帶參數的另外列） */
  errors: {
    unreadable: '看不懂這個檔案。支援 Guitar Pro（.gp3–.gp5、.gpx、.gp）與 MusicXML（.musicxml、.xml、.mxl）。',
    noTrack: '這個檔案裡沒有能練的音軌（只有鼓或沒有音符）。',
    fileMissing: '找不到這個檔案：可能已經從最近開過的檔案刪除，或還沒同步到這台裝置。',
    fileGone: '找不到這個檔案，可能已經在別的分頁刪除了。',
    fileInCloud: '這個檔案在雲端，請登入並連上網路後再開。',
    demoFailed: '示範曲載入失敗，請改開自己的檔案。',
    lessonFailed: '這一課下載不了。請檢查網路，再重新整理頁面。',
    songsUnavailable: '這個瀏覽器無法使用我的曲子。',
    songMissing: '找不到這首曲子：可能已經刪除，或還沒同步到這台裝置。',
    songGone: '找不到這首曲子，可能已經在別的分頁刪除了。',
    pinFailed: '釘選失敗，請重新整理頁面再試一次。',
    deleteFailed: '刪除失敗，請重新整理頁面再試一次。',
  },
  /** mb：上限；null 就不寫 */
  tooLarge: (mb: number | null) => (mb === null ? '檔案太大。' : `檔案太大（上限 ${mb} MB）。`),
  songOpenFailed: (reason: string) => `無法開啟這首曲子：${reason}`,

  credits: <T>(link: (to: Link, text: string) => T) => [
    'TAB 檔用 ',
    link('alphaTab', 'alphaTab'),
    '（MPL-2.0）讀取。和弦跟彈在',
    link('chords', '練習'),
    '，調弦用',
    link('tuner', '調音器'),
    '，練過的成績在',
    link('history', '練習紀錄'),
    '。',
  ],
};
