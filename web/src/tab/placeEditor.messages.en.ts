import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './placeEditor.messages.zh-TW';

const place = (string: number, fret: number) => `string ${string}, ${fret === 0 ? 'open' : `fret ${fret}`}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const en: Catalog<typeof zh> = {
  title: 'Change fingering',
  findingsTitle: 'Playability check',
  close: 'Close',
  backToFindings: 'Back to the playability check',
  bar: (n) => `Bar ${n}`,

  lead: (n) => (n ? `${count(n, 'place')} may be hard to play. Tap a bar to go there and move a note.` : 'Nothing looks hard to play.'),
  kinds: {
    unplaced: { title: (n) => `Nowhere to play it (${n})`, advice: 'Move the other notes to different strings, or play them separately.' },
    clash: { title: (n) => `Two notes on one string (${n})`, advice: 'Move one of them to another string.' },
    stretch: { title: (n) => `Too wide a stretch (${n})`, advice: 'Move one of the notes closer to your other fingers.' },
    jump: { title: (n) => `No time to change position (${n})`, advice: 'Move the note closer to the one before it, or slow down.' },
  },
  unplacedCrowded: (note) => `${note} has no free string alongside the other notes`,
  unplaced: (note) => `${note} is out of range on this instrument`,
  clash: (string, [a, b]) => `String ${string} has to play ${a ? `fret ${a}` : 'open'} and ${b ? `fret ${b}` : 'open'} at once, but a string plays one note at a time`,
  stretch: (from, to) => `Frets ${from} and ${to} at the same time are too far apart`,
  jump: (sec, from, to) => `Only ${sec} s to move from position ${from} to position ${to}`,
  findingAt: (where, n) => `${where}${n > 1 ? ` (${count(n, 'place')})` : ''}`,
  more: (n) => `${n} more`,
  edited: (n) => `You have moved ${count(n, 'note')}.`,

  previous: 'Previous',
  next: 'Next',
  step: (n, total) => `${n} of ${total}`,
  chooseNote: 'Notes played together: choose one to change',
  place: (string, fret) => cap(place(string, fret)),
  noPlace: 'No position',
  now: (string, fret) => `is on ${place(string, fret)}`,
  nowNoPlace: 'has no position',
  changed: 'Moved',
  options: 'The same note can be played on',
  facts: (items) => cap(items.join('; ')),
  current: 'current position',
  original: 'original position',
  problems: {
    stretch: 'too far from the other notes to reach',
    jumpFrom: 'too far from the previous note to get there in time',
    jumpTo: 'too far from the next note to get there in time',
  },
  swap: (note, from, to) => `${note} moves too, from ${place(from.string, from.fret)} to ${place(to.string, to.fret)}`,
  noPress: 'nothing to press',
  atCapo: 'at the capo, nothing to press',
  handStays: 'your hand stays put',
  handMoves: (fret) => `your hand moves to around fret ${fret}`,
  onlyPlace: 'This note has no other position here.',
  undo: 'Undo',
  reset: 'Reset this note',
  resetAll: (n) => `Reset all${n > 0 ? ` (${n})` : ''}`,
  playFrom: 'Practise from here',
  status: (result, others) =>
    [
      result === 'full'
        ? 'This song has reached the limit of moved notes, so nothing changed. Reset a few first.'
        : result === 'memory'
          ? 'This browser cannot save changes. Notes go back to their original positions when you reload.'
          : 'Moved notes are saved on this device only and are not synced.',
      others > 0 && `You also moved ${count(others, 'note')} in other arrangements or keys; they come back when you switch back.`,
    ]
      .filter(Boolean)
      .join(' '),

  open: 'Open',
  legendNow: 'Now',
  legendOption: 'Can move here',
  legendHard: 'Hard to reach',
  legendOther: 'Other notes',
};
export default en;
