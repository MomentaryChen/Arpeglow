import { createContext, useContext } from 'react';

/** 轉譜頁提供、鋼琴卷簾消費。沒有提供者時卷簾維持原本的試聽行為（MIDI 預覽頁）。 */
export interface NoteEditActions {
  editing: boolean;
  dirty: boolean;
  selected: number | null;
  toggleEditing: () => void;
  select: (index: number | null) => void;
  setPitch: (index: number, pitch: number) => void;
  removeSelected: () => void;
  restore: () => void;
}

export const NoteEditContext = createContext<NoteEditActions | null>(null);

export function useNoteEdit(): NoteEditActions | null {
  return useContext(NoteEditContext);
}
