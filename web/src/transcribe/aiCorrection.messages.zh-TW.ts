/** 轉譜頁「修正」裡的「AI 校正」（AiCorrection.tsx）。服務的名稱與錯誤在 aiProviders.messages */
export default {
  nothing: '沒有可以校正的音符。',
  intro:
    '用你自己的 AI 找出多餘和漏掉的音。AI 聽不到錄音，是看音符和辨識強度來判斷，只能刪掉音，或補上「有聽到一點但太弱」的音。它會猜錯，請試聽後再套用。',
  applied: (n: number) => `已套用 ${n} 項校正。`,
  undo: '還原校正',
  mode: '怎麼使用 AI',
  modeKey: '用 API key 自動完成',
  modePaste: '複製 prompt 到自己的 AI',

  // ── AI 建議的修改 ──
  review: 'AI 建議的修改',
  /** done 小於 total：長的曲子分成幾段，還沒全部做完 */
  suggestion: (deletes: number, adds: number, done: number, total: number) =>
    `${deletes + adds === 0 ? 'AI 覺得不用修改' : `AI 建議刪 ${deletes} 個、補 ${adds} 個音`}${done < total ? `（完成 ${done}／${total} 段）` : ''}`,
  skipped: (n: number) => `另有 ${n} 項看不懂，已略過`,
  manyDeletes: (percent: number) => `AI 想刪掉的音特別多（${percent}%），可能判斷錯了，所以先不勾選刪除。請試聽後自己決定。`,
  listen: '試聽',
  listenBefore: '聽校正前',
  listenAfter: '聽校正後',
  apply: (n: number) => `套用勾選的 ${n} 項`,
  discard: '全部不要',
  listenHint: '按播放器的播放來試聽。還沒套用前，下載和存檔都是校正前的音。',
  deletes: (n: number) => `刪掉 ${n} 個音`,
  adds: (n: number) => `補上 ${n} 個音`,
  selectAll: '全選',
  selectNone: '全部取消',

  // ── 用 API key ──
  keyForm: '用 API key 校正',
  /** parts 是這次要送幾段，0 就不說 */
  privacy: (service: string, place: string, company: string, parts: number, thousandChars: number) =>
    `按下開始後，音符資料會從你的瀏覽器直接傳給 ${service}（由${place}的 ${company} 營運，不含錄音和曲名），費用算在你的帳戶。key 不會傳給本站。建議用設了額度上限的 key。${
      parts > 0 ? ` 這次要送 ${parts} 段，約 ${thousandChars} 千字元。` : ''
    }`,
  running: (done: number, total: number) => `AI 校正中… ${done}／${total} 段`,
  cancel: '取消',
  start: '開始校正',
  resume: '繼續剩下的段落',
  finished: '已完成',
  partFailed: (part: number) => `第 ${part} 段：AI 沒有照格式回覆，請再試一次或換一個模型`,

  // ── 複製 prompt ──
  /** parts 大於 1：要分段貼 */
  pasteIntro: (parts: number) =>
    `適合 Claude、ChatGPT、Gemini、智譜清言等聊天服務。prompt 只有音符資料，沒有錄音和曲名；貼給哪個 AI，資料就會傳給它。${
      parts > 1 ? ` 這首比較長，分成 ${parts} 段，可以在同一個對話裡一段一段貼。` : ''
    }`,
  pasteCopy: '複製 prompt，貼到你的 AI 送出',
  /** part 是 null：只有一段 */
  copyPrompt: (part: number | null, state: 'done' | 'copied' | null) =>
    `${part === null ? '複製 prompt' : `複製第 ${part} 段`}${state === 'done' ? '（已完成）' : state === 'copied' ? '（已複製）' : ''}`,
  copyManually: '瀏覽器不允許自動複製，請全選下面的文字複製',
  pasteReply: '把 AI 的整則回覆貼回來',
  readReply: '讀取回覆',
  replyRead: (part: number | null) => (part === null ? '已讀取' : `已讀取第 ${part} 段`),
  copyRepair: (copied: boolean) => `複製「請 AI 重回一次」${copied ? '（已複製）' : ''}`,
  repairHint: '貼到同一個對話裡送出，再把新的回覆貼回來',
  replyErrors: {
    'too-long': '貼上的內容太長，請只貼 AI 的回覆',
    'no-json': '找不到 AI 的修改清單。請複製 AI 的整則回覆再貼一次',
    'bad-json': 'AI 的回覆不完整或格式壞掉',
    'bad-shape': 'AI 沒有照格式回覆',
    'wrong-version': 'AI 沒有照格式回覆',
    'wrong-song': '這份回覆不是這次的轉譜：可能貼錯首，或複製 prompt 之後改過轉譜設定、音符。請重新複製 prompt',
    'wrong-part': '這份回覆的段落編號不對，請確認貼的是這首的回覆',
  },
};
