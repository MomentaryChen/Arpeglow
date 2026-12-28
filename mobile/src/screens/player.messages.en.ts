import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './player.messages.zh-TW';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const en: Catalog<typeof zh> = {
  songs: 'Songs',
  toSongs: 'Back to songs',
  play: 'Play',
  pause: 'Pause',
  speed: 'Speed',

  practise: 'Play along',
  hand: 'Which hand to practise',
  methods: { both: 'Both', right: 'Right', left: 'Left', melody: 'Melody', chords: 'Chords', original: 'As written' },
  demoPlayer: (on) => `Demo player: ${on ? 'on' : 'off'}`,
  demoPlayerHint: 'Let the virtual piano play the notes for you',
  end: 'End practice',
  instrument: 'Instrument',
  method: 'What to practise',
  progress: (steps, total, accuracy, waiting) => `${steps}/${count(total, 'step', 'steps')} · Accuracy ${accuracy ?? '—'}${waiting ? ' · Your turn' : ''}`,
  octaveDown: 'Move the keyboard down an octave',
  octaveUp: 'Move the keyboard up an octave',

  mic: 'Microphone',
  micClose: 'Turn off',
  micStarting: 'Starting…',
  micTurnOff: 'Turn off microphone',
  micTurnOn: 'Turn on microphone, to play by humming or with a wind instrument',
  micChecking: (note) => `${note} checking`,
  micListening: 'Listening',
  cents: (n) => (n === 0 ? 'In tune' : `${count(Math.abs(n), 'cent', 'cents')} ${n > 0 ? 'sharp' : 'flat'}`),
  micMonitor: (on) => `Piano sound: ${on ? 'on' : 'off'}`,
  micMonitorHint: 'Play the notes the microphone hears with the built-in piano',
  headphones: 'Use headphones, or the microphone hears the piano too',
  micDenied: 'Microphone access is blocked',
  micErrors: { interrupted: 'The microphone was interrupted', listenFailed: 'Could not listen to the microphone', openFailed: 'Could not turn on the microphone' },

  done: 'Practice complete',
  accuracy: (accuracy) => `Accuracy ${accuracy ?? '—'}`,
  summary: (r) => `${count(r.correct, 'right note', 'right notes')} · ${count(r.wrong, 'wrong note', 'wrong notes')} · Right first time ${r.clean}/${count(r.steps, 'step', 'steps')} · ${r.time}`,
  again: 'Practise again',
};
export default en;
