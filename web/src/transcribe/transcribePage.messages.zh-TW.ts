import { formatNumber } from '../format';

/** 音檔轉 MIDI（/transcribe）：選音檔、結果、修正三個畫面，與錄下 YouTube 影片聲音的卡片 */
export default {
  // ── 外框 ──
  stepsLabel: '步驟',
  steps: { choose: '選音檔', result: '結果', fix: '修正' },
  title: '音檔轉 MIDI',
  titleStrings: '音檔轉譜',
  prototype: '原型',
  beta: 'Beta',
  lead: '選你有權使用的音檔，在瀏覽器裡用 AI 轉成 MIDI。鋼琴獨奏效果最好；有人聲、鼓的混音會比較雜。',
  leadStrings: (instrument: string) =>
    `選你有權使用的音檔，或錄下 YouTube 影片的聲音，在瀏覽器裡用 AI 轉譜，再到「TAB 指彈」用${instrument}練。${instrument}獨奏效果最好。`,
  cancel: '取消',

  /** 音符數，結果與修正的標題旁邊 */
  noteCount: (n: number, edited: boolean) => `${formatNumber(n)} 個音符${edited ? '（已修改）' : ''}`,
  noNotes: '沒有偵測到音符',
  allDeleted: '音符都刪掉了',
  tempo: (bpm: number, from: 'manual' | 'detected' | 'default') =>
    `♩ = ${bpm}${{ manual: '（手動設定）', detected: '（自動偵測）', default: '（預設，偵測不到）' }[from]}`,
  /** backend 是 tfjs 的後端：webgl、cpu */
  took: (seconds: string, backend: string) => `轉譜耗時 ${seconds} 秒（${backend}）`,
  previewing: '現在播的是 AI 校正後的音，還沒套用',
  loadingAi: '載入 AI 校正…',

  // ── 轉譜的進度與錯誤 ──
  /** 進度條左邊，要短 */
  progress: {
    model: '載入模型…',
    decode: '解碼音檔…',
    rest: '轉譜剩下的部分…',
    transcribe: '轉譜中…',
    example: '下載範例…',
  },
  problems: {
    decode: '瀏覽器無法解碼這個檔案，請改用 mp3、wav 或 m4a',
    tooLong: (minutes: number, max: number) => `音檔長度 ${minutes} 分鐘，目前上限是 ${max} 分鐘`,
    model: '模型載入失敗，請檢查網路後重試',
    workerTimeout: '轉譜 worker 載入逾時',
    workerStart: (detail: string) => `無法啟動轉譜 worker：${detail || '未知錯誤'}`,
    workerCrashed: (detail: string) => `轉譜失敗：${detail || 'worker 發生錯誤'}`,
    failed: (detail: string) => detail || '轉譜失敗',
  },
  exampleFailed: '範例下載失敗，請檢查網路後再試一次。',
  recordLimit: (max: number, kept: string) => `錄音已達 ${max} 分鐘上限，只轉前 ${kept} 的部分。`,

  // ── 選音檔 ──
  kept: '上一個結果',
  /** info 是音符數那一句 */
  keptInfo: (info: string) => `${info}，選新的音檔之前都還在`,
  keptOpen: '回到結果',
  fileSection: '選擇音檔',
  fileChange: '點這裡或拖曳換一個檔案',
  fileDrop: <T>(underline: (text: string) => T) => ['拖曳音檔到這裡，或', underline('點此選擇檔案')],
  fileFormats: (max: number) => `支援 mp3 / wav / m4a / ogg / flac，最長 ${max} 分鐘`,
  noGpu: (backend: string) => `這個瀏覽器無法使用 GPU 加速（目前用 ${backend}），轉譜會很慢。建議改用桌機版 Chrome、Edge 或 Firefox。`,
  exampleTry: '用範例試試',
  exampleInfo: (seconds: number, title: string, instrument: string) => `${seconds} 秒的〈${title}〉，由本站的${instrument}音色合成`,
  /** 範例的曲名，一種樂器一首 */
  exampleTitles: { piano: '歡樂頌', guitar: '歡樂頌', ukulele: '小星星' },
  /** 當成選的檔案的名稱，後面接 .mp3；也是結果的標題 */
  exampleFile: (title: string) => `${title}（範例）`,

  sourceLabel: '影片裡的樂器',
  sources: { piano: '鋼琴', guitar: '吉他', other: '其他（人聲、混合）' },
  sourceStrings: '吉他、烏克麗麗',
  sourceHint: '依樂器調整轉譜的後處理，轉完也能切換，不用重跑',
  sourceHintGuitar: '會移除較弱的八度、十二度泛音；存到我的曲子後，在吉他模式的 TAB 指彈打開會照原譜彈',
  sourceHintStrings: '會移除較弱的八度、十二度泛音；轉完也能切換，不用重跑',

  legalSection: '使用說明',
  privacy: '轉譜在你的電腦上完成，檔案不會上傳到伺服器',
  copyright: <T>(link: (text: string) => T) => [
    '轉出的 MIDI 會重現原曲的旋律與和聲。如果原曲受著作權保護，轉出的 MIDI 請只用於個人練習，不要公開分享、上傳或販售。詳見',
    link('服務條款'),
    '。',
  ],
  haveTab: <T>(link: (text: string) => T) => ['已經有 TAB 或 MIDI 檔？到 ', link('TAB 指彈'), ' 直接開。'],
  haveMidi: <T>(link: (text: string) => T) => ['已經有 MIDI 檔？到 ', link('練習'), ' 直接聽。'],
  credits: <T>(link: (text: string) => T) => [
    '轉譜模型：',
    link('Spotify Basic Pitch'),
    '（Apache-2.0）；鋼琴音色：Salamander Grand Piano（Alexander Holm，CC BY 3.0）。轉出的 MIDI 是聽寫草稿，通常還需要整理。請只轉換你有權使用的音訊。',
  ],

  // ── 開啟 YouTube 影片 ──
  consentSection: '使用前請先同意',
  consentTitle: '開啟影片前，請先同意',
  consentOpening: <T>(video: (text: string) => T, title: string, id: string) => ['即將開啟：', video(title || `YouTube 影片（${id}）`)],
  consentBody: '這一頁會用 YouTube API 服務嵌入播放影片，再錄下聲音轉譜。開始使用前，請閱讀並同意：',
  consentAgree: '我同意，開啟影片',
  linkForm: '從 YouTube 影片轉譜',
  linkLabel: '或錄下 YouTube 影片的聲音轉譜',
  linkPlaceholder: '貼上 YouTube 影片網址',
  linkOpen: '開啟影片',
  linkInvalid: '認不出這個網址，請貼上 YouTube 影片的網址（例如 https://www.youtube.com/watch?v=…）',
  linkHint: '影片會嵌入在這一頁，按下錄音後邊播邊錄，聲音只留在這個分頁的記憶體裡。請只轉換你有權使用的音訊。',

  // ── 錄下 YouTube 影片的聲音 ──
  capture: '錄下 YouTube 影片的聲音',
  /** 影片沒有曲名時 */
  captureVideo: 'YouTube 影片',
  captureBeta:
    'Beta 功能：要播完整首影片才能轉，轉出的音符可能比原曲少。轉完覺得漏音，可以按「修正」，在「轉譜設定」調低「音符起始門檻」，不用重新錄音。',
  embedErrors: {
    blocked: '這部影片的擁有者不允許在其他網站播放，無法在這裡錄音。可以改用下方上傳你有權使用的音檔。',
    notFound: '找不到這部影片（可能已刪除或設為私人）。可以改用下方上傳音檔。',
  },
  recordErrors: {
    noTabAudio: '沒有錄到聲音：分享時請選「這個分頁」，並勾選「同時分享分頁音訊」後再試一次。',
    noMicAudio: '沒有錄到聲音：請確認麥克風沒有被靜音或被其他程式占用，再試一次。',
    micDenied: '沒有取得麥克風權限，無法錄音。請在瀏覽器網址列旁的權限設定允許使用麥克風後再試一次，或改用下方上傳音檔。',
    micNotFound: '找不到麥克風。請接上麥克風後再試一次，或改用下方上傳音檔。',
    micBusy: '麥克風正被其他程式使用，無法錄音。請關掉其他使用麥克風的程式後再試一次。',
  },
  /** detail 是瀏覽器的錯誤訊息 */
  recordFailed: (detail: string) => `無法開始錄音（${detail}）。可以改用下方上傳音檔。`,
  recording: (mic: boolean, time: string) => `${mic ? '麥克風錄音中' : '錄音中'} ${time}`,
  liveDone: (time: string) => `已轉譜到 ${time}`,
  livePreparing: '準備邊錄邊轉…',
  recordStop: '停止並轉譜',
  recordStart: '開始錄音',
  playManually: '影片沒有開始播放，請自己按播放器的播放鍵；播完後按「停止並轉譜」。',
  tabHint: (max: number) =>
    `按下「開始錄音」後，瀏覽器會問要分享哪個畫面：請選「這個分頁」，並勾選「同時分享分頁音訊」。影片會從頭播放，播完自動停止並開始轉譜，也可以隨時按停止；最長 ${max} 分鐘。錄音時請不要把影片調成靜音。`,
  tabFallback: <T>(button: (text: string) => T) => ['錄不到分頁聲音？', button('改用麥克風錄音')],
  micHint: (max: number) =>
    `這個瀏覽器不能直接錄分頁聲音，會改用麥克風錄下喇叭播出的影片聲音。請用喇叭播放（不要戴耳機），音量調大一點；影片會從頭播放，播完自動停止並開始轉譜，最長 ${max} 分鐘。`,
  insecure: '這個頁面不是用 https 開啟，瀏覽器不允許錄音。請改用 https 網址開啟這一頁，或改用下方上傳音檔。',
  cannotRecord: '這個瀏覽器不能錄音；請改用桌機版 Chrome、Edge，或改用下方上傳音檔。',
  capturePrivacy: '錄到的聲音只留在這個分頁的記憶體裡，不會存檔也不會上傳；只有按「下載 MIDI」或「存到我的曲子並練習」時才會保存轉出的音符。',
  micTitle: '改用麥克風錄音',
  micWhy: '這個瀏覽器（Firefox、Safari 或手機）不能直接錄下分頁的聲音，所以會改用麥克風錄下喇叭播出的影片聲音。',
  micWhyChosen: '改用麥克風錄下喇叭播出的影片聲音。',
  micTipSpeaker: '請用喇叭播放，不要戴耳機，否則麥克風錄不到。',
  micTipVolume: '音量調大一點，周圍保持安靜；說話聲、雜音也會被錄進去。',
  micTipAccuracy: '轉出的音符會比直接錄分頁聲音不準，建議轉完再檢查一下。',
  micTipPermission: '瀏覽器會詢問是否允許使用麥克風，請按「允許」。手機錄音時影片音量可能變小，可以把音量調大。',
  micPrivacy: '錄到的聲音只留在這個分頁的記憶體裡，不會存檔也不會上傳；轉完就丟掉。',
  micStart: '用麥克風開始錄音',

  // ── 結果 ──
  changeFile: '換一個音檔',
  helpNoNotes: '可以按「修正」，在「轉譜設定」調低門檻，或換一個樂器聲比較清楚的音檔。',
  helpAllDeleted: '可以按「修正」，在「改音符」按「還原」把音拿回來。',
  save: '存到我的曲子並練習',
  saving: '儲存中…',
  cannotSave: (strings: boolean) =>
    `這個瀏覽器現在不能儲存曲子（可能是無痕視窗，或擋掉了網站資料）。請先下載 MIDI，再到${strings ? '「TAB 指彈」' : '「練習」'}開啟檔案來練。`,
  saveFull: (max: number, strings: boolean) =>
    `我的曲子已經存滿 ${max} 首。離開這一頁結果就不在了，請先下載 MIDI，再到${strings ? '「TAB 指彈」' : '「練習」'}的「我的曲子」刪掉一些。`,
  saveFailed: '沒有存成功（瀏覽器的儲存空間可能不足）。請先下載 MIDI 留著。',
  download: '下載 MIDI',
  fix: '修正',
  personalUse: (strings: boolean) => `受著作權保護的曲子，轉出的 MIDI 僅限個人練習，請勿公開散布。${strings ? '' : 'MIDI 分左右手兩軌。'}`,

  // ── 修正 ──
  done: '完成',
  tabsLabel: '要修正什麼',
  /** 手機上四個並排，要短 */
  tabs: { edit: '改音符', settings: '轉譜設定', tempo: '速度', ai: 'AI 校正' },
  editHelp: '在卷簾上點一個音：上下拖可以改音高，按「刪除」（或鍵盤的 Delete）拿掉它。',
  editEmpty: '音符都刪掉了。按卷簾上的「還原」可以全部拿回來。',
  editHint: '點空白的地方會跳到那裡，按播放就聽得到改過的樣子。',

  settingsHelp: '音符太多或漏音時調整，馬上重算，不用重跑模型。',
  settingsOverwrite: '你改過音符（或套用過 AI 校正）。這裡一調整就會全部重新計算，改過的地方會不見。',
  onset: '音符起始門檻',
  onsetHint: '越高越保守：漏音變多、雜音變少',
  frame: '音符持續門檻',
  frameHint: '越高音符越短、越乾淨',
  minLength: '最短音長',
  minLengthHint: '過濾掉比這更短的音符（毫秒）',
  ms: (v: number) => `${v} ms`,
  melodia: '補抓沒有明顯起音的音',
  melodiaHint: '關掉可減少多餘的泛音，但可能漏掉輕柔的音',
  harmonics: '移除疑似泛音',
  harmonicsHint: '同時響起、高八度或十二度且明顯較弱的音當成泛音移除；真的八度也可能被拿掉',
  reset: '恢復預設',

  tempoHelp: (from: 'manual' | 'detected' | 'default') =>
    `${{ manual: '這是你設定的速度。', detected: '這是自動偵測的速度。', default: '偵測不到穩定的速度，先用預設值。' }[from]}速度不對時，譜上的拍子和小節也會不對；改了不影響播放的快慢。`,
  tempoLabel: '速度（♩ =）',
  slower: '慢一點',
  faster: '快一點',
  tempoAuto: (bpm: number) => `改回自動偵測（♩ = ${bpm}）`,
  quantize: '對齊節拍（量化）',
  quantizeHint: '每個音的開始與結束對齊到十六分音符，試聽、存檔、下載都一樣。速度不對時節奏會被弄亂',
  drifting: '這首的速度有些漂移，量化後越到後面可能越對不準。',
};
