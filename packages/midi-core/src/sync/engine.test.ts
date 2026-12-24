import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SyncEngine, SyncHttpError, sameContent, type SyncEngineOptions } from './engine';
import { FakeSyncServer, MemoryCollection, MemorySyncState, fakeApi } from './fakeServer';
import type { ChordPracticeData, ChordSheetData, SongSyncData, TabFileData } from './types';

const CONFLICT_SUFFIX = '（衝突副本）';

const sheet = (title: string, text = 'C G Am F', t = 1): ChordSheetData => ({ title, text, createdAt: t, updatedAt: t });
const practice = (title: string, startedAt = 1): ChordPracticeData => ({ title, instrument: 'guitar', startedAt, durationSec: 30 });
const song = (name: string): SongSyncData => ({ name, source: 'file', noteCount: 10, duration: 5, addedAt: 1 });
const tab = (name: string): TabFileData => ({ name, kind: 'tab', track: 0, addedAt: 1 });
const bytes = (...b: number[]) => new Uint8Array(b);

/** 一台裝置：本機四個 collection、自己的狀態、自己的引擎 */
function device(server: FakeSyncServer, opts: Partial<SyncEngineOptions> = {}, accountId = 'acc-1') {
  const sheets = new MemoryCollection('chordSheet');
  const practices = new MemoryCollection('chordPractice');
  const songs = new MemoryCollection('song', true);
  const tabs = new MemoryCollection('tabFile', false);
  const state = opts.state ?? new MemorySyncState();
  let n = 0;
  const slept: number[] = [];
  const make = (extra: Partial<SyncEngineOptions> = {}) =>
    new SyncEngine({
      api: fakeApi(server),
      state,
      collections: [sheets, practices, songs, tabs],
      accountId,
      makeId: () => `copy-${++n}`,
      conflictTitle: (title) => `${title}${CONFLICT_SUFFIX}`,
      sleep: async (ms) => void slept.push(ms),
      ...opts,
      ...extra,
    });
  return { sheets, practices, songs, tabs, state, slept, engine: make(), make };
}

/** 伺服器上先放一筆（模擬別台裝置寫的） */
function seed(server: FakeSyncServer, c: Parameters<FakeSyncServer['put']>[0], id: string, data: unknown, blob?: Uint8Array) {
  const r = server.put(c, id, 0, data);
  assert.ok(r.ok);
  if (blob) server.putBlob(c, id, blob);
  server.log.length = 0;
}

describe('sameContent', () => {
  test('和弦譜只比標題、內文、樂器', () => {
    assert.equal(sameContent('chordSheet', sheet('a', 'x', 1), sheet('a', 'x', 99)), true);
    assert.equal(sameContent('chordSheet', sheet('a', 'x'), { ...sheet('a', 'x'), instrument: 'ukulele' }), false);
    assert.equal(sameContent('song', song('a'), { ...song('a'), pinned: undefined }), true);
    assert.equal(sameContent('song', song('a'), song('b')), false);
    assert.equal(sameContent('chordPractice', practice('a'), practice('b')), true);
  });
});

describe('adoption（第一次同步：先拉再推）', () => {
  test('一樣的不送、不一樣的做衝突副本、新的推上去、伺服器的 tombstone 由本機贏回來、伺服器才有的拉下來', async () => {
    const server = new FakeSyncServer();
    seed(server, 'chordSheet', 'same', sheet('同一首', 'C', 5));
    seed(server, 'chordSheet', 'diff', sheet('別台改的', 'G'));
    seed(server, 'chordSheet', 'gone', sheet('刪掉了'));
    server.remove('chordSheet', 'gone', server.item('chordSheet', 'gone')!.version);
    seed(server, 'chordSheet', 'remote', sheet('只在雲端'));
    server.log.length = 0;

    const d = device(server);
    d.sheets.items.set('same', { data: sheet('同一首', 'C', 1) });
    d.sheets.items.set('diff', { data: sheet('這台改的', 'Am') });
    d.sheets.items.set('gone', { data: sheet('這台還有') });
    d.sheets.items.set('mine', { data: sheet('只在這台') });

    const st = await d.engine.sync();
    assert.equal(st.phase, 'idle');
    assert.equal(st.pending, 0);
    // 一樣的：沒有送
    assert.equal(server.count('put chordSheet/same'), 0);
    // 只在雲端的：拉下來
    assert.equal(d.sheets.items.get('remote')?.data.title, '只在雲端');
    // 新的：baseVersion 0 推上去
    assert.ok(server.log.includes('put chordSheet/mine 0'));
    assert.equal(server.item('chordSheet', 'mine')?.data && (server.item('chordSheet', 'mine')!.data as ChordSheetData).title, '只在這台');
    // tombstone：本機贏，帶回來
    assert.equal(server.item('chordSheet', 'gone')?.deleted, false);
    assert.equal((server.item('chordSheet', 'gone')!.data as ChordSheetData).title, '這台還有');
    // 不一樣：伺服器那份留在原 id，本機的變成衝突副本
    assert.equal(d.sheets.items.get('diff')?.data.title, '別台改的');
    const copy = d.sheets.items.get('copy-1');
    assert.equal(copy?.data.title, `這台改的${CONFLICT_SUFFIX}`);
    assert.equal(copy?.data.text, 'Am');
    assert.equal((server.item('chordSheet', 'copy-1')!.data as ChordSheetData).title, `這台改的${CONFLICT_SUFFIX}`);
    // 什麼都沒刪
    assert.equal(server.count('remove'), 0);
    assert.equal(d.state.saved?.adopted, true);
  });

  test('adoption 之後，拉到的 tombstone 會刪本機', async () => {
    const server = new FakeSyncServer();
    seed(server, 'chordSheet', 'a', sheet('A'));
    const d = device(server);
    await d.engine.sync();
    assert.ok(d.sheets.items.has('a'));
    server.remove('chordSheet', 'a', server.item('chordSheet', 'a')!.version);
    await d.engine.sync();
    assert.equal(d.sheets.items.has('a'), false);
  });

  test('曲子：拉的時候一起下載 MIDI；meta 先到、blob 還沒到時不建立', async () => {
    const server = new FakeSyncServer();
    seed(server, 'song', 'k1', song('有內容'), bytes(1, 2, 3));
    seed(server, 'song', 'k2', song('還沒有內容'));
    const d = device(server);
    await d.engine.sync();
    assert.deepEqual([...(d.songs.items.get('k1')?.blob ?? [])], [1, 2, 3]);
    assert.equal(d.songs.items.has('k2'), false);
    server.putBlob('song', 'k2', bytes(9));
    await d.engine.sync();
    assert.deepEqual([...(d.songs.items.get('k2')?.blob ?? [])], [9]);
  });

  test('曲子與 TAB 檔：本機新的先送 meta 再送 blob', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.songs.items.set('k', { data: song('我的'), blob: bytes(4, 5) });
    d.tabs.items.set('t', { data: tab('a.gp'), blob: bytes(6) });
    await d.engine.sync();
    const order = server.log.filter((l) => l.includes('song/k'));
    assert.deepEqual(order, ['put song/k 0', 'putBlob song/k']);
    assert.equal(server.item('song', 'k')?.hasBlob, true);
    assert.equal(server.item('tabFile', 't')?.hasBlob, true);
    // putBlob 回來的 version 有記下來：再改 meta 不會白白衝突
    d.songs.items.get('k')!.data = song('改名');
    await d.engine.enqueue('song', 'k', ['put']);
    await d.engine.sync();
    assert.equal(server.log.filter((l) => l.startsWith('put song/k')).length, 2);
    assert.equal((server.item('song', 'k')!.data as SongSyncData).name, '改名');
  });

  test('TAB 檔拉下來只有 meta（雲端），blob 打開時才下載', async () => {
    const server = new FakeSyncServer();
    seed(server, 'tabFile', 't', tab('x.gp'), bytes(7, 7));
    const d = device(server);
    await d.engine.sync();
    assert.equal(server.count('getBlob'), 0);
    assert.equal(d.tabs.items.get('t')?.blob, undefined);
    assert.deepEqual([...(await d.engine.getBlob('tabFile', 't'))], [7, 7]);
  });
});

describe('一般同步', () => {
  test('兩台裝置交錯：新增、修改、刪除互相傳過去', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    await a.engine.sync();
    await b.engine.sync();

    a.sheets.items.set('s1', { data: sheet('A 寫的') });
    await a.engine.enqueue('chordSheet', 's1', ['put']);
    b.practices.items.set('p1', { data: practice('B 練的') });
    await b.engine.enqueue('chordPractice', 'p1', ['put']);
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    assert.equal(b.sheets.items.get('s1')?.data.title, 'A 寫的');
    assert.equal(a.practices.items.get('p1')?.data.title, 'B 練的');

    b.sheets.items.get('s1')!.data = sheet('B 改的', 'Dm');
    await b.engine.enqueue('chordSheet', 's1', ['put']);
    await b.engine.sync();
    await a.engine.sync();
    assert.equal(a.sheets.items.get('s1')?.data.title, 'B 改的');

    a.practices.items.delete('p1');
    await a.engine.enqueue('chordPractice', 'p1', ['remove']);
    await a.engine.sync();
    await b.engine.sync();
    assert.equal(b.practices.items.has('p1'), false);
    assert.equal(server.item('chordPractice', 'p1')?.deleted, true);
  });

  test('和弦譜兩台同時改：後送的變成衝突副本，什麼都不丟', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    a.sheets.items.set('s', { data: sheet('原本') });
    await a.engine.sync();
    await b.engine.sync();

    a.sheets.items.get('s')!.data = sheet('A 版', 'A');
    await a.engine.enqueue('chordSheet', 's', ['put']);
    b.sheets.items.get('s')!.data = sheet('B 版', 'B');
    await b.engine.enqueue('chordSheet', 's', ['put']);
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();

    assert.equal(b.sheets.items.get('s')?.data.title, 'A 版');
    assert.equal(b.sheets.items.get('copy-1')?.data.title, `B 版${CONFLICT_SUFFIX}`);
    assert.equal(a.sheets.items.get('copy-1')?.data.title, `B 版${CONFLICT_SUFFIX}`);
    assert.equal(server.live('chordSheet').length, 2);
  });

  test('和弦譜兩台改成一樣的：不做副本', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    a.sheets.items.set('s', { data: sheet('原本') });
    await a.engine.sync();
    await b.engine.sync();
    a.sheets.items.get('s')!.data = sheet('一樣', 'X', 10);
    b.sheets.items.get('s')!.data = sheet('一樣', 'X', 20);
    await a.engine.enqueue('chordSheet', 's', ['put']);
    await b.engine.enqueue('chordSheet', 's', ['put']);
    await a.engine.sync();
    await b.engine.sync();
    assert.equal(b.sheets.items.size, 1);
    assert.equal(server.live('chordSheet').length, 1);
  });

  test('刪掉別台剛改過的和弦譜：保留別台的版本', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    a.sheets.items.set('s', { data: sheet('原本') });
    await a.engine.sync();
    await b.engine.sync();
    a.sheets.items.get('s')!.data = sheet('A 改的');
    await a.engine.enqueue('chordSheet', 's', ['put']);
    await a.engine.sync();
    b.sheets.items.delete('s');
    await b.engine.enqueue('chordSheet', 's', ['remove']);
    await b.engine.sync();
    assert.equal(b.sheets.items.get('s')?.data.title, 'A 改的');
    assert.equal(server.item('chordSheet', 's')?.deleted, false);
  });

  test('曲子 meta 衝突：後寫的贏，重試一次', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    a.songs.items.set('k', { data: song('原名'), blob: bytes(1) });
    await a.engine.sync();
    await b.engine.sync();
    a.songs.items.get('k')!.data = song('A 名');
    await a.engine.enqueue('song', 'k', ['put']);
    await a.engine.sync();
    b.songs.items.get('k')!.data = { ...song('B 名'), pinned: true };
    await b.engine.enqueue('song', 'k', ['put']);
    await b.engine.sync();
    assert.equal((server.item('song', 'k')!.data as SongSyncData).name, 'B 名');
    await a.engine.sync();
    assert.equal(a.songs.items.get('k')?.data.name, 'B 名');
    assert.equal(a.songs.items.get('k')?.data.pinned, true);
  });

  test('本機淘汰不是刪除：不會送 DELETE，伺服器上的還在', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.tabs.items.set('t', { data: tab('a.gp'), blob: bytes(1, 2) });
    d.songs.items.set('k', { data: song('s'), blob: bytes(3) });
    await d.engine.sync();
    assert.equal(await d.engine.isInCloud('tabFile', 't'), true);
    // TAB 檔上限：拿掉內容只留 meta（雲端）；或整筆從本機消失（裝置滿了）
    d.tabs.items.get('t')!.blob = undefined;
    d.songs.items.delete('k');
    await d.engine.sync();
    await d.engine.sync({ full: true });
    assert.equal(server.count('remove'), 0);
    assert.equal(server.item('tabFile', 't')?.hasBlob, true);
    assert.equal(server.item('song', 'k')?.deleted, false);
  });

  test('還沒送上去的不算在雲端', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.tabs.items.set('t', { data: tab('a.gp'), blob: bytes(1) });
    await d.engine.sync();
    await d.engine.enqueue('tabFile', 't', ['put']);
    assert.equal(await d.engine.isInCloud('tabFile', 't'), false);
    assert.equal(await d.engine.isInCloud('tabFile', 'nope'), false);
  });

  test('刪除時伺服器上已經沒有這筆（404）：算刪掉了', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.sheets.items.set('s', { data: sheet('A') });
    await d.engine.sync();
    server.rows.clear();
    d.sheets.items.delete('s');
    await d.engine.enqueue('chordSheet', 's', ['remove']);
    const st = await d.engine.sync();
    assert.equal(st.pending, 0);
    assert.equal(st.parked, 0);
  });

  test('從沒同步過的刪除不發請求', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    await d.engine.enqueue('chordSheet', 'never', ['remove']);
    await d.engine.sync();
    assert.equal(server.count('remove'), 0);
    assert.equal(d.engine.getStatus().pending, 0);
  });

  test('只開啟不修改（openedAt）不會有任何寫入', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.songs.items.set('k', { data: song('s'), blob: bytes(3) });
    await d.engine.sync();
    server.log.length = 0;
    await d.engine.sync();
    assert.deepEqual(server.log.filter((l) => !l.startsWith('changes')), []);
  });
});

describe('失敗與節流', () => {
  test('請求失敗：這一輪停下來，修改留在佇列，下次再送', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    d.sheets.items.set('s', { data: sheet('A') });
    await d.engine.enqueue('chordSheet', 's', ['put']);
    server.faults.push(new SyncHttpError(500));
    let st = await d.engine.sync();
    assert.equal(st.phase, 'error');
    assert.equal(st.pending, 1);
    assert.equal(server.item('chordSheet', 's'), undefined);
    server.faults.push(new TypeError('Failed to fetch'));
    st = await d.engine.sync();
    assert.equal(st.error, 'NETWORK');
    st = await d.engine.sync();
    assert.equal(st.phase, 'idle');
    assert.equal(st.pending, 0);
    assert.equal(server.live('chordSheet').length, 1);
  });

  test('429：等 Retry-After（沒有就 30 秒）再送同一個請求，繼續做完', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    for (let i = 0; i < 3; i++) d.sheets.items.set(`s${i}`, { data: sheet(`#${i}`) });
    server.faults.push(new SyncHttpError(429, 'RATE_LIMITED', 5000));
    server.faults.push(new SyncHttpError(429, 'RATE_LIMITED'));
    server.faults.push(new SyncHttpError(503, 'SERVER_BUSY', 2000));
    const st = await d.engine.sync();
    assert.equal(st.phase, 'idle');
    assert.deepEqual(d.slept, [5000, 30_000, 2000]);
    assert.equal(server.live('chordSheet').length, 3);
  });

  test('一次一個請求，進度回報（同步中 n / total）', async () => {
    const server = new FakeSyncServer();
    const seen: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const api = fakeApi(server);
    const slow = {
      ...api,
      put: async (...a: Parameters<typeof api.put>) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight--;
        return api.put(...a);
      },
    };
    const d = device(server, { api: slow, onStatus: (s) => s.progress && seen.push(`${s.progress.done}/${s.progress.total}`) });
    for (let i = 0; i < 4; i++) d.sheets.items.set(`s${i}`, { data: sheet(`#${i}`) });
    await d.engine.sync();
    assert.equal(maxInFlight, 1);
    assert.ok(seen.includes('4/4'), seen.join(' '));
  });

  test('伺服器拒絕的（配額滿了）先停放，不擋後面的；下次載入頁面再試', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    d.sheets.items.set('big', { data: sheet('大') });
    d.sheets.items.set('ok', { data: sheet('小') });
    await d.engine.enqueue('chordSheet', 'big', ['put']);
    await d.engine.enqueue('chordSheet', 'ok', ['put']);
    server.faults.push(new SyncHttpError(413, 'QUOTA_EXCEEDED'));
    let st = await d.engine.sync();
    assert.equal(st.error, 'QUOTA_EXCEEDED');
    assert.equal(st.parked, 1);
    assert.equal(st.pending, 0);
    assert.ok(server.item('chordSheet', 'ok'));
    st = await d.engine.sync();
    assert.equal(server.item('chordSheet', 'big'), undefined);
    st = await d.engine.sync({ full: true });
    assert.equal(st.parked, 0);
    assert.ok(server.item('chordSheet', 'big'));
  });

  test('下架（451 TAKEN_DOWN）：已同步的裝置刪掉本機那份；舊裝置 adoption 不會再傳上去，停放、本機留著；解除後再傳', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    a.sheets.items.set('bad', { data: sheet('侵權的') });
    a.sheets.items.set('ok', { data: sheet('自己的') });
    await a.engine.sync();
    // 舊裝置：從沒同步過，本機也有這兩份
    const old = device(server);
    old.sheets.items.set('bad', { data: sheet('侵權的') });
    old.sheets.items.set('mine', { data: sheet('只在舊裝置') });

    server.takedown('chordSheet', 'bad');
    let st = await a.engine.sync();
    assert.equal(a.sheets.items.has('bad'), false, '拉到 tombstone 就刪掉本機那份');

    st = await old.engine.sync();
    assert.equal(st.phase, 'idle');
    assert.equal(st.parked, 1);
    assert.equal(st.error, 'TAKEN_DOWN');
    assert.ok(old.sheets.items.has('bad'), '本機的不刪（使用者自己的裝置）');
    assert.ok(server.item('chordSheet', 'bad')?.deleted, '伺服器上還是 tombstone');
    assert.ok(server.item('chordSheet', 'mine'), '其他的照常上傳');

    // 下次載入頁面再試一次，仍然被擋；一般同步不會一直重送
    server.log.length = 0;
    await old.engine.sync();
    assert.equal(server.count('put chordSheet/bad'), 0);
    st = await old.engine.sync({ full: true });
    assert.equal(server.count('put chordSheet/bad'), 1);
    assert.equal(st.parked, 1);

    // 解除下架：下次載入頁面傳上去
    server.takenDown.clear();
    st = await old.engine.sync({ full: true });
    assert.equal(st.parked, 0);
    assert.equal(server.item('chordSheet', 'bad')?.deleted, false);
  });

  test('太大的不送', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.sheets.items.set('huge', { data: sheet('x', 'y'.repeat(130 * 1024)) });
    const st = await d.engine.sync();
    assert.equal(st.parked, 1);
    assert.equal(server.count('put'), 0);
  });

  test('401：停下來並通知', async () => {
    const server = new FakeSyncServer();
    let told = 0;
    const d = device(server, { onUnauthorized: () => void told++ });
    server.faults.push(new SyncHttpError(401, 'UNAUTHORIZED'));
    const st = await d.engine.sync();
    assert.equal(st.phase, 'error');
    assert.equal(st.error, 'UNAUTHORIZED');
    assert.equal(told, 1);
  });
});

describe('resync、單一執行、狀態保存', () => {
  test('cursor 比清掉的 tombstone 舊：從 0 重拉並和本機比對，不套用刪除', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    a.sheets.items.set('keep', { data: sheet('留著') });
    a.sheets.items.set('x', { data: sheet('別台刪的') });
    await a.engine.sync();
    await b.engine.sync();
    b.sheets.items.delete('x');
    await b.engine.enqueue('chordSheet', 'x', ['remove']);
    await b.engine.sync();
    seed(server, 'chordSheet', 'new', sheet('之後新增的'));
    server.purgeTombstones();
    server.log.length = 0;

    await a.engine.sync();
    assert.ok(server.log.includes('changes 0'));
    assert.equal(a.sheets.items.get('x')?.data.title, '別台刪的'); // 沒刪
    assert.equal(a.sheets.items.get('new')?.data.title, '之後新增的');
    assert.equal(server.count('put chordSheet/keep'), 0); // 一樣的不送
    assert.equal(a.state.saved?.adopted, true);
  });

  test('同時叫兩次只跑一個，結束後補跑一輪', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    server.log.length = 0;
    const p1 = d.engine.sync();
    const p2 = d.engine.sync();
    const p3 = d.engine.sync();
    assert.equal(p1, p2);
    await Promise.all([p1, p2, p3]);
    assert.equal(server.count('changes'), 2);
  });

  test('佇列在重新整理後還在', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    d.sheets.items.set('s', { data: sheet('A') });
    await d.engine.enqueue('chordSheet', 's', ['put']);
    // 重新整理：新的引擎、同一份狀態
    const after = d.make();
    await after.sync();
    assert.ok(server.item('chordSheet', 's'));
  });

  test('送出途中又改了：那次修改不會被當成已送出', async () => {
    const server = new FakeSyncServer();
    const api = fakeApi(server);
    let d!: ReturnType<typeof device>;
    let once = true;
    const hook = {
      ...api,
      put: async (...a: Parameters<typeof api.put>) => {
        const r = await api.put(...a);
        if (once && a[1] === 's') {
          once = false;
          d.sheets.items.get('s')!.data = sheet('第二版');
          await d.engine.enqueue('chordSheet', 's', ['put']);
        }
        return r;
      },
    };
    d = device(server, { api: hook });
    await d.engine.sync();
    d.sheets.items.set('s', { data: sheet('第一版') });
    await d.engine.enqueue('chordSheet', 's', ['put']);
    await d.engine.sync();
    assert.equal((server.item('chordSheet', 's')!.data as ChordSheetData).title, '第二版');
    assert.equal(d.engine.getStatus().pending, 0);
  });

  test('換帳號：舊狀態作廢，重新 adoption', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    assert.equal(d.state.saved?.accountId, 'acc-1');
    const other = new SyncEngine({ api: fakeApi(server), state: d.state, collections: [d.sheets], accountId: 'acc-2', sleep: async () => {} });
    server.log.length = 0;
    await other.sync();
    assert.equal(d.state.saved?.accountId, 'acc-2');
    assert.ok(server.log.includes('changes 0'));
  });

  test('stop() 之後不再發請求', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.engine.stop();
    const st = await d.engine.sync();
    assert.equal(st.phase, 'stopped');
    assert.equal(server.log.length, 0);
  });
});

describe('blob 有沒有真的在雲端', () => {
  test('meta 被拒絕（配額）時 blob 也停放；之後 meta 成功，blob 跟著送；送上去之前不算在雲端', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    d.tabs.items.set('t', { data: tab('a.gp'), blob: bytes(1, 2) });
    await d.engine.enqueue('tabFile', 't', ['put', 'putBlob']);
    server.faults.push(new SyncHttpError(413, 'TOO_MANY_ITEMS'));
    let st = await d.engine.sync();
    assert.equal(st.parked, 2);
    assert.equal(await d.engine.isInCloud('tabFile', 't'), false);
    st = await d.engine.sync({ full: true });
    assert.equal(st.parked, 0);
    assert.equal(server.item('tabFile', 't')?.hasBlob, true);
    assert.equal(await d.engine.isInCloud('tabFile', 't'), true);
  });

  test('blob 上傳失敗（伺服器空間滿）：meta 在雲端但不算在雲端，下次載入頁面補送', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    await d.engine.sync();
    d.tabs.items.set('t', { data: tab('a.gp'), blob: bytes(3) });
    await d.engine.enqueue('tabFile', 't', ['put', 'putBlob']);
    const api = fakeApi(server);
    let full = true;
    const e = d.make({
      api: { ...api, putBlob: async (...a: Parameters<typeof api.putBlob>) => (full ? Promise.reject(new SyncHttpError(507, 'STORAGE_FULL')) : api.putBlob(...a)) },
    });
    await e.sync();
    assert.ok(server.item('tabFile', 't'));
    assert.equal(server.item('tabFile', 't')?.hasBlob, false);
    assert.equal(await e.isInCloud('tabFile', 't'), false);
    full = false;
    await e.sync({ full: true });
    assert.equal(server.item('tabFile', 't')?.hasBlob, true);
    assert.equal(await e.isInCloud('tabFile', 't'), true);
  });

  test('從 tombstone 帶回來的曲子要重送 blob', async () => {
    const server = new FakeSyncServer();
    seed(server, 'song', 'k', song('s'), bytes(1));
    server.remove('song', 'k', server.item('song', 'k')!.version);
    const d = device(server);
    d.songs.items.set('k', { data: song('s'), blob: bytes(1) });
    await d.engine.sync();
    assert.equal(server.item('song', 'k')?.hasBlob, true);
  });

  test('伺服器說 resync（例如資料庫還原後 cursor 比伺服器新）：從 0 重來', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.sheets.items.set('a', { data: sheet('A') });
    await d.engine.sync();
    await d.engine.sync(); // cursor 跟上自己寫的 version
    assert.equal(d.state.saved?.cursor, 1);
    // 資料庫還原到空的
    server.rows.clear();
    server.seq = 0;
    server.log.length = 0;
    await d.engine.sync();
    assert.ok(server.log.includes('changes 0'));
    assert.ok(server.item('chordSheet', 'a'));
  });
});

describe('adoption：只留在這台裝置（keepLocalOnly，§7.5）', () => {
  test('本機原有的不上傳（重新整理、resync 後也不會），帳號的照常拉下來，之後新增的照常推', async () => {
    const server = new FakeSyncServer();
    seed(server, 'chordSheet', 'remote', sheet('帳號裡的'));
    const d = device(server);
    d.sheets.items.set('mine', { data: sheet('這台原有的') });
    d.songs.items.set('k1', { data: song('原有的曲子'), blob: bytes(1, 2) });

    assert.equal(await d.engine.keepLocalOnly(), 2);
    await d.engine.sync({ full: true });
    assert.equal(d.sheets.items.get('remote')?.data.title, '帳號裡的');
    assert.equal(server.item('chordSheet', 'mine'), undefined);
    assert.equal(server.item('song', 'k1'), undefined);
    assert.equal(d.state.saved?.adopted, true);

    // 改了原有的：也不送
    await d.engine.enqueue('chordSheet', 'mine', ['put']);
    // 新增的：照常推
    d.sheets.items.set('new', { data: sheet('登入後新增的') });
    await d.engine.enqueue('chordSheet', 'new', ['put']);
    await d.engine.sync();
    assert.equal(server.item('chordSheet', 'mine'), undefined);
    assert.ok(server.item('chordSheet', 'new'));

    // 重新整理（新的引擎、同一份狀態）+ 完整同步：還是不送
    const again = d.make();
    await again.sync({ full: true });
    assert.equal(server.item('chordSheet', 'mine'), undefined);
    assert.equal(server.item('song', 'k1'), undefined);

    // resync（伺服器清掉了 tombstone）：重新 adoption 也不送
    seed(server, 'chordSheet', 'tmp', sheet('暫時'));
    server.remove('chordSheet', 'tmp', server.item('chordSheet', 'tmp')!.version);
    server.purgeTombstones();
    await again.sync();
    assert.equal(server.item('chordSheet', 'mine'), undefined);
    assert.equal(server.count('put chordSheet/mine'), 0);
    assert.equal(server.count('put song/k1'), 0);
  });

  test('雲端同一個 id 的不會蓋掉或刪掉只留在這台的項目', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.songs.items.set('k1', { data: song('這台的名字'), blob: bytes(1, 2) });
    d.sheets.items.set('s1', { data: sheet('這台的譜') });
    await d.engine.keepLocalOnly();
    await d.engine.sync();
    // 別台推了同一首（內容雜湊一樣）、同一個 id 的譜，之後又刪了譜
    seed(server, 'song', 'k1', song('別台的名字'), bytes(1, 2));
    seed(server, 'chordSheet', 's1', sheet('別台的譜'));
    await d.engine.sync();
    assert.equal(d.songs.items.get('k1')?.data.name, '這台的名字');
    assert.equal(d.sheets.items.get('s1')?.data.title, '這台的譜');
    server.remove('chordSheet', 's1', server.item('chordSheet', 's1')!.version);
    await d.engine.sync();
    assert.equal(d.sheets.items.get('s1')?.data.title, '這台的譜');
  });

  test('只留在這台的項目在本機刪掉後，同一個 id 再出現就照常同步', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.sheets.items.set('s1', { data: sheet('原有的') });
    await d.engine.keepLocalOnly();
    await d.engine.sync();
    d.sheets.items.delete('s1');
    await d.engine.enqueue('chordSheet', 's1', ['remove']);
    assert.equal(server.count('remove'), 0);
    d.sheets.items.set('s1', { data: sheet('重新建立') });
    await d.engine.enqueue('chordSheet', 's1', ['put']);
    await d.engine.sync();
    assert.equal((server.item('chordSheet', 's1')?.data as ChordSheetData).title, '重新建立');
  });

  test('answerAdoption：標記和「回答過了」一次寫入，第一次同步還沒做完也記著；reset 與換帳號時作廢', async () => {
    const server = new FakeSyncServer();
    const state = new MemorySyncState();
    const d = device(server, { state });
    d.sheets.items.set('s1', { data: sheet('原有的') });
    assert.equal(await d.engine.answerAdoption('localOnly'), 1);
    // 還沒同步：adopted 還是 false，但回答已經存起來了（換頁重新載入時看的是這份狀態）
    assert.equal(state.saved?.adopted, false);
    assert.equal(state.saved?.adoptionAnswered, true);
    assert.ok(state.saved?.localOnly?.chordSheet?.s1);

    // 換帳號：整份作廢
    const other = device(server, { state }, 'acc-2');
    await other.engine.sync();
    assert.equal(state.saved?.adoptionAnswered, undefined);

    // 選「併進」也記下來；reset（登出）時作廢
    assert.equal(await other.engine.answerAdoption('merge'), 0);
    assert.equal(state.saved?.localOnly, undefined);
    assert.equal(state.saved?.adoptionAnswered, true);
    await other.engine.reset();
    assert.equal(state.saved?.adoptionAnswered, undefined);
  });

  test('replace：取代的全是只留在這台的，新的也只留在這台；取代了帳號裡的（已同步的）就照常推', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.sheets.items.set('old', { data: sheet('原有的') });
    await d.engine.answerAdoption('localOnly');
    d.sheets.items.delete('old');
    d.sheets.items.set('new', { data: sheet('重開') });
    await d.engine.replace('chordSheet', ['old'], 'new');
    await d.engine.sync({ full: true });
    assert.equal(server.item('chordSheet', 'new'), undefined);
    assert.deepEqual(Object.keys(d.state.saved?.localOnly?.chordSheet ?? {}), ['new']);

    d.sheets.items.set('synced', { data: sheet('之後新增的') });
    await d.engine.enqueue('chordSheet', 'synced', ['put']);
    await d.engine.sync();
    assert.ok(server.item('chordSheet', 'synced'));
    d.sheets.items.delete('synced');
    d.sheets.items.delete('new');
    d.sheets.items.set('newer', { data: sheet('再重開') });
    // 一筆已同步、一筆只留在這台：新的照常推，已同步的那筆刪掉
    await d.engine.replace('chordSheet', ['synced', 'new'], 'newer');
    await d.engine.sync();
    assert.ok(server.item('chordSheet', 'newer'));
    assert.equal(server.item('chordSheet', 'synced')?.deleted, true);
    assert.equal(d.state.saved?.localOnly?.chordSheet?.newer, undefined);
  });

  test('換帳號：只留在這台的標記跟著狀態作廢', async () => {
    const server = new FakeSyncServer();
    const state = new MemorySyncState();
    const d = device(server, { state });
    d.sheets.items.set('s1', { data: sheet('原有的') });
    await d.engine.keepLocalOnly();
    await d.engine.sync();
    assert.ok(state.saved?.localOnly?.chordSheet?.s1);
    const other = device(server, { state }, 'acc-2');
    other.sheets.items.set('s1', { data: sheet('原有的') });
    await other.engine.sync();
    assert.equal(state.saved?.localOnly, undefined);
    assert.ok(server.item('chordSheet', 's1'));
  });
});
