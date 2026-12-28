import type { ParsedMidi } from '@arpeglow/midi-core/midiFile';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import { keySpec } from '@arpeglow/midi-core/timing';
import { getMessages } from './i18n';
import { songInfoMessages } from './songInfo.messages';

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export interface SongInfoRow {
  label: string;
  value: string;
}

/** Facts about a parsed MIDI file for the song info panel, in the current language (call it while rendering) */
export function songInfo(p: ParsedMidi): SongInfoRow[] {
  const { timing } = p;
  const t = getMessages(songInfoMessages);
  const rows: SongInfoRow[] = [
    { label: t.length, value: fmtTime(p.duration) },
    { label: t.notes, value: String(p.notes.length) },
    { label: t.tracks, value: String(p.tracks) },
  ];
  const bpm = timing.tempos[0]?.bpm;
  if (bpm) rows.push({ label: t.tempo, value: t.bpm(Math.round(bpm), timing.tempos.length > 1, timing.assumed) });
  const m = timing.meters[0];
  if (m) rows.push({ label: t.meter, value: `${m.num}/${m.den}` });
  if (!timing.keyAssumed) rows.push({ label: t.key, value: t.majorKey(keySpec(timing.fifths)) });
  let lo = 127;
  let hi = 0;
  for (const n of p.notes) {
    lo = Math.min(lo, n.pitch);
    hi = Math.max(hi, n.pitch);
  }
  rows.push({ label: t.range, value: `${pitchName(lo)}–${pitchName(hi)}` });
  if (p.drumNotes > 0) rows.push({ label: t.drumsSkipped, value: getMessages(musicMessages).notes(p.drumNotes) });
  return rows;
}

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const pitchName = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`;
