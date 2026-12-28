import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './listenPanel.messages.zh-TW';

const tolerances = { loose: 'Relaxed', normal: 'Standard', strict: 'Strict' };
const strums = (n: number) => (n === 1 ? '1 strum' : `${n} strums`);

const en: Catalog<typeof zh> = {
  headphones: 'I’m wearing headphones',
  headphonesOn: 'Chord sound plays as usual',
  headphonesMuted: 'No headphones: chord sound is off while the microphone is on',
  headphonesAdvice: 'Headphones recommended',
  tolerance: 'Timing',
  toleranceOption: (id, ms) => `${tolerances[id]} (±${ms} ms)`,
  bleedNote:
    'The microphone would mistake chords from the speaker for your strumming. Without headphones, the chord sound is off while the microphone is on, and the metronome switches to a higher beep that the microphone ignores.',
  stoppedInBackground: 'The microphone was turned off when you switched to another tab or app. Press “Turn on microphone” to continue.',

  calibratingLead: (strong, lead, step) => [strong('Calibrating'), `: listen to ${lead} beeps to get the tempo (${step} / ${lead})`],
  calibratingStrum: (strong, step, count) => [strong('Calibrating'), `: strum with the beeps (${step} / ${count})`],
  heard: (n) => `${strums(n)} heard`,
  cancel: 'Cancel',
  calibrated: (ms) => `Calibrated: latency on this device is about ${ms} ms`,
  notCalibrated: 'Not calibrated: calibrate to see on time, early and late',
  calibrate: 'Calibrate latency',
  recalibrate: 'Calibrate again',
  calibrationDone: (ms, used, spread) => `Calibrated: latency ${ms} ms (${strums(used)}, spread ±${spread} ms).`,
  calibrationTooFew: (used) => `Only ${strums(used)} heard, which is not enough to calibrate. Move closer to the microphone, strum louder and try again.`,
  calibrationUneven: (spread) => `Your strums were too uneven (±${spread} ms). Try again, strumming steadily with the beeps.`,
  calibrationHelp: (lead, count) =>
    `After you press “Calibrate latency” you hear ${lead} beeps, then ${count} more to strum along with (any chord). Latency differs between devices, so the result is saved on this one.`,

  reminder: 'Latency not calibrated',
  tally: (onTime, early, late, missed) => `On time ${onTime}, early ${early}, late ${late}${missed ? `, missed ${missed}` : ''}`,
};
export default en;
