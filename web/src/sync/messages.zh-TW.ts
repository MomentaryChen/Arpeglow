/** 同步狀態，與兩台裝置同時改同一份和弦譜時留下的副本 */
export default {
  syncing: '同步中',
  progress: (done: number, total: number) => `同步中 ${done} / ${total}`,
  synced: '已同步',
  paused: '同步暫停（連不上伺服器）',
  failed: '同步失敗，稍後會再試',
  takenDown: (n: number) => `有 ${n} 筆沒辦法同步（已依權利人通知從雲端移除，請看帳號頁的通知）`,
  notYet: (n: number) => `有 ${n} 筆還沒同步，稍後重新整理會再試`,
  refused: (n: number) => `有 ${n} 筆沒辦法同步（空間不足或檔案太大）`,
  /** 副本的標題。會存進使用者的譜；改寫法時 conflictTitle.ts 認得的寫法也要加 */
  conflictCopy: (title: string) => `${title}（衝突副本）`,
};
