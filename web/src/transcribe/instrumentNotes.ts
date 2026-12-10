import type { Note } from './engine';
import {
  arrangeForPractice,
  placeOnFretboard,
  type FretSpot,
  type InstrumentId,
  type PracticeMethod,
} from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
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

/** 依 buildSteps 的分法把同時按下的音分成一組（以組裡第一個音為準）。notes 依開始時間排序 */
export function noteGroups(notes: Note[]): Note[][] {
  const out: Note[][] = [];
  let i = 0;
  while (i < notes.length) {
    const first = notes[i].start;
    let j = i;
    while (j < notes.length && notes[j].start - first <= CHORD_WINDOW_SEC) j++;
    out.push(notes.slice(i, j));
    i = j;
  }
  return out;
}

/**
 * 每個音符在指板上的位置，給 TAB 捲軸畫「哪根弦、第幾品」。
 * 整組一起找指法，跟指板上亮的那組一致。找不到位置的音（超出音域）不放進來。
 */
export function fingerNotes(notes: Note[], instrument: 'guitar' | 'ukulele'): Map<Note, FretSpot> {
  const out = new Map<Note, FretSpot>();
  for (const group of noteGroups(notes)) {
    const spots = placeOnFretboard(
      group.map((n) => n.pitch),
      instrument,
    );
    for (const n of group) {
      const spot = spots.find((s) => s.pitch === n.pitch);
      if (spot) out.set(n, spot);
    }
  }
  return out;
}

/**
 * 沒跟彈時指板亮的音：最近開始、還有音在響的那一組（整組）。
 * 不把前一組還在延音的音混進來，指板上的位置才會跟 TAB 捲軸一樣。
 */
export function soundingGroupPitches(notes: Note[], position: number): number[] {
  const groups = noteGroups(notes);
  for (let g = groups.length - 1; g >= 0; g--) {
    const group = groups[g];
    if (group[0].start > position) continue;
    if (!group.some((n) => n.start + n.duration > position)) return [];
    return [...new Set(group.map((n) => n.pitch))].sort((a, b) => a - b);
  }
  return [];
}
