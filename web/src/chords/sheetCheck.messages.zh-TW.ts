import type { FindingParams } from '@arpeglow/midi-core/sheetCheck';

/**
 * 編輯頁的「檢查」。quality、invalid…是 midi-core sheetCheck.ts 的 FindingKind，參數見那裡的 FindingParams：
 * title、detail 是說明，fix 是一鍵修改的按鈕，fixed 是按過之後的說明（旁邊是「還原」）
 */
export default {
  quality: {
    title: (p: FindingParams['quality']) => `「${p.chord}」可能是「${p.to}」`,
    detail: (p: FindingParams['quality']) =>
      `這首其他地方用了 ${p.count} 次 ${p.usual}，${p.chord} 的 ${p.third} 音也不在這首的調裡，可能${p.missingMinor ? '漏寫' : '多寫'}了 m。彈彈看，哪個跟歌曲合就用哪個。`,
    fix: (p: FindingParams['quality']) => `改成 ${p.to}`,
    fixed: (p: FindingParams['quality']) => `已改成 ${p.to}`,
  },
  invalid: {
    title: (p: FindingParams['invalid']) => (p.chord ? `看不懂「${p.chord}」` : '方括號裡沒有和弦'),
    detail: (p: FindingParams['invalid']) =>
      p.simpler
        ? `這裡還不支援這個和弦，跟彈時會跳過。${p.to} 少了一兩個音，聽起來很接近。`
        : '跟彈時會跳過。檢查拼法，例如 Am、G7、C/E、F#m；不是和弦的話拿掉方括號。',
    fix: (p: FindingParams['invalid']) => `改成 ${p.to}`,
    fixed: (p: FindingParams['invalid']) => `已改成 ${p.to}`,
  },
  repeat: {
    title: (p: FindingParams['repeat']) => `「${p.comment}」不會重複彈`,
    detail: (p: FindingParams['repeat']) =>
      p.times !== null
        ? `這裡把它當成註解，所以上一行小節只會彈一次。要彈 ${p.times} 次，就把那一行寫 ${p.times} 次。`
        : '這裡把它當成註解，所以前面的小節只會彈一次。要重複的話，把那幾行小節再寫一次。',
    fix: (p: FindingParams['repeat']) => `把小節寫成 ${p.times} 次`,
    fixed: (p: FindingParams['repeat']) => `已把小節寫成 ${p.times} 次`,
  },
  beats: {
    title: (p: FindingParams['beats']) => `「${p.chords.join('、')}」可能各只有 ${p.beats} 拍`,
    detail: (p: FindingParams['beats']) =>
      `這幾個和弦唱的字比同一段其他和弦少，可能是兩個合成一小節。改了之後這一段從 ${p.barsBefore} 小節變成 ${p.barsAfter} 小節。這是用字數猜的，請跟著歌曲數拍子確認。`,
    fix: (p: FindingParams['beats']) => `改成各 ${p.beats} 拍`,
    fixed: (p: FindingParams['beats']) => `已改成各 ${p.beats} 拍`,
  },
  key: {
    title: (p: FindingParams['key']) => `沒有寫調，看起來是 ${p.candidates.join(' 或 ')} 調`,
    detail: (p: FindingParams['key']) =>
      `從和弦推算的${p.capo ? '，照譜上的和弦算，不含移調夾' : ''}。${p.key ? '寫上去，清單和移調就會照這個調顯示。' : `兩個調用的音一樣，聽整首停在哪個和弦比較穩，再加一行，例如 {key: ${p.candidates[0]}}。`}`,
    fix: (p: FindingParams['key']) => `加上 {key: ${p.key}}`,
    fixed: (p: FindingParams['key']) => `已加上 {key: ${p.key}}`,
  },
  tempo: {
    title: '沒有寫速度',
    detail: (p: FindingParams['tempo']) => `跟彈會先用每分鐘 ${p.bpm} 拍，練習時可以調。知道的話加一行，例如 {tempo: 72}。`,
  },
  sections: {
    title: (p: FindingParams['sections']) => (p.only === null ? '沒有分段落' : `整首都算在「${p.only}」裡`),
    detail: (p: FindingParams['sections']) =>
      p.only === null
        ? '在每一段前面加一行「主歌：」或「副歌：」，練習時比較好找到位置、只練一段。'
        : '只有一個段落標籤，後面全部都跟著它。在主歌、副歌前面各加一行「主歌：」「副歌：」就會分開。',
  },

  heading: '檢查',
  summary: (checks: number, hints: number) =>
    [checks && `${checks} 個地方要確認`, hints && `${hints} 個小提醒`].filter(Boolean).join('、') || '沒有發現問題',
  checks: '要確認的地方',
  hints: '小提醒',
  more: (n: number) => `看其他 ${n} 個`,
  line: (n: number) => `第 ${n} 行`,
  /** 按鈕只寫 line，這是給螢幕閱讀器的 */
  goToLine: (n: number) => `到第 ${n} 行`,
  /** 套用 AI 建議之後的說明，旁邊是「還原」 */
  aiApplied: (n: number) => `已套用 ${n} 項 AI 建議`,
  undo: '還原',
  note: '自動檢查只看和弦、字數和寫法，聽不到歌曲。沒有列出來的也可能是錯的，請邊彈邊聽。',
  askAi: '用自己的 AI 再檢查一次',
  loading: '載入中…',
};
