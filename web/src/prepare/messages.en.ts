import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const cents = (n: number) => (n === 1 ? '1 cent' : `${n} cents`);

const en: Catalog<typeof zh> = {
  title: 'Get ready',
  collapse: 'Hide',

  yourGuitar: 'Your guitar',
  guitarKinds: { acoustic: 'Acoustic', electric: 'Electric' },
  electricHint: 'A phone or laptop microphone cannot hear an unplugged electric guitar. Play through an amp with the microphone facing it, or connect the guitar with an audio interface.',

  string4: 'String 4',
  strings: { 'high-g': 'High G', 'low-g': 'Low G' },
  stringsDetail: { 'high-g': 'G4, higher than string 3 (most ukuleles)', 'low-g': 'G3, lower than string 3' },

  mic: 'Microphone',
  micWhy: 'We need to hear you play. Sound is analysed live on this device; it is never recorded or uploaded.',
  micIsOn: 'Microphone is on',
  micStop: 'Turn off',
  micStart: 'Turn on microphone',
  micStarting: 'Turning on microphone…',
  micErrors: {
    denied: 'Microphone access is blocked. Allow it in the browser’s site settings, then press the button again.',
    insecure: 'The microphone needs HTTPS (or localhost).',
    notFound: 'No microphone found.',
    unsupported: 'This browser does not support microphone input.',
    other: 'Could not turn on the microphone.',
  },
  micErrorHelp: {
    denied: 'The site settings are to the left of the address bar.',
    insecure: 'Open this site over HTTPS to use the microphone.',
    notFound: 'This device has no microphone, or another app is using it.',
    unsupported: 'Try a recent version of Chrome, Edge, Firefox or Safari.',
  },
  noMicOk: 'You can practise without a microphone: choose “Watch only” and play along with the music and the beat. Your playing is just not judged.',

  test: 'Try it',
  testString: { guitar: 'string 6 (the thickest, E)', ukulele: 'string 1 (the thinnest, A)' },
  pluck: (target, tuning, strong) => ['Pluck ', strong(target), tuning ? ' to check the tuning too' : ''],
  loud: 'Sound',
  quiet: 'Quiet',
  notHeard: 'Nothing heard yet. Move the phone or computer closer and pluck a little louder.',
  heard: 'We can hear you',
  heardInTune: (n) => `We can hear you, and it is in tune (within ${cents(n)})`,
  heardLow: (n) => `We can hear you, but it is flat (about ${cents(n)})`,
  heardHigh: (n) => `We can hear you, but it is sharp (about ${cents(n)})`,
  heardOther: (string, note, target) => `We can hear you, but that does not sound like string ${string} (${note}). Pluck only ${target}, open, to check the tuning too.`,
  fixTuning: 'Out of tune → Open tuner',
  ukuleleDrifts: 'Ukulele strings drift easily. Tune up before every practice.',
  openTuner: 'Open tuner',

  start: 'Start practising',
  startReady: 'Ready, start practising',
  watchOnly: 'Watch only',

  micStatus: 'Microphone status',
  statusError: 'Microphone unavailable · Watch only',
  statusOff: 'Microphone is off',
  statusListening: 'Listening',
  statusTuned: 'In tune',
  statusOut: 'Out of tune',
  remindOut: 'Out of tune: tune up',
  remindTune: 'Tune up first',
  listen: 'Listen',
  stopListening: 'Stop listening',
  recheck: 'Check again',
};
export default en;
