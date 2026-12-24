import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './practiceLogPage.messages.zh-TW';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const time = (sec: number) => (sec > 0 && sec < 60 ? 'under 1 minute' : count(Math.floor(sec / 60), 'minute'));
const rate = (rhythm: boolean, pct: string) => `${rhythm ? 'on-time rate' : 'accuracy'} ${pct}`;
const perDevice = (synced: boolean) => (synced ? ' on each device' : '');
const STEP_RATE = 'The on-time rate is the steps you played on time ÷ all the steps judged';

const en: Catalog<typeof zh> = {
  pageTitle: 'Practice history — Arpeglow',
  title: 'Practice history',
  loadingPage: 'Loading…',
  loading: 'Loading…',

  goalTitle: 'Practice time today',
  dailyGoal: 'Daily goal',
  goalOption: (min) => (min ? count(min, 'minute') : 'Off'),
  time: (sec) => (sec > 0 && sec < 60 ? 'Under 1 minute' : time(sec)),
  goalMet: 'Goal met today',
  goalLeft: (goal, left) => `${count(left, 'minute')} left to reach your ${goal}-minute goal`,
  goalProgress: 'Progress today',
  streak: (n, metToday, bold) => [bold(String(n)), `-day streak${metToday ? '' : '. Reach your goal today to add another day'}`],
  streakNone: 'Your streak starts on the first day you meet your goal',
  week: 'Last 7 days',
  today: 'Today',
  monthDay: (month, day) => `${day} ${MONTHS[month - 1]}`,
  daySummary: (day, sec, runs, met) => `${day}: ${sec > 0 ? time(sec) : 'no practice'}${runs ? `, ${count(runs, 'run')} finished` : ''}${met ? ', goal met' : ''}`,
  weekSummary: (days, sec, runs, met) =>
    `Last 7 days: practised on ${count(days, 'day')}, ${time(sec)} in total${runs > 0 ? `, ${count(runs, 'run')} finished` : ''}${met !== null ? `, goal met on ${count(met, 'day')}` : ''}.`,
  timeHow: 'How time is counted',
  timeHowPiano:
    'Time spent playing along without pausing. Listening, and any stretch beyond 30 seconds without a note, does not count. Trials on the on-screen keyboard are not scored, but their time counts. Mini drills do not count. Your practice time stays in this browser on this device and is not synced, even when you sign in.',
  timeHowString:
    'Chord play-along: time playing in “Practice”, with or without the microphone; “Listen” does not count. TAB: time spent playing along without pausing; “Watch only”, and any stretch beyond 30 seconds without a note, does not count. Mini drills do not count. Your practice time stays in this browser on this device and is not synced, even when you sign in.',

  focusTitle: 'What to practise today',
  focusLoop: 'Loop',
  focusGo: 'Practise',
  untitledSheet: 'Untitled chord sheet',
  chordChanges: 'Chord changes',
  lastRate: (rhythm, pct) => `Last time: ${rate(rhythm, pct)}`,
  chordChange: (from, to) => `${from} to ${to}`,
  chordChangeWhy: (total, bad, sing) => `Missed ${bad} of ${count(total, 'change')}${sing ? '. Sing this line slowly' : ''}`,
  wholeTab: 'TAB, whole song',
  section: (n, tab) => `${tab ? 'TAB, section' : 'Section'} ${n}`,
  sectionWhy: (part, piano, rhythm, pct) => `${part && `${part} · `}${piano ? (rhythm ? 'Test' : 'Learn') : rhythm ? 'Rhythm' : 'Wait'} · ${rate(rhythm, pct)}`,
  focusMissing: (link) => ['The songs you found harder are no longer on this device. ', link('Go to practice'), ' and pick one you have now.'],
  focusSteady: (link) => ['Your recent practice has been steady, with no real weak spots. Pick a new song or take the tempo up a notch: ', link('go to practice'), '.'],
  focusNonePiano: (link) => [
    'Connect your piano (or use the microphone) and ',
    link('practise a song'),
    '. The sections you know least will be listed here, and one tap loops them. Trials on the on-screen keyboard are not scored, so they do not appear here.',
  ],
  focusNoneGuitar: (chords, tab) => [
    'Turn on the microphone during ',
    chords('chord play-along'),
    ' and the chord changes you miss most will be listed here; one tap repeats those bars. Low-scoring sections from ',
    tab('TAB fingerstyle'),
    ' are listed too.',
  ],
  focusNoneUkulele: (chords, tab) => [
    'Turn on the microphone during ',
    chords('chord play-along'),
    ' and the chord changes you miss most will be listed here; one tap repeats those bars. You can also practise ',
    tab('TAB fingerstyle'),
    '.',
  ],

  curveTitle: 'Progress curve',
  curvePick: 'Choose a song',
  curveEmpty: 'Finish the same song twice and your progress curve will appear here.',
  curveFailed: 'Could not load the history of this song. Please try again later.',
  curveNone: 'This song has no scores to plot yet.',
  curveGroups: {
    pianoRhythm: '“Test” (rhythm mode)',
    pianoWait: '“Learn” (wait mode)',
    tabRhythm: 'TAB, rhythm mode',
    tabWait: 'TAB, wait mode',
    chords: 'Chord play-along',
  },
  metrics: { onTime: 'On-time rate', accuracy: 'Accuracy' },
  curveSong: (title, part) => `${title} · ${part}`,
  curveSummary: (group, metric, n, latest) =>
    `${group} · ${metric} · ${latest ? `last ${n} runs` : count(n, 'run')}${n === 1 ? '. Practise once more to see how it changes' : ''}`,
  curveLabel: (song, metric, from, to, n) => `${song}. ${metric} from ${from} to ${to} over ${count(n, 'run')}. Use the left and right arrow keys to see each run`,
  curveValue: (metric, pct) => `${metric} ${pct}`,
  pointRhythm: (level, speed) => `${level} judging, ${speed} speed`,
  pointHand: (hand, full) => `${hand}${full ? '' : ', partial run'}`,
  pointPartial: 'Partial run',
  pointTempo: (bpm) => `${bpm} BPM`,

  noTitle: '(untitled)',
  colSong: 'Song',
  colHand: 'Hand',
  colMethod: 'Part',
  colRuns: 'Runs',
  colFullRuns: 'Full runs',
  colBestOnTime: 'Best on-time rate',
  colBestAccuracy: 'Best accuracy',
  colLatest: 'Latest',
  colLastPractised: 'Last practised',
  colDate: 'Date',
  colSpeed: 'Speed',
  colTimings: 'On time / early / late',
  colMissed: 'Missed',
  colWrong: 'Wrong notes',
  colClean: 'Right first time',
  colCorrectWrong: 'Correct / wrong',
  colElapsed: 'Time',
  counts: (ns) => ns.join(' / '),
  cleanSteps: (clean, steps) => `${clean} / ${count(steps, 'step')}`,
  levels: { loose: 'Relaxed', standard: 'Standard', strict: 'Strict' },
  methods: { melody: 'Melody', chords: 'Chords', original: 'As written' },
  rateWithLevel: (pct, level) => `${pct} (${level})`,
  partialRate: (pct) => `${pct} (partial)`,
  onlyRecent: (n) => `Only the last ${n} runs are listed.`,

  consentLead: (link) => ['Go to ', link('Practice'), ', open a song and press “Learn (wait mode)”. Your score is saved when you finish, and your progress on each song shows up here.'],
  consentNote: (synced, link) => [
    `${
      synced
        ? 'Scores are stored on the server under your account, so you can see them on any device you sign in to.'
        : 'Scores are stored on the server under an anonymous ID for this browser; no account is needed.'
    } To save scores, please agree to the `,
    link('privacy policy'),
    ' first.',
  ],
  consentAgree: 'Agree and start saving',
  keptInAccount:
    'Your history is stored in your account. Only you can see it, on any device you sign in to, and it is kept until you delete the player or your account.',
  keptAnonymous: (link) => [
    'Your history is stored on the server under an anonymous ID for this browser. You will not see it in another browser or after clearing your browser data. It is kept for 365 days after you last practise, and you can delete it on the ',
    link('privacy policy'),
    ' page.',
  ],
  addPlayer: '+ Add a player',
  deletePlayer: 'Delete this player',
  deleteAsk: (name) => `Delete “${name}” and all their practice history? This cannot be undone.`,
  playerEmpty: (name, link) => [`“${name}” has no “Learn” history yet. Go to `, link('Practice'), ', open a song and press “Learn (wait mode)”. Your score is saved here when you finish.'],
  sameSong:
    'Songs are recognised by the contents of the file: the same MIDI or audio file counts as one song even if you rename it, and a file with different contents counts as another song.',
  rhythmEmpty: (link) => ['No rhythm mode scores yet. Go to ', link('Practice'), ', open a song and press “Test (rhythm mode)”. Your score is saved here when you finish.'],
  rhythmNote: (synced) =>
    `${
      synced
        ? 'Synced privately to your account, so you can see them on any device you sign in to; each device keeps the last 100.'
        : 'Kept in this browser on this device only, never uploaded; the last 100 are kept.'
    } Scores are not split by player. ${STEP_RATE}, which is not the same as the accuracy in “Learn”. How strictly you were judged is in brackets.`,

  stringLead: (name, synced, bold) => [
    'This is your ',
    bold(name.toLowerCase()),
    ` history. ${
      synced
        ? 'It is synced privately to your account (only you can see it), so you can see it on any device you sign in to.'
        : 'It is kept in this browser on this device only and never uploaded; clearing your browser data deletes it.'
    } Piano history is separate: switch to piano to see it.`,
  ],
  tabRhythmTitle: 'TAB play-along (rhythm mode)',
  tabRhythmEmpty: (name, link) => [`No ${name.toLowerCase()} scores in rhythm mode yet. Go to `, link('TAB fingerstyle'), ', open a song and choose “Rhythm” to play along. Your score is saved here when you finish.'],
  tabRhythmNote: (name, synced) =>
    `${STEP_RATE}. How strictly you were judged is in brackets; scores judged differently are hard to compare. The last 100 rhythm scores are kept for each instrument${perDevice(synced)}, so piano practice never pushes out your ${name.toLowerCase()} scores. Beyond that, the oldest go first.`,
  tabWaitTitle: 'TAB play-along (wait mode)',
  tabWaitEmpty: (name, link) => [`No ${name.toLowerCase()} scores in wait mode yet. Go to `, link('TAB fingerstyle'), ', open a song and choose “Wait” to play along. Your score is saved here when you finish.'],
  tabWaitNote: (synced) =>
    `Accuracy is the correct notes ÷ all the notes you played. “Partial” marks a run that started in the middle or did not cover the whole song. The last 100 wait mode scores are kept for each instrument${perDevice(synced)}. Mastery by section is only available for piano for now.`,
  chordTitle: 'Chord play-along',
  chordSummary: (songs, sessions, when, bestPct, link) => [
    `${count(songs, 'song')}, ${count(sessions, 'practice session')}, last practised ${when}${bestPct !== undefined ? `, best ${bestPct}% of chord changes on time` : ''}. The history of each song is in `,
    link('Practice'),
    '.',
  ],
  chordEmpty: (name, loading, link) => [
    `${loading ? 'Loading…' : `No ${name.toLowerCase()} chord play-along history yet.`} Go to `,
    link('Practice'),
    ', pick a song and strum along. Your history is saved there when you finish.',
  ],
};
export default en;
