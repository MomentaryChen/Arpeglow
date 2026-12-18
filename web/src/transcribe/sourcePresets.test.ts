import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DEFAULT_HARMONIC_PARAMS, N_PITCHES, suppressHarmonics, toFrameNotes, type Activations } from './postprocess.ts';
import {
  CAPTURE_THRESHOLDS,
  DEFAULT_PARAMS,
  GUITAR_HARMONIC_PARAMS,
  loadSourceInstrument,
  paramsForSource,
  saveSourceInstrument,
  type NoteParams,
} from './sourcePresets.ts';

describe('來源樂器的後處理預設', () => {
  test('鋼琴：與改版前的預設逐項相同（寫死數值，不和 DEFAULT_PARAMS 互比）', () => {
    assert.deepEqual(paramsForSource('piano'), {
      onsetThreshold: 0.7,
      frameThreshold: 0.3,
      minNoteMs: 120,
      melodiaTrick: false,
      suppressHarmonics: false,
    });
    assert.deepEqual(DEFAULT_HARMONIC_PARAMS, { maxOnsetFrames: 2, ratio: 0.6, intervals: [12, 19] });
  });

  test('吉他：開啟泛音抑制、用吉他的泛音參數，其他門檻同鋼琴', () => {
    const g = paramsForSource('guitar');
    assert.equal(g.suppressHarmonics, true);
    assert.equal(g.harmonic, GUITAR_HARMONIC_PARAMS);
    assert.deepEqual(GUITAR_HARMONIC_PARAMS, { maxOnsetFrames: 2, ratio: 0.5, intervals: [12, 19] });
    const { suppressHarmonics: _s, harmonic: _h, ...rest } = g;
    const { suppressHarmonics: _ps, ...pianoRest } = paramsForSource('piano');
    assert.deepEqual(rest, pianoRest);
  });

  test('其他（人聲、混合）：同鋼琴', () => {
    assert.deepEqual(paramsForSource('other'), paramsForSource('piano'));
  });

  test('錄影片聲音：鋼琴用錄音的門檻（起始 0.65、持續 0.3、最短 60 ms），其餘同鋼琴', () => {
    assert.deepEqual(paramsForSource('piano', 'capture'), {
      onsetThreshold: 0.65,
      frameThreshold: 0.3,
      minNoteMs: 60,
      melodiaTrick: false,
      suppressHarmonics: false,
    });
    // 上傳檔案（含沒指定來源）維持原本的預設
    assert.deepEqual(paramsForSource('piano', 'file'), paramsForSource('piano'));
    assert.equal(paramsForSource('piano').onsetThreshold, 0.7);
  });

  test('錄影片聲音：吉他保留泛音抑制，只換三個門檻', () => {
    const g = paramsForSource('guitar', 'capture');
    assert.equal(g.suppressHarmonics, true);
    assert.equal(g.harmonic, GUITAR_HARMONIC_PARAMS);
    assert.equal(g.onsetThreshold, CAPTURE_THRESHOLDS.onsetThreshold);
    assert.equal(g.minNoteMs, CAPTURE_THRESHOLDS.minNoteMs);
    assert.deepEqual(paramsForSource('other', 'capture'), paramsForSource('piano', 'capture'));
  });

  test('每次回傳新物件，改了不會汙染預設', () => {
    const p = paramsForSource('piano');
    p.onsetThreshold = 0.1;
    assert.equal(paramsForSource('piano').onsetThreshold, 0.7);
    assert.equal(DEFAULT_PARAMS.onsetThreshold, 0.7);
    const c = paramsForSource('piano', 'capture');
    c.minNoteMs = 999;
    assert.equal(paramsForSource('piano', 'capture').minNoteMs, 60);
    assert.equal(CAPTURE_THRESHOLDS.minNoteMs, 60);
  });
});

/** 合成 activations：C3 一個強音，同時起音的 C4（八度）與 G4（十二度）較弱 */
function chordWithGhosts(upperAmp: number): Activations {
  const nFrames = 60;
  const a: Activations = { frames: new Float32Array(nFrames * N_PITCHES), onsets: new Float32Array(nFrames * N_PITCHES), nFrames };
  const put = (midi: number, amp: number) => {
    const f = midi - 21;
    a.onsets[5 * N_PITCHES + f] = 0.9;
    for (let t = 5; t < 40; t++) a.frames[t * N_PITCHES + f] = amp;
  };
  put(48, 0.9);
  put(60, upperAmp);
  put(67, upperAmp);
  return a;
}

/**
 * 與 engine.ts 的 toNotes 相同的後處理步驟（engine.ts 引用 @tonejs/midi，node 測試載不起來）。
 * 最短音長 120 ms ≈ 10 frame，這裡的音長 35 frame 不受影響。
 */
function pitches(raw: Activations, p: NoteParams): number[] {
  let ev = toFrameNotes(raw, { onsetThreshold: p.onsetThreshold, frameThreshold: p.frameThreshold, minNoteFrames: 10, melodiaTrick: p.melodiaTrick });
  if (p.suppressHarmonics) ev = suppressHarmonics(ev, p.harmonic ?? DEFAULT_HARMONIC_PARAMS);
  return ev.map((n) => n.pitchMidi).sort((a, b) => a - b);
}

describe('後處理套用來源樂器的預設', () => {
  test('鋼琴預設不移除泛音', () => {
    const raw = chordWithGhosts(0.4);
    assert.deepEqual(pitches(raw, paramsForSource('piano')), [48, 60, 67]);
    assert.deepEqual(pitches(raw, DEFAULT_PARAMS), [48, 60, 67]);
  });

  test('吉他預設：明顯較弱（< 0.5 倍）的八度、十二度被移除', () => {
    assert.deepEqual(pitches(chordWithGhosts(0.4), paramsForSource('guitar')), [48]);
  });

  test('吉他預設：0.5–0.6 倍之間的上方音保留（比鋼琴的 0.6 保守，和弦裡的真八度較不會被拿掉）', () => {
    const raw = chordWithGhosts(0.5);
    assert.deepEqual(pitches(raw, paramsForSource('guitar')), [48, 60, 67]);
    // 同樣的音用鋼琴的泛音參數會被移除
    assert.deepEqual(pitches(raw, { ...paramsForSource('piano'), suppressHarmonics: true }), [48]);
  });
});

describe('記住上次選的來源樂器', () => {
  test('沒有 localStorage 時預設鋼琴、儲存不會丟錯', () => {
    const g = globalThis as { localStorage?: unknown };
    const prev = g.localStorage;
    g.localStorage = undefined;
    try {
      assert.equal(loadSourceInstrument(), 'piano');
      assert.doesNotThrow(() => saveSourceInstrument('guitar'));
    } finally {
      g.localStorage = prev;
    }
  });

  test('讀回存過的值；不認得的值當成鋼琴', () => {
    const mem = new Map<string, string>();
    const g = globalThis as { localStorage?: unknown };
    const prev = g.localStorage;
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    try {
      saveSourceInstrument('guitar');
      assert.equal(loadSourceInstrument(), 'guitar');
      mem.set('yt2midi.transcribeSource', 'banjo');
      assert.equal(loadSourceInstrument(), 'piano');
    } finally {
      g.localStorage = prev;
    }
  });
});
