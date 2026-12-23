import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  applyDelete,
  applyNotes,
  applyPitch,
  cloneNotes,
  currentNotes,
  deleteNote,
  editIsDirty,
  movePitch,
  restoreEdit,
  type EditableNote,
} from './noteEdit.ts';

function note(pitch: number, start = 0, duration = 0.5, velocity = 0.8): EditableNote {
  return { pitch, start, duration, velocity };
}

describe('cloneNotes', () => {
  test('空陣列得到新的空陣列', () => {
    const notes: EditableNote[] = [];
    const copy = cloneNotes(notes);
    assert.notEqual(copy, notes);
    assert.deepEqual(copy, []);
  });

  test('每個音符都是新物件，改複本不會動到原本', () => {
    const notes = [note(60, 1, 0.25, 0.4), note(64, 2)];
    const copy = cloneNotes(notes);
    assert.notEqual(copy[0], notes[0]);
    assert.notEqual(copy[1], notes[1]);
    copy[0].pitch = 1;
    copy[0].start = 9;
    assert.equal(notes[0].pitch, 60);
    assert.equal(notes[0].start, 1);
    assert.deepEqual(copy[1], notes[1]);
  });
});

describe('movePitch', () => {
  test('只改指定音的音高，開始時間、長度、力度與順序不變', () => {
    const notes = [note(60, 1.25, 0.3, 0.55), note(67, 2, 0.4, 0.2)];
    const next = movePitch(notes, 0, 62);
    assert.deepEqual(next[0], { pitch: 62, start: 1.25, duration: 0.3, velocity: 0.55 });
    assert.equal(next[1], notes[1]);
    assert.equal(notes[0].pitch, 60);
    assert.notEqual(next, notes);
    assert.notEqual(next[0], notes[0]);
  });

  test('半音取整，並限制在 0–127', () => {
    const notes = [note(60), note(64)];
    assert.equal(movePitch(notes, 0, 60.6)[0].pitch, 61);
    assert.equal(movePitch(notes, 0, 61.4)[0].pitch, 61);
    assert.equal(movePitch(notes, 1, -8)[1].pitch, 0);
    assert.equal(movePitch(notes, 1, 200)[1].pitch, 127);
    assert.equal(movePitch(notes, 1, Number.NaN)[1].pitch, 0);
  });

  test('音高沒變、或索引無效時回傳原陣列，也不改內容', () => {
    const notes = [note(60), note(127)];
    assert.equal(movePitch(notes, 0, 60), notes);
    assert.equal(movePitch(notes, 0, 60.2), notes);
    assert.equal(movePitch(notes, 1, 127.4), notes);
    assert.equal(movePitch(notes, -1, 70), notes);
    assert.equal(movePitch(notes, 2, 70), notes);
    assert.equal(movePitch(notes, 0.5, 70), notes);
    assert.deepEqual(notes, [note(60), note(127)]);
  });
});

describe('deleteNote', () => {
  test('刪掉指定索引，其餘音符維持原物件與順序', () => {
    const notes = [note(60, 0), note(62, 1), note(64, 2)];
    const next = deleteNote(notes, 1);
    assert.deepEqual(
      next.map((n) => n.pitch),
      [60, 64],
    );
    assert.equal(next[0], notes[0]);
    assert.equal(next[1], notes[2]);
    assert.equal(notes.length, 3);
    assert.equal(notes[1].pitch, 62);
  });

  test('刪掉第一個或最後一個', () => {
    const notes = [note(60), note(62), note(64)];
    assert.deepEqual(
      deleteNote(notes, 0).map((n) => n.pitch),
      [62, 64],
    );
    assert.deepEqual(
      deleteNote(notes, 2).map((n) => n.pitch),
      [60, 62],
    );
  });

  test('索引無效時回傳原陣列', () => {
    const notes = [note(60)];
    const empty: EditableNote[] = [];
    assert.equal(deleteNote(notes, -1), notes);
    assert.equal(deleteNote(notes, 1), notes);
    assert.equal(deleteNote(empty, 0), empty);
  });
});

describe('編輯狀態與還原基準', () => {
  test('第一次改音高時複製轉譜結果當基準，而且不修改原陣列', () => {
    const transcribed = [note(60, 0.2, 0.4, 0.3), note(64, 1)];
    const edited = applyPitch(transcribed, null, 0, 63)!;
    assert.equal(edited.source, transcribed);
    assert.notEqual(edited.baseline, transcribed);
    assert.notEqual(edited.baseline[0], transcribed[0]);
    assert.deepEqual(edited.baseline, transcribed);
    assert.equal(edited.notes[0].pitch, 63);
    assert.equal(edited.notes[0].start, 0.2);
    assert.equal(edited.notes[1], transcribed[1]);
    assert.equal(transcribed[0].pitch, 60);
    assert.equal(editIsDirty(transcribed, edited), true);
    assert.equal(currentNotes(transcribed, edited), edited.notes);
  });

  test('音高拖回原位就不算改過；無效操作不會開啟工作階段', () => {
    const transcribed = [note(60), note(64)];
    assert.equal(applyPitch(transcribed, null, 0, 60), null);
    assert.equal(applyDelete(transcribed, null, 5), null);
    const up = applyPitch(transcribed, null, 0, 62)!;
    const back = applyPitch(transcribed, up, 0, 60)!;
    assert.equal(editIsDirty(transcribed, back), false);
    assert.equal(currentNotes(transcribed, null), transcribed);
  });

  test('刪除後還原，音符回到這次轉譜結果，而不是另一份資料', () => {
    const transcribed = [note(60, 0), note(67, 1), note(72, 2)];
    const deleted = applyDelete(transcribed, null, 1)!;
    assert.deepEqual(
      deleted.notes.map((n) => n.pitch),
      [60, 72],
    );
    const restored = restoreEdit(transcribed, deleted)!;
    assert.deepEqual(restored.notes, transcribed);
    assert.notEqual(restored.notes, transcribed);
    assert.notEqual(restored.notes[0], deleted.baseline[0]);
    assert.equal(editIsDirty(transcribed, restored), false);
    assert.equal(restoreEdit(transcribed, restored), restored);
  });

  test('換一份轉譜結果（調整門檻）後，舊編輯失效，新的修改以新結果為基準', () => {
    const first = [note(60), note(64)];
    const edited = applyPitch(first, null, 0, 61)!;
    const second = [note(67, 0.5), note(70, 1)];
    assert.equal(currentNotes(second, edited), second);
    assert.equal(editIsDirty(second, edited), false);
    assert.equal(restoreEdit(second, edited), null);
    const next = applyDelete(second, edited, 0)!;
    assert.equal(next.source, second);
    assert.deepEqual(
      next.notes.map((n) => n.pitch),
      [70],
    );
    assert.deepEqual(next.baseline, second);
    assert.notEqual(next.baseline[0], second[0]);
    assert.equal(first[0].pitch, 60);
  });

  test('連續改兩個音仍共用同一個還原基準', () => {
    const transcribed = [note(60), note(64), note(67)];
    const a = applyPitch(transcribed, null, 0, 61)!;
    const b = applyPitch(transcribed, a, 2, 69)!;
    assert.equal(b.baseline, a.baseline);
    assert.deepEqual(
      b.notes.map((n) => n.pitch),
      [61, 64, 69],
    );
    assert.deepEqual(restoreEdit(transcribed, b)!.notes, transcribed);
  });

  test('整份換掉（AI 校正）後仍可還原；換回原本那份就不算改過', () => {
    const transcribed = [note(60), note(64)];
    const edited = applyPitch(transcribed, null, 0, 61);
    const next = applyNotes(transcribed, edited, [note(64)])!;
    assert.deepEqual(next.notes, [note(64)]);
    assert.deepEqual(restoreEdit(transcribed, next)!.notes, transcribed);
    assert.equal(editIsDirty(transcribed, applyNotes(transcribed, next, transcribed)), false);
  });
});
