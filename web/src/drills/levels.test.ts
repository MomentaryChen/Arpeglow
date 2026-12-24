import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRET_LEVELS } from '@arpeglow/midi-core/fretDrill';
import { NOTE_LEVELS } from '@arpeglow/midi-core/noteDrill';
import { TAP_LEVELS } from '@arpeglow/midi-core/tapDrill';
import zh from './messages.zh-TW.ts';

/** 等級的 id 是字串，型別查不到漏掉的文字（其他語言跟 zh-TW 一樣由 i18n/catalogs.test.ts 檢查） */
test('每一級都有文字，也沒有多出來的', () => {
  const { piano, guitar, ukulele } = zh.instruments;
  for (const [levels, text] of [
    [NOTE_LEVELS, piano.notes],
    [TAP_LEVELS.piano, piano.tap],
    [TAP_LEVELS.guitar, guitar.tap],
    [FRET_LEVELS.guitar, guitar.frets],
    [TAP_LEVELS.ukulele, ukulele.tap],
    [FRET_LEVELS.ukulele, ukulele.frets],
  ] as const) {
    assert.deepEqual(Object.keys(text.levels), levels.map((l) => l.id), text.title);
  }
});
