import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './tapDrill.messages.zh-TW';

const STROKES = { D: 'down', U: 'up', X: 'chuck', '-': 'skip' };
const PART: Record<string, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
/** ½ beat、1 beat、1½ beats */
const beats = (n: number) => `${Math.floor(n) || ''}${PART[n % 1] ?? ''} ${n > 1 ? 'beats' : 'beat'}`;

const en: Catalog<typeof zh> = {
  readyPiano: 'Listen to the four-beat count-in, then tap what is written; each pattern is played twice. Use the space bar, the button below or any key on a connected piano.',
  readyStrings: 'Keep your hand moving up and down as if you were strumming, and tap only on the dark arrows. After a four-beat count-in, each pattern is played four times. Use the space bar or the button below.',
  noPiano: 'No piano? Use the space bar.',
  speed: 'Speed',
  speeds: { slow: 'Slow', normal: 'Standard', fast: 'Fast' },
  strumPattern: (strokes) => `One bar of strumming: ${strokes.map((s) => STROKES[s]).join(', ')}`,
  notePattern: (figures) => `Two bars of rhythm: ${figures.map((f) => `${beats(f.beats)}${f.rest ? ' rest' : ''}`).join(', ')}`,
  marks: { onTime: '✓', early: 'E', late: 'L', missed: '×' },

  listening: 'Listen first…',
  countIn: 'Count-in…',
  pass: (n, total) => `Repeat ${n} of ${total}`,
  counts: (onTime, early, late, missed, extra) => `On time ${onTime}, early ${early}, late ${late}, missed ${missed}${extra > 0 ? `, extra ${extra}` : ''}`,
  readyWhenYouAre: 'Press “Start” when you are ready',
  pad: { tap: 'Tap', strum: 'Strum' },
  padSpace: 'or press the space bar',
  results: 'See results',
  next: 'Next',
  listen: 'Listen first',
  stop: 'Stop',

  onTime: 'On time',
  early: 'Early',
  late: 'Late',
  missed: 'Missed',
  extra: 'Extra',
  average: 'Average',
  offset: (ms) => (ms === 0 ? 'Spot on' : `${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}`),
  latency: 'Every tap was late by about the same amount, which may be the delay of Bluetooth headphones or speakers. Try again with wired headphones or the computer’s own speakers.',
  steadyStrings: (instrument) => `Very steady. Pick up your ${instrument.toLowerCase()}, hold a chord and strum the same pattern.`,
  advice: {
    good: 'Very steady.',
    missed: 'You missed a few. Press “Listen first” or choose the slow speed, and count “1 2 3 4” along with it.',
    extra: 'You tapped a few too many. Keep counting through the gaps, just without tapping.',
    early: 'You were mostly early. Wait for the click instead of rushing ahead of it.',
    late: 'You were mostly late. Count the next beat in your head so your hand lands with the click.',
    uneven: 'Sometimes early, sometimes late. Try again at the slow speed: get steady first, then speed up.',
  },
};
export default en;
