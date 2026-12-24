/**
 * 是不是「另外打包的頁面下載失敗」（import() 或它的 CSS）。各瀏覽器的訊息不同：
 * Chrome、Firefox、Safari，最後一個是 Vite 預先載入 CSS 失敗。
 */
export const isLoadError = (e: unknown): boolean =>
  e instanceof Error &&
  /dynamically imported module|importing a module script failed|unable to preload css/i.test(e.message);
