import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MemorySongStore, SongLibrary, songKey, type SaveInput } from './songLibrary.ts';
import {
  SONG_BACKUP_FILENAME,
  SONG_BACKUP_FORMAT_ERROR,
  SONG_BACKUP_JSON_ERROR,
  SONG_BACKUP_SONG_ERROR,
  SongBackupError,
  base64ToBytes,
  bytesToBase64,
  exportSongBackup,
  formatSongImportResult,
  importSongBackup,
  parseSongBackup,
  songBackupToJson,
  type SongBackupSong,
} from './songBackup.ts';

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

const rec = {
  notes: [{ pitch: 60, start: 0, duration: 0.5, velocity: 0.7 }],
  pedal: [{ time: 0.1, down: true, value: 127 }],
  duration: 1.5,
};

function entry(b: Uint8Array, name: string, extra: Partial<SongBackupSong> = {}): SongBackupSong {
  return { name, source: 'file', bytes: bytesToBase64(b), noteCount: 4, duration: 1.25, ...extra };
}

function file(songs: SongBackupSong[], patch: Record<string, unknown> = {}) {
  return JSON.stringify({
    format: 'arpeglow-songs', // pragma: allowlist secret
    version: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    songs,
    ...patch,
  });
}

describe('bytesToBase64', () => {
  test('與 Node Buffer 一致，含補位與空內容', () => {
    const samples = [bytes(), bytes(0), bytes(255), bytes(0, 255), bytes(1, 2, 3), bytes(1, 2, 3, 4, 5)];
    for (const b of samples) {
      assert.equal(bytesToBase64(b), Buffer.from(b).toString('base64'));
      assert.deepEqual([...base64ToBytes(bytesToBase64(b))], [...b]);
    }
    assert.deepEqual([...base64ToBytes('AP\n8=')], [0, 255]);
  });
});

describe('曲子備份', () => {
  test('匯出再匯入，名稱、內容與錄音都回來', async () => {
    const first = setup();
    await first.lib.save(input(bytes(1, 2, 3), 'a.mid', { source: 'transcription', noteCount: 8, duration: 3.5 }));
    first.tick();
    const saved = await first.lib.save(
      input(bytes(7, 7, 9), 'rec.mid', { source: 'recording', noteCount: 1, duration: 1.5, recording: { rec, bpm: 96 } }),
    );
    assert.equal(saved.status, 'added');
    const openedAt = (await first.lib.list())[0].openedAt;

    const when = new Date('2026-06-01T03:04:05.000Z');
    const backup = await exportSongBackup(first.lib, when);
    assert.equal(backup.format, 'arpeglow-songs'); // pragma: allowlist secret
    assert.equal(backup.version, 1);
    assert.equal(backup.exportedAt, '2026-06-01T03:04:05.000Z');
    assert.deepEqual(backup.songs.map((s) => s.name), ['rec.mid', 'a.mid']);
    assert.equal((await first.lib.list())[0].openedAt, openedAt);

    const json = songBackupToJson(backup);
    const raw = JSON.parse(json) as { format: string; songs: Record<string, unknown>[] };
    assert.deepEqual(Object.keys(raw), ['format', 'version', 'exportedAt', 'songs']);
    assert.deepEqual(Object.keys(raw.songs[0]), ['name', 'source', 'bytes', 'noteCount', 'duration', 'recording']);
    assert.deepEqual(Object.keys(raw.songs[1]), ['name', 'source', 'bytes', 'noteCount', 'duration']);
    assert.equal(raw.songs[0].recording && typeof raw.songs[0].recording, 'object');

    const parsed = parseSongBackup(json);
    const next = setup();
    const report = await importSongBackup(next.lib, parsed);
    assert.deepEqual(report, { imported: 2, skippedDuplicate: 0, skippedFull: 0 });
    assert.equal(formatSongImportResult(report), '已匯入 2 首，略過重複 0 首，已滿略過 0 首。');

    const list = await next.lib.list();
    assert.deepEqual(list.map((s) => s.name).sort(), ['a.mid', 'rec.mid']);
    const fileSong = list.find((s) => s.name === 'a.mid')!;
    assert.equal(fileSong.source, 'transcription');
    assert.equal(fileSong.noteCount, 8);
    assert.equal(fileSong.duration, 3.5);
    assert.equal(fileSong.size, 3);
    const fileData = await next.lib.read(fileSong.key);
    assert.deepEqual([...(fileData?.data.bytes ?? [])], [1, 2, 3]);

    const recSong = list.find((s) => s.name === 'rec.mid')!;
    assert.equal(recSong.source, 'recording');
    assert.equal(recSong.key, songKey(bytes(7, 7, 9)));
    const recData = await next.lib.read(recSong.key);
    assert.deepEqual([...(recData?.data.bytes ?? [])], [7, 7, 9]);
    assert.deepEqual(recData?.data.recording, { rec, bpm: 96 });
    assert.equal(SONG_BACKUP_FILENAME, 'Arpeglow-我的曲子.json'); // pragma: allowlist secret
  });

  test('已經有的曲子只更新名稱與時間，不會多一列', async () => {
    const { lib, store, tick } = setup();
    await lib.save(input(bytes(9, 9), 'old.mid', { source: 'file', noteCount: 3, duration: 2 }));
    tick(50);
    const backup = parseSongBackup(
      file([
        entry(bytes(9, 9), 'renamed.mid', { source: 'recording', noteCount: 99, duration: 9, recording: { rec, bpm: 80 } }),
        entry(bytes(4), 'other.mid', { source: 'transcription', noteCount: 1, duration: 0.5 }),
      ]),
    );
    const report = await importSongBackup(lib, backup);
    assert.deepEqual(report, { imported: 1, skippedDuplicate: 1, skippedFull: 0 });

    const list = await lib.list();
    assert.equal(list.length, 2);
    assert.equal(store.datas.size, 2);
    const renamed = list.find((s) => s.key === songKey(bytes(9, 9)))!;
    assert.equal(renamed.name, 'renamed.mid');
    assert.equal(renamed.addedAt, 1000);
    assert.equal(renamed.openedAt, 1050);
    assert.equal(renamed.source, 'file');
    assert.equal(renamed.noteCount, 3);
    assert.equal(renamed.duration, 2);
    assert.equal(store.datas.get(renamed.key)?.recording, undefined);
    assert.equal(list.find((s) => s.name === 'other.mid')?.source, 'transcription');
  });

  test('曲庫已滿時略過剩下的，並分開計算匯入、重複與已滿', async () => {
    const full = setup(2);
    await full.lib.save(input(bytes(1), 'keep.mid'));
    await full.lib.save(input(bytes(2), 'stay.mid'));
    full.tick();
    const atCap = await importSongBackup(
      full.lib,
      parseSongBackup(file([entry(bytes(1), 'renamed.mid'), entry(bytes(3), 'new.mid'), entry(bytes(4), 'later.mid')])),
    );
    assert.deepEqual(atCap, { imported: 0, skippedDuplicate: 1, skippedFull: 2 });
    assert.equal(formatSongImportResult(atCap), '已匯入 0 首，略過重複 1 首，已滿略過 2 首。');
    const capped = await full.lib.list();
    assert.equal(capped.length, 2);
    assert.equal(capped.find((s) => s.key === songKey(bytes(1)))?.name, 'renamed.mid');
    assert.equal(capped.find((s) => s.key === songKey(bytes(1)))?.openedAt, 1010);
    assert.equal(await full.lib.read(songKey(bytes(3))), null);

    const room = setup(2);
    await room.lib.save(input(bytes(1), 'a.mid'));
    const partial = await importSongBackup(
      room.lib,
      parseSongBackup(file([entry(bytes(2), 'b.mid'), entry(bytes(3), 'c.mid'), entry(bytes(4), 'd.mid')])),
    );
    assert.deepEqual(partial, { imported: 1, skippedDuplicate: 0, skippedFull: 2 });
    assert.deepEqual((await room.lib.list()).map((s) => s.name).sort(), ['a.mid', 'b.mid']);
  });

  test('釘選跟著備份走，舊備份沒有這個欄位也能匯入', async () => {
    const first = setup();
    const saved = await first.lib.save(input(bytes(4, 5), 'pin.mid'));
    assert.equal(saved.status, 'added');
    if (saved.status !== 'added') return;
    await first.lib.setPinned(saved.meta.key, true, 42);
    const backup = await exportSongBackup(first.lib, new Date('2026-06-01T00:00:00.000Z'));
    assert.equal(backup.songs[0].pinned, true);
    assert.equal(backup.songs[0].pinnedAt, 42);

    const second = setup();
    await importSongBackup(second.lib, backup);
    const pinned = (await second.lib.list())[0];
    assert.equal(pinned.name, 'pin.mid');
    assert.equal(pinned.pinned, true);
    assert.equal(pinned.pinnedAt, 42);

    const plain = {
      ...backup,
      songs: backup.songs.map((song) => {
        const next = { ...song };
        delete next.pinned;
        delete next.pinnedAt;
        return next;
      }),
    };
    const third = setup();
    await importSongBackup(third.lib, plain);
    assert.equal((await third.lib.list())[0].pinned, undefined);
  });

  test('不是這個格式的 JSON 以繁體中文拒絕，而且不會寫入', async () => {
    const { lib, store } = setup();
    await lib.save(input(bytes(1), 'keep.mid'));

    const bad = (text: string, message: string) => {
      assert.throws(
        () => parseSongBackup(text),
        (e: unknown) => {
          assert.ok(e instanceof SongBackupError);
          assert.equal((e as SongBackupError).message, message);
          return true;
        },
      );
    };

    bad('not json', SONG_BACKUP_JSON_ERROR);
    bad('{', SONG_BACKUP_JSON_ERROR);
    bad('null', SONG_BACKUP_FORMAT_ERROR);
    bad('[]', SONG_BACKUP_FORMAT_ERROR);
    bad(JSON.stringify({ format: 'other', version: 1, exportedAt: '2026-01-01T00:00:00.000Z', songs: [] }), SONG_BACKUP_FORMAT_ERROR);
    bad(JSON.stringify({ format: 'arpeglow-songs', version: 2, exportedAt: '2026-01-01T00:00:00.000Z', songs: [] }), SONG_BACKUP_FORMAT_ERROR); // pragma: allowlist secret
    bad(JSON.stringify({ format: 'arpeglow-songs', version: 1, exportedAt: '不是時間', songs: [] }), SONG_BACKUP_FORMAT_ERROR); // pragma: allowlist secret
    bad(file([{ name: 'x.mid', source: 'file', bytes: '!!!!', noteCount: 1, duration: 1 }]), SONG_BACKUP_SONG_ERROR);
    bad(file([{ name: 'x.mid', source: 'nope', bytes: bytesToBase64(bytes(1)), noteCount: 1, duration: 1 } as SongBackupSong]), SONG_BACKUP_SONG_ERROR);
    bad(file([{ name: 'x.mid', source: 'file', bytes: bytesToBase64(bytes(1)), noteCount: 1, duration: 1, recording: { bpm: 1 } } as unknown as SongBackupSong]), SONG_BACKUP_SONG_ERROR);

    assert.equal((await lib.list()).length, 1);
    assert.equal(store.datas.size, 1);
  });
  test('轉譜來源樂器跟著備份走；舊備份沒有這個欄位時不寫', async () => {
    const first = setup();
    await first.lib.save(input(bytes(4, 4), 'g.mid', { source: 'transcription', sourceInstrument: 'guitar' }));
    await first.lib.save(input(bytes(5, 5), 'p.mid', { source: 'transcription' }));
    const json = songBackupToJson(await exportSongBackup(first.lib));
    const raw = JSON.parse(json) as { songs: Record<string, unknown>[] };
    const g = raw.songs.find((s) => s.name === 'g.mid')!;
    const p = raw.songs.find((s) => s.name === 'p.mid')!;
    assert.equal(g.sourceInstrument, 'guitar');
    assert.ok(!('sourceInstrument' in p));

    const next = setup();
    await importSongBackup(next.lib, parseSongBackup(json));
    const list = await next.lib.list();
    assert.equal(list.find((m) => m.name === 'g.mid')?.sourceInstrument, 'guitar');
    assert.equal(list.find((m) => m.name === 'p.mid')?.sourceInstrument, undefined);
  });

  test('備份裡不認得的來源樂器略過', () => {
    const text = JSON.stringify({
      format: 'arpeglow-songs', // pragma: allowlist secret
      version: 1,
      exportedAt: '2026-06-01T00:00:00.000Z',
      songs: [{ name: 'a.mid', source: 'transcription', bytes: 'AQID', noteCount: 1, duration: 1, sourceInstrument: 'banjo' }],
    });
    assert.ok(!('sourceInstrument' in parseSongBackup(text).songs[0]));
  });
});
