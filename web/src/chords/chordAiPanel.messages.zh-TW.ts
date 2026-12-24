/** 編輯頁的 AI 校正 */
export default {
  title: 'AI 校正',
  intro: '用你自己的 AI 再看一次和弦與拍數。AI 聽不到這首歌，只能從和弦的前後關係和字數猜，也會猜錯，所以套用之前請自己彈彈看、聽聽看。',
  noChords: '還沒有看得懂的和弦，先寫幾個和弦再來。',
  tooMany: (n: number, max: number) => `這份譜有 ${n} 個和弦，太長了，AI 校正一次最多 ${max} 個。`,
  whatIsSent: <T>(strong: (text: string) => T) => [
    strong('不會送出歌詞'),
    '，也不送歌名、演出者和註解。只送和弦、每個和弦唱幾個字（只有數字）、拍數、小節、段落、調、移調夾、速度、拍號和樂器。',
  ],
  showSent: '看會送出的和弦資料',

  mode: '怎麼使用 AI',
  // 並排的兩個選項
  modeKey: '用 API key',
  modePaste: '複製 prompt 到自己的 AI',

  // 用 API key
  keyForm: '用 API key 校正和弦',
  keyNotice: (service: string, company: string, inChina: boolean) =>
    `按下開始後，上面的和弦資料會從你的瀏覽器直接傳給 ${service}（由${inChina ? '中國大陸' : '美國'}的 ${company} 營運），費用算在你的帳戶。key 不會傳給本站，建議用設了額度上限的 key。`,
  start: '開始校正',
  running: 'AI 檢查中…',
  cancel: '取消',
  badReply: 'AI 沒有照格式回覆，請再試一次或換一個模型',

  // 複製 prompt、貼回回覆
  pasteIntro: '適合聊天訂閱：把 prompt 貼給你的 AI，再把回覆貼回來。貼給哪個 AI，和弦資料就會傳給它。',
  copyPrompt: (copied: boolean) => `複製 prompt${copied ? '（已複製）' : ''}`,
  copyByHand: '瀏覽器不允許自動複製，請全選下面的文字複製',
  reply: '把 AI 的整則回覆貼回來',
  readReply: '讀取回覆',
  replyErrors: {
    'too-long': '貼上的內容太長，請只貼 AI 的回覆',
    'no-json': '找不到 AI 的修改清單。請複製 AI 的整則回覆再貼一次',
    'bad-json': 'AI 的回覆不完整或格式壞掉',
    'bad-shape': 'AI 沒有照格式回覆',
    'wrong-version': 'AI 沒有照格式回覆',
    'wrong-sheet': '這份回覆不是現在這份和弦：可能貼錯，或複製 prompt 之後改過和弦。請重新複製 prompt',
  },
  copyRepair: (copied: boolean) => `複製「請 AI 重回一次」${copied ? '（已複製）' : ''}`,
  repairHint: '貼到同一個對話裡送出，再把新的回覆貼回來',

  // AI 的建議
  review: 'AI 建議的修改',
  suggested: (n: number) => (n ? `AI 建議改 ${n} 個和弦` : 'AI 覺得不用修改'),
  /** 接在 suggested 後面 */
  skipped: (n: number) => `（另有 ${n} 項不能用，已略過）`,
  manyChanges: 'AI 想改的特別多，可能判斷錯了，所以先不勾選。請一個一個看過再決定。',
  /** 一項建議。to：換成的和弦（只改拍數時是 null）；beats：改成幾拍（不改是 null） */
  edit: <T>(line: number, from: string, to: string | null, beats: number | null, strong: (text: string) => T) => [
    `第 ${line} 行 `,
    strong(from),
    ' → ',
    strong([to, beats !== null && `${beats} 拍`].filter(Boolean).join('・')),
  ],
  apply: (n: number) => `套用勾選的 ${n} 項`,
  discard: '全部不要',
};
