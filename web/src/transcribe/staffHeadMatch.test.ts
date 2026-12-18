import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Step } from '@arpeglow/midi-core/practice';
import { ledgerLines, matchHeads, staffForWrong, staffLine, staffNoteName, type StaffName } from './staffHeadMatch.ts';

interface H {
  pitch: number;
  id: string;
}
const ev = (start: number, staff: StaffName, pitches: number[]) => ({ start, staff, heads: pitches.map((pitch) => ({ pitch, id: `${start}:${pitch}` })) });
const step = (time: number, pitches: number[], waitAt = time): Step => ({ time, waitAt, pitches });
const ids = (hs: H[]) => hs.map((h) => h.id);

describe('matchHeads', () => {
  test('和弦分在兩行譜、量化後稍微偏右的符頭也對得到', () => {
    const events = [ev(0, 'bass', [48]), ev(0.02, 'treble', [60, 64]), ev(0.5, 'treble', [62])];
    const m = matchHeads(events, [step(0, [48, 60, 64], 0.01), step(0.49, [62])], 'both');
    assert.deepEqual(ids(m.stepHeads[0]), ['0:48', '0.02:60', '0.02:64']);
    assert.deepEqual(ids(m.stepHeads[1]), ['0.5:62']);
    assert.equal(m.stepOf.get(events[2].heads[0]), 1);
  });

  test('快速同音連彈：每一組對到自己的那一個，不會兩組搶同一個', () => {
    const events = [ev(0, 'treble', [60]), ev(0.125, 'treble', [60]), ev(0.25, 'treble', [60])];
    const m = matchHeads(events, [step(0.01, [60]), step(0.13, [60]), step(0.24, [60])], 'both');
    assert.deepEqual(m.stepHeads.map(ids), [['0:60'], ['0.125:60'], ['0.25:60']]);
  });

  test('這一組的音在譜上沒有符頭（例如被連結線接著）：不去搶下一組的符頭', () => {
    const events = [ev(1, 'treble', [60])];
    const m = matchHeads(events, [step(0.6, [60]), step(1, [60])], 'both');
    assert.deepEqual(m.stepHeads.map(ids), [[], ['1:60']]);
  });

  test('只練右手只看高音譜，低音譜同音高的符頭不算', () => {
    const events = [ev(0, 'bass', [60]), ev(0, 'treble', [60])];
    const m = matchHeads(events, [step(0, [60])], 'right');
    assert.equal(m.stepHeads[0][0], events[1].heads[0]);
    assert.equal(matchHeads(events, [step(0, [60])], 'left').stepHeads[0][0], events[0].heads[0]);
  });

  test('兩隻手同時彈同一個音（高音譜、低音譜各一個符頭）：兩個符頭都對到這一組', () => {
    const events = [ev(0, 'bass', [60]), ev(0, 'treble', [60, 64]), ev(0.5, 'treble', [60])];
    const m = matchHeads(events, [step(0, [60, 64]), step(0.5, [60])], 'both');
    assert.equal(m.stepHeads[0].length, 3);
    assert.ok(m.stepHeads[0].includes(events[0].heads[0]));
    assert.ok(m.stepHeads[0].includes(events[1].heads[0]));
    assert.deepEqual(ids(m.stepHeads[1]), ['0.5:60']);
    assert.equal(m.stepOf.get(events[0].heads[0]), 0);
  });

  test('另一行譜同音高的符頭屬於下一組：不會被拉進這一組', () => {
    const events = [ev(0, 'treble', [60]), ev(0.5, 'bass', [60])];
    const m = matchHeads(events, [step(0, [60]), step(0.5, [60])], 'both');
    assert.deepEqual(m.stepHeads.map(ids), [['0:60'], ['0.5:60']]);
  });

  test('沒有符頭也沒有組都不會出錯', () => {
    assert.deepEqual(matchHeads([], [step(0, [60])], 'both').stepHeads, [[]]);
    assert.deepEqual(matchHeads([ev(0, 'treble', [60])], [], 'both').stepHeads, []);
  });
});

test('staffNoteName 照調號拼', () => {
  assert.equal(staffNoteName(55, 0), 'G3');
  assert.equal(staffNoteName(66, 1), 'F♯4');
  assert.equal(staffNoteName(70, -1), 'B♭4');
  // 「音名」選了唱名：字母換成 Do Re Mi，升降照調號
  assert.equal(staffNoteName(55, 0, 'solfege'), 'Sol3');
  assert.equal(staffNoteName(66, 1, 'solfege'), 'Fa♯4');
  assert.equal(staffNoteName(70, -1, 'solfege'), 'Si♭4');
  assert.equal(staffNoteName(60, 0, 'letter'), 'C4');
});

test('staffForWrong：單手看那隻手，雙手看這一組最接近的音', () => {
  assert.equal(staffForWrong(72, 'left', []), 'bass');
  assert.equal(staffForWrong(40, 'right', []), 'treble');
  const cur = [
    { pitch: 48, staff: 'bass' as const },
    { pitch: 64, staff: 'treble' as const },
  ];
  assert.equal(staffForWrong(53, 'both', cur), 'bass');
  assert.equal(staffForWrong(62, 'both', cur), 'treble');
  assert.equal(staffForWrong(62, 'both', []), 'treble');
  assert.equal(staffForWrong(59, 'both', []), 'bass');
});

test('staffLine 與加線', () => {
  assert.equal(staffLine(64, 'treble', 0), 1); // E4 最下面那條線
  assert.equal(staffLine(77, 'treble', 0), 5); // F5 最上面那條線
  assert.equal(staffLine(60, 'treble', 0), 0); // 中央 C 下加一線
  assert.equal(staffLine(43, 'bass', 0), 1); // G2
  assert.equal(staffLine(57, 'bass', 0), 5); // A3
  assert.deepEqual(ledgerLines(0), [0]);
  assert.deepEqual(ledgerLines(-0.5), [0]);
  assert.deepEqual(ledgerLines(-1), [0, -1]);
  assert.deepEqual(ledgerLines(0.5), []);
  assert.deepEqual(ledgerLines(3), []);
  assert.deepEqual(ledgerLines(6.5), [6]);
  assert.deepEqual(ledgerLines(7), [6, 7]);
});
