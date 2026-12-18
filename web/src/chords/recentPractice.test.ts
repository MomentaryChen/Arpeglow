import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PracticeSession } from './practiceRecords';
import type { TabFileMeta } from '../tab/tabFiles';
import { mixRecentPractice } from './recentPractice';

function session(p: Partial<PracticeSession> & { startedAt: number }): PracticeSession {
  return {
    id: `s${p.startedAt}`,
    title: '晚風',
    instrument: 'guitar',
    durationSec: 30,
    tempo: 80,
    mic: false,
    changes: 4,
    onTime: 0,
    early: 0,
    late: 0,
    missed: 0,
    ...p,
  };
}

function tab(id: string, openedAt: number): TabFileMeta {
  return { id, name: `${id}.gp`, kind: 'tab', size: 10, track: null, addedAt: openedAt, openedAt };
}

describe('mixRecentPractice', () => {
  test('和弦與 TAB 照時間混在一起，最新的在前', () => {
    const out = mixRecentPractice({
      sessions: [session({ sheetId: 'a', startedAt: 100 }), session({ demoId: 'twinkle', title: '小星星', startedAt: 300 })],
      instrument: 'guitar',
      sheetIds: new Set(['a']),
      tabFiles: [tab('t1', 200)],
    });
    assert.deepEqual(out.map((i) => [i.kind, i.title, i.href]), [
      ['chord', '小星星', '/chords/play?demo=twinkle'],
      ['tab', 't1.gp', '/tab?file=t1'],
      ['chord', '晚風', '/chords/play?id=a'],
    ]);
  });

  test('同一首只留最後一次；只算這把琴；刪掉的和弦譜不列', () => {
    const out = mixRecentPractice({
      sessions: [
        session({ sheetId: 'a', startedAt: 100 }),
        session({ sheetId: 'a', startedAt: 500 }),
        session({ sheetId: 'b', startedAt: 600, instrument: 'ukulele' }),
        session({ sheetId: 'gone', startedAt: 700 }),
      ],
      instrument: 'guitar',
      sheetIds: new Set(['a', 'b']),
      tabFiles: [],
    });
    assert.deepEqual(out, [{ key: 'sheet:a', kind: 'chord', title: '晚風', at: 500, href: '/chords/play?id=a' }]);
  });

  test('不分琴時兩把都列；最多 limit 筆', () => {
    const out = mixRecentPractice({
      sessions: [session({ sheetId: 'a', startedAt: 1 }), session({ sheetId: 'b', startedAt: 2, instrument: 'ukulele' })],
      instrument: null,
      sheetIds: new Set(['a', 'b']),
      tabFiles: [tab('t1', 3), tab('t2', 4)],
      limit: 3,
    });
    assert.deepEqual(out.map((i) => i.key), ['tab:t2', 'tab:t1', 'sheet:b']);
  });
});
