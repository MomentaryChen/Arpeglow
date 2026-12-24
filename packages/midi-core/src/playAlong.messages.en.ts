import type { Catalog } from './i18n';
import type zh from './playAlong.messages.zh-TW';

const beatCount = (n: number) => (n === 1 ? '1 beat' : `${n} beats`);

const en: Catalog<typeof zh> = {
  strums: { down: 'Once a beat', folk: 'Folk', eighths: 'Down-up eighths', waltz: 'Waltz', two: 'Two to the bar', six: '6/8 pattern' },
  chordBeats: (beats, bars) => `${beatCount(beats)}${bars === 1 ? ' (one bar)' : bars === 2 ? ' (two bars)' : bars ? ' (half a bar)' : ''}`,
  originalKey: 'Original',
  countdown: (beats) => (beats <= 1 ? 'Next beat' : `In ${beatCount(beats)}`),
};
export default en;
