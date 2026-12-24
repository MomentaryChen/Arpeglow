import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './fullScore.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Full score',
  play: 'Play',
  pause: 'Pause',
  bars: (n) => (n === 1 ? '1 bar' : `${n} bars`),
  zoomOut: 'Make the score smaller',
  zoomIn: 'Make the score larger',
  downloadMusicXml: 'Download MusicXML',
  downloadMidi: 'Download MIDI',
  print: 'Print',
  close: 'Close full score',
  tempoEstimated: (bpm, meter) => `The tempo and time signature (♩ = ${bpm}, ${meter}) were estimated from the notes. If they are wrong, enter the song’s real tempo.`,
  tempoAssumed: (bpm, meter) => `This music has no beat information, so ${meter} and ♩ = ${bpm} are assumed. Enter the song’s real tempo to line up the bars.`,
  busy: 'Laying out the score…',
  failed: 'Could not lay out this song',
};
export default en;
