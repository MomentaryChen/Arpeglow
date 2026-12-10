import type { Note } from './engine';
import { arrangeForPractice, type InstrumentId, type PracticeMethod } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { CHORD_WINDOW_SEC } from '@arpeglow/midi-core/practice';
import { notesForHand } from './listenHand';
import type { ListenHand } from './transportPrefs';

/**
 * 換樂器後整頁用同一份音符：譜面、瀑布、卷簾、鍵盤、指板、全譜、跟彈判定。
 * 鋼琴是原曲（已移調）；吉他、烏克麗麗是移調後再編成這把琴的旋律或和弦。
 */
export function stageNotesFor(heard: Note[], instrument: InstrumentId, method: PracticeMethod): Note[] {
  return instrument === 'piano' ? heard : arrangeForPractice(heard, instrument, method);
}

/** 試聽要出聲的音。鋼琴可以只聽一隻手；吉他、烏克麗麗沒有左右手，聽編好的那一份 */
export function soundingNotesFor(stage: Note[], instrument: InstrumentId, listenHand: ListenHand): Note[] {
  return instrument === 'piano' ? notesForHand(stage, listenHand) : stage;
}

/** position 之後下一組（同時按下）的音高，由低到高、不重複。指板拿來標「下一個」 */
export function nextPitches(notes: Note[], position: number): number[] {
  let first = Infinity;
  for (const n of notes) if (n.start > position + 1e-3 && n.start < first) first = n.start;
  if (first === Infinity) return [];
  const out = new Set<number>();
  for (const n of notes) if (n.start >= first && n.start - first <= CHORD_WINDOW_SEC) out.add(n.pitch);
  return [...out].sort((a, b) => a - b);
}
