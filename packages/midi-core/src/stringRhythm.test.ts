/**
 * 吉他、烏克麗麗的節奏模式（麥克風）：單音判音高＋時間，和弦只判起音的時間；麥克風延遲的換算；鋼琴的判定不變。
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps } from './practice.ts';
import { arrangeForPractice, practiceHand } from './instrument.ts';
import {
  attributeOnset,
  findOnset,
  isChordStep,
  MIC_ONSET_LOOKAHEAD_SEC,
  MIC_ONSET_LOOKBACK_SEC,
  MIC_PITCH_LAG_SEC,
  RHYTHM_LEVELS,
  RhythmPractice,
  STRING_RHYTHM_LEVELS,
  type RhythmLevel,
} from './rhythm.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.8 });

/** 單音旋律 A3 B3 C4 C4，每 0.5 秒一個（最後兩個同音連彈） */
const MELODY = [n(57, 0), n(59, 0.5), n(60, 1), n(60, 1.5)];
/** G、C、D 三個和弦，每 1 秒刷一下 */
const CHORDS = [
  ...[43, 47, 50, 55, 59, 67].map((p) => n(p, 0)),
  ...[48, 52, 55, 60, 64].map((p) => n(p, 1)),
  ...[50, 57, 62, 66].map((p) => n(p, 2)),
];

function stringRhythm(notes: Note[], level: RhythmLevel = 'standard', rate = 1) {
  const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, level, rate, STRING_RHYTHM_LEVELS);
  p.seek(0);
  return p;
}

describe('吉他、烏克麗麗的判定窗口', () => {
  test('每一級都比鋼琴寬，等級照樣記下來', () => {
    for (const lv of ['loose', 'standard', 'strict'] as const) {
      assert.ok(STRING_RHYTHM_LEVELS[lv].toleranceMs > RHYTHM_LEVELS[lv].toleranceMs, lv);
      assert.ok(STRING_RHYTHM_LEVELS[lv].maxWindowMs >= RHYTHM_LEVELS[lv].maxWindowMs, lv);
      assert.equal(stringRhythm(MELODY, lv).level, lv);
    }
    // 標準 ±110：差 100 ms 在吉他算準，鋼琴算晚
    const p = stringRhythm(MELODY);
    assert.equal(p.micPlay(57, 0.1).result?.verdict, 'onTime');
    const piano = new RhythmPractice(buildSteps(MELODY, 'both'), 'both', MELODY, 'standard', 1);
    piano.seek(0);
    assert.equal(piano.play(57, 0.1).result?.verdict, 'late');
  });
});

describe('單音：音高＋時間', () => {
  test('音高對、時間準：判準 / 早 / 晚；音高不對算錯音', () => {
    const p = stringRhythm(MELODY);
    assert.deepEqual(p.micPlay(57, 0.02).result, { index: 0, time: 0, verdict: 'onTime', deltaMs: 20, played: 1, missing: 0 });
    assert.equal(p.micPlay(61, 0.5).kind, 'wrong');
    assert.equal(p.micPlay(59, 0.65).result?.verdict, 'late');
    assert.equal(p.micPlay(60, 0.85).result?.verdict, 'early');
    const s = p.rhythmStats();
    assert.equal(s.wrong, 1);
    assert.deepEqual([s.onTime, s.late, s.early], [1, 1, 1]);
  });

  test('起音只在麥克風還按著這一組的音時算（同音連彈不會再有 note on）', () => {
    const p = stringRhythm(MELODY);
    p.micPlay(57, 0);
    // 下一組是 B3，麥克風還聽著 A3：起音不算，等音高確定
    assert.equal(p.strum(0.5, 57).kind, 'ignored');
    assert.equal(p.micPlay(59, 0.5).kind, 'step');
    p.micPlay(60, 1.0);
    // C4 連彈：起音時麥克風還按著 C4，就算這一下
    const r = p.strum(1.53, 60);
    assert.equal(r.kind, 'step');
    assert.equal(r.result?.deltaMs, 30);
    // 之後音高偵測若又送了 C4，不重複算、也不算錯音
    assert.equal(p.micPlay(60, 1.55).kind, 'ignored');
    assert.equal(p.rhythmStats().wrong, 0);
    assert.equal(p.finished, true);
  });

  test('起音以外的雜音（附近沒有和弦、音也不對）不算錯音', () => {
    const p = stringRhythm(MELODY);
    assert.equal(p.strum(0.01, null).kind, 'ignored');
    assert.equal(p.strum(0.25, 40).kind, 'ignored');
    assert.equal(p.rhythmStats().wrong, 0);
    assert.equal(p.rhythmStats().judged, 0);
  });
});

describe('和弦：只判起音的時間', () => {
  test('一下起音就判整組，不判少彈、不判錯音', () => {
    const p = stringRhythm(CHORDS);
    assert.ok(isChordStep(p.steps[0]));
    const r = p.strum(0.04, null);
    assert.equal(r.kind, 'step');
    assert.deepEqual(r.result, { index: 0, time: 0, verdict: 'onTime', deltaMs: 40, played: 6, missing: 0 });
    // 整組都算彈到：瀑布、TAB 照樣替每一根弦放火花
    assert.deepEqual(p.playedIn(0), [43, 47, 50, 55, 59, 67]);
    assert.equal(p.result(0)?.verdict, 'onTime');
    // 同一下刷弦，音高偵測後來猜出的音（不一定在和弦裡）：不算錯音、不重複判
    assert.equal(p.micPlay(38, 0.04).kind, 'ignored');
    assert.equal(p.micPlay(55, 0.04).kind, 'ignored');
    // 晚刷
    assert.equal(p.strum(1.2, 55).result?.verdict, 'late');
    // 起音偵測漏掉了，音高偵測聽到一個音：當成起音判
    assert.equal(p.micPlay(61, 1.8).result?.verdict, 'early');
    const s = p.rhythmStats();
    assert.deepEqual([s.onTime, s.early, s.late, s.missed, s.partial, s.wrong], [1, 1, 1, 0, 0, 0]);
  });

  test('和弦之間聽到的音（和弦還在響、多刷了幾下）不算錯音', () => {
    const notes = [...[43, 47, 50].map((p) => n(p, 0)), ...[48, 52, 55].map((p) => n(p, 2))];
    const p = stringRhythm(notes);
    p.strum(0, null);
    assert.equal(p.micPlay(38, 1.0).kind, 'ignored');
    assert.equal(p.micPlay(61, 1.3).kind, 'ignored');
    assert.equal(p.strum(1.0, 38).kind, 'ignored');
    assert.equal(p.rhythmStats().wrong, 0);
    assert.equal(p.result(1), undefined);
  });

  test('單音：沒有自己的起音（用固定延遲推回去的時間）時配不到不算錯音', () => {
    const p = stringRhythm(MELODY);
    assert.equal(p.micPlay(61, 0.5, false).kind, 'ignored');
    assert.equal(p.micPlay(61, 0.5, true).kind, 'wrong');
    assert.equal(p.rhythmStats().wrong, 1);
  });

  test('沒刷：配對範圍過了判漏彈', () => {
    const p = stringRhythm(CHORDS);
    p.strum(0, null);
    const out = p.poll(1.5);
    assert.equal(out.length, 1);
    assert.equal(out[0].verdict, 'missed');
    assert.equal(out[0].index, 1);
  });

  test('離最近的一組是單音時，起音不會判到旁邊的和弦', () => {
    // 單音 E3 在 0 秒、C 和弦在 0.3 秒
    const notes = [n(52, 0), ...[48, 52, 55].map((p) => n(p, 0.3))];
    const p = stringRhythm(notes);
    assert.equal(p.strum(0.02, null).kind, 'ignored');
    assert.equal(p.result(1), undefined);
    assert.equal(p.strum(0.29, null).result?.index, 1);
  });

  test('吉他的「和弦」練法排出來的組照樣用起音判', () => {
    const notes = [n(55, 0, 1), n(59, 0, 1), n(62, 0, 1), n(67, 1, 1)];
    const arranged = arrangeForPractice(notes, 'guitar', 'chords');
    const hand = practiceHand('guitar', 'chords');
    const p = new RhythmPractice(buildSteps(arranged, hand), hand, arranged, 'standard', 1, STRING_RHYTHM_LEVELS);
    p.seek(0);
    const chord = p.steps.findIndex(isChordStep);
    assert.ok(chord >= 0);
    assert.equal(p.strum(p.steps[chord].time + 0.01, null).result?.index, chord);
  });
});

describe('麥克風的時間：起音換算', () => {
  test('note on 前面最近的起音就是這個音的時間；找不到才用 note on 減掉固定的偵測延遲', () => {
    assert.equal(attributeOnset(10.2, [9.5, 10.05, 10.08]), 10.08);
    assert.equal(findOnset(10.2, [9.5, 10.05, 10.08]), 10.08);
    assert.equal(findOnset(10.2, [9.5]), null);
    // 太早的起音不算
    assert.equal(attributeOnset(10.2, [10.2 - MIC_ONSET_LOOKBACK_SEC - 0.01]), 10.2 - MIC_PITCH_LAG_SEC);
    // 稍晚一點才到的起音也算
    assert.equal(attributeOnset(10.2, [10.2 + MIC_ONSET_LOOKAHEAD_SEC / 2]), 10.2 + MIC_ONSET_LOOKAHEAD_SEC / 2);
    assert.equal(attributeOnset(3, []), 3 - MIC_PITCH_LAG_SEC);
  });

  test('扣掉麥克風延遲之後判：note on 晚 150 ms 送到，照起音的時間算準', () => {
    const latencySec = 0.12;
    const p = stringRhythm(MELODY);
    // 使用者準時在 0.5 秒撥 B3：麥克風收到（含延遲）是 0.62，音高確定在 0.77
    const onsets = [0.62];
    const at = attributeOnset(0.77, onsets) - latencySec;
    p.micPlay(57, 0);
    const r = p.micPlay(59, at);
    assert.equal(r.result?.verdict, 'onTime');
    assert.equal(r.result?.deltaMs, 0);
  });
});

describe('鋼琴不變', () => {
  test('不給窗口表時用鋼琴的 RHYTHM_LEVELS；play() 的和弦照樣判少彈與錯音', () => {
    const notes = [n(60, 0), n(64, 0), n(67, 0), n(72, 1)];
    for (const lv of ['loose', 'standard', 'strict'] as const) {
      const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, lv, 1);
      p.seek(0);
      assert.deepEqual(p.window(1), { windowMs: Math.min(RHYTHM_LEVELS[lv].maxWindowMs, 500), toleranceMs: RHYTHM_LEVELS[lv].toleranceMs });
    }
    const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, 'standard', 1);
    p.seek(0);
    assert.equal(p.play(60, 0).kind, 'hit');
    assert.equal(p.play(61, 0.01).kind, 'wrong');
    const out = p.poll(0.6);
    assert.equal(out[0].verdict, 'onTime');
    assert.equal(out[0].missing, 2);
    assert.equal(p.rhythmStats().partial, 1);
    assert.equal(p.rhythmStats().wrong, 1);
  });
});
