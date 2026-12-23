/**
 * TAB 頁給跑道（TabLane）的小節線：MidiPreview 沒有把拍子資訊傳給 TabLane，所以由頁面用 context 給。
 * null = 不知道小節在哪（檔案沒寫、也猜不出來），跑道就不畫小節和「下一小節」的淡藍底。
 */
import { createContext } from 'react';
import { barStarts } from '@arpeglow/midi-core/sections'; // pragma: allowlist secret
import { detectTempo } from '@arpeglow/midi-core/tempo';
import { assumedTiming, type Timing } from '@arpeglow/midi-core/timing';
import { placeBars } from '../transcribe/analysis';
import type { Note } from '../transcribe/engine';

export const LaneBars = createContext<readonly number[] | null>(null);

/** 每一小節開始的秒數。檔案沒寫拍子時用偵測的速度（跟樂譜同一套），偵測不可靠就是 null */
export function laneBars(notes: Note[], duration: number, timing: Timing | undefined): number[] | null {
  if (!notes.length || !(duration > 0)) return null;
  // 最後一個音之後的空小節不算：曲子彈完了，畫面不該還有「下一小節」
  const last = notes.reduce((t, n) => Math.max(t, n.start), 0);
  const upToLast = (starts: number[]) => starts.filter((t) => t <= last + 1e-6);
  if (timing && !timing.assumed) return upToLast(barStarts(timing, duration));
  const tempo = detectTempo(notes);
  if (!tempo?.reliable) return null;
  const bars = placeBars(notes, tempo.bpm);
  return bars ? upToLast(barStarts(assumedTiming(tempo.bpm, true, bars.origin, bars.num), duration)) : null;
}
