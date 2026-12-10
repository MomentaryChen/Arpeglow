import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chordInstrument, INSTRUMENT_KEY, InstrumentStore } from './instrumentMode';
import { JsonKV } from './storage/jsonKV';
import type { TextFileLike } from '@arpeglow/midi-core/chordSheetStore';

class MemFile implements TextFileLike {
  constructor(public text: string | null = null) {}
  async read() {
    return this.text;
  }
  async write(t: string) {
    this.text = t;
  }
}

test('沒選過：鋼琴，chosen = false', () => {
  const s = new InstrumentStore(new JsonKV(null));
  assert.equal(s.get().profile.id, 'piano');
  assert.equal(s.get().chosen, false);
  assert.equal(chordInstrument(s.get().profile), null);
});

test('選吉他：存進設定檔，重新打開還是吉他（和弦模式）', async () => {
  const file = new MemFile();
  const kv = new JsonKV(file);
  await kv.load();
  const s = new InstrumentStore(kv);
  let calls = 0;
  s.subscribe(() => calls++);
  s.set('guitar');
  assert.equal(calls, 1);
  await kv.flushed();
  assert.equal(JSON.parse(file.text!)[INSTRUMENT_KEY], 'guitar');

  const kv2 = new JsonKV(new MemFile(file.text));
  await kv2.load();
  const s2 = new InstrumentStore();
  s2.attach(kv2);
  assert.equal(s2.get().profile.id, 'guitar');
  assert.equal(s2.get().profile.mode, 'chords');
  assert.equal(chordInstrument(s2.get().profile), 'guitar');
});

test('不認得的值、壞掉的設定檔：當成沒選過', async () => {
  const kv = new JsonKV(new MemFile(`{"${INSTRUMENT_KEY}": "banjo"}`));
  await kv.load();
  assert.equal(new InstrumentStore(kv).get().chosen, false);
  const bad = new JsonKV(new MemFile('{oops'));
  await bad.load();
  assert.equal(new InstrumentStore(bad).get().profile.id, 'piano');
});

test('同一個狀態回傳同一個物件（useSyncExternalStore 需要）', () => {
  const s = new InstrumentStore(new JsonKV(null));
  assert.equal(s.get(), s.get());
  s.set('ukulele');
  assert.equal(s.get(), s.get());
  assert.equal(chordInstrument(s.get().profile), 'ukulele');
});
