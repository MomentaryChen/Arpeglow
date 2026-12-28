import { defineMessages, getMessages } from './i18n';
import zh from './playAlong.messages.zh-TW';

/** 和弦跟彈的顯示文字（目前的語言）。用到時才呼叫，不要存起來 */
export const playAlongMessages = defineMessages('core/playAlong', zh);

/** 刷法的名稱；id 是 playAlong.ts 的 StrumPattern.id */
export function strumName(id: string): string {
  const names: Record<string, string> = getMessages(playAlongMessages).strums;
  return names[id] ?? id;
}

/** 「這一段每個和弦」的選項：「4 拍（一小節）」「8 拍（兩小節）」「2 拍（半小節）」「1 拍」 */
export function chordBeatsText(beats: number, beatsPerBar: number): string {
  const bars = beats === beatsPerBar ? 1 : beats === beatsPerBar * 2 ? 2 : beats * 2 === beatsPerBar ? 0.5 : null;
  return getMessages(playAlongMessages).chordBeats(beats, bars);
}

/** 「2 拍後」；1 拍時說「下一拍」 */
export const countdownText = (beats: number): string => getMessages(playAlongMessages).countdown(beats);

/** 移調顯示：「原調」「+2」「−3」 */
export const transposeText = (n: number): string => (n === 0 ? getMessages(playAlongMessages).originalKey : n > 0 ? `+${n}` : `−${-n}`);
