/** 讀不了 MIDI 檔的原因，網頁與手機 App 都會顯示。key 是 midiFile.ts 的 MidiFileProblem */
export default {
  tooLarge: (maxMb: number) => `檔案太大（上限 ${maxMb} MB）`,
  unreadable: '無法讀取這個檔案，請確認是標準 MIDI 檔（.mid / .midi）',
  drumsOnly: '這個 MIDI 只有鼓組，沒有可以用鋼琴播的音符',
  empty: '這個 MIDI 沒有任何音符',
};
