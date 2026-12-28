const tolerances = { loose: '寬鬆', normal: '標準', strict: '嚴格' };

/** 「聽我彈」的設定與統計（ListenPanel） */
export default {
  headphones: '我戴著耳機',
  headphonesOn: '和弦聲照常播放',
  headphonesMuted: '沒戴耳機：聽的時候先關掉和弦聲',
  headphonesAdvice: '建議戴耳機',
  tolerance: '判斷標準',
  /** id 是 listenTiming.ts 的 ToleranceId */
  toleranceOption: (id: keyof typeof tolerances, ms: number) => `${tolerances[id]}（±${ms} ms）`,
  bleedNote: '喇叭放的和弦聲會被麥克風當成你在刷，所以沒戴耳機時，聽你彈的期間先關掉和弦聲；節拍器換成比較高的「嗶」，麥克風會自動忽略它。',
  stoppedInBackground: '切到別的分頁或 App 時已經關掉麥克風，要繼續請再按一次「開啟麥克風」。',

  calibratingLead: <T>(strong: (text: string) => T, lead: number, step: number) => [strong('校準中'), `：先聽 ${lead} 下抓速度（${step} / ${lead}）`],
  calibratingStrum: <T>(strong: (text: string) => T, step: number, count: number) => [strong('校準中'), `：跟著嗶聲刷下去（${step} / ${count}）`],
  heard: (n: number) => `聽到 ${n} 下`,
  cancel: '取消',
  calibrated: (ms: number) => `已校準：這台裝置的延遲約 ${ms} ms`,
  notCalibrated: '還沒校準：校準後才會顯示準、早、晚',
  calibrate: '校準延遲',
  recalibrate: '重新校準',
  calibrationDone: (ms: number, used: number, spread: number) => `校準好了：延遲 ${ms} ms（${used} 下，差異 ±${spread} ms）。`,
  calibrationTooFew: (used: number) => `只聽到 ${used} 下，沒辦法校準。靠近麥克風一點、刷大聲一點，再試一次。`,
  calibrationUneven: (spread: number) => `每一下差太多（±${spread} ms），再試一次：跟著嗶聲穩穩地刷。`,
  calibrationHelp: (lead: number, count: number) =>
    `按「校準延遲」後會先響 ${lead} 下嗶聲，接著跟著再響的 ${count} 下刷下去（任何和弦都可以）。 每台裝置的麥克風與喇叭延遲不同，校準一次就會記在這台裝置上。`,

  /** 還沒校準時狀態燈旁的提醒 */
  reminder: '還沒校準延遲',
  tally: (onTime: number, early: number, late: number, missed: number) => `準 ${onTime}・早 ${early}・晚 ${late}${missed ? `・漏掉 ${missed}` : ''}`,
};
