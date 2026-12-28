import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './pianoInputSetup.messages.zh-TW';

const en: Catalog<typeof zh> = {
  lightHint: 'Change input: connected piano, microphone or screen keyboard (trial)',
  lightNone: 'Input: choose what to play with',
  lightMidi: (device, live, ready) =>
    live && device ? `Input: ${device}` : `Input: piano (${ready ? 'not detected' : 'connects when you press Learn or Test'})`,
  lightMicOn: (heard) => `Input: microphone · ${heard ?? 'listening'}`,
  lightMicOff: (denied) => `Input: microphone (${denied ? 'access blocked' : 'turns on when you press Learn or Test'})`,
  lightScreen: 'Input: screen keyboard (trial)',

  region: 'What to play with',
  title: 'What will you play with?',
  keep: 'Keep current',
  cancel: 'Cancel',
  lead: 'Your choice is remembered on this device; change it later with “Input” above the practice area. Key presses and microphone sound are processed only in your browser and never uploaded.',
  noMidi: (insecure) =>
    `${
      insecure
        ? 'This address is not HTTPS, so the browser does not let the page connect to a MIDI piano.'
        : 'This browser cannot connect to a MIDI piano because it lacks Web MIDI, as do Safari and every browser on iPhone and iPad.'
    } To connect a piano, use Chrome or Firefox on a computer. You can also use the microphone below, or try the screen keyboard.`,

  midiTitle: 'Connected piano or keyboard',
  midiPlugIn: 'Connect your piano to the computer by USB or Bluetooth MIDI, then press connect. The browser asks whether to allow MIDI devices (Firefox asks you to install a site permission add-on).',
  midiMissing: 'No MIDI piano found. Connect it to the computer by USB or Bluetooth MIDI and it appears here; no need to reload.',
  midiConnected: (bold, device) => ['Connected: ', bold(device), '. Press a key to confirm'],
  midiChange: 'Change to:',
  midiPick: 'Choose one:',
  ownSound: 'Does this piano make its own sound?',
  ownSoundYes: 'Yes (digital piano). The computer stays silent, so you do not hear every note twice',
  ownSoundNo: 'No. Use the computer’s piano sound',

  micTitle: 'Microphone',
  micLead:
    'Point the microphone at the piano. It hears one note at a time, so play chords note by note; it works for “Learn (wait mode)” but not for the rhythm test. The browser asks for permission only after you press the button. Sound is analysed live on this device, never recorded or uploaded.',
  micTest: 'Turn on microphone and test it',
  micHeard: (bold, heard) => ['Listening. Play a note to try it: ', bold(heard)],

  screenTitle: 'Screen or computer keyboard',
  screenLead: (bold) => [
    'Click the keyboard below or use your computer keyboard (A S D F…). You can practise, but this is a ',
    bold('trial'),
    ': scores, section mastery and practice history are not saved.',
  ],
  screenTry: 'Try the screen keyboard',
};
export default en;
