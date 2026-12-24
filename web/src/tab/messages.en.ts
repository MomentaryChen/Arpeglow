import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './messages.zh-TW';

const strings = { 'high-g': 'High G', 'low-g': 'Low G' };
const lower = (s: string) => s.toLowerCase();
const noteCount = (n: number, shown = String(n)) => (n === 1 ? '1 note' : `${shown} notes`);

const en: Catalog<typeof zh> = {
  title: 'TAB fingerstyle',
  lead: (instrument) => `${instrument ? `Play TAB on your ${lower(instrument)}, one note at a time. ` : ''}Numbers slide along the strings; play each one when it reaches the line.`,
  whichInstrument: 'TAB fingerstyle is for guitar and ukulele. Which do you play?',
  ukuleleFirst: (link) => ['On ukulele, strumming chords is the quickest way to start. ', link('Practise chords')],
  reading: 'Loading…',

  demoTitle: 'Ode to Joy (demo)',
  demoStart: 'Try the demo song',
  demoDetail: (instrument) =>
    `Ode to Joy, arranged as a ${lower(instrument)} melody. Let the microphone hear your instrument, then press “Start practising”. No microphone? Tap the lit frets on the fretboard.`,
  demoArranged: (instrument) => `Arranged as a ${lower(instrument)} melody`,

  openOwn: 'Open your own TAB',
  drop: (underline) => ['Drag a TAB file here, or ', underline('choose a file')],
  dropFormats: 'Guitar Pro (.gp, .gp3–.gp5, .gpx), MusicXML (.musicxml, .xml, .mxl) or MIDI',
  dropFingering: 'Strings, frets and fingers come from the file; anything missing is worked out for you',
  openFile: 'Open file',
  openFileHint: 'A TAB file (Guitar Pro, MusicXML) or a MIDI file. You can also drag it here.',
  recent: 'Recent files',
  recentKind: (kind, cloud) => `${kind === 'midi' ? 'MIDI file' : 'TAB'}${cloud ? ' · Cloud' : ''}`,
  fileDetail: (kind, cloud) => `${kind === 'midi' ? 'MIDI file' : 'TAB file'}${cloud ? ' · Cloud' : ''}`,
  recentOpen: (name) => `Open “${name}”`,
  recentDelete: (name) => `Delete “${name}”`,
  recentDeleteConfirm: (name) => `Delete “${name}” from your recent files?`,
  notSaved: 'This browser cannot store files on the device (it may be in private mode), so this list disappears when you reload.',
  privacySynced: 'Files are read on this device. Recent files sync privately to your account; only you can see them.',
  privacyLocal: 'Files are read and stored on this device only and are never uploaded.',
  rights: 'Only open files you have the right to use: your own, or sheets the author lets you use.',

  mySongs: 'My songs',
  mySongsEmpty: 'Songs you transcribe, and MIDI files and recordings from piano mode, appear here.',
  mySongsHint: (instrument) =>
    `Songs from “Transcribe audio or YouTube”, MIDI files you have opened and your recordings are kept in “My songs”. Choose one to practise it on ${lower(instrument)}.`,
  mySongsSynced: 'Synced privately to your account; only you can see them.',
  mySongsLocal: 'Kept in this browser only and never uploaded. They are lost if you clear browser data or switch browsers.',
  songDeleteConfirm: (name) => `Delete “${name}” from My songs?`,
  songFrom: { file: 'MIDI file', recording: 'My recording', piano: 'Piano transcription', guitar: 'Guitar transcription', other: 'Transcription' },
  songDetail: (from, time, notes, shown) => `${from} · ${time} · ${noteCount(notes, shown)}`,
  transcribe: 'Transcribe audio or YouTube',
  transcribeDetail: (instrument) => `No TAB? Let AI transcribe a recording, save it to My songs and practise it here on ${lower(instrument)}.`,
  find: 'Find sheets',
  findLead: (instrument, link, muted) => [link('No TAB yet? Find sheets'), muted(`: search by song title for ${lower(instrument)} lessons and sheets`)],

  changeSong: 'Change song',
  kinds: { demo: 'Demo song', lesson: 'Starter course', song: 'My songs', tab: 'TAB file', midi: 'MIDI file' },
  notes: noteCount,
  capo: (fret) => `Capo on fret ${fret} (frets counted from the nut)`,
  lesson: (n, teaches) => `Starter course, lesson ${n}: ${teaches}`,
  track: 'Track',
  trackName: (n) => `Track ${n}`,
  trackKind: { drums: 'Drums', noTab: 'No TAB' },
  trackStrings: (n) => `${n} strings`,
  trackOption: (name, kind, lowG, oddTuning, notes) =>
    `${name} (${[kind, lowG && 'low G', oddTuning && 'non-standard tuning', noteCount(notes)].filter(Boolean).join(', ')})`,
  fileFingers: 'This file includes left-hand fingers (1 index, 2 middle, 3 ring, 4 little). The fretboard and TAB show them; any that are missing are worked out for you.',
  fingeringFallback: (problem, samePitches) => `${problem} This track uses suggested fingering instead${samePitches ? '; the notes are still from the file' : ''}.`,
  problemNoFrets: 'This track has no strings and frets.',
  problemOtherStrings: (n, tuning) => `This track is for an instrument with ${n} strings (${tuning}), not a guitar or ukulele.`,
  problemOtherInstrument: (track, yours) => `This track is ${lower(track)} TAB, but you have chosen ${lower(yours)}.`,
  problemTuning: (tuning, instrument, ukulele) =>
    `This track is tuned to ${tuning}, but the fretboard here only has standard ${lower(instrument)} tuning (${ukulele ? 'G C E A, high or low G' : 'E A D G B E'}).`,
  problemTooHigh: (fret, frets, instrument, capo) =>
    `This track goes up to fret ${fret}${capo ? ' (counted from the nut, capo included)' : ''}, but the ${lower(instrument)} fretboard here stops at fret ${frets}.`,
  micMonitor: 'Play the notes it hears with a piano sound (use headphones, or the microphone will take the piano for your playing)',

  string4: 'String 4',
  strings,
  stringsChip: (s, fromFile) => `String 4: ${strings[s]}${fromFile ? ' (from the file)' : ''}`,
  stringsDetail: (s, source) =>
    `${s === 'low-g' ? 'G3, lower than string 3' : 'G4, higher than string 3'}${{ setting: ' · Remembers your last ukulele tuning', file: ' · From the file', override: '' }[source]}`,
  stringsOverride: (file, yours) => `This file is written for ukulele with ${file === 'low-g' ? 'low G' : 'high G'}, so you practise with that. Your setting (${strings[yours]}) has not changed.`,

  errors: {
    unreadable: 'Cannot read this file. Guitar Pro (.gp3–.gp5, .gpx, .gp) and MusicXML (.musicxml, .xml, .mxl) are supported.',
    noTrack: 'This file has no track to practise (only drums, or no notes).',
    fileMissing: 'File not found. It may have been deleted from your recent files, or not synced to this device yet.',
    fileGone: 'File not found. It may have been deleted in another tab.',
    fileInCloud: 'This file is in the cloud. Sign in, go online and open it again.',
    demoFailed: 'Could not load the demo song. Open a file of your own instead.',
    lessonFailed: 'Could not download this lesson. Check your connection, then reload the page.',
    songsUnavailable: 'My songs is not available in this browser.',
    songMissing: 'Song not found. It may have been deleted, or not synced to this device yet.',
    songGone: 'Song not found. It may have been deleted in another tab.',
    pinFailed: 'Could not pin the song. Reload the page and try again.',
    deleteFailed: 'Could not delete the song. Reload the page and try again.',
  },
  tooLarge: (mb) => (mb === null ? 'The file is too large.' : `The file is too large (${mb} MB at most).`),
  songOpenFailed: (reason) => `Could not open this song: ${reason}`,

  credits: (link) => [
    'TAB files are read with ',
    link('alphaTab', 'alphaTab'),
    ' (MPL-2.0). For chord play-along go to ',
    link('chords', 'Practice'),
    ', tune up with the ',
    link('tuner', 'Tuner'),
    ', and see your results in ',
    link('history', 'Practice history'),
    '.',
  ],
};
export default en;
