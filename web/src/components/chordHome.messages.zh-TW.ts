/** 吉他、烏克麗麗的首頁 */
export default {
  guitarTitle: <T>(instrument: string, em: (text: string) => T) => [`拿起${instrument}，`, em('跟著刷')],
  guitarLead: '看著和弦圖按好，跟著節拍刷；想彈旋律就照 TAB 譜指彈。先從最常用的三個和弦開始。',
  ukuleleTitle: <T>(em: (text: string) => T) => ['拿起烏克麗麗，', em('邊彈邊唱')],
  ukuleleLead: '四根弦、和弦好按：看著和弦圖按好，跟著刷法換和弦，邊彈邊唱。',
  starterChords: (instrument: string) => `${instrument}入門和弦`,
  /** 示範曲的曲名，旁邊接 demoSong 或 tabDemoSong */
  twinkle: '小星星',
  odeToJoy: '歡樂頌',
  demoSong: '示範曲',
  tabDemoSong: 'TAB 指彈的示範曲',
  // 夾在主要那張紙旁邊的小紙片，窄
  melodyAsk: '也想彈旋律？',
  melodyTry: '試試 TAB 指彈 →',
  findSheets: '找譜',
  findSheetsHint: '用歌名找和弦譜或 TAB',
  // 桌面下緣的兩個按鈕，手機上並排
  start: '開始練習',
  startDemo: '開始練示範曲〈小星星〉',
  /** note 的那一段在手機上不顯示，只留下連結 */
  tuneGuitar: <T>(note: (text: string) => T, link: (text: string) => T) => [note('第一次？把 6 根弦調準再開始，'), link('先調音')],
  tuneUkulele: <T>(note: (text: string) => T, link: (text: string) => T) => [note('弦很容易跑音，每次彈之前'), link('先調音')],
  course: {
    title: '入門課程',
    guitar: '從 Em、D 兩個和弦開始，刷和弦和 TAB 旋律各有一條路。',
    ukulele: '從 C、G7 兩個和弦開始，一課唱會一首歌。',
    link: '從第一課開始 →',
  },
  drills: {
    title: '小練習',
    text: '不用選曲子，每個約兩分鐘：練刷弦的拍子，或在指板上找音。',
    link: '去小練習 →',
  },
  chords: {
    title: '和弦與刷法',
    text: '和弦譜跟著節拍往前走，換和弦前先提示下一個按法，還會照刷法刷給你聽。貼上歌詞和弦譜，就能邊彈邊唱。',
    link: '去練習 →',
  },
  find: {
    title: '找譜',
    text: '還沒有和弦譜？用歌名找一份，帶回來就能跟著彈。',
    link: '去找譜 →',
  },
  tuner: {
    title: '調音器',
    guitar: '用麥克風聽每一根弦，告訴你要轉緊還是轉鬆，調準了再開始彈。',
    ukulele: '用麥克風聽每一根弦，告訴你要轉緊還是轉鬆；4 弦是高音 G 或低音 G 都可以選。',
    link: '打開調音器 →',
  },
  history: {
    title: '練習紀錄',
    text: '每次跟彈都記在這台裝置上：練了幾次、換和弦準不準，看得到自己的進步。',
    link: '看紀錄 →',
  },
};
