import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TAB_FILES, MemoryTabFileBackend, TabFileStore } from './tabFiles';

function store() {
  let t = 1000;
  return new TabFileStore(new MemoryTabFileBackend(), true, () => ++t);
}

test('recent files: newest first, reopening moves a file up and keeps its track', async () => {
  const s = store();
  await s.remember({ id: 'a', name: 'a.gp', kind: 'tab', bytes: new Uint8Array([1, 2]) });
  await s.remember({ id: 'b', name: 'b.mid', kind: 'midi', bytes: new Uint8Array([3]) });
  await s.setTrack('a', 2);
  await s.remember({ id: 'a', name: 'a.gp', kind: 'tab', bytes: new Uint8Array([1, 2]) });
  const list = await s.list();
  assert.deepEqual(
    list.map((f) => [f.id, f.track, f.size]),
    [
      ['a', 2, 2],
      ['b', null, 1],
    ],
  );
  assert.ok(!('bytes' in list[0]));
  const a = await s.get('a');
  assert.deepEqual([...new Uint8Array(a!.bytes)], [1, 2]);
  assert.ok(a!.addedAt < a!.openedAt);
});

test('keeps at most MAX_TAB_FILES, dropping the least recently opened', async () => {
  const s = store();
  for (let i = 0; i <= MAX_TAB_FILES; i++) await s.remember({ id: `f${i}`, name: `${i}.xml`, kind: 'tab', bytes: new Uint8Array([i]) });
  const list = await s.list();
  assert.equal(list.length, MAX_TAB_FILES);
  assert.equal(list.some((f) => f.id === 'f0'), false);
  await s.delete('f1');
  assert.equal((await s.list()).length, MAX_TAB_FILES - 1);
});
