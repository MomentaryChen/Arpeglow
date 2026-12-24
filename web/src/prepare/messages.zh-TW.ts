/** 吉他、烏克麗麗練習前的準備卡與一行狀態燈（TAB 指彈與和弦跟彈共用） */
export default {
  title: '開始前準備',
  collapse: '收起',

  yourGuitar: '你的吉他',
  /** key 是 prepareState.ts 的 GuitarKind */
  guitarKinds: { acoustic: '木吉他', electric: '電吉他' },
  electricHint: '手機、筆電的麥克風聽不到沒插電的電吉他：請接音箱（麥克風對著音箱），或用錄音介面把吉他接進電腦。',

  string4: '4 弦',
  /** key 是 tunings.ts 的 UkuleleStrings */
  strings: { 'high-g': '高音 G', 'low-g': '低音 G' },
  stringsDetail: { 'high-g': '4 弦 G4，比 3 弦高（大多數烏克麗麗）', 'low-g': '4 弦 G3，比 3 弦低' },

  mic: '麥克風',
  micWhy: '我們要聽得到你彈的聲音。聲音只在這台裝置上即時分析，不錄音、不上傳。',
  micIsOn: '麥克風開著',
  micStop: '關掉',
  micStart: '開啟麥克風',
  micStarting: '開啟麥克風…',
  /** 開不了的原因；key 是 usePrepare.ts 的 ProbeErrorKind */
  micErrors: {
    denied: '沒有麥克風權限。請在瀏覽器的網站設定允許麥克風，再按一次。',
    insecure: '開啟麥克風需要 HTTPS（或在本機 localhost）。',
    notFound: '找不到麥克風。',
    unsupported: '這個瀏覽器沒有麥克風輸入。',
    other: '無法開啟麥克風。',
  },
  /** 接在原因下面：可以怎麼辦 */
  micErrorHelp: {
    denied: '可以在網址列左邊的網站設定允許麥克風，再按「再試一次」。',
    insecure: '要用 HTTPS 開這個網站才能用麥克風。',
    notFound: '這台裝置沒有麥克風，或被別的程式佔用了。',
    unsupported: '換用 Chrome、Edge、Firefox 或 Safari 的新版本試試。',
  },
  noMicOk: '沒有麥克風也能練：選「只看不判定」，照樣跟著譜與拍子彈，只是不會判斷準不準。',

  test: '試一下',
  /** 測試時要撥的那根空弦 */
  testString: { guitar: '6 弦（最粗的 E 弦）', ukulele: '1 弦（最細的 A 弦）' },
  /** target 是 testString；tuning：順便檢查音準（烏克麗麗） */
  pluck: <T>(target: string, tuning: boolean, strong: (text: string) => T) => ['撥一下 ', strong(target), tuning ? '，順便檢查有沒有調準' : ''],
  loud: '有聲音',
  quiet: '安靜',
  notHeard: '還沒聽到。手機或電腦靠近琴一點，撥大聲一點。',
  heard: '聽得到',
  heardInTune: (cents: number) => `聽得到，音準（差 ${cents} 音分以內）`,
  heardLow: (cents: number) => `聽得到，但音偏低（約 ${cents} 音分）`,
  heardHigh: (cents: number) => `聽得到，但音偏高（約 ${cents} 音分）`,
  /** 聽到的不是要測試的那根弦。target 是 testString */
  heardOther: (string: number, note: string, target: string) => `聽得到。聽起來不像 ${string} 弦 ${note}：只撥 ${target}的空弦，可以順便檢查音準。`,
  fixTuning: '音不準 → 開調音器',
  ukuleleDrifts: '烏克麗麗的弦很容易走音，每次練習前都調一下比較好聽。',
  openTuner: '開調音器',

  start: '開始練習',
  startReady: '好了，開始練習',
  watchOnly: '只看不判定',

  // 一行狀態燈
  micStatus: '麥克風狀態',
  statusError: '麥克風開不了 · 只看不判定',
  statusOff: '麥克風關著',
  statusListening: '在聽',
  statusTuned: '已調音',
  statusOut: '音不準',
  remindOut: '音不準，去調音',
  remindTune: '記得先調音',
  listen: '開始聽',
  stopListening: '停止聽',
  recheck: '重新檢查',
};
