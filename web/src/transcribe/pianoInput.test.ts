import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countsTowardScore, loadPianoInput, parsePianoInput, PIANO_INPUT_KEY, savePianoInput, webMidiAvailable } from './pianoInput.ts';
import { pianoInputSetupMessages } from './pianoInputSetup.messages.ts';
import { loadSongPrefs, MAX_SONG_PREFS, PIANO_SONG_PREFS_KEY, saveSongPrefs } from './pianoSongPrefs.ts';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

test('輸入選擇：沒選過是 null，存了讀得回來，亂寫的值當沒選過', () => {
  const s = mem();
  assert.equal(loadPianoInput(s), null);
  savePianoInput('mic', s);
  assert.equal(s.m.get(PIANO_INPUT_KEY), 'mic');
  assert.equal(loadPianoInput(s), 'mic');
  savePianoInput('screen', s);
  assert.equal(loadPianoInput(s), 'screen');
  s.m.set(PIANO_INPUT_KEY, 'keyboard');
  assert.equal(loadPianoInput(s), null);
  assert.equal(parsePianoInput('midi'), 'midi');
  assert.equal(parsePianoInput(null), null);
});

test('輸入選擇：localStorage 丟例外（無痕、被封鎖）時不會壞', () => {
  const broken = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.equal(loadPianoInput(broken), null);
  assert.doesNotThrow(() => savePianoInput('midi', broken));
  assert.equal(loadPianoInput(null), null);
});

test('計分：鋼琴選了試玩、或這一輪用了螢幕／電腦鍵盤就不算分；吉他、烏克麗麗照舊算', () => {
  assert.equal(countsTowardScore('piano', false, false), true);
  assert.equal(countsTowardScore('piano', true, false), false);
  assert.equal(countsTowardScore('piano', false, true), false);
  assert.equal(countsTowardScore('piano', true, true), false);
  // 指板點格子也是螢幕輸入，但吉他、烏克麗麗不受這條規則管
  assert.equal(countsTowardScore('guitar', false, true), true);
  assert.equal(countsTowardScore('ukulele', true, true), true);
});

test('狀態燈的字與 Web MIDI 可不可用', () => {
  const t = pianoInputSetupMessages.source;
  assert.equal(t.lightMidi('FP-30', true, true), '輸入：鋼琴：FP-30');
  assert.equal(t.lightMidi(null, false, true), '輸入：鋼琴（未連線）（沒有偵測到琴）');
  assert.equal(t.lightMicOn('C4'), '輸入：麥克風 · C4');
  assert.equal(t.lightMicOff(true), '輸入：麥克風（沒有權限）');
  assert.equal(webMidiAvailable('unsupported'), false);
  assert.equal(webMidiAvailable('insecure'), false);
  assert.equal(webMidiAvailable('idle'), true);
  assert.equal(webMidiAvailable('ready'), true);
});

test('每首曲子的設定：存了讀得回來，各首分開；跟上次一樣不改時間', () => {
  const s = mem();
  assert.equal(loadSongPrefs('a', s), null);
  saveSongPrefs('a', { hand: 'right', mode: 'rhythm', rate: 0.75 }, 1, s);
  saveSongPrefs('b', { hand: 'both', mode: 'wait', rate: 1 }, 2, s);
  assert.deepEqual(loadSongPrefs('a', s), { hand: 'right', mode: 'rhythm', rate: 0.75 });
  assert.deepEqual(loadSongPrefs('b', s), { hand: 'both', mode: 'wait', rate: 1 });
  saveSongPrefs('a', { hand: 'right', mode: 'rhythm', rate: 0.75 }, 99, s);
  assert.equal(JSON.parse(s.m.get(PIANO_SONG_PREFS_KEY)!).a.at, 1);
  assert.equal(loadSongPrefs('', s), null);
});

test('每首曲子的設定：壞掉的值略過；超過上限先刪最久沒動的', () => {
  const s = mem();
  s.m.set(PIANO_SONG_PREFS_KEY, JSON.stringify({ x: { hand: 'up', mode: 'wait', rate: 1, at: 1 }, y: { hand: 'left', mode: 'wait', rate: 3, at: 1 } }));
  assert.equal(loadSongPrefs('x', s), null);
  assert.equal(loadSongPrefs('y', s), null);
  s.m.set(PIANO_SONG_PREFS_KEY, '{not json');
  assert.equal(loadSongPrefs('x', s), null);

  const t = mem();
  for (let i = 0; i < MAX_SONG_PREFS + 3; i++) saveSongPrefs(`song${i}`, { hand: 'both', mode: 'wait', rate: 1 }, i + 1, t);
  const kept = Object.keys(JSON.parse(t.m.get(PIANO_SONG_PREFS_KEY)!));
  assert.equal(kept.length, MAX_SONG_PREFS);
  assert.equal(loadSongPrefs('song0', t), null);
  assert.equal(loadSongPrefs('song2', t), null);
  assert.notEqual(loadSongPrefs(`song${MAX_SONG_PREFS + 2}`, t), null);
});
