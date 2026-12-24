import type { Collection } from '@arpeglow/midi-core/sync/types';

/** 合併資料對話框的筆數（只列有資料的種類，§7.5） */
const LABELS: Array<[Collection, string, string]> = [
  ['chordSheet', '和弦譜', '份'],
  ['chordPractice', '和弦練習紀錄', '筆'],
  ['song', '我的曲子', '首'],
  ['tabFile', 'TAB 檔', '個'],
  ['history', '瀏覽紀錄', '筆'],
  ['rhythmScore', '跟彈成績（節奏模式）', '筆'],
  ['waitScore', '吉他、烏克麗麗跟彈成績（等待模式）', '筆'],
  ['sectionMastery', '段落熟練度', '份'],
];

export function countLines(counts: Partial<Record<Collection, number>>): string[] {
  return LABELS.filter(([c]) => (counts[c] ?? 0) > 0).map(([c, label, unit]) => `${label} ${counts[c]} ${unit}`);
}
