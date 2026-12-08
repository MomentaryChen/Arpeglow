import type { ParsedMidi } from '@arpeglow/midi-core/midiFile';
import { keySpec } from '@arpeglow/midi-core/timing';

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export interface SongInfoRow {
  label: string;
  value: string;
}

/** Facts about a parsed MIDI file for the song info panel */
export function songInfo(p: ParsedMidi): SongInfoRow[] {
  const t = p.timing;
  const rows: SongInfoRow[] = [
    { label: '長度', value: fmtTime(p.duration) },
    { label: '音符', value: String(p.notes.length) },
    { label: '音軌', value: String(p.tracks) },
  ];
  const bpm = t.tempos[0]?.bpm;
  if (bpm) rows.push({ label: '速度', value: `${Math.round(bpm)} BPM${t.tempos.length > 1 ? '（有變速）' : ''}${t.assumed ? '（假設）' : ''}` });
  const m = t.meters[0];
  if (m) rows.push({ label: '拍號', value: `${m.num}/${m.den}` });
  if (!t.keyAssumed) rows.push({ label: '調號', value: `${keySpec(t.fifths)} 大調` });
  let lo = 127;
  let hi = 0;
  for (const n of p.notes) {
    lo = Math.min(lo, n.pitch);
    hi = Math.max(hi, n.pitch);
  }
  rows.push({ label: '音域', value: `${pitchName(lo)}–${pitchName(hi)}` });
  if (p.drumNotes > 0) rows.push({ label: '略過鼓組', value: `${p.drumNotes} 個音` });
  return rows;
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const pitchName = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`;
