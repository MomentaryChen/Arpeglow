/** 帳號頁（/account）：登入方式、雲端空間、通知、匯出、刪除帳號 */
export default {
  title: '帳號',
  signinClosed: '這個網站目前沒有開放登入。不登入一樣可以使用所有功能。',
  offline: '目前離線，連上網路後才能登入或查看帳號。',
  notSignedIn: '你還沒有登入。',
  loading: '載入中…',
  loadFailed: '帳號資料載入失敗，請稍後重新整理。',

  methods: '登入方式',
  createdOn: (date: string) =>
    `帳號建立於 ${date}。本站只向登入服務取得一組代號，不會取得你的 e-mail、名字或大頭貼；頭像是依帳號代號自動產生的圖案。`,
  linkedOn: (date: string) => `${date} 連結`,
  notLinked: '尚未連結',
  link: '連結',
  linkLabel: (provider: string) => `連結 ${provider}`,
  unlink: '取消連結',
  unlinkLabel: (provider: string) => `取消連結 ${provider}`,
  onlyMethod: '這是目前唯一的登入方式，不能取消連結；先連結另一種登入方式才能取消。',
  linkHelp: '連結其他登入方式後，用任何一個登入都會進到同一個帳號。已經用來建立其他帳號的登入方式不能連結（不會合併帳號）。',
  unlinkText: (provider: string) => `取消後就不能再用這個 ${provider} 帳號登入這個帳號，雲端上的資料不受影響。已經登入的裝置會保持登入。`,
  unlinkNote: (provider: string) => `之後再用這個 ${provider} 帳號登入，會建立一個新的空帳號。`,
  working: '處理中…',
  unlinked: (provider: string) => `已取消連結 ${provider}。`,
  unlinkErrors: {
    last: '這是唯一的登入方式，不能取消連結。',
    signedOut: '登入已經過期，請重新登入後再試一次。',
    gone: '這個登入方式已經不在帳號上了。',
    network: '取消連結失敗，請確認網路連線後再試一次。',
    other: (status: number) => `取消連結失敗（${status}），請稍後再試。`,
  },

  storage: '雲端空間',
  usage: (used: string, quota: string) => `已使用 ${used}，上限 ${quota}。`,

  notices: '通知',
  noticesFailed: '通知載入失敗，請稍後重新整理。',
  noNotices: '沒有通知。',
  /** 站內通知的種類（docs/account-sync-design.md §10.1）→ 標題 */
  noticeTitles: {
    takedown: '已依權利人通知從雲端移除',
    takedown_lifted: '已解除移除，可以再同步',
    account_closed: '帳號已停用',
  },
  otherNotice: '通知',
  /** 通知裡的項目：title 是使用者取的標題，沒有時是 id */
  noticeItems: {
    chordSheet: (title: string) => `和弦譜「${title}」`,
    song: (title: string) => `曲子「${title}」`,
    tabFile: (title: string) => `TAB 檔「${title}」`,
  },
  otherNoticeItem: (title: string) => `項目「${title}」`,
  /** reason：營運者寫的原因，不翻譯 */
  noticeReason: (reason: string) => `原因：${reason}`,
  takedownHelp:
    '這些項目已從雲端刪除，其他裝置同步後也會刪掉；這台裝置上如果還有，也不會再上傳。如果你認為這是誤會，可以附上帳號代號，透過「關於」頁的聯絡信箱提出說明。',
  noticeRead: '我知道了',

  accountId: '帳號代號',
  copy: '複製',
  copied: '已複製',
  accountIdHelp: '聯絡我們處理帳號問題時（例如對移除提出異議）請附上這組代號。代號不含任何個人資料，別人拿到也無法登入你的帳號。',

  exportTitle: '匯出資料',
  exportText: '下載這個帳號在雲端上的所有資料（同步的和弦譜、曲子、練習紀錄等），格式是 NDJSON。',
  exportButton: '匯出我的資料',
  signOutTitle: '登出',
  signOutText: '登出時可以選擇保留或清除這台裝置上的資料。',
  signOutButton: '登出…',

  deleteTitle: '刪除帳號',
  deleteText: '刪除帳號會永久刪除雲端上屬於這個帳號的所有資料，包括同步的資料與帳號的練習紀錄，無法復原。',
  deleteButton: '刪除帳號…',
  deleteWarning: <T>(strong: (text: string) => T) => [
    '這會',
    strong('永久刪除'),
    '雲端上屬於這個帳號的所有資料，並清除這台裝置上的資料。其他裝置上還沒刪掉的資料會留在那些裝置上。',
  ],
  /** 要使用者自己打的字。只在畫面上比對，送給伺服器的固定是 DELETE，所以可以翻譯 */
  confirmWord: '刪除',
  confirmLabel: (word: string) => `請輸入「${word}」確認`,
  deleteForever: '永久刪除帳號',
  deleting: '刪除中…',
  deleteErrors: {
    network: '刪除失敗，請確認網路連線後再試一次。',
    signedOut: '登入已經過期，請重新登入後再刪除。',
    unavailable: '目前還不能刪除帳號，請稍後再試。',
    other: (status: number) => `刪除失敗（${status}），請稍後再試。`,
  },
  cancel: '取消',
};
