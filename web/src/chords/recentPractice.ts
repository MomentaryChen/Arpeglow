/**
 * 練習頁（/chords）的「最近練習」：把和弦跟彈的練習紀錄（IndexedDB arpeglow-chord-practice）和
 * TAB 指彈最近開過的檔案（IndexedDB arpeglow-tab-files）照時間混在一起。只讀，不改兩個儲存。
 *
 * - 和弦：只算這把琴的紀錄，同一首只留最後一次；我的和弦譜已經刪掉的不列（連過去會找不到）。
 * - TAB：檔案沒有記是哪一把琴，兩把琴都列；時間是「最後開啟」，不是練完的時間。
 *   TAB 的示範曲和「我的曲子」不在這個清單裡（不存在 arpeglow-tab-files）。
 */
import { getMessages } from '../i18n';
import { recentPracticeMessages } from './recentPractice.messages';
import type { PracticeSession } from './practiceRecords';
import { sourceKey } from './practiceRecords';
import type { TabFileMeta } from '../tab/tabFiles';

export interface RecentPracticeItem {
  key: string;
  kind: 'chord' | 'tab';
  title: string;
  /** 最後練習（和弦）或最後開啟（TAB）的時間 */
  at: number;
  href: string;
}

export const RECENT_PRACTICE_LIMIT = 5;

// eslint-disable-next-line arpeglow/han-text -- 示範曲的曲名，跟 demoChordSongs.ts 一樣不翻譯
const DEMO_TITLES: Record<string, string> = { twinkle: '小星星' };

export function mixRecentPractice(input: {
  sessions: readonly PracticeSession[];
  /** null：不分琴（不是吉他、烏克麗麗模式時） */
  instrument: PracticeSession['instrument'] | null;
  /** 這台裝置上還在的和弦譜 id */
  sheetIds: ReadonlySet<string>;
  tabFiles: readonly TabFileMeta[];
  limit?: number;
}): RecentPracticeItem[] {
  const { sessions, instrument, sheetIds, tabFiles, limit = RECENT_PRACTICE_LIMIT } = input;
  const chords = new Map<string, RecentPracticeItem>();
  for (const s of sessions) {
    if (instrument && s.instrument !== instrument) continue;
    if (s.sheetId && !sheetIds.has(s.sheetId)) continue;
    if (!s.sheetId && !s.demoId) continue;
    const key = sourceKey(s);
    const cur = chords.get(key);
    if (cur && cur.at >= s.startedAt) continue;
    const href = s.sheetId ? `/chords/play?id=${encodeURIComponent(s.sheetId)}` : `/chords/play?demo=${encodeURIComponent(s.demoId!)}`;
    const title = s.title || (s.demoId ? (DEMO_TITLES[s.demoId] ?? s.demoId) : getMessages(recentPracticeMessages).untitled);
    chords.set(key, { key, kind: 'chord', title, at: s.startedAt, href });
  }
  const tabs: RecentPracticeItem[] = tabFiles.map((f) => ({
    key: `tab:${f.id}`,
    kind: 'tab',
    title: f.name,
    at: f.openedAt,
    href: `/tab?file=${encodeURIComponent(f.id)}`,
  }));
  return [...chords.values(), ...tabs].sort((a, b) => b.at - a.at).slice(0, limit);
}
