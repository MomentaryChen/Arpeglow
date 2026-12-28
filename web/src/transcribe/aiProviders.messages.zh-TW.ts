/** AI 服務的說明、錯誤，與選服務的欄位（AiServiceFields.tsx）。轉譜頁與和弦譜編輯頁共用 */
export default {
  /** 只有各語言說法不同的；服務與公司的名字相同的寫在 aiProviders.ts */
  providers: {
    openai: { note: 'ChatGPT 的訂閱不包含 API 額度，要在 OpenAI 平台另外付費。只有訂閱的話，請改用「複製 prompt」。' },
    gemini: {
      keyHint: 'AI Studio 的 key',
      note: 'gemini-helium 有免費額度；用免費額度時，Google 會拿送出的資料改進產品。gemini-4-carbon、gemini-4-neon 要付費。',
    },
    openrouter: { detail: '一把 key 用多家模型' },
    bailian: {
      label: '阿里雲百煉',
      detail: '智譜 GLM、通義千問',
      company: '阿里雲',
      note: '要用百煉「華北2（北京）」的 key。智譜（Zhipu）自己的 key 在這裡不能用，因為智譜不開放網頁直接呼叫；有智譜帳號的話，請改用「複製 prompt」，貼到智譜清言或其他 AI。',
    },
    deepseek: { company: '深度求索' },
  },
  /** 營運的公司所在地 */
  places: { us: '美國', cn: '中國大陸' },
  errors: {
    key: 'API key 不能用，請確認有貼完整、沒有停用',
    model: '找不到這個模型，或這把 key 不能用它。請確認模型名稱',
    quota: '這把 key 的額度用完了，或還沒設定付款方式',
    region: '這個 AI 服務不開放你所在的地區使用，請換一個服務',
    busy: 'AI 服務忙線或超過使用頻率，請過一下再試',
    network: '連不上 AI 服務。請檢查網路；公司網路或組織設定也可能擋住瀏覽器直接呼叫，可以改用「複製 prompt」',
    cut: 'AI 的回覆太長被截斷，請再試一次或換一個模型',
    refused: 'AI 拒絕回答這一段，請再試一次或換一個模型',
    empty: 'AI 沒有回任何內容，請再試一次',
    other: 'AI 服務回報錯誤，請稍後再試',
  },

  service: 'AI 服務',
  groups: { us: '國際服務', cn: '中國大陸可以使用' },
  /** 選單裡的一項，detail 可能是空的 */
  option: (label: string, detail: string) => (detail ? `${label}（${detail}）` : label),
  model: '模型',
  apiKey: <T>(link: (text: string) => T, service: string) => ['API key（', link(`到 ${service} 建立`), '）'],
  remember: '記住這把 key',
  rememberHint: '存在這個瀏覽器裡，共用的電腦請不要勾。沒勾的話，重新整理就會忘記',
};
