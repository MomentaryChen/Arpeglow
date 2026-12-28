/** 後台分頁：順序 = 側邊欄順序；group 相同的放在同一區。名稱與說明在文字目錄的 tabs、navGroups */
export const TABS = [
  { key: 'overview', icon: '📊', group: 'operations' },
  { key: 'reports', icon: '🚩', group: 'operations' },
  { key: 'featured', icon: '⭐', group: 'operations' },
  { key: 'blocklist', icon: '⛔', group: 'content' },
  { key: 'accounts', icon: '📮', group: 'content' },
  { key: 'cache', icon: '🗄️', group: 'content' },
  { key: 'settings', icon: '⚙️', group: 'system' },
  { key: 'audit', icon: '🧾', group: 'system' },
  { key: 'users', icon: '👥', group: 'system' },
  { key: 'account', icon: '🔐', group: 'system' },
] as const;

export type Tab = (typeof TABS)[number]['key'];

export const tabMeta = (k: Tab) => TABS.find((t) => t.key === k)!;
