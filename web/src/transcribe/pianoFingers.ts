/**
 * 鋼琴的建議指法（試聽列的「指法」開關）：記在瀏覽器，預設關。
 * 指法本身在 midi-core 的 pianoFingering.ts（純邏輯）；這裡只有開關的偏好和「等你彈」要用的查表。
 */
import type { Note } from './engine';
import type { Step } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret

const PIANO_FINGERING_KEY = 'yt2midi.pianoFingering';

export function loadPianoFingering(): boolean {
  try {
    return localStorage.getItem(PIANO_FINGERING_KEY) === 'on';
  } catch {
    return false;
  }
}

export function savePianoFingering(on: boolean) {
  try {
    localStorage.setItem(PIANO_FINGERING_KEY, on ? 'on' : 'off');
  } catch {
    // 無痕模式等存不了就算了
  }
}

/**
 * 練習目前這一組每個音的手指：notes 與 fingers 是同一份（fingers[i] 是 notes[i] 的手指，0 = 不標）。
 * 這一組的音是 step.time 到 step.waitAt 之間開始的；同一個音高出現兩次取第一個。
 */
export function stepFingers(notes: readonly Note[], fingers: Uint8Array, step: Pick<Step, 'time' | 'waitAt' | 'pitches'>): Map<number, number> {
  const out = new Map<number, number>();
  if (fingers.length !== notes.length) return out;
  const want = new Set(step.pitches);
  // notes 依開始時間排序：二分找到第一個不早於這一組的音
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].start < step.time - 1e-6) lo = mid + 1;
    else hi = mid;
  }
  for (let i = lo; i < notes.length && notes[i].start <= step.waitAt + 1e-6; i++) {
    const n = notes[i];
    if (want.has(n.pitch) && !out.has(n.pitch) && fingers[i] > 0) out.set(n.pitch, fingers[i]);
  }
  return out;
}
