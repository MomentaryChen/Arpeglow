/**
 * 轉譜結果的純編輯：改音高、刪除、複製。沒有 DOM。
 * 還原基準是「這一次轉譜結果」的複本；呼叫端換了另一份陣列（例如調整門檻重算）時，
 * 舊的編輯狀態會被視為失效，下一次修改以新的轉譜結果當基準。
 */

export const PITCH_MIN = 0;
export const PITCH_MAX = 127;

export interface EditableNote {
  pitch: number;
  start: number;
  duration: number;
  velocity: number;
}

/** 一次編輯工作階段。source 用陣列參照對上「目前這份轉譜結果」。 */
export interface NoteEditState<T> {
  source: T[];
  /** 第一次改動時複製下來的轉譜結果，還原只回到這裡，不讀磁碟 */
  baseline: T[];
  notes: T[];
}

/** 半音，並且落在 0–127。非有限數字當成 0。 */
export function clampPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return PITCH_MIN;
  const rounded = Math.round(pitch);
  if (rounded < PITCH_MIN) return PITCH_MIN;
  if (rounded > PITCH_MAX) return PITCH_MAX;
  return rounded;
}

function validIndex(index: number, length: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < length;
}

/** 每個音符淺拷貝。改音高或刪除都不會動到呼叫端原本那份。 */
export function cloneNotes<T extends object>(notes: readonly T[]): T[] {
  return notes.map((n) => ({ ...n }));
}

/**
 * 把 index 的音高改成 pitch（半音，0–127）。開始時間、長度、力度不變，順序也不變。
 * 索引無效，或音高沒有變，回傳原本的陣列。
 */
export function movePitch<T extends { pitch: number }>(notes: readonly T[], index: number, pitch: number): T[] {
  if (!validIndex(index, notes.length)) return notes as T[];
  const nextPitch = clampPitch(pitch);
  if (notes[index].pitch === nextPitch) return notes as T[];
  const next = notes.slice() as T[];
  next[index] = { ...notes[index], pitch: nextPitch };
  return next;
}

/** 刪掉 index。索引無效時回傳原本的陣列。其餘音符保持原本的物件與順序。 */
export function deleteNote<T>(notes: readonly T[], index: number): T[] {
  if (!validIndex(index, notes.length)) return notes as T[];
  const next = notes.slice() as T[];
  next.splice(index, 1);
  return next;
}

/** 音高、開始、長度、力度都相同（還原按鈕用這個判斷有沒有改過） */
export function notesEqual(a: readonly EditableNote[], b: readonly EditableNote[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.pitch !== y.pitch || x.start !== y.start || x.duration !== y.duration || x.velocity !== y.velocity) return false;
  }
  return true;
}

/** 目前畫面上的音符：編輯狀態對不上這份轉譜結果時，用轉譜結果本身。 */
export function currentNotes<T>(transcribed: T[], state: NoteEditState<T> | null): T[] {
  const active = activeEdit(transcribed, state);
  return active ? active.notes : transcribed;
}

export function activeEdit<T>(transcribed: T[], state: NoteEditState<T> | null): NoteEditState<T> | null {
  return state && state.source === transcribed ? state : null;
}

export function editIsDirty(transcribed: EditableNote[], state: NoteEditState<EditableNote> | null): boolean {
  const active = activeEdit(transcribed, state);
  if (!active) return false;
  return !notesEqual(active.notes, active.baseline);
}

function commit<T extends object>(transcribed: T[], state: NoteEditState<T> | null, current: readonly T[], next: T[]): NoteEditState<T> | null {
  if (next === current) return activeEdit(transcribed, state);
  const active = activeEdit(transcribed, state);
  return {
    source: transcribed,
    baseline: active ? active.baseline : cloneNotes(transcribed),
    notes: next,
  };
}

/** 改一個音的音高。沒有實際變化時回傳原本的狀態（沒有工作階段就是 null）。 */
export function applyPitch<T extends { pitch: number }>(
  transcribed: T[],
  state: NoteEditState<T> | null,
  index: number,
  pitch: number,
): NoteEditState<T> | null {
  const current = currentNotes(transcribed, state);
  return commit(transcribed, state, current, movePitch(current, index, pitch));
}

/** 刪掉一個音。沒有實際變化時回傳原本的狀態。 */
export function applyDelete<T extends object>(transcribed: T[], state: NoteEditState<T> | null, index: number): NoteEditState<T> | null {
  const current = currentNotes(transcribed, state);
  return commit(transcribed, state, current, deleteNote(current, index));
}

/** 整份換掉（AI 校正）。還原基準不變，之後按還原一樣回到這次的轉譜結果。 */
export function applyNotes<T extends object>(transcribed: T[], state: NoteEditState<T> | null, next: T[]): NoteEditState<T> | null {
  return commit(transcribed, state, currentNotes(transcribed, state), next);
}

/** 回到這次轉譜的基準。已經一樣、或基準不屬於這份轉譜結果時，不另做一份。 */
export function restoreEdit<T extends EditableNote>(transcribed: T[], state: NoteEditState<T> | null): NoteEditState<T> | null {
  const active = activeEdit(transcribed, state);
  if (!active) return null;
  if (notesEqual(active.notes, active.baseline)) return active;
  return { source: transcribed, baseline: active.baseline, notes: cloneNotes(active.baseline) };
}
