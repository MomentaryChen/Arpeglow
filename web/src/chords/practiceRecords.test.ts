import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instrumentSummary, MemorySessionBackend, MIN_SESSION_SEC, PracticeStore, sourceKey, type PracticeSession, type SessionDraft } from './practiceRecords.ts';

const draft = (o: Partial<SessionDraft> = {}): SessionDraft => ({
  sheetId: 'a',
  title: '晴天',
  instrument: 'guitar',
  startedAt: 1000,
  durationSec: 60,
  tempo: 80,
  mic: false,
  changes: 10,
  onTime: 0,
  early: 0,
  late: 0,
  missed: 0,
  ...o,
});

function store() {
  let n = 0;
  return new PracticeStore(new MemorySessionBackend(), false, () => `id${++n}`);
}

test('存、列出（新的在前）、依曲子篩、摘要、刪除、清除全部', async () => {
  const s = store();
  await s.add(draft({ startedAt: 1000, mic: true, tolerance: 'normal', onTimePct: 60, onTime: 6, early: 2, late: 2 }));
  await s.add(draft({ startedAt: 3000, mic: true, tolerance: 'strict', onTimePct: 80, onTime: 8, early: 1, late: 1 }));
  await s.add(draft({ startedAt: 2000 }));
  await s.add(draft({ sheetId: undefined, demoId: 'twinkle', title: '小星星', startedAt: 4000 }));

  assert.deepEqual(
    (await s.list()).map((r) => r.startedAt),
    [4000, 3000, 2000, 1000],
  );
  const a = await s.listFor({ sheetId: 'a' });
  assert.deepEqual(
    a.map((r) => r.id),
    ['id2', 'id3', 'id1'],
  );
  // 沒開麥克風的紀錄不帶 onTimePct / tolerance 欄位
  assert.equal('onTimePct' in a[1], false);
  assert.equal('tolerance' in a[1], false);
  assert.deepEqual((await s.listFor({ demoId: 'twinkle' })).length, 1);

  const sum = await s.summaries();
  assert.deepEqual(sum.get('sheet:a'), { lastAt: 3000, sessions: 3, bestOnTimePct: 80 });
  assert.deepEqual(sum.get('demo:twinkle'), { lastAt: 4000, sessions: 1 });

  await s.delete('id2');
  assert.equal((await s.summaries()).get('sheet:a')?.bestOnTimePct, 60);
  await s.clear();
  assert.deepEqual(await s.list(), []);
});

test(`太短（< ${MIN_SESSION_SEC} 秒）的練習不存`, async () => {
  const s = store();
  assert.equal(await s.add(draft({ durationSec: 4 })), null);
  assert.deepEqual(await s.list(), []);
});

test('曲子的 key：和弦譜與示範曲分開', () => {
  assert.equal(sourceKey({ sheetId: 'x' }), 'sheet:x');
  assert.equal(sourceKey({ demoId: 'twinkle' }), 'demo:twinkle');
});

test('一把琴的摘要：吉他、烏克麗麗分開算；沒有紀錄是 null', () => {
  const all: PracticeSession[] = [
    { ...draft({ startedAt: 1000, onTimePct: 70 }), id: '1' },
    { ...draft({ sheetId: 'b', startedAt: 5000 }), id: '2' },
    { ...draft({ startedAt: 3000, onTimePct: 90, instrument: 'ukulele' }), id: '3' },
  ];
  assert.deepEqual(instrumentSummary(all, 'guitar'), { lastAt: 5000, sessions: 2, songs: 2, bestOnTimePct: 70 });
  assert.deepEqual(instrumentSummary(all, 'ukulele'), { lastAt: 3000, sessions: 1, songs: 1, bestOnTimePct: 90 });
  assert.equal(instrumentSummary(all.slice(1, 2), 'guitar')?.bestOnTimePct, undefined);
  assert.equal(instrumentSummary([], 'guitar'), null);
});
