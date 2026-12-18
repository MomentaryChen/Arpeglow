import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_MAX, VIDEO_TTL_MS } from '@arpeglow/midi-core/history';
import { SyncEngine } from '@arpeglow/midi-core/sync/engine';
import { FakeSyncServer, MemorySyncState, fakeApi } from '@arpeglow/midi-core/sync/fakeServer';
import type { Collection, HistoryData, RemoteItem } from '@arpeglow/midi-core/sync/types';
import { countLines } from '../account/adoptionText';
import { historyAdapter } from '../sync/adapters';
import { setSyncSink, type LocalWriteOp } from '../sync/hooks';
import { askAdoption, setAdoptionGate } from '../sync/index';
import { HistoryStore, MemoryHistoryBackend, historyHref } from './historyStore';

/** 記下 hook 收到的本機修改 */
function recordSink() {
  const writes: string[] = [];
  setSyncSink({
    write: (c, id, ops) => void writes.push(`${c}/${id}:${ops.join('+')}`),
    replace: (c, removed, added) => void writes.push(`${c}/${added}:replaces ${removed.join('+')}`),
    beforeReplace: async () => {},
    inCloud: async () => false,
    download: async () => null,
  });
  return writes;
}

/** hook 接到引擎（runtime.ts 的 sink，不 debounce） */
const engineSink = (e: SyncEngine) => ({
  write: (c: Collection, id: string, ops: LocalWriteOp[]) => void e.enqueue(c, id, ops),
  replace: (c: Collection, removed: string[], added: string) => void e.replace(c, removed, added),
  beforeReplace: (c: Collection, removed: string[], added: string) => e.inheritLocalOnly(c, removed, added),
  inCloud: async () => false,
  download: async () => null,
});

afterEach(() => {
  setSyncSink(null);
  setAdoptionGate(null);
});

function store(opts: { now?: () => number; on?: () => boolean } = {}) {
  const b = new MemoryHistoryBackend();
  let n = 0;
  const s = new HistoryStore(b, true, opts.now ?? (() => 1000 + n), () => `h${++n}`, opts.on ?? (() => true));
  return { b, s };
}

const remote = (id: string, data: HistoryData, version = 1): RemoteItem<'history'> => ({
  collection: 'history',
  id,
  version,
  deleted: false,
  updatedAt: new Date(0).toISOString(),
  data,
  hasBlob: false,
  blobSize: 0,
});

describe('瀏覽紀錄（本機）', () => {
  test('記錄：同一個 kind + ref 只留最新的；重開送「新的取代舊的」', async () => {
    const writes = recordSink();
    const { s } = store();
    await s.record('demo', 'twinkle', '小星星');
    await s.record('chordSheet', 'twinkle', '同 ref 不同種類');
    await s.record('demo', 'twinkle', '小星星');
    const list = await s.list();
    assert.deepEqual(
      list.map((e) => `${e.id}:${e.kind}`),
      ['h3:demo', 'h2:chordSheet'],
    );
    assert.deepEqual(writes, ['history/h1:put', 'history/h2:put', 'history/h3:replaces h1']);
  });

  test('上限 500：超過時本機丟掉最舊的，不送刪除', async () => {
    const writes = recordSink();
    let t = 0;
    const { b, s } = store({ now: () => ++t });
    for (let i = 0; i <= HISTORY_MAX; i++) await s.record('song', `k${i}`, `曲 ${i}`);
    assert.equal(b.records.size, HISTORY_MAX);
    assert.equal(b.records.has('h1'), false);
    assert.equal(writes.filter((w) => w.endsWith('remove')).length, 0);
  });

  test('關閉：清除全部（送 remove），之後不再記錄', async () => {
    const writes = recordSink();
    let on = true;
    const { b, s } = store({ on: () => on });
    await s.record('demo', 'a', 'A');
    await s.record('song', 'b', 'B');
    on = false; // setEnabled 寫 localStorage；測試直接切
    await s.setEnabled(false);
    assert.equal(b.records.size, 0);
    assert.deepEqual(writes.slice(2).sort(), ['history/h1:remove', 'history/h2:remove']);
    assert.equal(await s.record('demo', 'c', 'C'), null);
    assert.equal(b.records.size, 0);
  });

  test('清除：全部刪掉並送 remove；影片紀錄 30 天後刪除（也送 remove）', async () => {
    let t = 0;
    const { b, s } = store({ now: () => t });
    await s.record('video', 'vid1', '影片');
    await s.record('song', 'k', '曲子');
    const writes = recordSink();
    t = VIDEO_TTL_MS + 1;
    assert.deepEqual((await s.list()).map((e) => e.kind), ['song']);
    assert.deepEqual(writes, ['history/h1:remove']);
    await s.clear();
    assert.equal(b.records.size, 0);
    assert.deepEqual(writes, ['history/h1:remove', 'history/h2:remove']);
  });

  test('連結：每種各自的頁面；影片沒有網址', () => {
    assert.equal(historyHref({ kind: 'chordSheet', ref: 'abc' }), '/chords/play?id=abc');
    assert.equal(historyHref({ kind: 'demo', ref: 'twinkle' }), '/chords/play?demo=twinkle');
    assert.equal(historyHref({ kind: 'song', ref: 'k 1' }), '/midi?song=k+1');
    // 我的曲子在目前樂器的練習頁開：吉他、烏克麗麗模式到 TAB 指彈，鋼琴模式到 /midi
    assert.equal(historyHref({ kind: 'song', ref: 'k 1' }, 'notes'), '/midi?song=k+1');
    assert.equal(historyHref({ kind: 'song', ref: 'k 1' }, 'chords'), '/tab?song=k+1');
    assert.equal(historyHref({ kind: 'tab', ref: 'f' }, 'chords'), '/tab?file=f');
    assert.equal(historyHref({ kind: 'chordSheet', ref: 'abc' }, 'chords'), '/chords/play?id=abc');
    assert.equal(historyHref({ kind: 'tab', ref: 'f' }), '/tab?file=f');
    assert.equal(historyHref({ kind: 'video', ref: 'v' }), null);
  });
});

describe('瀏覽紀錄的同步 adapter', () => {
  test('雲端來的比本機新：換掉本機的並同步刪除舊的；比本機舊：不存，刪掉雲端那筆', async () => {
    const writes = recordSink();
    const b = new MemoryHistoryBackend();
    await b.put({ id: 'local', kind: 'demo', ref: 'twinkle', title: '小星星', openedAt: 5 });
    const a = historyAdapter(b, () => true);
    await a.apply(remote('older', { kind: 'demo', ref: 'twinkle', title: '小星星', openedAt: 3 }));
    assert.deepEqual([...b.records.keys()], ['local']);
    await a.apply(remote('newer', { kind: 'demo', ref: 'twinkle', title: '小星星', openedAt: 9 }));
    assert.deepEqual([...b.records.keys()], ['newer']);
    assert.deepEqual(writes, ['history/older:remove', 'history/local:remove']);
    // 形狀不對的略過
    await a.apply(remote('bad', { kind: 'audio', ref: 'x', title: 't', openedAt: 1 } as unknown as HistoryData));
    assert.equal(b.records.has('bad'), false);
  });

  test('這台關閉了：不列出、不存雲端來的', async () => {
    const b = new MemoryHistoryBackend();
    await b.put({ id: 'x', kind: 'song', ref: 'k', title: 't', openedAt: 1 });
    const a = historyAdapter(b, () => false);
    assert.deepEqual(await a.list(), []);
    await a.apply(remote('r', { kind: 'song', ref: 'k2', title: 't', openedAt: 2 }));
    assert.equal(b.records.has('r'), false);
  });

  test('兩台裝置開了同一首：同步後兩台、雲端都只剩最新的一筆；清除會刪掉雲端的', async () => {
    const server = new FakeSyncServer();
    const dev = (id: string) => {
      const b = new MemoryHistoryBackend();
      let n = 0;
      const s = new HistoryStore(b, true, () => 0, () => `${id}-${++n}`, () => true);
      const engine = new SyncEngine({ api: fakeApi(server), state: new MemorySyncState(), collections: [historyAdapter(b, () => true)], accountId: 'acc' });
      const attach = () => setSyncSink(engineSink(engine));
      return { b, s, engine, attach };
    };
    const A = dev('a');
    const B = dev('b');
    let t = 10;
    A.attach();
    await new HistoryStore(A.b, true, () => t, () => 'a-1', () => true).record('demo', 'twinkle', '小星星');
    await A.engine.sync();
    B.attach();
    t = 20;
    await new HistoryStore(B.b, true, () => t, () => 'b-1', () => true).record('demo', 'twinkle', '小星星');
    await B.engine.sync(); // 推 b-1、拉到 a-1（比較舊）→ 不存，排刪除
    await B.engine.sync();
    A.attach();
    await A.engine.sync(); // 拉到 b-1（比較新）→ 換掉 a-1
    await A.engine.sync();
    assert.deepEqual([...A.b.records.keys()], ['b-1']);
    assert.deepEqual([...B.b.records.keys()], ['b-1']);
    assert.deepEqual(server.live('history').map((i) => i.id), ['b-1']);

    // A 清除：雲端也刪掉，B 拉到 tombstone 也刪掉
    await A.s.clear();
    await A.engine.sync();
    assert.equal(server.live('history').length, 0);
    await B.engine.sync();
    assert.equal(B.b.records.size, 0);
  });

  test('只留在這台的紀錄比帳號裡的新：不刪帳號裡的那筆，顯示時只列一筆', async () => {
    const server = new FakeSyncServer();
    assert.ok(server.put('history', 'from-a', 0, { kind: 'demo', ref: 'twinkle', title: '小星星', openedAt: 5 }).ok);
    const b = new MemoryHistoryBackend();
    await b.put({ id: 'mine', kind: 'demo', ref: 'twinkle', title: '小星星', openedAt: 9 });
    let engine: SyncEngine | null = null;
    const adapter = historyAdapter(b, () => true, async () => engine!.localOnlyIds('history'));
    const e = new SyncEngine({ api: fakeApi(server), state: new MemorySyncState(), collections: [adapter], accountId: 'acc' });
    engine = e;
    setSyncSink(engineSink(e));
    await e.keepLocalOnly();
    await e.sync();
    await e.sync();
    assert.deepEqual(server.live('history').map((i) => i.id), ['from-a']);
    assert.equal(server.item('history', 'mine'), undefined);
    const list = await new HistoryStore(b, true, () => 10, () => 'x', () => true).list();
    assert.deepEqual(list.map((x) => x.id), ['mine']);
  });

  /** 合併資料的對話框選了「只留在這台」的裝置：這台原有一筆示範曲的紀錄 */
  async function localOnlyDevice(server: FakeSyncServer) {
    const b = new MemoryHistoryBackend();
    let n = 0;
    const s = new HistoryStore(b, true, () => 100 + n, () => `h${++n}`, () => true);
    await s.record('demo', 'twinkle', '小星星'); // 登入前開的（還沒接上同步）
    let engine: SyncEngine | null = null;
    const adapter = historyAdapter(b, () => true, async () => engine!.localOnlyIds('history'));
    const e = new SyncEngine({ api: fakeApi(server), state: new MemorySyncState(), collections: [adapter], accountId: 'acc' });
    engine = e;
    return { b, s, e };
  }

  test('只留在這台：登入後回到同一頁又記一次（新的 id），不管在回答之後才記好還是之前，都不上傳', async () => {
    // 回答之後才記好（對話框出現得比頁面載入快，CI 上的競態）
    {
      const server = new FakeSyncServer();
      const { s, e } = await localOnlyDevice(server);
      assert.equal(await e.answerAdoption('localOnly'), 1);
      setSyncSink(engineSink(e));
      await s.record('demo', 'twinkle', '小星星');
      await e.sync({ full: true });
      await e.sync({ full: true }); // 重新整理後的完整同步也不送
      assert.deepEqual(server.live('history'), []);
      assert.equal(server.count('put history/h2'), 0);
      assert.deepEqual([...(await e.localOnlyIds('history'))], ['h2']);
      setSyncSink(null);
    }
    // 回答之前就記好了（修改先放在 hook 的 buffer，接上後才補送）
    {
      const server = new FakeSyncServer();
      const { s, e } = await localOnlyDevice(server);
      await s.record('demo', 'twinkle', '小星星');
      assert.equal(await e.answerAdoption('localOnly'), 1);
      setSyncSink(engineSink(e));
      await e.replace('history', ['h1'], 'h2'); // buffer 補送的那一筆
      await e.sync({ full: true });
      assert.deepEqual(server.live('history'), []);
    }
  });

  test('只留在這台：重開後頁面馬上關掉（replace 沒送到），下次載入的完整同步也不上傳', async () => {
    const server = new FakeSyncServer();
    const state = new MemorySyncState();
    const b = new MemoryHistoryBackend();
    let n = 0;
    const s = new HistoryStore(b, true, () => 100 + n, () => `h${++n}`, () => true);
    await s.record('demo', 'twinkle', '小星星');
    const make = () => new SyncEngine({ api: fakeApi(server), state, collections: [historyAdapter(b, () => true)], accountId: 'acc' });
    const e = make();
    await e.answerAdoption('localOnly');
    // 頁面在寫完本機、送出 replace 之前關掉：replace／write 都沒到引擎
    setSyncSink({ ...engineSink(e), write: () => {}, replace: () => {} });
    await s.record('demo', 'twinkle', '小星星');
    setSyncSink(null);
    await make().sync({ full: true });
    assert.deepEqual(server.live('history'), []);
  });

  test('只留在這台：之後開的新項目照常上傳；重開帳號裡的那筆也照常上傳', async () => {
    const server = new FakeSyncServer();
    const { s, e } = await localOnlyDevice(server);
    await e.answerAdoption('localOnly');
    setSyncSink(engineSink(e));
    await s.record('chordSheet', 'sheet-1', '新開的譜');
    await e.sync({ full: true });
    assert.deepEqual(server.live('history').map((i) => i.id), ['h2']);
    // 重開那份譜：取代的是帳號裡的那筆，新的照常推、舊的刪掉
    await s.record('chordSheet', 'sheet-1', '新開的譜');
    await e.sync();
    assert.deepEqual(server.live('history').map((i) => i.id), ['h3']);
  });

  test('雲端來的影片紀錄過了 30 天：不存，並從雲端刪掉', async () => {
    const writes = recordSink();
    const b = new MemoryHistoryBackend();
    const a = historyAdapter(b, () => true, async () => new Set(), () => VIDEO_TTL_MS + 10);
    await a.apply(remote('old-video', { kind: 'video', ref: 'v', title: 't', openedAt: 1 }));
    assert.equal(b.records.size, 0);
    assert.deepEqual(writes, ['history/old-video:remove']);
  });

  test('伺服器刪掉最舊的（超過 500 筆的 tombstone）：本機跟著刪', async () => {
    const server = new FakeSyncServer();
    assert.ok(server.put('history', 'old', 0, { kind: 'song', ref: 'k', title: 't', openedAt: 1 }).ok);
    const b = new MemoryHistoryBackend();
    const engine = new SyncEngine({ api: fakeApi(server), state: new MemorySyncState(), collections: [historyAdapter(b, () => true)], accountId: 'acc' });
    await engine.sync();
    assert.ok(b.records.has('old'));
    server.remove('history', 'old', server.item('history', 'old')!.version);
    await engine.sync();
    assert.equal(b.records.has('old'), false);
  });
});

describe('合併資料的 gate（§7.5）', () => {
  test('setAdoptionGate 換掉對話框：startSync 用它的回答', async () => {
    setAdoptionGate(async (counts) => (counts.chordSheet === 2 ? 'localOnly' : 'merge'));
    assert.equal(await askAdoption({ chordSheet: 2 }), 'localOnly');
    assert.equal(await askAdoption({ song: 1 }), 'merge');
  });

  test('筆數文字只列有資料的種類', () => {
    assert.deepEqual(countLines({ chordSheet: 2, song: 0, history: 5, tabFile: 1 }), ['和弦譜 2 份', 'TAB 檔 1 個', '瀏覽紀錄 5 筆']);
  });
});
