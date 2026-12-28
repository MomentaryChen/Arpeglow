/** 帳號選單、登入導回來的提示，帳號頁也用。登入服務的名稱（Google…）不翻譯，在 signinText.ts */
export default {
  /** 測試用的假登入（AUTH_STUB=1）。stub2 的名稱不要是 stub 的延伸，免得測試的按鈕名稱互相包含 */
  testProviders: { stub: '測試帳號', stub2: '另一個測試帳號' },
  signInWith: (provider: string) => `使用 ${provider} 登入`,
  offline: '目前離線，連上網路後才能登入。',
  optional: '登入是選用的，只用來在不同裝置之間同步你的資料。不登入一樣可以使用所有功能。',

  signedInNow: '已登入',
  syncs: '資料會在你的裝置之間同步。',
  unread: (n: number) => `有 ${n} 則未讀通知`,
  accountAndData: '帳號與資料',
  signOut: '登出…',

  closeNotice: '關閉提示',
  done: '已登入。',
  failed: '登入失敗，請再試一次。',
  /** key 是 server/src/account/routes.ts 的 SIGNIN_ERROR_CODES */
  errors: {
    FLOW_EXPIRED: '登入逾時或已經用過，請再試一次。',
    STATE_MISMATCH: '登入驗證沒有通過，請重新登入。',
    ACCESS_DENIED: '已取消登入。',
    PROVIDER_ERROR: '登入服務暫時無法使用，請稍後再試。',
    TOKEN_INVALID: '無法確認登入身分，請再試一次。',
    SERVER_ERROR: '伺服器發生錯誤，請稍後再試。',
    IDENTITY_IN_USE: '這個登入方式已經連結到另一個帳號。',
    ALREADY_LINKED: '這個帳號已經連結了同一種登入方式的另一個帳號。',
    SESSION_EXPIRED: '登入已經過期，請重新登入後再試一次。',
    ACCOUNT_CLOSED: '這個帳號因多次侵權已被停用，雲端資料已刪除。有疑問請寫信到「關於」頁的聯絡信箱。',
  },

  linked: (provider: string) => `已連結 ${provider}，之後也可以用它登入這個帳號。`,
  /** reason：errors 或 linkRetry 其中一句 */
  linkFailed: (provider: string, reason: string) => `無法連結 ${provider}：${reason}`,
  linkRetry: '請再試一次。',
  /** 連結第二個登入方式時意思不同的代碼；沒列出的用 errors */
  linkErrors: {
    IDENTITY_IN_USE: (p: string) => `這個 ${p} 帳號已經連結到另一個帳號，無法連結。請先登入那個帳號刪除它，或改用其他 ${p} 帳號。`,
    ALREADY_LINKED: (p: string) => `這個帳號已經連結了另一個 ${p} 帳號。要換的話，請先取消連結原本的。`,
    SESSION_EXPIRED: (_p: string) => '登入已經過期，請重新登入後再連結。',
    ACCESS_DENIED: (_p: string) => '已取消連結。',
  },
};
