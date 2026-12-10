import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JsonSheetBackend, MemorySheetBackend, parseSheetsFile, serializeSheetsFile, SheetStore, type TextFileLike } from './chordSheetStore';

function makeStore() {
  let t = 1000;
  let n = 0;
  const backend = new MemorySheetBackend();
  const store = new SheetStore(backend, false, () => (t += 10), () => `id${++n}`);
  return { store, backend };
}

test('新增：給 id 與時間，只存規定的欄位', async () => {
  const { store, backend } = makeStore();
  const r = await store.save({ title: '小歌', text: '[C]啦啦', instrument: 'guitar' });
  assert.deepEqual(r, { id: 'id1', title: '小歌', text: '[C]啦啦', instrument: 'guitar', createdAt: 1010, updatedAt: 1010 });
  assert.deepEqual(backend.records.get('id1'), r);
  const noInst = await store.save({ title: 'b', text: '' });
  assert.equal('instrument' in noInst, false);
});

test('更新：保留 id 與 createdAt，updatedAt 變新', async () => {
  const { store } = makeStore();
  const a = await store.save({ title: 'a', text: '1' });
  const b = await store.save({ id: a.id, title: 'a2', text: '2' });
  assert.equal(b.id, a.id);
  assert.equal(b.createdAt, a.createdAt);
  assert.ok(b.updatedAt > a.updatedAt);
  assert.equal((await store.list()).length, 1);
  assert.equal((await store.get(a.id))?.text, '2');
});

test('清單：最近編輯的在前', async () => {
  const { store } = makeStore();
  const a = await store.save({ title: 'a', text: '' });
  await store.save({ title: 'b', text: '' });
  await store.save({ id: a.id, title: 'a', text: 'changed' });
  assert.deepEqual(
    (await store.list()).map((r) => r.title),
    ['a', 'b'],
  );
});

test('刪除與復原：復原後時間不變', async () => {
  const { store } = makeStore();
  const a = await store.save({ title: 'a', text: '' });
  await store.delete(a.id);
  assert.equal(await store.get(a.id), undefined);
  assert.deepEqual(await store.list(), []);
  await store.restore(a);
  assert.deepEqual(await store.get(a.id), a);
});

test('讀不到的 id 回 undefined', async () => {
  const { store } = makeStore();
  assert.equal(await store.get('nope'), undefined);
});

test('更新時沒給樂器：沿用原本的', async () => {
  const { store } = makeStore();
  const a = await store.save({ title: 'a', text: '', instrument: 'ukulele' });
  const b = await store.save({ id: a.id, title: 'a', text: 'x' });
  assert.equal(b.instrument, 'ukulele');
});

/** 記憶體裡的「檔案」，記下寫了幾次 */
class MemFile implements TextFileLike {
  writes = 0;
  constructor(public text: string | null = null) {}
  async read() {
    return this.text;
  }
  async write(t: string) {
    this.writes++;
    this.text = t;
  }
}

test('JSON 檔：存進去、重新打開讀得回來', async () => {
  const file = new MemFile();
  let n = 0;
  const store = new SheetStore(new JsonSheetBackend(file), true, () => 5, () => `id${++n}`);
  await store.save({ title: 'a', text: '[C]x', instrument: 'guitar' });
  await store.save({ title: 'b', text: '[G]y' });
  assert.equal(file.writes, 2);
  const again = new SheetStore(new JsonSheetBackend(new MemFile(file.text)), true);
  assert.deepEqual((await again.list()).map((r) => r.title).sort(), ['a', 'b']);
  assert.equal((await again.get('id1'))?.instrument, 'guitar');
  await again.delete('id1');
  assert.equal(await again.get('id1'), undefined);
});

test('JSON 檔：沒有檔案、壞掉的檔、格式不對的單筆都不丟例外', async () => {
  assert.deepEqual(parseSheetsFile(null), []);
  assert.deepEqual(parseSheetsFile('{not json'), []);
  assert.deepEqual(parseSheetsFile('{"sheets": 3}'), []);
  const good = { id: 'a', title: 't', text: 'x', createdAt: 1, updatedAt: 2, instrument: 'banjo' };
  const list = parseSheetsFile(JSON.stringify({ version: 1, sheets: [good, { id: 1 }, null] }));
  assert.deepEqual(list, [{ id: 'a', title: 't', text: 'x', createdAt: 1, updatedAt: 2 }]);
  assert.deepEqual(parseSheetsFile(serializeSheetsFile(list)), list);
});
