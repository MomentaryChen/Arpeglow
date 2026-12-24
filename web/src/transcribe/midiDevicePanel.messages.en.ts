import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './midiDevicePanel.messages.zh-TW';

const cents = (n: number) => (n === 1 ? '1 cent' : `${n} cents`);

const en: Catalog<typeof zh> = {
  title: 'Connect a piano',
  connect: 'Connect piano or keyboard',
  waitingPermission: 'Waiting for permission…',
  retry: 'Try again',
  unsupported:
    'This browser does not support Web MIDI, so it cannot connect to a piano. Use Chrome or Firefox on a computer; Safari and every browser on iPhone and iPad lack it. Importing MIDI, playback and the staff still work.',
  insecure: 'Connecting a MIDI device needs HTTPS (or localhost). Everything else still works.',
  plugInFirst: 'Connect your piano to the computer by USB or Bluetooth MIDI first, then press this.',
  permissionNote: 'The first time, the browser asks whether to allow MIDI devices. Firefox asks you to install a site permission add-on that lets this site use MIDI.',
  input: 'Play from the piano (input)',
  output: 'Play back on the piano (output)',
  none: 'None',
  noDevices: 'No MIDI devices found. Your piano appears in the list once it is connected; no need to reload.',
  held: (keys, pedal) => `${keys > 0 ? `${keys === 1 ? '1 key' : `${keys} keys`} held` : 'Waiting for you to play'}${pedal ? ' · sustain pedal down' : ''}`,
  monitor: 'Play with the computer’s piano sound (turn it off if your digital piano makes its own sound, or you hear every note twice)',
  monitorShort: 'Computer sound',
  monitorShortHint: 'Plays the connected piano with the computer’s piano sound. Turn it off if the piano makes its own sound, or you hear every note twice',
  privacy: 'Your key presses and microphone sound are processed only in your browser and never uploaded.',

  micTitle: 'Play with your voice or an instrument',
  micLead:
    'Hum, whistle, or play an instrument that sounds one note at a time, such as a recorder or flute. A note counts as a key press once its pitch is steady: the key lights up, and it counts for recording and playing along. Play chords one note at a time, and pause briefly before repeating a note. The range is about C2–C7.',
  micOn: 'Turn on microphone',
  micOff: 'Turn off microphone',
  micListening: 'Listening',
  micSettling: 'Checking',
  micMonitor: 'Play with the piano sound (use headphones, or the microphone hears the piano and counts it as your playing)',
  cents: (n) => (n === 0 ? 'In tune' : n > 0 ? `${cents(n)} sharp` : `${cents(-n)} flat`),
  micErrors: {
    denied: 'Microphone access is blocked. Allow it in the browser’s site settings, then press the button again.',
    insecure: 'The microphone needs HTTPS (or localhost).',
    notFound: 'No microphone found.',
    unsupported: 'This browser does not support microphone input.',
    other: 'Could not turn on the microphone.',
  },
};
export default en;
