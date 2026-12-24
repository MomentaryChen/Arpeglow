import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SyncEngine } from './engine';
import { FakeSyncServer, MemoryCollection, MemorySyncState, fakeApi } from './fakeServer';
import { mergeMastery } from './mastery';
import type { ChordSheetData, LocalCollection, RhythmScoreData, SectionMasteryData, StateSnapshot } from './types';

/** 第一版之後才加的 collection（節奏成績、等待成績、段落熟練度）：舊裝置升級、補拉、合併（§7.5） */

const sheet = (title: string): ChordSheetData => ({ title, text: 'C', createdAt: 1, updatedAt: 1 });
const score = (at: number): RhythmScoreData => ({ songKey: 'song', at, judged: 4, onTime: 3 });
const mastery = (at: number, s: (number[] | null)[], sig = 'sig'): SectionMasteryData => ({ key: 'song|both|wait', sig, at, s });

function device(server: FakeSyncServer, state = new MemorySyncState()) {
  const sheets = new MemoryCollection('chordSheet');
  const scores = new MemoryCollection('rhythmScore');
  const masteries = new MemoryCollection('sectionMastery');
  const make = (collections: LocalCollection[]) => new SyncEngine({ api: fakeApi(server), state, collections, accountId: 'acc', sleep: async () => {} });
  const all = [sheets, scores, masteries] as LocalCollection[];
  return {
    sheets,
    scores,
    masteries,
    state,
    /** 舊版網頁：只認得和弦譜 */
    old: () => make([sheets as LocalCollection]),
    fresh: () => make(all),
  };
}

/** 舊版網頁已經同步過的裝置，本機有升級前的成績 r-old */
async function upgraded(server: FakeSyncServer, choice: 'merge' | 'localOnly') {
  const d = device(server);
  d.sheets.items.set('s-old', { data: sheet('原有的譜') });
  const old = d.old();
  await old.answerAdoption(choice);
  await old.sync({ full: true });
  assert.equal(d.state.saved?.introduced, undefined);
  d.scores.items.set('r-old', { data: score(1) });
  return d;
}

const scorePuts = (server: FakeSyncServer) => server.log.filter((l) => l.startsWith('put rhythmScore/')).map((l) => l.split(' ')[1]);

describe('升級：以前說好只留在這台的成績，沒問過不上傳', () => {
  for (const choice of ['merge', 'localOnly'] as const) {
    test(`第一次同步時選過 ${choice}：原有的不送（重新載入也不會），之後新增的照常送，問的筆數只算原有的`, async () => {
      const server = new FakeSyncServer();
      const d = await upgraded(server, choice);
      const e = d.fresh();
      assert.deepEqual(await e.introduce(), { rhythmScore: 1 });
      await e.sync({ full: true });
      d.scores.items.set('r-new', { data: score(2) });
      await e.enqueue('rhythmScore', 'r-new', ['put']);
      await e.sync();
      assert.deepEqual(scorePuts(server), ['rhythmScore/r-new']);

      // 沒回答（稍後再說）、重新載入：再問一次，還是不送
      const again = d.fresh();
      assert.deepEqual(await again.introduce(), { rhythmScore: 1 });
      await again.sync({ full: true });
      assert.deepEqual(scorePuts(server), ['rhythmScore/r-new']);
    });
  }

  test('回答併進：推上去，不再問；以前選只留在這台的其他資料不受影響', async () => {
    const server = new FakeSyncServer();
    const d = await upgraded(server, 'localOnly');
    const e = d.fresh();
    await e.introduce();
    await e.answerIntroduced('merge');
    await e.sync({ full: true });
    assert.ok(server.item('rhythmScore', 'r-old'));
    assert.equal(server.item('chordSheet', 's-old'), undefined);
    assert.deepEqual(await d.fresh().introduce(), {});
  });

  test('回答只留在這台：之後都不送、不再問；別的分頁晚一步回答併進也不改', async () => {
    const server = new FakeSyncServer();
    const d = await upgraded(server, 'merge');
    const e = d.fresh();
    await e.introduce();
    await e.answerIntroduced('localOnly');
    await e.answerIntroduced('merge');
    await e.sync({ full: true });
    assert.deepEqual(await d.fresh().introduce(), {});
    assert.deepEqual(scorePuts(server), []);
  });

  test('升級前有的熟練度，沒回答之前又練了同一首：整筆還是不送', async () => {
    const server = new FakeSyncServer();
    const d = await upgraded(server, 'merge');
    d.masteries.items.set('m1', { data: mastery(1, [[0.5]]) });
    const e = d.fresh();
    assert.deepEqual(await e.introduce(), { rhythmScore: 1, sectionMastery: 1 });
    d.masteries.items.set('m1', { data: mastery(2, [[0.5, 1]]) });
    await e.enqueue('sectionMastery', 'm1', ['put']);
    await e.sync({ full: true });
    assert.equal(server.item('sectionMastery', 'm1'), undefined);
  });

  test('第一次登入（新版網頁）：同一個對話框一起問，選只留在這台就都不送；之後不再另外問', async () => {
    const server = new FakeSyncServer();
    const d = device(server);
    d.scores.items.set('r1', { data: score(1) });
    const e = d.fresh();
    assert.deepEqual(await e.introduce(), {});
    await e.answerAdoption('localOnly');
    await e.sync({ full: true });
    assert.deepEqual(scorePuts(server), []);
    assert.deepEqual(await d.fresh().introduce(), {});
  });
});

describe('舊版網頁跳過的項目', () => {
  test('舊版拉過頭了：升級後從頭補拉；舊版又在別的分頁往前拉，之後也補得回來', async () => {
    const server = new FakeSyncServer();
    server.put('rhythmScore', 'far', 0, score(5));
    const d = device(server);
    await d.old().sync();
    assert.equal(d.state.saved?.cursor, 1);

    const e = d.fresh();
    await e.introduce();
    await e.sync({ full: true });
    assert.ok(d.scores.items.has('far'));

    server.put('rhythmScore', 'far2', 0, score(6));
    server.put('chordSheet', 's2', 0, sheet('B'));
    await d.old().sync();
    assert.equal(d.scores.items.has('far2'), false);
    await e.sync();
    assert.ok(d.scores.items.has('far2'));
    // 追上之後只從目前的 cursor 拉
    server.log.length = 0;
    await e.sync();
    assert.deepEqual(server.log, [`changes ${server.seq}`]);
  });

  test('補拉不會動到已經同步過的 collection：本機刪掉、還在排隊的不會被拉回來', async () => {
    const server = new FakeSyncServer();
    const d = await upgraded(server, 'merge');
    const e = d.fresh();
    await e.introduce();
    d.sheets.items.delete('s-old');
    await e.sync();
    assert.equal(d.sheets.items.has('s-old'), false);
  });

  test('舊版做過 resync（cursor 比較小）：之後才加的也從頭來', async () => {
    const server = new FakeSyncServer();
    const d = await upgraded(server, 'merge');
    const e = d.fresh();
    await e.introduce();
    await e.sync();
    d.state.saved = { ...(d.state.saved as StateSnapshot), cursors: { rhythmScore: 99, sectionMastery: 99 } };
    server.put('rhythmScore', 'x', 0, score(3));
    await e.sync();
    assert.ok(d.scores.items.has('x'));
    assert.equal(d.state.saved?.cursors?.rhythmScore, server.seq);
  });

  test('resync 重拉到一半停了：不當成第一次同步再問一次', async () => {
    const server = new FakeSyncServer();
    const d = await upgraded(server, 'merge');
    const e = d.fresh();
    await e.introduce();
    await e.sync();
    server.put('chordSheet', 'tmp', 0, sheet('暫時'));
    server.remove('chordSheet', 'tmp', server.seq);
    server.purgeTombstones();
    await e.sync();
    assert.equal(d.state.saved?.adopted, true);
    assert.equal(d.state.saved?.adoptionAnswered, true);
    assert.equal(server.item('rhythmScore', 'r-old'), undefined);
  });
});

describe('段落熟練度的合併', () => {
  test('規則：晚的贏、沒練過的段落互補、切法不同整份用晚的；可交換、重複合併不變', () => {
    const a = mastery(10, [[0.5], null, [0.2]]);
    const b = mastery(20, [[0.9], [0.4], null]);
    const m = mergeMastery(a, b);
    assert.deepEqual(m, mastery(20, [[0.9], [0.4], [0.2]]));
    const others = [a, b, mastery(20, [[0.1], null, null]), mastery(20, [[1]], 'x'), mastery(5, [[1]], 'y')];
    for (const x of others) {
      assert.deepEqual(mergeMastery(x, x), x);
      for (const y of others) {
        assert.deepEqual(mergeMastery(x, y), mergeMastery(y, x));
        assert.deepEqual(mergeMastery(mergeMastery(x, y), y), mergeMastery(x, y));
      }
    }
  });

  test('兩台離線各練各的：合併成一份，兩台與伺服器都一樣，沒有衝突副本，之後不再來回送', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    const [ea, eb] = [a.fresh(), b.fresh()];
    a.masteries.items.set('m', { data: mastery(1, [[0.1], null, null]) });
    await ea.sync();
    await eb.sync();
    a.masteries.items.set('m', { data: mastery(10, [[0.1], [0.5], null]) });
    b.masteries.items.set('m', { data: mastery(20, [[0.1, 0.9], null, [0.7]]) });
    await ea.enqueue('sectionMastery', 'm', ['put']);
    await eb.enqueue('sectionMastery', 'm', ['put']);
    await ea.sync();
    assert.equal((await eb.sync()).pending, 0);
    await ea.sync();
    const want = mastery(20, [[0.1, 0.9], [0.5], [0.7]]);
    assert.deepEqual(server.item('sectionMastery', 'm')?.data, want);
    assert.deepEqual(a.masteries.items.get('m')?.data, want);
    assert.deepEqual(b.masteries.items.get('m')?.data, want);
    assert.equal(server.live('sectionMastery').length, 1);
    server.log.length = 0;
    await ea.sync();
    await eb.sync();
    assert.equal(server.count('put'), 0);
  });

  test('別台淘汰過這首、重練後推了比較少的：這台把缺的段落補回伺服器', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    a.masteries.items.set('m', { data: mastery(1, [[0.1], [0.2]]) });
    const e = a.fresh();
    await e.sync();
    server.put('sectionMastery', 'm', server.seq, mastery(5, [[0.8], null]));
    await e.sync();
    await e.sync();
    assert.deepEqual(server.item('sectionMastery', 'm')?.data, mastery(5, [[0.8], [0.2]]));
  });

  test('本機寫不進去（空間滿了）：不會拿舊的蓋掉伺服器的', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    a.masteries.items.set('m', { data: mastery(1, [[0.1]]) });
    const e = a.fresh();
    await e.sync();
    const newer = mastery(5, [[0.8]]);
    server.put('sectionMastery', 'm', server.seq, newer);
    a.masteries.apply = async () => {};
    await e.sync();
    await e.enqueue('sectionMastery', 'm', ['put']);
    await e.sync();
    assert.deepEqual(server.item('sectionMastery', 'm')?.data, newer);
  });
});

test('伺服器還是舊版（不認得這個 collection，404）：停放、不擋住別的，下次載入再送', async () => {
  const server = new FakeSyncServer();
  const d = device(server);
  const put = server.put.bind(server);
  let known = false;
  const { SyncHttpError } = await import('./engine');
  server.put = (c, id, base, data) => {
    if (c === 'rhythmScore' && !known) throw new SyncHttpError(404, 'NOT_FOUND');
    return put(c, id, base, data);
  };
  d.scores.items.set('r', { data: score(1) });
  d.sheets.items.set('s', { data: sheet('譜') });
  const e = d.fresh();
  const st = await e.sync();
  assert.equal(st.parked, 1);
  assert.ok(server.item('chordSheet', 's'));
  known = true;
  await e.sync({ full: true });
  assert.ok(server.item('rhythmScore', 'r'));
});
