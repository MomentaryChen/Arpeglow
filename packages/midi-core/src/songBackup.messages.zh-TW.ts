export default {
  /** 下載時的檔名 */
  filename: 'Arpeglow-我的曲子.json', // pragma: allowlist secret
  /** key 是 songBackup.ts 的 SongBackupProblem */
  errors: {
    json: '無法讀取備份檔：這不是有效的 JSON。',
    format: '這不是 Arpeglow 的曲子備份檔（格式須為 arpeglow-songs 第 1 版）。', // pragma: allowlist secret
    song: '備份檔裡的曲子資料不完整，無法匯入。',
  },
  imported: (imported: number, duplicate: number, full: number) => `已匯入 ${imported} 首，略過重複 ${duplicate} 首，已滿略過 ${full} 首。`,
};
