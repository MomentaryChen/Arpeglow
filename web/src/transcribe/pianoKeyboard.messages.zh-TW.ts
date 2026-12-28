export default {
  keyboard: '鋼琴鍵盤，可以用滑鼠或觸控按住琴鍵彈奏',
  /** 一個琴鍵：MIDI 編號、音名（有標才有）、對到的電腦鍵 */
  key: (pitch: number, note: string | null, computerKey: string | null) =>
    `MIDI ${pitch}${note ? `，${note}` : ''}${computerKey ? `，電腦鍵盤 ${computerKey}` : ''}`,
  /** range 例如「C4–E5」 */
  computerKeys: <T>(bold: (range: string) => T, range: string) => ['電腦鍵盤彈奏：按琴鍵上標的字母（中間一排是白鍵、上一排是黑鍵），目前 ', bold(range)],
  computerKeysOff: '電腦鍵盤彈奏已關閉',
  computerKeysToggle: '顯示按鍵並用電腦鍵盤彈',
  octaveDown: 'Z 低八度',
  octaveDownHint: '降八度（Z）',
  octaveUp: 'X 高八度',
  octaveUpHint: '升八度（X）',
};
