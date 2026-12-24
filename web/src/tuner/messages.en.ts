import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const cents = (n: number) => (n === 1 ? '1 cent' : `${n} cents`);

const en: Catalog<typeof zh> = {
  title: 'Tuner',
  pageTitle: 'Tuner — Arpeglow',
  lead: 'Choose your instrument and tuning, turn on the microphone and pluck a string. The tuner works out which string it is; when the needle sits in the green zone, you are in tune. Sound is analysed in your browser and never uploaded.',
  tuningGroup: 'Instrument and tuning',
  tunings: {
    'guitar-standard': { name: 'Guitar, standard', detail: 'E A D G B E' },
    'ukulele-standard': { name: 'Ukulele, standard', detail: 'High G: G C E A' },
    'ukulele-low-g': { name: 'Ukulele, low G', detail: 'G C E A (string 4 an octave lower)' },
    chromatic: { name: 'Chromatic', detail: 'Any note' },
  },

  micOn: 'Turn on microphone',
  micOff: 'Turn off microphone',
  micWaiting: 'Waiting for permission…',
  micRetry: 'Try again',
  micAsk: 'After you press “Turn on microphone”, the browser asks for permission to use it.',
  micErrors: {
    denied: 'Microphone access is blocked. Allow it in the browser’s site settings, then press the button again.',
    insecure: 'The microphone needs HTTPS (or localhost).',
    notFound: 'No microphone found.',
    failed: 'Could not turn on the microphone.',
    unsupported: 'This browser does not support microphone input.',
  },

  meter: 'Tuning',
  low: 'Flat',
  high: 'Sharp',
  inTune: 'In tune',
  flatBy: (n) => `${cents(n)} flat`,
  sharpBy: (n) => `${cents(n)} sharp`,
  spokenIn: (note) => `${note}, in tune`,
  spokenLow: (note) => `${note}, flat`,
  spokenHigh: (note) => `${note}, sharp`,
  noSound: 'No sound',
  refPlaying: 'Playing the reference note',
  listening: 'Listening…',
  micIsOff: 'Microphone is off',

  hintPaused: 'Not listening while the reference note plays. Pluck your string when it ends.',
  hintStringIn: 'That string is in tune. On to the next one.',
  hintNoteIn: 'In tune',
  hintTighten: 'Tighten the string a little to raise the pitch',
  hintLoosen: 'Loosen the string a little to lower the pitch',
  hintHigher: 'Go a little higher',
  hintLower: 'Go a little lower',
  hintQuiet: 'Too quiet or unclear. Move closer to the microphone, pluck one string and let it ring.',
  hintPluck: 'No sound yet. Pluck a string.',
  hintPlay: 'No sound yet. Play or sing a note.',

  strings: 'Strings',
  auto: 'Auto',
  autoDetail: 'Any string',
  string: (n) => `String ${n}`,
  stringLabel: (n, note, locked) => `String ${n}, ${note}${locked ? ' (locked)' : ''}`,
  autoHelp: 'Auto: tunes whichever string you pluck. Tap a string to lock onto it, so the tuner stays there even when it is far out of tune.',
  lockedHelp: (n) => `Locked onto string ${n}. Tap it again or press “Auto” to unlock.`,

  reference: 'Reference notes',
  listenString: (note, n) => `Play ${note} (string ${n})`,
  listenA4: 'Play A4 (440 Hz)',
  refNow: (note) => `Playing ${note}. The tuner is not listening for now, so it will not mistake the speaker for your string.`,
  refHelpGuitar: 'Press a note to hear how that string should sound on a guitar, then match your own string to it. The tuner stops listening while it plays.',
  refHelpUkulele: 'Press a note to hear how that string should sound on a ukulele, then match your own string to it. The tuner stops listening while it plays.',
  refHelpChromatic: 'Press “A4” to hear A at 440 Hz. The tuner stops listening while it plays.',

  accuracy: (n) =>
    `In tune means within ±${cents(n)} of the target (100 cents = one semitone), with A4 at 440 Hz. A quiet room works best; on a phone, point the microphone at the sound hole.`,
};
export default en;
