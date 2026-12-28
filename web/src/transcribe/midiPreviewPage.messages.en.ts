import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './midiPreviewPage.messages.zh-TW';

const notes = (n: number, shown: string) => (n === 1 ? '1 note' : `${shown} notes`);

const en: Catalog<typeof zh> = {
  recordingName: (stamp) => `Arpeglow-recording-${stamp}`,

  demoFailed: 'Could not load the demo song. Open a MIDI file of your own instead.',
  libraryFull: (max) => `My songs is full (${max} songs), so this one was not saved. Delete some old songs, then open it again to save it.`,
  notSaved: 'This song was not saved to My songs (the browser may be out of storage).',
  songGone: 'Song not found. It may have been deleted in another tab.',
  songMissing: 'Song not found. It may have been deleted, or it has not synced to this device yet.',
  openFailed: (reason) => `Could not open this song: ${reason}`,
  pinFailed: 'Could not pin the song. Reload the page and try again.',
  deleteFailed: 'Could not delete the song. Reload the page and try again.',
  confirmDelete: (name) => `Delete “${name}” from My songs?`,

  demoSongs: 'Demo song',
  demoDetail: 'Built in: right-hand melody with left-hand backing',
  mySongs: 'My songs',
  mySongsEmpty: 'MIDI files and recordings you open are kept here, ready to practise with one click.',
  sources: { file: 'MIDI file', recording: 'My recording', transcription: 'Transcription' },
  notes,
  lessonInfo: (n, teaches) => `Starter course, lesson ${n}: ${teaches}`,
  recordingInfo: (n, shown, time, bpm) => `${notes(n, shown)}, ${time}, your recording at ${bpm} BPM`,
  songInfo: (n, shown, time, tracks, drums, drumsShown) =>
    `${notes(n, shown)}, ${time}, ${tracks === 1 ? '1 track' : `${tracks} tracks`}${drums > 0 ? `, ${notes(drums, drumsShown)} on drums left out` : ''}`,

  movedLabel: 'Practice has moved',
  moved: {
    guitar: (strong) => [
      strong('Guitar practice is now in guitar mode.'),
      ' This page is for piano only. To play along on guitar, with the fretboard, TAB lane, demo song and your songs, go to “TAB fingerstyle”.',
    ],
    ukulele: (strong) => [
      strong('Ukulele practice is now in ukulele mode.'),
      ' This page is for piano only. To play along on ukulele, with the fretboard, TAB lane, demo song and your songs, go to “TAB fingerstyle”.',
    ],
  },
  movedGo: (instrument) => `Switch to ${instrument.toLowerCase()} and open TAB fingerstyle`,
  movedOk: 'Got it',

  changeSong: 'Change song',
  downloadRecording: 'Download .mid',
  openFile: 'Open MIDI file',
  toLibrary: 'Back to library',
  chooseInput: 'What will you play with?',
  devices: 'Connect a piano or record',
  devicesHint: 'Play your piano, turn on the microphone and hum a note, use the computer keyboard, or press the keys below with the mouse (you can slide across them). The keys light up as you play.',
};
export default en;
