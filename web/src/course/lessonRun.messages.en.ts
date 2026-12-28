import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './lessonRun.messages.zh-TW';

const scores = {
  wait: (pct: number) => `Your accuracy was ${pct}%`,
  rhythm: (pct: number) => `Your on-time rate was ${pct}%`,
  chords: (pct: number) => `${pct}% of your chord changes were on time`,
};

const en: Catalog<typeof zh> = {
  passed: (n, saved, strong) => [strong(`Starter course, lesson ${n} done`), saved ? '' : ' (this browser cannot store progress, so it disappears when you reload)'],
  notYet: (n, reason, strong) => [strong(`Starter course, lesson ${n}:`), ` ${reason}`],
  missed: {
    trial: 'This run was a trial on the screen or computer keyboard, so it does not count. Connect your piano or use the microphone, then play from start to finish.',
    hand: 'Play this lesson with both hands together to complete it.',
    partial: 'Play from the first note to the last to complete this lesson.',
    unheardStrums: 'Turn on the microphone, calibrate the latency and play again. Your strumming has to be heard for the lesson to count.',
    unheardNotes: 'None of your notes were heard this time, so the lesson is not done yet.',
  },
  scoreShort: (mode, pct, need) => `${scores[mode](pct)}. You need ${need}% to complete this lesson; try it slower.`,
  next: (title) => `Next lesson: ${title}`,
  courseDone: 'That was the last lesson of the starter course.',
};
export default en;
