import { COURSE_PROGRESS_KEY } from '@arpeglow/midi-core/courseProgress';
import { notifyPracticeChange, practiceBackend } from '../chords/practiceRecords';
import { sheetBackend } from '../chords/sheetStore';
import { historyBackend, notifyHistoryChange } from '../history/historyStore';
import { tabFileBackend } from '../tab/tabFiles';
import { PRACTICE_DAYS_KEY, PRACTICE_GOAL_KEY, WEAK_SPOTS_KEY } from '../practiceDays';
import { RHYTHM_SCORES_KEY } from '../transcribe/rhythmScores';
import { SECTION_MASTERY_KEY } from '../transcribe/sectionMastery';
import { notifySongsChanged, songBackend } from '../transcribe/songStore';
import { WAIT_SCORES_KEY } from '../transcribe/waitScores';
import { resetSyncState } from './idbState';
import { emitSyncApplied } from './status';

/**
 * 「登出並清除這台裝置上的資料」（§7.5）：清空各個本機儲存。直接寫底層，不會排進同步佇列
 * （登出後也沒有同步在跑），雲端上的資料不受影響。
 */

export async function clearSyncState() {
  const { stopSync } = await import('./runtime');
  stopSync();
  await resetSyncState();
}

export async function clearSheets() {
  const { backend } = await sheetBackend();
  for (const r of await backend.getAll()) await backend.delete(r.id);
  emitSyncApplied('chordSheet');
}

export async function clearPractice() {
  const { backend } = await practiceBackend();
  await backend.clear();
  notifyPracticeChange();
}

export async function clearSongs() {
  const store = await songBackend();
  if (!store) return;
  for (const m of await store.list()) await store.delete(m.key);
  notifySongsChanged();
}

export async function clearTabFiles() {
  const { backend } = await tabFileBackend();
  for (const r of await backend.getAll()) await backend.delete(r.id);
  emitSyncApplied('tabFile');
}

/** 跟彈的成績、段落熟練度，和只在這台裝置的練習時間、目標、弱點、入門課程進度（localStorage） */
export async function clearScores() {
  for (const k of [RHYTHM_SCORES_KEY, WAIT_SCORES_KEY, SECTION_MASTERY_KEY, PRACTICE_DAYS_KEY, PRACTICE_GOAL_KEY, WEAK_SPOTS_KEY, COURSE_PROGRESS_KEY]) localStorage.removeItem(k);
  for (const c of ['rhythmScore', 'waitScore', 'sectionMastery'] as const) emitSyncApplied(c);
}

export async function clearHistory() {
  const { backend } = await historyBackend();
  await backend.clear();
  notifyHistoryChange();
}
