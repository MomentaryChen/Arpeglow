import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './takeCompare.messages.zh-TW';

const notes = (n: number) => (n === 1 ? '1 note' : `${n} notes`);
const sentences = (...all: (string | false)[]) => all.filter(Boolean).join(' ');

const en: Catalog<typeof zh> = {
  pedalTitle: 'Sustain pedal on your piano (CC64)',
  pedal: (down) => `Pedal ${down ? 'down' : 'up'}`,

  show: 'Compare with the song',
  hide: 'Hide comparison',
  legend: {
    onTime: (n) => `On time ${n}`,
    early: (n) => `Early ${n}`,
    late: (n) => `Late ${n}`,
    missed: (n) => `Missed ${n}`,
    hit: (n) => `Correct ${n}`,
    extra: (n) => `Extra ${n}`,
  },
  pedalCounts: (song, you) => `Pedal presses: song ${song}, you ${you}`,
  hint: (rhythm, dyn, compared) =>
    sentences(
      `Outlines are the song; the solid bars inside are what you played (${rhythm ? 'coloured by how each step was judged' : 'wait mode has no early or late, so every correct note is green'}).`,
      'Tap anywhere to loop from that step.',
      dyn && `Your dynamics are at the bottom, taller is louder: purple for the right hand, blue for the left${compared ? ', grey lines for the song' : ''}.`,
    ),
  chartRhythm: (c) =>
    `Comparison: ${notes(c.expected)} in the song: ${c.onTime} on time, ${c.early} early, ${c.late} late, ${c.missed} missed; you played ${c.extra} extra`,
  chartWait: (c) => `Comparison: ${notes(c.expected)} in the song, all played correctly; you played ${c.extra} extra`,
  rowSong: 'Song',
  rowYou: 'You',
  rowDynamics: 'Dyn.',

  dynamics: 'Dynamics',
  fixed: (velocity) =>
    `Your piano sent a velocity of ${velocity} for every note, so it does not seem to report how hard you play and there is no feedback on dynamics. On some pianos you can turn this on in the Touch setting.`,
  overall: 'Overall',
  overallVerdict: { louder: 'Louder than the song', softer: 'Softer than the song', same: 'About the same as the song' },
  about: (level) => `About ${level}`,
  youAndSong: (you, song) => `You ${you}, song ${song}`,
  outOf: 'The maximum is 127',
  evenness: { right: 'Right-hand evenness', left: 'Left-hand evenness' },
  evennessVerdict: { even: 'Very even', fair: 'Fairly even', uneven: 'Uneven' },
  spread: (n) => `Neighbouring notes differ by about ${n}`,
  balance: 'Balance between hands',
  balanceVerdict: { same: 'About equal', right: 'Right hand louder', left: 'Left hand louder' },
  balanceDiff: (diff, song) => `Right compared with left: ${diff}${song !== null ? `, song ${song}` : ''}`,
  spots: (compared) => (compared ? 'Bars where your dynamics differ from the song (tap one to loop it)' : 'Bars that stand out from the rest (tap one to loop it)'),
  spot: (from, to, louder) => `${from === to ? `Bar ${from}` : `Bars ${from}–${to}`}: ${louder ? 'louder' : 'softer'}`,
  note: (compared, guessed, evenness) =>
    sentences(
      !compared &&
        (guessed
          ? 'Dynamics in a transcription are estimates, so yours are not compared with the song.'
          : 'This MIDI file has no clear dynamics, so yours are not compared with the song.'),
      evenness && 'Accents you play on purpose also count towards evenness.',
      'Every piano responds differently to touch, so treat the numbers as a guide. They do not affect your score.',
    ),
};
export default en;
