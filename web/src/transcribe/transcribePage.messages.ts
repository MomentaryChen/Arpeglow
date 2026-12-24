import { defineMessages, type Catalog } from '@arpeglow/midi-core/i18n';
import type { TranscribeProblem } from './transcribeError';
import zh from './transcribePage.messages.zh-TW';

export const transcribePageMessages = defineMessages('transcribe/transcribePage', zh);

export function problemText(t: Catalog<typeof zh>, p: TranscribeProblem): string {
  switch (p.code) {
    case 'tooLong':
      return t.problems.tooLong(p.minutes, p.max);
    case 'workerStart':
    case 'workerCrashed':
    case 'failed':
      return t.problems[p.code](p.detail);
    default:
      return t.problems[p.code];
  }
}
