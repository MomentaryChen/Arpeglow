import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './pianoLibrary.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'Practice',
  openMidi: 'Open MIDI file',
  devices: 'Piano and recording',
  recording: 'Recording',
  find: 'Find songs',
  drop: 'Drop to open this MIDI file',
  notes: (n, one) => (one ? '1 note' : `${n} notes`),
  hands: { both: 'Both hands', right: 'Right hand', left: 'Left hand' },
  removeSong: (name) => `Delete ${name}`,
  notSaved: 'Not saved to My songs yet',

  demoText: 'A built-in song: melody in the right hand, backing in the left. You can read it and listen without a piano.',
  reading: 'Loading my songs…',
  unavailable: 'This browser cannot save songs right now (a private window, or site data is blocked). You can still open a MIDI file to practise, but you will have to choose it again next time.',
  noSongs: 'No songs here yet. MIDI files you open and your recordings stay here, one tap away next time.',
  full: (max) => `Your library is full (${max} songs), so new songs are not saved. Delete some you no longer practise, then open the song again to save it.`,

  more: 'More',
  backup: 'The backup file is saved on your device and never uploaded. Export it before you change browser or clear its data, then import it to get your songs back.',
  storage: (synced, maxMb, link) => [
    synced ? 'Songs are read in your browser and synced privately to your account; only you can see them. ' : 'Songs are read and stored in this browser only and never uploaded. They are gone if you clear its data or change browser. ',
    `MIDI files can be up to ${maxMb} MB. To turn a recording into MIDI, use `,
    link('Audio to MIDI'),
    '. Piano sound: Salamander Grand Piano (Alexander Holm, CC BY 3.0).',
  ],
};
export default en;
