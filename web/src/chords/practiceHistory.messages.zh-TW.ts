/** 一次和弦跟彈。judged：有算出準確率時的次數 */
export interface SessionText {
  min: number;
  sec: number;
  tempo: number;
  mic: boolean;
  judged: { pct: number; onTime: number; early: number; late: number } | null;
}

/** 和弦跟彈的紀錄：跟彈頁的「最近練習」、練習首頁的摘要與「清除全部」 */
export default {
  // 多久以前；也會放進別的句子（lastPractice、removeLabel）
  justNow: '剛剛',
  minutesAgo: (n: number) => `${n} 分鐘前`,
  hoursAgo: (n: number) => `${n} 小時前`,
  yesterday: '昨天',
  daysAgo: (n: number) => `${n} 天前`,

  recent: '最近練習',
  best: (pct: number) => `最佳：換和弦 ${pct}% 準`,
  session: ({ min, sec, tempo, mic, judged }: SessionText) =>
    `${min ? `${min} 分 ${sec} 秒` : `${sec} 秒`}・${tempo} BPM${
      judged
        ? `・準 ${judged.pct}%（準 ${judged.onTime}、早 ${judged.early}、晚 ${judged.late}）`
        : mic
          ? '・判斷到的換和弦太少（或還沒校準），沒有算準確率'
          : '・沒開麥克風'
    }`,
  remove: '刪除',
  removeLabel: (when: string) => `刪除 ${when} 的練習紀錄`,
  notPersistent: '這個瀏覽器不能把紀錄存在裝置上（可能是隱私模式），重新整理後就會不見。',

  lastPractice: (when: string, bestPct: number | undefined) => `上次練習 ${when}${bestPct !== undefined ? `・換和弦最佳 ${bestPct}% 準` : ''}`,

  records: '練習紀錄',
  recordCount: (n: number, synced: boolean) =>
    `這台裝置上有 ${n} 筆和弦練習紀錄${synced ? '（私人同步到你的帳號，只有你看得到）' : '（只存在這個瀏覽器，不會上傳）'}。`,
  clearAll: '清除全部',
  clearAsk: (n: number, synced: boolean) =>
    synced
      ? `要清除全部 ${n} 筆和弦練習紀錄嗎？帳號裡同步的紀錄也會一起刪除，清除後不能復原。`
      : `要清除這台裝置上全部 ${n} 筆和弦練習紀錄嗎？清除後不能復原。`,
};
