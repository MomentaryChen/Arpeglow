import { defineMessages } from '@arpeglow/midi-core/i18n';
import { MidiFileError, midiFileErrorText } from '@arpeglow/midi-core/midiFile';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { TabError, type FingeringProblem } from './importTab';
import zh from './messages.zh-TW';

export const tabMessages = defineMessages('tab', zh);
type T = typeof tabMessages.source;

/** 錯誤 → 畫面上的句子。MIDI 解析的也照目前的語言；瀏覽器丟的照原本的訊息 */
export function errorText(e: Error, t: T): string {
  if (e instanceof MidiFileError) return midiFileErrorText(e.code);
  if (!(e instanceof TabError)) return e.message;
  if (e.code === 'tooLarge') return t.tooLarge(e.maxMb ?? null);
  if (e.code === 'songOpenFailed') return t.songOpenFailed(e.reason ? errorText(e.reason, t) : '');
  return t.errors[e.code];
}

/** 不能用檔案指法的原因（importTab.ts 的 fileFingeringProblem 只給種類與參數） */
export function fingeringProblemText({ kind, params: p }: FingeringProblem, t: T): string {
  switch (kind) {
    case 'noFrets':
      return t.problemNoFrets;
    case 'otherStrings':
      return t.problemOtherStrings(p.strings, p.tuning);
    case 'otherInstrument':
      return t.problemOtherInstrument(instrumentName(p.track), instrumentName(p.instrument));
    case 'tuning':
      return t.problemTuning(p.tuning, instrumentName(p.instrument), p.instrument === 'ukulele');
    case 'tooHigh':
      return t.problemTooHigh(p.fret, p.frets, instrumentName(p.instrument), p.capo);
  }
}
