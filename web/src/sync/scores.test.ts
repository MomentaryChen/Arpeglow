import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SyncEngine } from '@arpeglow/midi-core/sync/engine';
import { FakeSyncServer, MemorySyncState, fakeApi } from '@arpeglow/midi-core/sync/fakeServer';
import type { Collection, LocalCollection, SectionMasteryData } from '@arpeglow/midi-core/sync/types';
import { loadRhythmScores, MAX_RHYTHM_SCORES, RHYTHM_SCORES_KEY, saveRhythmScore, type RhythmScore } from '../transcribe/rhythmScores';
import { loadMastery, masteryItemId, masteryKey, MAX_MASTERY_SONGS, saveMastery, SECTION_MASTERY_KEY } from '../transcribe/sectionMastery';
import { loadWaitScores, saveWaitScore, type WaitScore } from '../transcribe/waitScores';
import { countLines } from '../account/adoptionText';
import { masteryAdapter, rhythmScoreAdapter, waitScoreAdapter } from './adapters';
import { setSyncSink } from './hooks';

/** 跟彈成績與段落熟練度的同步：本機儲存（localStorage）→ hook → adapter → 引擎 */

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

const rhythm = (id: string, at: number, instrument?: 'guitar'): RhythmScore => ({
  id, songKey: 'song', hand: 'both', rate: 1, level: 'standard', at, judged: 4, onTime: 3, early: 1, late: 0, missed: 0, wrong: 0, meanOffsetMs: null,
  ...(instrument ? { instrument, method: 'melody' as const } : {}),
});
const wait = (id: string, at: number): WaitScore => ({
  id, songKey: 'song', instrument: 'ukulele', method: 'chords', at, accuracy: 0.5, correct: 1, wrong: 1, steps: 2, cleanSteps: 1, startStep: 0, totalSteps: 2, elapsedMs: 9,
});

function device(server: FakeSyncServer) {
  const s = mem();
  const state = new MemorySyncState();
  const synced = (c: Collection) => engine.syncedIds(c);
  const engine: SyncEngine = new SyncEngine({
    api: fakeApi(server),
    state,
    collections: [rhythmScoreAdapter(s, synced), waitScoreAdapter(s, synced), masteryAdapter(s, synced)] as LocalCollection[],
    accountId: 'acc',
    sleep: async () => {},
  });
  /** 這台的使用者修改：存檔時 hook 排進這台的佇列 */
  const use = async (fn: () => void) => {
    const writes: Array<Promise<void>> = [];
    setSyncSink({
      write: (c: Collection, id, ops) => void writes.push(engine.enqueue(c, id, ops)),
      replace: () => {},
      beforeReplace: async () => {},
      inCloud: async () => false,
      download: async () => null,
    });
    fn();
    setSyncSink(null);
    await Promise.all(writes);
    return writes.length;
  };
  return { s, state, engine, use };
}

afterEach(() => setSyncSink(null));

describe('成績同步', () => {
  test('A 練完 → B 看得到（節奏、等待、熟練度）；雲端來的不會再排進佇列；沒寫進去的不送', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    const b = device(server);
    await a.engine.sync();
    const key = masteryKey('song', 'right', 'wait');
    assert.equal(
      await a.use(() => {
        saveRhythmScore(rhythm('r1', 1), a.s);
        saveRhythmScore(rhythm('r1', 1), a.s); // 同一輪再記一次：沒寫，不送
        saveRhythmScore({ ...rhythm('r2', 2), judged: 0 }, a.s);
        saveWaitScore(wait('w1', 3), a.s);
        saveMastery(key, 'sig', [[0.5], null], a.s, 10);
      }),
      3,
    );
    await a.engine.sync();
    assert.equal(await b.use(() => {}), 0);
    await b.engine.sync();
    assert.deepEqual(loadRhythmScores(b.s), loadRhythmScores(a.s));
    assert.deepEqual(loadWaitScores(b.s), loadWaitScores(a.s));
    assert.deepEqual(loadMastery(key, 'sig', 2, b.s), [[0.5], null]);
    assert.equal(b.engine.getStatus().pending, 0);
    assert.equal((server.item('sectionMastery', masteryItemId(key))!.data as SectionMasteryData).key, key);
  });

  test('本機上限：淘汰不刪雲端的；雲端比上限多，只留每把琴最新的 100 筆，不會重複拉', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    await a.engine.sync();
    for (let i = 0; i < MAX_RHYTHM_SCORES + 5; i++) {
      await a.use(() => void saveRhythmScore(rhythm(`p${i}`, 100 + i), a.s));
      if (i % 20 === 0) await a.engine.sync();
    }
    await a.use(() => void saveRhythmScore(rhythm('g', 1, 'guitar'), a.s));
    await a.engine.sync();
    assert.equal(loadRhythmScores(a.s).length, MAX_RHYTHM_SCORES + 1);
    assert.equal(server.live('rhythmScore').length, MAX_RHYTHM_SCORES + 6);
    assert.equal(server.count('remove'), 0);

    const b = device(server);
    await b.engine.sync();
    const got = loadRhythmScores(b.s);
    assert.equal(got.length, MAX_RHYTHM_SCORES + 1);
    assert.ok(got.some((r) => r.id === 'g'), '練得多的鋼琴不會擠掉吉他');
    assert.equal(got.some((r) => r.id === 'p0'), false);
    const before = server.log.length;
    await b.engine.sync({ full: true });
    assert.deepEqual(server.log.slice(before), [`changes ${server.seq}`]);
    // 本機新的一筆加進來：照時間淘汰最舊的
    await b.use(() => void saveRhythmScore(rhythm('new', 9999), b.s));
    assert.equal(loadRhythmScores(b.s).at(-1)?.id, 'new');
    assert.equal(loadRhythmScores(b.s).some((r) => r.id === 'p5'), false);
  });

  for (const first of [true, false]) {
    test(`本機滿 100 筆還沒上傳，雲端拉下比較新的：不會把還沒上傳的擠掉，選併進後全部都在雲端（${first ? '第一次同步' : '更新後才問'}）`, async () => {
      const server = new FakeSyncServer();
      const a = device(server);
      if (!first) {
        await a.engine.sync();
        const st = a.state.saved!;
        delete st.introduced;
        delete st.cursors;
      }
      for (let i = 0; i < MAX_RHYTHM_SCORES; i++) saveRhythmScore(rhythm(`old${i}`, i), a.s);
      for (let i = 0; i < 30; i++) server.put('rhythmScore', `far${i}`, 0, (({ id: _id, ...d }) => d)(rhythm(`far${i}`, 1000 + i)));
      if (!first) {
        assert.deepEqual(await a.engine.introduce(), { rhythmScore: 100 });
        await a.engine.sync({ full: true });
        assert.equal(loadRhythmScores(a.s).length, 130);
        await a.engine.answerIntroduced('merge');
      }
      await a.engine.sync({ full: true });
      assert.equal(server.live('rhythmScore').length, 130);
      // 都上傳了：下一次拉到新的就回到 100 筆
      server.put('rhythmScore', 'later', 0, (({ id: _id, ...d }) => d)(rhythm('later', 5000)));
      await a.engine.sync();
      assert.equal(loadRhythmScores(a.s).length, MAX_RHYTHM_SCORES);
      assert.equal(server.count('remove'), 0);
    });
  }

  test('別的分頁同時寫的不會被蓋掉（每次都重讀）；id 不合格的舊紀錄留在本機、不送', async () => {
    const server = new FakeSyncServer();
    const a = device(server);
    a.s.setItem(RHYTHM_SCORES_KEY, JSON.stringify([rhythm('有空白 的', 1), rhythm('ok', 2)]));
    server.put('rhythmScore', 'far', 0, (({ id: _id, ...d }) => d)(rhythm('far', 3)));
    const adapter = rhythmScoreAdapter(a.s);
    const all = await adapter.list();
    assert.deepEqual(all.map((x) => x.id), ['ok']);
    saveRhythmScore(rhythm('tab2', 4), a.s);
    await a.engine.sync();
    assert.deepEqual(loadRhythmScores(a.s).map((r) => r.id), ['有空白 的', 'ok', 'far', 'tab2']);
    assert.equal(a.engine.getStatus().parked, 0);
  });

  test('雲端來的形狀不對、id 對不上：略過；空間滿了不會讓同步停下來', async () => {
    const server = new FakeSyncServer();
    server.put('rhythmScore', 'bad', 0, { songKey: 1 });
    server.put('waitScore', 'bad', 0, { songKey: 'x', at: 1 });
    server.put('sectionMastery', 'bad', 0, { key: 'song|both|wait', sig: 's', at: 1, s: [[1]] });
    server.put('rhythmScore', 'good', 0, (({ id: _id, ...d }) => d)(rhythm('good', 3)));
    const a = device(server);
    a.s.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const warn = console.warn;
    console.warn = () => {};
    try {
      assert.equal((await a.engine.sync()).phase, 'idle');
    } finally {
      console.warn = warn;
    }
    const b = device(server);
    await b.engine.sync();
    assert.deepEqual(loadRhythmScores(b.s).map((r) => r.id), ['good']);
    assert.equal(loadWaitScores(b.s).length, 0);
    assert.deepEqual(await masteryAdapter(b.s).list(), []);
  });

  test('熟練度：超過 60 首時本機留最近練的；時鐘比較慢的這台接著練，時間還是比讀到的那份新', async () => {
    const s = mem();
    const all = new Set(Array.from({ length: MAX_MASTERY_SONGS + 1 }, (_, i) => masteryItemId(masteryKey(`k${i}`, 'both', 'wait'))));
    const adapter = masteryAdapter(s, async () => all);
    for (let i = 0; i <= MAX_MASTERY_SONGS; i++) {
      const key = masteryKey(`k${i}`, 'both', 'wait');
      await adapter.apply({
        collection: 'sectionMastery', id: masteryItemId(key), version: i + 1, deleted: false, updatedAt: '', hasBlob: false, blobSize: 0,
        data: { key, sig: 's', at: 1000 + i, s: [[1]] },
      });
    }
    assert.equal(Object.keys(JSON.parse(s.getItem(SECTION_MASTERY_KEY)!)).length, MAX_MASTERY_SONGS);
    assert.equal(await adapter.get!(masteryItemId(masteryKey('k0', 'both', 'wait'))), undefined);
    const last = masteryKey(`k${MAX_MASTERY_SONGS}`, 'both', 'wait');
    saveMastery(last, 's', [[1, 0.2]], s, 5);
    assert.equal((await adapter.get!(masteryItemId(last)))?.data.at, 1000 + MAX_MASTERY_SONGS + 1);
    await adapter.removeLocal(masteryItemId(last));
    assert.equal(await adapter.get!(masteryItemId(last)), undefined);
  });
});

test('對話框的筆數列得出新的三種', () => {
  assert.deepEqual(countLines({ rhythmScore: 2, waitScore: 1, sectionMastery: 3 }), [
    '跟彈成績（節奏模式） 2 筆',
    '吉他、烏克麗麗跟彈成績（等待模式） 1 筆',
    '段落熟練度 3 份',
  ]);
});
