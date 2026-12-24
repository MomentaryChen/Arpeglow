import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MemorySheetBackend, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import { MemorySongStore, SongLibrary, songKey } from '@arpeglow/midi-core/songLibrary';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import { SyncEngine, SyncHttpError } from '@arpeglow/midi-core/sync/engine';
import { FakeSyncServer, MemorySyncState, fakeApi } from '@arpeglow/midi-core/sync/fakeServer';
import type { Collection, LocalCollection } from '@arpeglow/midi-core/sync/types';
import { MemorySessionBackend, PracticeStore } from '../chords/practiceRecords';
import { SyncedSheetBackend } from '../chords/sheetStore';
import { MAX_TAB_FILES, MemoryTabFileBackend, TabFileStore } from '../tab/tabFiles';
import { SyncedSongStore } from '../transcribe/songStore';
import { practiceAdapter, sheetAdapter, songAdapter, tabAdapter } from './adapters';
import { createFetchSyncApi, parseRetryAfter } from './api';
import { setSyncSink, type LocalWriteOp } from './hooks';
import { conflictTitle } from './conflictTitle';
import { syncStatusText } from './statusText';

/** 記下 hook 收到的本機修改 */
function recordSink(inCloud = false) {
  const writes: string[] = [];
  setSyncSink({
    write: (c, id, ops) => void writes.push(`${c}/${id}:${ops.join('+')}`),
    inCloud: async () => inCloud,
    download: async () => null,
  });
  return writes;
}

afterEach(() => setSyncSink(null));

describe('本機儲存的 hook：只有使用者的修改會排進同步', () => {
  test('沒登入（沒有 sink）時什麼都不做', async () => {
    const s = new TabFileStore(new MemoryTabFileBackend(), true);
    await s.remember({ id: 'a', name: 'a.gp', kind: 'tab', bytes: new Uint8Array([1]) });
    await s.delete('a');
  });

  test('TAB 檔：新的送 meta+blob、再開一次不送、換音軌送 meta、刪除送 remove', async () => {
    const writes = recordSink();
    let t = 0;
    const s = new TabFileStore(new MemoryTabFileBackend(), true, () => ++t);
    await s.remember({ id: 'a', name: 'a.gp', kind: 'tab', bytes: new Uint8Array([1]) });
    await s.remember({ id: 'a', name: 'a.gp', kind: 'tab', bytes: new Uint8Array([1]) });
    await s.setTrack('a', 2);
    await s.setTrack('a', 2);
    await s.delete('a');
    assert.deepEqual(writes, ['tabFile/a:put+putBlob', 'tabFile/a:put', 'tabFile/a:remove']);
  });

  test('TAB 檔淘汰不是刪除：在雲端的只拿掉內容（雲端），都不排 remove', async () => {
    for (const inCloud of [true, false]) {
      const writes = recordSink(inCloud);
      let t = 0;
      const b = new MemoryTabFileBackend();
      const s = new TabFileStore(b, true, () => ++t);
      for (let i = 0; i <= MAX_TAB_FILES; i++) await s.remember({ id: `f${i}`, name: `${i}.gp`, kind: 'tab', bytes: new Uint8Array([i + 1]) });
      assert.equal(writes.filter((w) => w.endsWith('remove')).length, 0);
      const oldest = b.records.get('f0');
      if (inCloud) {
        assert.equal(oldest?.cloud, true);
        assert.equal(oldest?.bytes.byteLength, 0);
        assert.equal((await s.list()).length, MAX_TAB_FILES + 1);
        // 再多開一個：只算有內容的，雲端的不再淘汰
        await s.remember({ id: 'g', name: 'g.gp', kind: 'tab', bytes: new Uint8Array([99]) });
        assert.equal((await s.list()).filter((m) => !m.cloud).length, MAX_TAB_FILES);
      } else {
        assert.equal(oldest, undefined);
      }
    }
  });

  test('從雲端下載回來再存：不送任何東西', async () => {
    const writes = recordSink(true);
    const b = new MemoryTabFileBackend();
    b.records.set('a', { id: 'a', name: 'a.gp', kind: 'tab', size: 1, bytes: new ArrayBuffer(0), track: null, addedAt: 1, openedAt: 1, cloud: true });
    const s = new TabFileStore(b, true);
    await s.remember({ id: 'a', name: 'a.gp', kind: 'tab', bytes: new Uint8Array([1]) });
    assert.deepEqual(writes, []);
    assert.equal(b.records.get('a')?.cloud, undefined);
  });

  test('曲子：新的送 meta+blob、打開只改 openedAt 不送、改名與釘選送 meta、刪除送 remove', async () => {
    const writes = recordSink();
    const lib = new SongLibrary(new SyncedSongStore(new MemorySongStore()));
    const bytes = new Uint8Array([1, 2, 3]);
    const key = songKey(bytes);
    await lib.save({ name: 'a.mid', source: 'file', bytes, noteCount: 1, duration: 1 });
    await lib.open(key);
    await lib.save({ name: 'a.mid', source: 'file', bytes, noteCount: 1, duration: 1 });
    await lib.save({ name: 'b.mid', source: 'file', bytes, noteCount: 1, duration: 1 });
    await lib.togglePin(key);
    await lib.remove(key);
    assert.deepEqual(writes, [`song/${key}:put+putBlob`, `song/${key}:put`, `song/${key}:put`, `song/${key}:remove`]);
  });

  test('和弦譜與練習紀錄', async () => {
    const writes = recordSink();
    const sheets = new SheetStore(new SyncedSheetBackend(new MemorySheetBackend()), true, Date.now, () => 's1');
    await sheets.save({ title: 'A', text: 'C' });
    await sheets.delete('s1');
    const practice = new PracticeStore(new MemorySessionBackend(), true, () => 'p1');
    await practice.add({ title: 'A', instrument: 'guitar', startedAt: 1, durationSec: 5, tempo: 90, mic: false, changes: 0, onTime: 0, early: 0, late: 0, missed: 0 });
    await practice.add({ title: 'A', instrument: 'guitar', startedAt: 1, durationSec: 30, tempo: 90, mic: false, changes: 0, onTime: 0, early: 0, late: 0, missed: 0 });
    await practice.clear();
    assert.deepEqual(writes, ['chordSheet/s1:put', 'chordSheet/s1:remove', 'chordPractice/p1:put', 'chordPractice/p1:remove']);
  });
});

/** 一台裝置：四個記憶體儲存、web 的 adapter、引擎 */
function webDevice(server: FakeSyncServer) {
  const sheets = new MemorySheetBackend();
  const practice = new MemorySessionBackend();
  const songs = new MemorySongStore();
  const tabs = new MemoryTabFileBackend();
  const engine = new SyncEngine({
    api: fakeApi(server),
    state: new MemorySyncState(),
    collections: [sheetAdapter(sheets), practiceAdapter(practice), songAdapter(songs), tabAdapter(tabs)] as LocalCollection[],
    accountId: 'acc',
    sleep: async () => {},
  });
  const enqueue = (c: Collection, id: string, ...ops: LocalWriteOp[]) => engine.enqueue(c, id, ops);
  return { sheets, practice, songs, tabs, engine, enqueue };
}

describe('web adapter + 引擎 + 假伺服器', () => {
  test('兩台：和弦譜、練習紀錄、曲子（含 MIDI）、TAB 檔（雲端，打開才下載）', async () => {
    const server = new FakeSyncServer();
    const a = webDevice(server);
    const b = webDevice(server);
    await a.sheets.put({ id: 's1', title: 'Song', text: 'C G', createdAt: 1, updatedAt: 2, instrument: 'ukulele' });
    await a.practice.put({ id: 'p1', title: 'Song', instrument: 'guitar', startedAt: 5, durationSec: 30, tempo: 90, mic: false, changes: 3, onTime: 0, early: 0, late: 0, missed: 0 });
    const midi = new Uint8Array([0x4d, 0x54, 0x68, 0x64, 1]);
    const key = songKey(midi);
    await a.songs.put(
      { key, name: 'x.mid', source: 'recording', size: midi.length, noteCount: 2, duration: 3, addedAt: 10, openedAt: 50, pinned: true, pinnedAt: 20 },
      { key, bytes: midi, recording: { rec: { notes: [], pedal: [] } as never, bpm: 100 } },
    );
    const tabBytes = new Uint8Array([7, 8, 9]);
    const tabId = hashBytes(tabBytes);
    await a.tabs.put({ id: tabId, name: 't.gp', kind: 'tab', size: 3, bytes: tabBytes.slice().buffer, track: 1, addedAt: 3, openedAt: 99 });

    assert.equal((await a.engine.sync()).phase, 'idle');
    // openedAt、size、key 不上傳
    const sd = server.item('song', key)!.data as Record<string, unknown>;
    assert.equal('openedAt' in sd || 'size' in sd || 'key' in sd, false);
    assert.equal(server.item('song', key)!.hasBlob, true);
    assert.equal('openedAt' in (server.item('tabFile', tabId)!.data as object), false);

    await b.engine.sync();
    assert.deepEqual(await b.sheets.get('s1'), await a.sheets.get('s1'));
    assert.equal((await b.practice.getAll())[0]?.changes, 3);
    const bm = await b.songs.getMeta(key);
    assert.equal(bm?.pinned, true);
    assert.equal(bm?.size, midi.length);
    assert.deepEqual([...((await b.songs.getData(key))?.bytes ?? [])], [...midi]);
    assert.equal((await b.songs.getData(key))?.recording?.bpm, 100);
    const bt = await b.tabs.get(tabId);
    assert.equal(bt?.cloud, true);
    assert.equal(bt?.bytes.byteLength, 0);
    assert.equal(bt?.track, 1);
    assert.deepEqual([...(await b.engine.getBlob('tabFile', tabId))], [7, 8, 9]);

    // B 刪掉和弦譜 → A 也刪掉；A 的 TAB 淘汰成雲端 → 伺服器不受影響
    await b.sheets.delete('s1');
    await b.enqueue('chordSheet', 's1', 'remove');
    await b.engine.sync();
    const rec = (await a.tabs.get(tabId))!;
    await a.tabs.put({ ...rec, bytes: new ArrayBuffer(0), cloud: true });
    await a.engine.sync();
    assert.equal(await a.sheets.get('s1'), undefined);
    assert.equal(server.item('tabFile', tabId)?.hasBlob, true);
    assert.equal(server.count('remove tabFile'), 0);
  });

  test('雲端來的資料形狀不對：略過，不會壞掉', async () => {
    const server = new FakeSyncServer();
    server.put('chordSheet', 'bad', 0, { title: 3 });
    server.put('song', 'nokey', 0, { name: 'x' });
    server.put('tabFile', 'noblob', 0, { name: 'x.gp', kind: 'tab', track: null, addedAt: 1 });
    const d = webDevice(server);
    assert.equal((await d.engine.sync()).phase, 'idle');
    assert.equal(await d.tabs.get('noblob'), undefined); // 內容還沒上傳的 TAB 檔不列
    assert.equal(await d.sheets.get('bad'), undefined);
    assert.equal(await d.songs.getMeta('nokey'), undefined);
  });
});

describe('fetch 的 SyncApi', () => {
  type Call = { url: string; init?: RequestInit };
  function fakeFetch(respond: (c: Call) => Response) {
    const calls: Call[] = [];
    const api = createFetchSyncApi(async (url, init) => {
      const c = { url, init };
      calls.push(c);
      return respond(c);
    });
    return { api, calls };
  }
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

  test('請求的形狀：路徑、方法、Content-Type、帶 cookie', async () => {
    const { api, calls } = fakeFetch((c) =>
      c.url.startsWith('/api/sync/changes')
        ? json(200, { items: [], cursor: 0, more: false, resync: false })
        : c.init?.method === undefined
          ? new Response(new Uint8Array([1, 2]))
          : json(200, { version: 7 }),
    );
    await api.changes(5);
    assert.deepEqual(await api.put('chordSheet', 's:1', 3, { title: 'x' }), { ok: true, version: 7 });
    await api.putBlob('song', 'k', new Uint8Array([1]));
    assert.deepEqual([...(await api.getBlob('song', 'k'))], [1, 2]);
    await api.remove('tabFile', 't', 4);
    assert.equal(calls[0].url, '/api/sync/changes?since=5&limit=200');
    assert.equal(calls[1].url, '/api/sync/items/chordSheet/s%3A1');
    assert.equal(calls[1].init?.method, 'PUT');
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { baseVersion: 3, data: { title: 'x' } });
    assert.equal((calls[1].init?.headers as Record<string, string>)['Content-Type'], 'application/json');
    assert.equal((calls[2].init?.headers as Record<string, string>)['Content-Type'], 'application/octet-stream');
    assert.equal(calls[2].url, '/api/sync/blobs/song/k');
    assert.equal(calls[4].url, '/api/sync/items/tabFile/t?baseVersion=4');
    assert.equal(calls[4].init?.method, 'DELETE');
    for (const c of calls) assert.equal(c.init?.credentials, 'same-origin');
  });

  test('409 → conflict；429 → Retry-After；其他錯誤 → 代碼；網路錯誤 → status 0', async () => {
    const current = { collection: 'chordSheet', id: 's', version: 9, deleted: false, updatedAt: '', data: { title: 'y' }, hasBlob: false, blobSize: 0 };
    let next: () => Response | Promise<Response> = () => json(409, { error: 'CONFLICT', current });
    const api = createFetchSyncApi(async () => next());
    assert.deepEqual(await api.put('chordSheet', 's', 1, {}), { ok: false, conflict: current });
    next = () => json(429, { error: 'RATE_LIMITED' }, { 'Retry-After': '12' });
    await assert.rejects(api.changes(0), (e: SyncHttpError) => e.status === 429 && e.retryAfterMs === 12_000);
    next = () => json(413, { error: 'QUOTA_EXCEEDED' });
    await assert.rejects(api.putBlob('song', 'k', new Uint8Array()), (e: SyncHttpError) => e.status === 413 && e.code === 'QUOTA_EXCEEDED');
    next = () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(api.changes(0), (e: SyncHttpError) => e.status === 0 && e.code === 'NETWORK');
  });

  test('Retry-After 的兩種寫法', () => {
    assert.equal(parseRetryAfter('3'), 3000);
    assert.equal(parseRetryAfter(new Date(10_000).toUTCString(), 4_000), 6_000);
    assert.equal(parseRetryAfter('soon'), undefined);
    assert.equal(parseRetryAfter(null), undefined);
  });
});

test('狀態文字', () => {
  assert.equal(syncStatusText({ active: false, phase: 'idle', pending: 0, parked: 0 }), null);
  assert.equal(syncStatusText({ active: true, phase: 'syncing', progress: { done: 37, total: 412 }, pending: 0, parked: 0 }), '同步中 37 / 412');
  assert.equal(syncStatusText({ active: true, phase: 'idle', pending: 0, parked: 0 }), '已同步');
  assert.match(syncStatusText({ active: true, phase: 'idle', pending: 0, parked: 1, error: 'TAKEN_DOWN' })!, /權利人通知/);
  assert.match(syncStatusText({ active: true, phase: 'idle', pending: 0, parked: 1, error: 'QUOTA_EXCEEDED' })!, /空間不足/);
});

test('衝突副本的標題：加上標示，已經標過的（不論哪種語言）不再加', () => {
  assert.equal(conflictTitle('晴天'), '晴天（衝突副本）');
  assert.equal(conflictTitle('晴天（衝突副本）'), '晴天（衝突副本）');
  assert.equal(conflictTitle('Song (conflict copy)'), 'Song (conflict copy)');
});
