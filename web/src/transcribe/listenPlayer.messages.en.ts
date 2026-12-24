import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './listenPlayer.messages.zh-TW';

const en: Catalog<typeof zh> = {
  listen: 'Listen',
  play: 'Play',
  pause: 'Pause',
  position: 'Playback position',
  mix: 'What to play',
  mixHint: 'Tick both to compare them on top of each other',
  mixResult: 'Transcription',
  mixOriginal: 'Original',
  volume: 'Volume',
  fullScore: 'Full score',
  soundLoading: 'Loading the piano sound; using a simple one for now…',
  soundFailed: 'Could not load the piano sound, so a simple one is used',
  loadingStaff: 'Loading staff…',
  loadingScore: 'Loading score…',
  folded: (instrument) =>
    `Some notes are out of range for the ${instrument.toLowerCase()}, so the TAB moves them by an octave. Playback and downloads keep the transcribed pitch.`,
  scoreTitle: (title, instrument) => `${title} (${instrument.toLowerCase()})`,
};
export default en;
