/** string 是第幾弦（1 = 最細），fret 0 是空弦 */
const place = (string: number, fret: number) => `${string} 弦${fret === 0 ? '空弦' : ` ${fret} 格`}`;
const fretText = (fret: number) => (fret === 0 ? '空弦' : ` ${fret} 格`);

/** 「改指法」面板與好不好按的檢查 */
export default {
  title: '改指法',
  findingsTitle: '檢查結果',
  close: '關閉',
  backToFindings: '回檢查結果',
  bar: (n: number) => `第 ${n} 小節`,

  // ── 檢查結果 ──
  lead: (n: number) => (n ? `有 ${n} 處可能不好按。點小節就到那裡，可以換位置。` : '沒有發現不好按的地方。'),
  /** key 是 playCheck.ts 的 FindingKind。advice：可以怎麼辦 */
  kinds: {
    unplaced: { title: (n: number) => `沒有地方彈（${n} 處）`, advice: '把同時的音換到別的弦，或分開彈。' },
    clash: { title: (n: number) => `兩個音在同一根弦（${n} 處）`, advice: '把其中一個換到別的弦。' },
    stretch: { title: (n: number) => `手張不開（${n} 處）`, advice: '把其中一個音換到離其他手指近的位置。' },
    jump: { title: (n: number) => `來不及換把位（${n} 處）`, advice: '換到離前一個音近的位置，或把速度放慢。' },
  },
  unplacedCrowded: (note: string) => `${note} 跟同時的音一起按不到，沒有弦可以放`,
  unplaced: (note: string) => `${note} 在這把琴上沒有位置`,
  clash: (string: number, frets: readonly [number, number]) => `${string} 弦同時要彈${fretText(frets[0])}和${fretText(frets[1])}，一根弦一次只能一個音`,
  stretch: (from: number, to: number) => `第 ${from} 格到第 ${to} 格要同時按，手張不開`,
  /** sec 是寫好兩位小數的秒數；from、to 是把位 */
  jump: (sec: string, from: number, to: number) => `${sec} 秒內要從第 ${from} 把位移到第 ${to} 把位，來不及`,
  /** 按鈕：where 是小節或時間，n 是那裡有幾處 */
  findingAt: (where: string, n: number) => `${where}${n > 1 ? `（${n} 處）` : ''}`,
  more: (n: number) => `還有 ${n} 處`,
  edited: (n: number) => `你改過 ${n} 個音的位置。`,

  // ── 改一個音 ──
  previous: '前一個',
  next: '後一個',
  step: (n: number, total: number) => `第 ${n} / ${total} 個`,
  chooseNote: '同時彈的音，選一個來改',
  place,
  noPlace: '沒有位置',
  now: (string: number, fret: number) => `現在彈 ${place(string, fret)}`,
  nowNoPlace: '現在沒有位置',
  changed: '已改',
  options: '同一個音可以彈在',
  /** 一個選擇的幾項說明接成一行 */
  facts: (items: string[]) => items.join('，'),
  current: '現在的位置',
  original: '原本的位置',
  /** key 是 tabPlaces.ts 的 PlaceProblem */
  problems: {
    stretch: '跟同時的音離太遠，手張不開',
    jumpFrom: '前一個音離太遠，來不及移過去',
    jumpTo: '下一個音離太遠，來不及移過去',
  },
  swap: (note: string, from: { string: number; fret: number }, to: { string: number; fret: number }) =>
    `${note} 會一起從 ${place(from.string, from.fret)}換到 ${place(to.string, to.fret)}`,
  noPress: '不用按',
  atCapo: '移調夾的位置，不用按',
  handStays: '手不用移',
  handMoves: (fret: number) => `手移到第 ${fret} 格附近`,
  onlyPlace: '這個音在這裡沒有別的位置可以換。',
  undo: '復原',
  reset: '還原這個音',
  /** n：改過幾個；0 就不寫 */
  resetAll: (n: number) => `全部還原${n > 0 ? `（${n}）` : ''}`,
  playFrom: '移到這裡練',
  /** result：上一次改有沒有存進去；others：其他練法、移調下改過幾個 */
  status: (result: 'saved' | 'memory' | 'full' | null, others: number) =>
    `${
      result === 'full'
        ? '這首改過的音已經到上限，這次沒有改。先還原幾個再改。'
        : result === 'memory'
          ? '這個瀏覽器不能儲存，重新整理後會回到原本的位置。'
          : '改過的位置只存在這台裝置，不會同步到其他裝置。'
    }${others > 0 ? `另外在其他練法或移調改過 ${others} 個，切回去就會出現。` : ''}`,

  // ── 指板圖 ──
  /** 第 0 格，寬度約 30 px */
  open: '空',
  legendNow: '現在',
  legendOption: '可以換',
  legendHard: '不好按',
  legendOther: '同時的音',
};
