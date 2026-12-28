import type { DrillStroke } from '@arpeglow/midi-core/tapDrill';

const STROKES: Record<DrillStroke | '-', string> = { D: '下', U: '上', X: '切音', '-': '空' };

export default {
  readyPiano: '先聽四下預備拍，再照著譜拍，每一題拍兩遍。用空白鍵或下面的按鈕，接上的琴按任何一個鍵也可以。',
  readyStrings: '手像刷弦一樣一直上下擺，看到深色的箭頭才「刷」下去。先聽四下預備拍，每一題刷四遍。用空白鍵或下面的按鈕。',
  noPiano: '沒有琴就用空白鍵。',
  speed: '速度',
  speeds: { slow: '慢', normal: '標準', fast: '快' },
  /** 讀給螢幕報讀聽的節奏型 */
  strumPattern: (strokes: readonly (DrillStroke | '-')[]) => `一小節的刷法：${strokes.map((s) => STROKES[s]).join('、')}`,
  notePattern: (figures: readonly { beats: number; rest: boolean }[]) => `兩小節的節奏：${figures.map((f) => `${f.beats} 拍${f.rest ? '休止' : ''}`).join('、')}`,
  /** 判定，寫在每個音符或箭頭下面。只放得下一個字：十六分音符會擠在一起 */
  marks: { onTime: '準', early: '早', late: '晚', missed: '漏' },

  listening: '先聽一次…',
  countIn: '預備…',
  pass: (n: number, total: number) => `第 ${n} / ${total} 遍`,
  counts: (onTime: number, early: number, late: number, missed: number, extra: number) =>
    `準 ${onTime}、早 ${early}、晚 ${late}、漏掉 ${missed}${extra > 0 ? `、多拍 ${extra}` : ''}`,
  readyWhenYouAre: '準備好就按開始',
  /** 大按鈕 */
  pad: { tap: '拍', strum: '刷' },
  padSpace: '空白鍵也可以',
  results: '看結果',
  next: '下一題',
  listen: '先聽一次',
  stop: '停止',

  onTime: '準',
  early: '早',
  late: '晚',
  missed: '漏掉',
  extra: '多拍',
  average: '平均',
  /** 平均差多少毫秒，正的是晚 */
  offset: (ms: number) => (ms === 0 ? '剛好' : `${ms > 0 ? '晚' : '早'} ${Math.abs(ms)} 毫秒`),
  latency: '你每一下都晚差不多的時間，可能是藍牙耳機或喇叭的延遲。改用有線耳機或電腦喇叭再試一次。',
  steadyStrings: (instrument: string) => `很穩！拿起${instrument}，按一個和弦，用同樣的刷法刷刷看。`,
  /** key 是 midi-core tapDrill.ts 的 TapAdvice */
  advice: {
    good: '很穩！',
    missed: '有幾下沒拍到。先按「先聽一次」，或選慢速，跟著數「1 2 3 4」。',
    extra: '多拍了幾下。空的地方手也要照樣數拍子，只是不拍下去。',
    early: '大多拍早了。等聽到嘀嗒再拍，不要搶。',
    late: '大多拍晚了。心裡先數出下一拍，手跟著嘀嗒一起落下。',
    uneven: '有時早、有時晚。選慢速再練一次，先求穩再加快。',
  },
};
