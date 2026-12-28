/** 播放頁標題下面的曲子資訊，全部接成一行，要短 */
export default {
  item: (label: string, value: string) => `${label} ${value}`,
  length: '長度',
  notes: '音符',
  tracks: '音軌',
  tempo: '速度',
  /** varies：曲子裡有變速；assumed：檔案沒寫，用預設的 */
  bpm: (bpm: number, varies: boolean, assumed: boolean) => `${bpm} BPM${varies ? '（有變速）' : ''}${assumed ? '（假設）' : ''}`,
  meter: '拍號',
  key: '調號',
  majorKey: (key: string) => `${key} 大調`,
  range: '音域',
  drumsSkipped: '略過鼓組',
};
