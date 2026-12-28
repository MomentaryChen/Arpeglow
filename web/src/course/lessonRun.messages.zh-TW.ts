/** 練完入門課程的一課：完成了，或還差什麼 */
const scoreNames = { wait: '正確率', rhythm: '準時率', chords: '換和弦準時' };

export default {
  /** saved：進度有沒有存進這個瀏覽器 */
  passed: <T>(n: number, saved: boolean, strong: (text: string) => T) => [strong(`入門課程第 ${n} 課完成`), saved ? '' : '（這個瀏覽器不能存進度，重新整理後就看不到）'],
  /** reason：下面 missed、scoreShort 的一句 */
  notYet: <T>(n: number, reason: string, strong: (text: string) => T) => [strong(`入門課程第 ${n} 課`), `：${reason}`],
  missed: {
    trial: '這一輪是試玩（螢幕鍵盤或電腦鍵盤），不算完成。接上琴或用麥克風，從頭彈到尾就會記下來。',
    hand: '這一課要兩手一起彈完才算完成。',
    partial: '從第一個音彈到最後，才算完成這一課。',
    unheardStrums: '開麥克風、校準好延遲再彈一次，聽得到你刷弦才能算完成。',
    unheardNotes: '這一輪沒有聽到你彈的音，還不算完成。',
  },
  scoreShort: (mode: keyof typeof scoreNames, pct: number, need: number) => `這次${scoreNames[mode]} ${pct}%，${need}% 以上就完成這一課。可以放慢再練。`,
  next: (title: string) => `下一課：${title}`,
  courseDone: '整套入門課程的最後一課練完了。',
};
