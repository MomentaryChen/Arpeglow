/**
 * 註冊 service worker（sw/sw.ts）。只在正式 build：開發伺服器沒有 /sw.js，e2e 也不受影響。
 * 這段在首頁入口裡，保持很小。
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // 告訴它這一頁已經載入哪些檔案：第一次來時它還沒接手，沒看到那些下載
  const report = () =>
    void sw.ready.then((r) => r.active?.postMessage(performance.getEntriesByType('resource').map((e) => e.name)));
  sw.addEventListener('controllerchange', report);
  addEventListener('load', () => {
    // 註冊失敗（例如瀏覽器設定擋掉）就跟以前一樣要連網路
    sw.register('/sw.js').catch(() => {});
    if (!sw.controller) report();
  });
}
