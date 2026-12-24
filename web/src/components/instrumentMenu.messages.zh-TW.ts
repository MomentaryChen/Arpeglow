/** 導覽列放不下三格樂器切換時的選單 */
export default {
  button: '切換樂器',
  buttonLabel: (instrument: string) => `樂器：${instrument}，切換樂器`,
  title: '選擇樂器',
  hint: '選你彈的樂器，整個網站會跟著換',
  families: { keyboard: '鍵盤', fretted: '撥弦', melodic: '旋律樂器', percussion: '打擊' },
};
