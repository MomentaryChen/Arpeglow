import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './practicePanel.messages.zh-TW';

const LEVELS = { loose: 'Relaxed', standard: 'Standard', strict: 'Strict' };
const VERDICTS = { onTime: 'On time', early: 'Early', late: 'Late', missed: 'Missed' };
// The label “Hand” is next to these; “Right hand” does not fit in three segments at 360 px
const METHODS = {
  both: { label: 'Both', hint: 'Play both hands' },
  right: { label: 'Right', hint: 'Play only the higher part' },
  left: { label: 'Left', hint: 'Play only the lower part' },
  melody: { label: 'Melody', hint: 'Play only the highest note at each moment' },
  chords: { label: 'Chords', hint: 'Reduced to notes you can hold in one position on this instrument' },
  original: { label: 'As written', hint: 'Plays the file as it is and moves only out-of-range notes by an octave. Choose this if the sheet was written for this instrument' },
};
const PARTS = { both: 'both hands', right: 'right hand', left: 'left hand', melody: 'melody', chords: 'chords', original: 'as written' };
const HEADPHONES = 'The microphone also hears your speakers and takes that for your playing, so use headphones with the backing';
const TRIAL =
  'You used the screen or computer keyboard in this run, so the result is only shown here. It is not saved to your scores, section mastery or practice history. Connect a piano or use the microphone to have it recorded.';

const steps = (n: number) => (n === 1 ? '1 step' : `${n} steps`);

const en: Catalog<typeof zh> = {
  hand: 'Hand',
  handGroup: 'Which hand to practise',
  method: 'Part',
  methodGroup: 'What to practise',
  methods: METHODS,
  mode: 'Mode',
  modeGroup: 'Play-along mode',
  modeWait: 'Wait',
  modeWaitHint: 'Stops at the next notes until you play them right',
  modeRhythm: 'Rhythm',
  modeRhythmHint: 'Keeps going at tempo and tells you whether each note or chord was early, on time, late or missed',
  modeRhythmMicHint:
    'Keeps going at tempo, listens through the microphone and tells you whether each note or chord was early, on time, late or missed. Single notes need the right pitch; for chords only the timing of the strum counts',
  judging: 'Timing',
  judgingGroup: 'How strictly timing is judged',
  levels: LEVELS,
  levelHint: (ms) => `Within ±${ms} ms counts as on time`,
  backing: 'Backing',
  backingGroup: 'Backing in rhythm mode',
  backingOutHint: 'The backing plays only from this device’s speakers, not on the connected piano (a piano that echoes what it receives would make the backing count as your playing)',
  backingOff: 'Off',
  backingOffHint: 'Only the metronome, if it is on',
  backingOther: 'Other hand',
  backingOtherHint: 'Plays the hand you are not practising. Only your own keys are judged',
  backingAll: 'Whole song',
  backingAllHint: 'Plays both hands, including the notes you play. Only your own keys are judged',
  backingAllMicHint: `Plays the whole song with the built-in sound. ${HEADPHONES}`,
  headphones: HEADPHONES,
  headphonesAside: ` (${HEADPHONES})`,

  latency: 'Latency',
  latencyMic: 'Microphone latency',
  latencyGroup: 'Latency calibration for rhythm mode',
  latencyHint: 'Taken off the time of each key press before it is compared with the beat. Bluetooth headphones usually add more; calibrate again when you change speakers or headphones',
  latencyMicHint:
    'Taken off the time the microphone hears you before it is compared with the beat. Shared with the listening mode for chords; calibrate again when you change speakers, headphones or microphone',
  latencyValue: (ms, calibrated) => `${ms} ms${calibrated ? '' : ' (estimated, not calibrated)'}`,
  latencyUnused: ' (metronome and backing are silent: you play from the screen, so nothing is taken off)',
  calibrate: 'Calibrate latency',
  recalibrate: 'Calibrate again',
  calibrateCancel: 'Cancel calibration',
  calibrating: (lead, taps, total) => `Press any key along with the clicks (just listen to the first ${lead}): ${taps} / ${total}`,
  calibratingMic: (lead, taps, total) => `Pluck or strum along with the beeps (just listen to the first ${lead}): ${taps} / ${total}`,
  calibrated: (ms) => `Calibrated: ${ms} ms`,
  calibrateTooFew: 'Too few key presses. Try again',
  calibrateTooFewMic: 'Heard too little. Move closer to the microphone and try again',
  calibrateUnsteady: 'The timing varied too much. Follow the clicks and try again',

  playAlong: 'Play along',
  playAlongTitle: (rhythm) => `Play along${rhythm ? ' (rhythm)' : ''}`,
  steps,
  stepOf: (n, total) => `Step ${n} / ${total}`,
  cleanOf: (n, total) => `${n} / ${steps(total)}`,
  stepOfBold: (bold, n, total) => ['Step ', bold(`${n}`), ` / ${total}`],
  noteFinger: (note, finger) => `${note} (${finger})`,
  toPlay: (notes) => `Play: ${notes}`,
  toPlayBold: (bold, notes) => ['Play: ', bold(notes)],
  stillToPlayBold: (bold, notes) => ['Still to play: ', bold(notes)],
  nextUp: (notes) => `Next: ${notes}`,
  wrongNotes: (notes) => `Wrong: ${notes}`,
  rightNotes: (notes) => `Right: ${notes}`,
  finished: 'Practice complete',
  finishedRhythm: 'Practice complete (rhythm)',
  noPiano: ' (no piano connected? Turn on the microphone; clicking the keyboard below is a trial)',
  noPianoTrial: ' (no piano connected? Turn on the microphone or click the keyboard below)',
  noInstrument: 'Nothing connected? Turn on the microphone or tap the fretboard. The right pitch is enough to move on.',
  noInstrumentNoFretboard: 'Nothing connected? Turn on the microphone, or press “Show fretboard” and tap a fret. The right pitch is enough to move on.',
  restart: 'Start over',
  end: 'End practice',
  keepUp: 'Play with the beat; it will not wait for you',
  verdict: (v, delta, missing) =>
    v === 'missed' ? VERDICTS.missed : `${VERDICTS[v]} ${delta}${missing > 0 ? ` (${missing === 1 ? '1 note' : `${missing} notes`} missing)` : ''}`,
  tally: (s) => `On time ${s.onTime} · Early ${s.early} · Late ${s.late} · Missed ${s.missed}${s.wrong > 0 ? ` · Wrong ${s.wrong}` : ''}`,
  micIgnored: ' (Rhythm is not judged through the microphone. Use a piano, or try it on the screen or computer keyboard without a score.)',
  micListening: 'Listening',
  micStarting: 'Turning on microphone…',
  micNeeded: (error) => `${error} Rhythm mode listens to you through the microphone.`,

  trial: 'Trial',
  trialLabel: 'Trial, not scored',
  trialTitle: `Trial: ${TRIAL}`,
  trialNote: TRIAL,
  again: 'Practise again',
  slower: (rate) => `Practise slower (${rate})`,
  slowest: 'Already at the slowest speed',
  accuracy: 'Accuracy',
  firstTry: 'Right first time',
  rightCount: 'Right notes',
  wrongCount: 'Wrong notes',
  timeTaken: 'Time',
  onTimeRate: 'On-time rate',
  verdicts: VERDICTS,
  meanOffset: 'Average offset',
  offset: (delta, late) => `${delta} (${late ? 'late' : 'early'})`,
  meanGap: 'Average error',
  partial: (n) => `${n === 1 ? '1 chord was' : `${n} chords were`} incomplete (timing judged from the notes you did play).`,
  chordTiming: 'For chords only the timing of the strum counts, because the microphone cannot tell the strings apart. Single notes need the right pitch.',
  misses: (restarts) => `Where you played wrong notes (${restarts ? 'tap one to loop just that spot and start again' : 'tap one to loop from there, then listen or play along'})`,
  waitSaved: (synced, link) => [
    `${synced ? 'Wait mode results sync privately to your account' : 'Wait mode results are kept only in this browser'}. See your progress on each song in `,
    link('Practice history'),
    '.',
  ],
  waitNotSaved: (link) => ['This song has no identifier, so the result is only shown here. Results for other songs are in ', link('Practice history'), '.'],
  rhythmSaved: (synced, strings, link) => [
    `${synced ? 'Rhythm mode results sync privately to your account' : 'Rhythm mode results are kept only in this browser'}. See your progress on each song in `,
    link('Practice history'),
    strings ? '.' : ' (listed separately from wait mode accuracy).',
  ],
  rhythmBest: (instrument, method, level, rate) =>
    `Your best on-time rate for this song before now was ${rate} (${instrument ? `${instrument.toLowerCase()}, ` : ''}${PARTS[method]}, ${LEVELS[level].toLowerCase()} timing).`,

  // Shown alone and inside sentences, so a number rather than “original speed”
  originalSpeed: '×1',
  coach: 'Auto speed-up',
  coachHint: (passes) =>
    `Judges every pass while you play along with an A–B loop: ${passes} clean passes in a row make it 5% faster, up to the original speed, and a pass with a mistake makes it 5% slower (never below where you started). Only the speed changes, not the pitch`,
  // Shares a narrow column with the pause button on phones: keep it short
  coachIdle: 'Auto speed-up: set an A–B loop',
  coachRule: { wait: 'Clean = no wrong notes in the pass', rhythm: 'Clean = everything on time (slightly early or late is fine), nothing missed and no wrong notes' },
  coachRate: (rate) => `Auto speed-up ${rate}`,
  coachFrom: (rate) => ` (from ${rate})`,
  coachMastered: (rate, streak) => `You have this section: ${streak} clean ${streak === 1 ? 'pass' : 'passes in a row'} at ${rate}`,
  coachStreak: (n, passes) => `${n} / ${passes} clean`,
  coachUp: (rate) => `Up to ${rate}`,
  coachDown: (rate) => `Mistake, down to ${rate}`,
  coachStay: 'Mistake, try once more',
  mastery: { wait: 'Section mastery (accuracy in wait mode)', rhythm: 'Section mastery (on-time rate in rhythm mode)' },
  section: (s) =>
    `Section ${s.n} (${s.bars ? `bars ${s.bars[0]}–${s.bars[1]}, ` : ''}${s.from}–${s.to}): ${
      s.score === null ? 'not practised yet' : `${s.mode === 'rhythm' ? 'on-time rate' : 'accuracy'} ${s.score} (${s.recent === 1 ? 'latest run' : `average of the last ${s.recent} runs`})`
    }`,
  sectionPick: (section) => `${section}. Click to loop this section`,

  paused: 'Paused',
  resume: 'Resume',
  stoppedAt: (at) => `Stopped at ${'time' in at ? at.time : `bar ${at.bar} / ${at.bars}`}`,
  dragToLoop: 'Drag left or right on the staff to loop those bars',
  speed: 'Speed',
  slowDown: 'Slower',
  speedUp: 'Faster',
  loopBar: 'Loop this bar',
  clearLoop: (l) => `Clear loop (${'time' in l ? l.time : l.from === l.to ? `bar ${l.from}` : `bars ${l.from}–${l.to}`})`,
  fromTop: 'From the top',
  settings: 'Settings',
  toSong: 'Back to song',
  toSongHint: 'End practice and go back to the song page (Esc)',
  changeSong: 'Change song',

  close: 'Close',
};
export default en;
