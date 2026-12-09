import type { Note } from './engine';
import { splitHands } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import type { ListenHand } from './transportPrefs';

/**
 * 試聽要出聲的音。雙手原陣列照回；單手用樂譜的 splitHands（同一批物件），不是固定切在中央 C。
 * 移調後的音符丟進來，分法和畫面上的高低音譜一致。
 */
export function notesForHand(notes: Note[], hand: ListenHand): Note[] {
  if (hand === 'both') return notes;
  const { treble, bass } = splitHands(notes);
  const keep = new Set(hand === 'right' ? treble : bass);
  return notes.filter((n) => keep.has(n));
}
