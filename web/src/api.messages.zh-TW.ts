/** 首頁入口就有的，只放一句；各種錯誤的說明在 apiErrors.messages.*.ts，出錯時才下載 */
export default {
  failed: (status: number) => `請求失敗（${status}）`,
};
