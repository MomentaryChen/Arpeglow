import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './listenMic.messages.zh-TW';

const en: Catalog<typeof zh> = {
  errors: {
    denied: 'Microphone access is blocked. Allow it in the browser’s site settings, then press the button again.',
    insecure: 'The microphone needs HTTPS (or localhost).',
    notFound: 'No microphone found.',
    unsupported: 'This browser does not support microphone input.',
    noAudio: 'Audio could not start in this browser, so it cannot hear you play.',
    other: 'Could not turn on the microphone.',
  },
};
export default en;
