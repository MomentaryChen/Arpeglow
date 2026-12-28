import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './detail.messages.zh-TW';

const en: Catalog<typeof zh> = {
  linksTitle: 'MIDI and download links',
  linksText: (total, midi) =>
    `${total} ${total === 1 ? 'link' : 'links'} from the video description${midi > 0 ? ` (${midi} MIDI)` : ''}. Each one is safety-checked before you leave.`,
  trusted: 'This site states a free-licence / public-domain policy',
  otherLinks: (n) => `Other links (${n})`,
  noMidiLinks: 'No link in the description looks like MIDI or a download. The other links below may be worth a look.',
  noLinks: 'There are no links in the description. The MIDI may be in the comments or on the creator’s channel page.',

  beta: 'Beta',
  captureAlt: (link) => ['No MIDI that works? ', link('Record the video’s sound and turn it into MIDI')],
  capture: 'Record this video and turn it into MIDI',
  captureText: (mic) =>
    `Recording and transcription happen in your browser and nothing is uploaded; for personal practice only. Beta: the whole video has to play before it can be transcribed, and some notes may be missing.${mic ? ' This browser will use the microphone to record the sound from your speakers.' : ''}`,
  cannotCapture: (link) => [
    'This browser cannot record (it needs HTTPS and a microphone or tab recording). Use Chrome or Edge on a computer, or ',
    link('upload an audio file'),
    ' to transcribe.',
  ],

  rights: 'These links come from the video description, which is public third-party information. This site stores no files and cannot vouch for their licensing; check for yourself before you download or use them.',
  madeForKids: 'YouTube marks this video as “made for kids”, so this site does not record any interaction with it.',
};
export default en;
