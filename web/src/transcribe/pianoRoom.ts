/**
 * 內建鋼琴的殘響：每個 AudioContext 一個 ConvolverNode，所有 Player 的鋼琴聲都送到同一個入口。
 * 原音不經過這裡，所以開不開殘響都不會讓按鍵變慢。
 * 關著的時候入口後面什麼都不接，不算、不吃 CPU。脈衝響應在建立 Player 或改設定時算，不在按鍵時算。
 */
import { roomImpulse, ROOMS, type RoomSize } from '@arpeglow/midi-core/pianoTone';
import { onPianoSound, pianoSound } from './pianoSound';

const inputs = new WeakMap<BaseAudioContext, GainNode>();

export function pianoRoomInput(ctx: BaseAudioContext): GainNode {
  const known = inputs.get(ctx);
  if (known) return known;
  const input = ctx.createGain();
  inputs.set(ctx, input);

  let size: RoomSize | null = null;
  let close: (() => void) | null = null;
  const apply = () => {
    const { reverb } = pianoSound();
    const next = reverb === 'off' ? null : reverb;
    if (next === size) return;
    size = next;
    close?.();
    close = next && openRoom(ctx, input, next);
  };
  apply();
  onPianoSound(apply);
  return input;
}

function openRoom(ctx: BaseAudioContext, input: GainNode, size: RoomSize): () => void {
  const room = ROOMS[size];
  const [left, right] = roomImpulse(room, ctx.sampleRate);
  const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);
  const convolver = ctx.createConvolver();
  convolver.normalize = false; // 能量已經是 1；要在設 buffer 之前
  convolver.buffer = buffer;
  const wet = ctx.createGain();
  // 換大小時淡入淡出，正在響的音才不會有喀聲
  wet.gain.value = 0;
  wet.gain.setTargetAtTime(room.wet, ctx.currentTime, 0.02);
  // 跟 Player 的主輸出一樣過一個壓縮器：它會補增益，兩邊都有，殘響的比例才對。
  // 比例放在壓縮器後面：大聲的和弦時殘響先被壓住，加到原音上才不容易破音
  const comp = ctx.createDynamicsCompressor();
  input.connect(convolver).connect(comp).connect(wet).connect(ctx.destination);
  return () => {
    wet.gain.cancelScheduledValues(ctx.currentTime);
    wet.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    setTimeout(() => {
      input.disconnect(convolver);
      convolver.disconnect();
      wet.disconnect();
      comp.disconnect();
    }, 200);
  };
}
