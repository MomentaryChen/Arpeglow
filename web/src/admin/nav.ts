/** 後台分頁：順序 = 側邊欄順序；group 相同的放在同一區 */
export const TABS = [
  { key: 'overview', label: '總覽', icon: '📊', hint: '流量、搜尋與配額一覽', group: '營運' },
  { key: 'reports', label: '檢舉', icon: '🚩', hint: '使用者回報的侵權、失效連結', group: '營運' },
  { key: 'featured', label: '精選影片', icon: '⭐', hint: '顯示在「找曲子」頁推薦影片最上方', group: '營運' },
  { key: 'blocklist', label: '封鎖清單', icon: '⛔', hint: '不會出現在搜尋結果的影片、頻道與連結', group: '內容' },
  { key: 'accounts', label: '使用者下架', icon: '📮', hint: '依權利人通知移除使用者同步的內容、停用重複侵權的帳號', group: '內容' },
  { key: 'cache', label: '快取', icon: '🗄️', hint: '搜尋快取與 YouTube 配額', group: '內容' },
  { key: 'settings', label: '設定', icon: '⚙️', hint: '覆寫環境變數的站台設定', group: '系統' },
  { key: 'audit', label: '稽核紀錄', icon: '🧾', hint: '所有管理操作的紀錄', group: '系統' },
  { key: 'users', label: '管理員', icon: '👥', hint: '後台帳號與兩步驟驗證', group: '系統' },
  { key: 'account', label: '我的帳號', icon: '🔐', hint: '密碼與信任裝置', group: '系統' },
] as const;

export type Tab = (typeof TABS)[number]['key'];

export const tabMeta = (k: Tab) => TABS.find((t) => t.key === k)!;
