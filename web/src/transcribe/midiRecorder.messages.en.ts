import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './midiRecorder.messages.zh-TW';

const en: Catalog<typeof zh> = {
  start: 'Record my playing',
  stop: 'Stop recording',
  ready: 'Ready to record',
  readyHint: 'Start playing. The clock starts at your first note.',
  recording: 'Recording',
  silentHint: 'Can’t hear yourself? Check that playing through the computer’s piano sound is ticked above.',
  hint: (replaces) =>
    `Dynamics and the sustain pedal are recorded too. Afterwards you can play it back, see the score and download a .mid file here.${replaces ? ' It replaces the song that is open now.' : ''}`,
  empty: 'No notes were recorded.',
};
export default en;
