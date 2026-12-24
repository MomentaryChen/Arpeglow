export default {
  title: '連接鋼琴',
  connect: '連接鋼琴 / 電子琴',
  waitingPermission: '等待瀏覽器授權…',
  retry: '再試一次',
  unsupported:
    '這個瀏覽器不支援 Web MIDI，無法連接鋼琴。請改用電腦上的 Chrome 或 Firefox；Safari 與 iPhone／iPad 上的所有瀏覽器都不支援。 匯入 MIDI、播放與看譜照常可以使用。',
  insecure: '連接 MIDI 裝置需要 HTTPS（或在本機 localhost）開啟本站。其他功能照常可以使用。',
  plugInFirst: '先用 USB 或藍牙 MIDI 把琴接上電腦，再按這裡。',
  permissionNote: '第一次連接時瀏覽器會詢問是否允許存取 MIDI 裝置；Firefox 會請你安裝一個「網站權限附加元件」來開放這個網站使用 MIDI。',
  input: '從琴彈進來（輸入）',
  output: '播放到琴（輸出）',
  /** 裝置選單的第一項：不選任何一台 */
  none: '不使用',
  noDevices: '沒有偵測到 MIDI 裝置。接上琴之後會自動出現在清單裡，不用重新整理。',
  held: (keys: number, pedal: boolean) => `${keys > 0 ? `按著 ${keys} 個鍵` : '等你彈'}${pedal ? ' · 踩著延音踏板' : ''}`,
  monitor: '用電腦的鋼琴音色發聲（數位鋼琴本身會發聲時可以關掉，避免聽到兩次）',
  /** 練習列上的短版 */
  monitorShort: '電腦發聲',
  monitorShortHint: '用電腦的鋼琴音色替接上的琴發聲。琴自己會出聲時關掉，才不會每個音聽到兩次',
  privacy: '琴鍵和麥克風的聲音只在你的瀏覽器裡處理，不會上傳到伺服器。',

  micTitle: '用聲音或樂器彈',
  micLead:
    '哼唱、口哨，或吹奏直笛、長笛這類一次一個音的樂器。音高穩定後才算按鍵，會亮鍵，也算進錄音和跟彈。和弦要一個一個彈；同一個音要再彈一次，中間停一下。音域大約 C2–C7。',
  micOn: '開啟麥克風',
  micOff: '關閉麥克風',
  micListening: '在聽',
  /** 聽到音高，還沒穩定到算按鍵 */
  micSettling: '確認中',
  micMonitor: '用鋼琴音色發聲（請戴耳機，否則麥克風會聽到鋼琴，再算成你彈的音）',
  /** 差幾音分，負的是偏低；0 是準 */
  cents: (n: number) => (n === 0 ? '準' : n > 0 ? `高 ${n} 音分` : `低 ${-n} 音分`),
  /** key 是 micPitch.ts 的 MicErrorKind */
  micErrors: {
    denied: '沒有麥克風權限。請在瀏覽器的網站設定允許麥克風，再按一次。',
    insecure: '開啟麥克風需要 HTTPS（或在本機 localhost）。',
    notFound: '找不到麥克風。',
    unsupported: '這個瀏覽器沒有麥克風輸入。',
    other: '無法開啟麥克風。',
  },
};
