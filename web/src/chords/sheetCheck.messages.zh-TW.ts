/** 和弦譜自動檢查的說明。key 是 midi-core sheetCheck.ts 的 FindingKind；其餘種類還在 sheetCheck.ts 裡 */
export default {
  tempo: {
    title: '沒有寫速度',
    detail: (bpm: number) => `跟彈會先用每分鐘 ${bpm} 拍，練習時可以調。知道的話加一行，例如 {tempo: 72}。`,
  },
};
