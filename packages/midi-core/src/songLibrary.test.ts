import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  MemorySongStore,
  practiceInstrumentForSource,
  SongLibrary,
  songKey,
  sortSongs,
  sourceInstrumentOf,
  type SaveInput,
  type SongMeta,
} from './songLibrary.ts';

const bytes = (...xs: number[]) => new Uint8Array(xs);
const input = (b: Uint8Array, name = 'a.mid', extra: Partial<SaveInput> = {}): SaveInput => ({
  name,
  source: 'file',
  bytes: b,
  noteCount: 3,
  duration: 2,
  ...extra,
});

function setup(max?: number) {
  let t = 1000;
  const store = new MemorySongStore();
  const lib = new SongLibrary(store, () => t, max);
  return { store, lib, tick: (ms = 10) => (t += ms) };
}

describe('songKey', () => {
  test('相同內容相同 key，不同內容不同 key', () => {
    assert.equal(songKey(bytes(1, 2, 3)), songKey(bytes(1, 2, 3)));
    assert.notEqual(songKey(bytes(1, 2, 3)), songKey(bytes(1, 2, 4)));
    assert.notEqual(songKey(bytes(1, 2, 3)), songKey(bytes(3, 2, 1)));
    assert.notEqual(songKey(bytes()), songKey(bytes(0)));
  });
});

describe('SongLibrary', () => {
  test('存入後出現在清單，內容可以讀回', async () => {
    const { lib } = setup();
    const r = await lib.save(input(bytes(1, 2, 3)));
    assert.equal(r.status, 'added');
    const list = await lib.list();
    assert.equal(list.length, 1);
    assert.deepEqual({ name: list[0].name, size: list[0].size, noteCount: list[0].noteCount }, { name: 'a.mid', size: 3, noteCount: 3 });
    const opened = await lib.open(list[0].key);
    assert.deepEqual([...opened!.data.bytes], [1, 2, 3]);
  });

  test('同一個檔案再存一次不重複，只更新名稱與開啟時間', async () => {
    const { lib, store, tick } = setup();
    await lib.save(input(bytes(9, 9)));
    tick();
    const r = await lib.save(input(bytes(9, 9), 'renamed.mid'));
    assert.equal(r.status, 'updated');
    const list = await lib.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'renamed.mid');
    assert.equal(list[0].addedAt, 1000);
    assert.equal(list[0].openedAt, 1010);
    assert.equal(store.datas.size, 1);
  });

  test('清單依最近開啟排序，開啟會移到最前面', async () => {
    const { lib, tick } = setup();
    const a = await lib.save(input(bytes(1), 'a.mid'));
    tick();
    await lib.save(input(bytes(2), 'b.mid'));
    assert.deepEqual((await lib.list()).map((s) => s.name), ['b.mid', 'a.mid']);
    tick();
    await lib.open(a.status === 'full' ? '' : a.meta.key);
    assert.deepEqual((await lib.list()).map((s) => s.name), ['a.mid', 'b.mid']);
  });

  test('刪除後清單與內容都移除；開啟已刪除的回 null', async () => {
    const { lib, store } = setup();
    const r = await lib.save(input(bytes(5)));
    assert.notEqual(r.status, 'full');
    const key = r.status === 'full' ? '' : r.meta.key;
    await lib.remove(key);
    assert.equal((await lib.list()).length, 0);
    assert.equal(store.datas.size, 0);
    assert.equal(await lib.open(key), null);
  });

  test('滿了不再新增，但已經存過的仍可更新', async () => {
    const { lib } = setup(2);
    await lib.save(input(bytes(1)));
    await lib.save(input(bytes(2)));
    assert.equal((await lib.save(input(bytes(3)))).status, 'full');
    assert.equal((await lib.save(input(bytes(1), 'again.mid'))).status, 'updated');
    assert.equal((await lib.list()).length, 2);
  });

  test('錄音保留原始資料', async () => {
    const { lib } = setup();
    const rec = { notes: [{ pitch: 60, start: 0, duration: 0.5, velocity: 0.7 }], pedal: [{ time: 0.1, down: true, value: 127 }], duration: 1.5 };
    const r = await lib.save(input(bytes(7, 7), 'rec.mid', { source: 'recording', recording: { rec, bpm: 96 } }));
    const opened = await lib.open(r.status === 'full' ? '' : r.meta.key);
    assert.equal(opened!.meta.source, 'recording');
    assert.deepEqual(opened!.data.recording, { rec, bpm: 96 });
  });
});

test('sortSongs 開啟時間相同時依名稱', () => {
  const m = (name: string, openedAt: number) => ({ name, openedAt }) as SongMeta;
  assert.deepEqual(sortSongs([m('b', 1), m('a', 1), m('c', 2)]).map((s) => s.name), ['c', 'a', 'b']);
});

test('sortSongs 釘選的排在最前面，最近釘的優先', () => {
  const m = (name: string, openedAt: number, pinned?: boolean, pinnedAt?: number) => ({ name, openedAt, pinned, pinnedAt }) as SongMeta;
  assert.deepEqual(sortSongs([m('b', 5), m('a', 1, true, 1), m('c', 9, true, 2)]).map((s) => s.name), ['c', 'a', 'b']);
});

test('togglePin 切換釘選，再存同一首不會把釘選清掉', async () => {
  const lib = new SongLibrary(new MemorySongStore(), () => 50);
  const saved = await lib.save(input(bytes(3, 3), 'pin.mid'));
  assert.equal(saved.status, 'added');
  if (saved.status !== 'added') return;
  const pinned = await lib.togglePin(saved.meta.key);
  assert.equal(pinned?.pinned, true);
  assert.equal(pinned?.pinnedAt, 50);
  const again = await lib.save(input(bytes(3, 3), 'pin renamed.mid'));
  assert.equal(again.status, 'updated');
  if (again.status !== 'updated') return;
  assert.equal(again.meta.pinned, true);
  const off = await lib.togglePin(saved.meta.key);
  assert.equal(off?.pinned, false);
  assert.equal((await lib.list())[0].pinned, false);
});

describe('轉譜來源樂器', () => {
  test('舊資料沒有 sourceInstrument：當成鋼琴', async () => {
    const { store, lib } = setup();
    // 模擬改版前存進 IndexedDB 的一筆（沒有 sourceInstrument 欄位）
    const old: SongMeta = { key: 'old', name: 'old.mid', source: 'transcription', size: 3, noteCount: 1, duration: 1, addedAt: 1, openedAt: 1 };
    await store.put(old, { key: 'old', bytes: bytes(1, 2, 3) });
    const got = await lib.open('old');
    assert.equal(got?.meta.sourceInstrument, undefined);
    assert.equal(sourceInstrumentOf(got!.meta), 'piano');
  });

  test('不認得的值也當成鋼琴', () => {
    assert.equal(sourceInstrumentOf({ sourceInstrument: 'banjo' as never }), 'piano');
  });

  test('存入時寫入；沒給就不寫這個欄位', async () => {
    const { lib } = setup();
    const g = await lib.save(input(bytes(1), 'g.mid', { source: 'transcription', sourceInstrument: 'guitar' }));
    assert.equal(g.status === 'full' ? null : g.meta.sourceInstrument, 'guitar');
    const f = await lib.save(input(bytes(2), 'f.mid'));
    assert.ok(f.status !== 'full' && !('sourceInstrument' in f.meta));
    assert.equal(sourceInstrumentOf((await lib.open(g.status === 'full' ? '' : g.meta.key))!.meta), 'guitar');
  });

  test('同一個檔案再存一次：有給就更新，沒給就保留', async () => {
    const { lib } = setup();
    const b = bytes(5, 6);
    await lib.save(input(b, 'x.mid', { source: 'transcription', sourceInstrument: 'guitar' }));
    const again = await lib.save(input(b, 'x.mid', { source: 'transcription', sourceInstrument: 'other' }));
    assert.equal(again.status === 'full' ? null : again.meta.sourceInstrument, 'other');
    const kept = await lib.save(input(b, 'x.mid'));
    assert.equal(kept.status === 'full' ? null : kept.meta.sourceInstrument, 'other');
  });

  test('練習預設樂器：只有吉他來源預設吉他', () => {
    assert.equal(practiceInstrumentForSource('guitar'), 'guitar');
    assert.equal(practiceInstrumentForSource('piano'), null);
    assert.equal(practiceInstrumentForSource('other'), null);
  });
});
