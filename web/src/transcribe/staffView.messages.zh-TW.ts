export default {
  title: '五線譜',
  hint: '譜面往左流到播放線時彈奏，點譜面可以跳到該位置',
  bpmHint: '這份音樂沒有拍子資訊，速度是從音符猜的；不對的話調成曲子實際的速度，音符的長短才會對',
  zoomOut: '縮小',
  zoomIn: '放大',
  layoutFailed: '這首曲子排版失敗了',

  loopStart: '循環開始',
  loopEnd: '循環結束',
  bar: (n: number) => `第 ${n} 小節`,
  /** 拖到一半選到的範圍；寬度上限約 104 px */
  bars: (first: number, last: number) => (first === last ? `第 ${first} 小節` : `第 ${first}–${last} 小節`),
  /** 寬度上限約 104 px（StaffLoopOverlay 的 CLEAR_W，含 ✕） */
  clearLoop: '取消循環',
};
