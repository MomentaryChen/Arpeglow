import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FRET_LEVELS, cellName, defaultOpen, fretItemName, fretItems, stringNumberOf } from './fretDrill.ts';
import { NOTE_LEVELS, noteItemName, noteItems, octaveToReach } from './noteDrill.ts';
import { UKULELE_LOW_G_OPEN } from './openStrings.ts';

describe('認音的等級', () => {
  it('每一級的 id 不重複，都在 88 鍵內，譜表都有畫', () => {
    for (const l of NOTE_LEVELS) {
      const list = noteItems(l.id);
      assert.ok(list.length >= 8, l.id);
      assert.equal(new Set(list.map((i) => i.id)).size, list.length, l.id);
      for (const i of list) {
        assert.ok(i.pitch >= 21 && i.pitch <= 108);
        assert.ok(l.staves.includes(i.staff));
      }
    }
  });
  it('第一級是 C4–C5 的八個白鍵', () => {
    assert.deepEqual(noteItems('treble').map((i) => i.key), ['c/4', 'd/4', 'e/4', 'f/4', 'g/4', 'a/4', 'b/4', 'c/5']);
  });
  it('加線那一級的音都要加線', () => {
    for (const i of noteItems('ledger')) {
      const inside = i.staff === 'treble' ? i.pitch > 60 && i.pitch < 81 : i.pitch > 40 && i.pitch < 60;
      assert.equal(inside, false, i.id);
    }
  });
  it('只有升降記號那一級有黑鍵，而且升、降兩種寫法都有', () => {
    for (const l of NOTE_LEVELS) assert.equal(noteItems(l.id).some((i) => /[#]|b\//.test(i.key.slice(1))), l.id === 'accidentals', l.id);
    const acc = noteItems('accidentals').filter((i) => i.pitch === 66);
    assert.deepEqual(acc.map((i) => i.key), ['f#/4', 'gb/4']);
    assert.deepEqual(acc.map((i) => noteItemName(i)), ['F♯4', 'G♭4']);
    assert.equal(noteItemName(acc[0], 'solfege'), 'Fa♯4');
  });
  it('電腦鍵盤彈不到時才換八度', () => {
    assert.equal(octaveToReach(60, 0), 0);
    assert.equal(octaveToReach(77, 0), 0);
    assert.equal(octaveToReach(79, 0), 1);
    assert.equal(octaveToReach(59, 0), -1);
    assert.equal(octaveToReach(60, -1), -1);
    assert.equal(octaveToReach(36, 0), -2);
  });
});

describe('指板找音', () => {
  it('同一根弦上一個音名只有一格', () => {
    for (const inst of ['guitar', 'ukulele'] as const) {
      for (const l of FRET_LEVELS[inst]) {
        const list = fretItems(l, defaultOpen(inst));
        assert.equal(new Set(list.map((i) => i.id)).size, list.length);
        assert.equal(new Set(list.map((i) => `${i.string}:${fretItemName(i)}`)).size, list.length, `${inst} ${l.id}`);
      }
    }
  });
  it('吉他從 6、5 弦開始，烏克麗麗從 1、2 弦開始', () => {
    const nums = (inst: 'guitar' | 'ukulele') => [...new Set(fretItems(FRET_LEVELS[inst][0], defaultOpen(inst)).map((i) => stringNumberOf(i.string, defaultOpen(inst).length)))];
    assert.deepEqual(nums('guitar'), [6, 5]);
    assert.deepEqual(nums('ukulele'), [2, 1]);
  });
  it('低音 G：4 弦低一個八度，格子與音名一樣', () => {
    const hi = fretItems(FRET_LEVELS.ukulele[1], defaultOpen('ukulele'));
    const lo = fretItems(FRET_LEVELS.ukulele[1], UKULELE_LOW_G_OPEN);
    assert.deepEqual(hi.map((i) => i.id), lo.map((i) => i.id));
    assert.equal(hi[0].pitch - lo[0].pitch, 12);
  });
  it('格子的音名', () => {
    assert.equal(cellName(46), 'B♭');
    assert.equal(cellName(60, 'solfege'), 'Do');
  });
});
