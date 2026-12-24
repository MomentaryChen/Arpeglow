/** 關於、服務條款、隱私權政策共用的：外框、「未設定」、刪除紀錄的按鈕與訊息。內文在 About / Terms / Privacy.<語言>.tsx */
export default {
  effectiveDate: <T,>(date: T) => ['生效日期：', date],
  backHome: '← 回首頁',
  /** 設定沒填時用紅字顯示 */
  missing: {
    contactEmail: '【聯絡信箱 CONTACT_EMAIL：未設定】',
    operatorName: '【營運者名稱 OPERATOR_NAME：未設定】',
    effectiveDate: '【生效日期 LEGAL_EFFECTIVE_DATE：未設定】',
    governingLaw: '【準據法 GOVERNING_LAW：未設定】',
  },
  /** 只在譯文的最上面顯示（中文版不顯示）；連結打開中文版 */
  translationNotice: <T,>(link: (text: string) => T) => ['本頁是為了方便閱讀而提供的翻譯。以繁體中文版為準；兩者有任何出入時，適用繁體中文版。', link('閱讀繁體中文版')],

  deleteMine: '刪除我的使用紀錄',
  deleteConfirm:
    '確定要刪除這個瀏覽器在本站的匿名使用紀錄（包括沒有登入時的跟彈練習分數）嗎？\n登入帳號的資料不會被刪除；要刪除帳號的資料，請到帳號頁刪除帳號。',
  /** players：練習人的數目，可能是 0 */
  deleteDone: (events: number, players: number) =>
    `已刪除 ${events} 筆紀錄${players ? `、${players} 個練習人的分數` : ''}，並已移除這個瀏覽器的匿名 ID。帳號的資料沒有變動。`,
  deleteFailed: '刪除失敗，請稍後再試，或寫信與我們聯絡。',

  /** AI 服務與營運的公司。名稱本身是中文的才寫在這裡，其他的用 aiProviders.ts 的 */
  aiNames: {
    bailian: { label: '阿里雲百煉', company: '阿里雲' },
    deepseek: { label: 'DeepSeek', company: '深度求索' },
  },
  aiService: (label: string, company: string) => `${label}（${company}）`,
};
