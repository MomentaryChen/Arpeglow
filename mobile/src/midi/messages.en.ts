import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  noDevice: 'No device chosen',
  notConnected: 'Not connected',

  title: 'Connect a piano',
  connecting: 'Connecting…',
  connect: 'Connect MIDI device',
  connectFailed: (detail) => `Could not connect to a MIDI device: ${detail}`,
  noInputs: 'No MIDI input devices found',
  fakePiano: 'Virtual piano (demo)',
  fakeNote:
    'This is a simulated device (a virtual piano) for testing. A real piano will take its place once the native MIDI module (CoreMIDI / Android MIDI) is ready. Without a piano, you can press the keys on the screen.',
};
export default en;
