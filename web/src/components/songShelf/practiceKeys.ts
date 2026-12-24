/**
 * 「我的曲子」的 key 和練習成績用的識別碼是不同的雜湊，要讀內容才對得起來。
 * 內容不會變，算過的記在記憶體裡；只有在還有對不到的成績時才去讀。
 */
import type { SongMeta } from '@arpeglow/midi-core/songLibrary';
import { hashBytes, notesSongKey } from '@arpeglow/midi-core/songKey';
import { songLibrary } from '../../transcribe/songStore';

const known = new Map<string, string>();

/** 我的曲子的 key → 成績的識別碼。wanted：有成績的識別碼；都找到了就停 */
export async function songPracticeKeys(songs: readonly SongMeta[], wanted: ReadonlySet<string>): Promise<ReadonlyMap<string, string>> {
  const left = new Set(wanted);
  for (const s of songs) left.delete(known.get(s.key) ?? '');
  const todo = songs.filter((s) => !known.has(s.key));
  const lib = left.size && todo.length ? await songLibrary() : null;
  for (const s of lib ? todo : []) {
    if (!left.size) break;
    const row = await lib!.read(s.key);
    if (!row) continue;
    const key = row.data.recording ? notesSongKey(row.data.recording.rec.notes) : hashBytes(row.data.bytes);
    known.set(s.key, key);
    left.delete(key);
  }
  return known;
}
