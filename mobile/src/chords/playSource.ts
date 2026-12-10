/** 跟彈頁要彈的譜從哪裡來：內建示範曲，或使用者存在這台裝置上的和弦譜 */
import type { SheetInstrument } from '@arpeglow/midi-core/chordSheetStore';

export interface PlaySource {
  kind: 'demo' | 'sheet';
  id: string;
  title: string;
  /** 和弦譜原文 */
  text: string;
  instrument?: SheetInstrument;
}
