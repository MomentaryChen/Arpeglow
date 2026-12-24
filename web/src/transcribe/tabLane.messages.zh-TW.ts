/** 一個位置。string 是第幾弦（1 = 最細），fret 0 是空弦 */
type Place = { string: number; fret: number };
const place = ({ string, fret }: Place) => `${string} 弦${fret ? ` ${fret} 格` : '空弦'}`;
const cell = (name: string, fret: number) => (fret === 0 ? `${name}弦 空弦` : `${name}弦 ${fret}品`);

export default {
  // ── 跑道 ──
  /** 其他的判定（準、早、晚、漏掉）在 core/music */
  wrongNote: '錯音',
  laneLabel: (instrument: string, fingers: boolean) =>
    `${instrument}指法跑道：1 弦在最上面，大字是第幾品，0 是空弦${fingers ? '，旁邊的小圓寫手指號碼（1 食指、2 中指、3 無名指、4 小指）' : ''}，往左滑到判定線時彈，淡藍底是下一小節`,
  /** 畫在弦號旁邊，寬度約 30 px：烏克麗麗 4 弦是高音 G 還是低音 G */
  laneString4: (note: string, low: boolean) => `${low ? '低' : '高'}${note}`,
  /** 同時彈的幾個位置，由細的弦到粗的弦 */
  places: (list: Place[]) => list.map(place).join('、'),
  chord: (name: string) => `${name} 和弦`,
  manyStrings: (n: number) => `${n} 根弦一起彈`,
  /** 左手手指；key 是手指編號，0 是空弦 */
  fingers: { 0: '空弦', 1: '食指', 2: '中指', 3: '無名指', 4: '小指' },
  /** what 是 places、chord 或 manyStrings；finger 空的就不寫。aside：窄的畫面不顯示的部分 */
  sayNow: <T>(what: string, finger: string, aside: (text: string) => T) => [what, finger && aside(`，${finger}`)],
  sayNext: <T>(what: string, finger: string, aside: (text: string) => T) => [`再來 ${what}`, finger && aside(`，${finger}`)],
  sayLast: '最後一個，讓它響完',
  stats: '這次練習的成績',
  score: '分數',
  combo: '連擊',
  accuracy: '準確率',
  accuracySection: '這一段準確率',
  hint: (canPick: boolean, fingers: boolean) => `${canPick ? '點數字可以換位置，◆＝改過。' : ''}${fingers ? '小圓＝手指（程式推算）' : '數字＝第幾品，0＝空弦'}`,
  showFingers: '顯示手指',

  // ── 光軌 ──
  trailTitle: '這首歌的光軌',
  trailDetail: '彈中的音浮上來接成一條弧，漏掉的音留一個暗的空位。',
  trailShow: '顯示光軌',
  trailHidden: '光軌已收起',
  /** current：正在彈第幾段；整首彈完是 null */
  trailLabel: (instrument: string, current: number | null, sections: number, lit: number, missed: number) =>
    `${instrument}光軌：${current === null ? '整首彈完' : `正在彈第 ${current} 段（共 ${sections} 段）`}，彈中 ${lit} 組、漏掉 ${missed} 組`,
  /** 段落標籤畫在弧的旁邊，放不下就不畫 */
  section: (n: number) => `第 ${n} 段`,
  sectionOf: (n: number, count: number) => `第 ${n} 段（共 ${count} 段）`,
  sectionPlaying: '正在彈',
  sectionListening: '正在播',
  sectionScore: (lit: number, tried: number) => `${lit}／${tried}`,

  // ── 指板 ──
  fretboard: (instrument: string, lowG: boolean) => `${instrument}指板${lowG ? '（低音 G）' : ''}`,
  position: (n: number) => `第 ${n} 把位`,
  positionShift: (n: number) => `移到第 ${n} 把位`,
  /** 品數那一列的第 0 格，寬度約 40 px */
  open: '空',
  lowG: '低音 G：4 弦比 3 弦低',
  /** name 是空弦音高（E2），不是按下去的音 */
  cell,
  cellFinger: (name: string, fret: number, finger: string, fromFile: boolean) => `${cell(name, fret)}，${finger}（${fromFile ? '檔案寫的' : '程式推算'}）`,
  legendNow: '現在要彈',
  legendNext: '下一個（先把手移過去）',
  legendHit: '彈對了',
  legendWrong: '按錯',
  legendFingers: (fromFile: boolean) =>
    `圓點裡的數字＝手指：1 食指、2 中指、3 無名指、4 小指（${fromFile ? '照檔案寫的手指，檔案沒寫的由程式推算' : '指法由程式推算'}）`,
  legendHelp: '最上面是最細的弦，跟六線譜一樣。格子可以直接點',
};
